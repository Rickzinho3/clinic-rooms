import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { GroupedSection } from "../../src/components/grouped";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { Switch } from "../../src/components/switch";
import { toast } from "../../src/components/toast";
import { useAuth } from "../../src/lib/auth";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  getNotificationPermission,
  loadNotificationPreferences,
  pushSupportedHere,
  saveNotificationPreferences,
  type NotificationPreferences,
} from "../../src/lib/push-notifications";
import { useAppTheme } from "../../src/lib/theme-provider";

const REMINDER_OPTIONS = [15, 30, 60];

const RENEWAL_OPTIONS: { days: number; label: string }[] = [
  { days: 7, label: "1 semana antes" },
  { days: 1, label: "1 dia antes" },
  { days: 0, label: "No dia da última reserva" },
];

/**
 * Configurações → Notificações (1.3.0): liga/desliga geral e por
 * tipo, guardado no banco (vale em todos os aparelhos da usuária).
 * O push em si só chega no APK instalado, depois da configuração
 * do Firebase — no Expo Go esta tela só guarda as preferências.
 */
export default function Notificacoes() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { session } = useAuth();
  const userId = session?.user.id;

  const [prefs, setPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [permission, setPermission] = useState<string>("undetermined");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void getNotificationPermission().then(setPermission);
    if (!userId) return;
    void loadNotificationPreferences(userId).then((loadedPrefs) => {
      setPrefs(loadedPrefs);
      setLoaded(true);
    });
  }, [userId]);

  async function update(next: NotificationPreferences) {
    setPrefs(next);
    if (!userId) return;
    const error = await saveNotificationPreferences(userId, next);
    if (error) {
      toast("Não foi possível salvar", { status: "error", description: error });
    }
  }

  function row(
    label: string,
    detail: string,
    value: boolean,
    onChange: (value: boolean) => void,
    disabled = false,
  ) {
    return (
      <View
        className="min-h-[60px] flex-row items-center gap-3.5 px-5 py-3.5"
        style={{ opacity: disabled ? 0.5 : 1 }}
      >
        <View className="flex-1">
          <Text className="text-base text-foreground">{label}</Text>
          {detail ? (
            <Text className="mt-0.5 text-sm leading-5 text-muted">{detail}</Text>
          ) : null}
        </View>
        <Switch
          checked={value}
          disabled={disabled || !loaded}
          accessibilityLabel={label}
          onCheckedChange={onChange}
        />
      </View>
    );
  }

  const typesDisabled = !prefs.enabled;

  return (
    <Screen title="Notificações" onBack={() => router.back()}>
      {!pushSupportedHere() ? (
        <Text className="px-1 text-sm leading-5 text-muted">
          As notificações chegam no aplicativo instalado. Aqui você já deixa
          suas preferências prontas.
        </Text>
      ) : permission === "denied" ? (
        <View className="flex-row gap-3 items-center border border-destructive border-dashed p-3 rounded-4xl">
          <MaterialSymbol name="info" style={{ color: colors.destructive }}/>
          <Text className="flex-1 leading-5 text-destructive text-justify">
            A permissão de notificações está desligada para o Superar nas
            configurações do Android. Ative por lá para receber os avisos.
          </Text>
        </View>
      ) : null}

      <GroupedSection label="Geral">
        {row(
          "Notificações",
          "Receber avisos neste aparelho",
          prefs.enabled,
          (enabled) => void update({ ...prefs, enabled }),
        )}
      </GroupedSection>

      <GroupedSection label="Tipos de aviso">
        {row(
          "Trocas de sala",
          "Pedido recebido, aceito ou recusado",
          prefs.exchanges,
          (exchanges) => void update({ ...prefs, exchanges }),
          typesDisabled,
        )}
        {row(
          "Reservas para você",
          "Quando outra pessoa reserva uma sala para você",
          prefs.bookings,
          (bookings) => void update({ ...prefs, bookings }),
          typesDisabled,
        )}
        {row(
          "Mensagens do chat",
          "Notificações do grupo ou privado",
          prefs.chat,
          (chat) => void update({ ...prefs, chat }),
          typesDisabled,
        )}
        {row(
          "Atualizações do app",
          "Aviso quando sair uma versão nova do Superar",
          prefs.updates,
          (updates) => void update({ ...prefs, updates }),
          typesDisabled,
        )}
        {row(
          "Renovação de recorrência",
          "",
          prefs.renewals,
          (renewals) => void update({ ...prefs, renewals }),
          typesDisabled,
        )}
        {row(
          "Lembrete de sessão",
          "Antes do horário da sua reserva",
          prefs.reminders,
          (reminders) => void update({ ...prefs, reminders }),
          typesDisabled,
        )}
      </GroupedSection>

      <GroupedSection label="Renovação">
        {RENEWAL_OPTIONS.map(({ days, label }) => {
          const selected = prefs.renewal_days === days;
          const disabled = typesDisabled || !prefs.renewals;
          return (
            <View
              key={days}
              className="min-h-[56px] flex-row items-center gap-3.5 px-5 py-3"
              style={{ opacity: disabled ? 0.5 : 1 }}
            >
              <Text
                className="flex-1 text-base text-foreground"
                onPress={() =>
                  !disabled &&
                  void update({ ...prefs, renewal_days: days })
                }
              >
                {label}
              </Text>
              {selected ? (
                <MaterialSymbol name="check" color={colors.primary} />
              ) : null}
            </View>
          );
        })}
      </GroupedSection>

      <GroupedSection label="Lembrete">
        {REMINDER_OPTIONS.map((minutes) => {
          const selected = prefs.reminder_minutes === minutes;
          return (
            <View
              key={minutes}
              className="min-h-[56px] flex-row items-center gap-3.5 px-5 py-3"
              style={{ opacity: typesDisabled || !prefs.reminders ? 0.5 : 1 }}
            >
              <Text
                className="flex-1 text-base text-foreground"
                onPress={() =>
                  !typesDisabled &&
                  prefs.reminders &&
                  void update({ ...prefs, reminder_minutes: minutes })
                }
              >
                {minutes} minutos antes
              </Text>
              {selected ? (
                <MaterialSymbol name="check" color={colors.primary} />
              ) : null}
            </View>
          );
        })}
      </GroupedSection>
    </Screen>
  );
}
