import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
// Import nomeado (1.19.4): o enum existe no pacote, mas o
// plugin de import do lint não enxerga através do export *
// e reprovava Notifications.AndroidImportance.
import { AndroidImportance } from "expo-notifications";
import { AppState, Platform } from "react-native";

import { APP_VERSION } from "./config";
import { supabase } from "./supabase";

/**
 * Notificações push (1.3.0): registro do token Expo, categoria de
 * resposta rápida do chat e preferências por tipo.
 *
 * Honestidade: push remoto NÃO funciona no Expo Go no Android
 * (desde o SDK 53) e só chega no APK instalado, depois dos passos
 * do Firebase/EAS descritos em docs/notificacoes-push.md. Aqui, sem
 * projeto EAS configurado ou no Expo Go, o registro simplesmente
 * não acontece — nada é prometido na interface.
 */

export interface NotificationPreferences {
  enabled: boolean;
  exchanges: boolean;
  bookings: boolean;
  chat: boolean;
  reminders: boolean;
  updates: boolean;
  /** Aviso de renovação de reserva recorrente (1.21.0). */
  renewals: boolean;
  /** Antecedência do aviso de renovação, em dias: 7, 1 ou 0. */
  renewal_days: number;
  reminder_minutes: number;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
  exchanges: true,
  bookings: true,
  chat: true,
  reminders: true,
  updates: true,
  renewals: true,
  renewal_days: 7,
  reminder_minutes: 30,
};

// Sem hífen nem dois-pontos: a doc do expo-notifications avisa que
// esses caracteres no identificador da categoria fazem as ações
// não aparecerem (foi o que sumiu com o botão Responder na 1.3.2).
export const CHAT_REPLY_CATEGORY = "chatReply";
const LEGACY_CHAT_REPLY_CATEGORY = "chat-reply";
export const CHAT_REPLY_ACTION = "reply";

const TOKEN_STORAGE_KEY = "entre-salas:push-token";

// Conversa aberta na tela (1.17.0): mensagem dela não vira banner
// nem som por cima da própria conversa — a pessoa já está vendo a
// bolha chegar. Outra conversa continua notificando normal, e com
// o app em segundo plano o sistema mostra como sempre (o handler
// só decide a apresentação com o app em primeiro plano).
let activeChatConversationId: string | null = null;

export function setActiveChatConversation(
  conversationId: string | null,
): void {
  activeChatConversationId = conversationId;
  if (!conversationId) return;
  // Notificação que chegou antes de abrir a conversa também sai da
  // bandeja: abrir a conversa é ler a mensagem.
  void Notifications.getPresentedNotificationsAsync()
    .then((presented) =>
      Promise.all(
        presented
          .filter(
            (notification) =>
              notification.request.content.data?.conversationId ===
              conversationId,
          )
          .map((notification) =>
            Notifications.dismissNotificationAsync(
              notification.request.identifier,
            ).catch(() => undefined),
          ),
      ),
    )
    .catch(() => undefined);
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const conversationId =
      notification.request.content.data?.conversationId;
    const inOpenConversation =
      AppState.currentState === "active" &&
      typeof conversationId === "string" &&
      conversationId === activeChatConversationId;
    return {
      shouldShowBanner: !inOpenConversation,
      shouldShowList: !inOpenConversation,
      shouldPlaySound: !inOpenConversation,
      shouldSetBadge: false,
    };
  },
});

// Registra canal + categoria já no carregamento do módulo, antes de
// qualquer tela montar: push que chega com o app fechado precisa da
// categoria existente no aparelho pra mostrar o botão Responder.
void setupPushNotifications().catch(() => undefined);

/** Canal Android + categoria com campo de resposta do chat. */
export async function setupPushNotifications(): Promise<void> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Superar",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
    });
  }

  await Notifications.deleteNotificationCategoryAsync(
    LEGACY_CHAT_REPLY_CATEGORY,
  ).catch(() => undefined);
  await Notifications.setNotificationCategoryAsync(CHAT_REPLY_CATEGORY, [
    {
      identifier: CHAT_REPLY_ACTION,
      buttonTitle: "Responder",
      textInput: {
        placeholder: "Mensagem",
        submitButtonTitle: "Enviar",
      },
      options: { opensAppToForeground: false },
    },
  ]);
}

function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: string } }
    | undefined;
  return extra?.eas?.projectId ?? null;
}

/** true quando este ambiente pode receber push de verdade (APK/dev build). */
export function pushSupportedHere(): boolean {
  return (
    Platform.OS !== "web" &&
    Constants.executionEnvironment !== "storeClient" &&
    Boolean(easProjectId())
  );
}

export async function getNotificationPermission(): Promise<string> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/**
 * Pede permissão (Android 13+), pega o token Expo e grava em
 * push_tokens para a usuária logada. Silencioso quando não dá:
 * Expo Go, sem projeto EAS, permissão negada ou migration pendente.
 */
export async function registerPushToken(userId: string): Promise<void> {
  if (!supabase || !pushSupportedHere()) return;

  try {
    await setupPushNotifications();

    const existing = await Notifications.getPermissionsAsync();
    const status =
      existing.status === "granted"
        ? existing.status
        : (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return;

    const projectId = easProjectId();
    if (!projectId) return;

    const { data: token } = await Notifications.getExpoPushTokenAsync({
      projectId,
    });
    if (!token) return;

    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token);

    // app_version: o servidor só avisa de atualização quem ainda
    // está numa versão anterior à release (1.19.0). Antes da
    // migration rodar a coluna não existe: tenta com ela e, se o
    // banco recusar, grava sem — token nunca deixa de registrar.
    const tokenRow = {
      user_id: userId,
      token,
      platform: Platform.OS,
      updated_at: new Date().toISOString(),
    };
    const { error: tokenError } = await supabase
      .from("push_tokens")
      .upsert({ ...tokenRow, app_version: APP_VERSION }, { onConflict: "token" });
    if (tokenError) {
      await supabase
        .from("push_tokens")
        .upsert(tokenRow, { onConflict: "token" });
    }

    // Garante a linha de preferências com os padrões (não sobrescreve).
    await supabase
      .from("notification_preferences")
      .upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
  } catch {
    // Push é acessório: falhar aqui nunca pode travar o app.
  }
}

/** Ao sair da conta, o aparelho para de receber push daquela usuária. */
export async function unregisterPushToken(userId: string): Promise<void> {
  if (!supabase) return;
  try {
    const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      await supabase
        .from("push_tokens")
        .delete()
        .eq("user_id", userId)
        .eq("token", token);
      await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Idem: sair da conta não pode travar por causa do push.
  }
}

export async function loadNotificationPreferences(
  userId: string,
): Promise<NotificationPreferences> {
  if (!supabase) return DEFAULT_NOTIFICATION_PREFERENCES;
  // Colunas por geração de migration, da mais nova pra mais antiga:
  // antes de uma migration rodar, lê as colunas que já existem em
  // vez de voltar tudo ao padrão.
  const columnSets = [
    "enabled, exchanges, bookings, chat, reminders, updates, renewals, renewal_days, reminder_minutes",
    "enabled, exchanges, bookings, chat, reminders, updates, reminder_minutes",
    "enabled, exchanges, bookings, chat, reminders, reminder_minutes",
  ];
  for (const columns of columnSets) {
    const { data, error } = await supabase
      .from("notification_preferences")
      .select(columns)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) continue;
    if (!data) return DEFAULT_NOTIFICATION_PREFERENCES;
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...(data as Partial<NotificationPreferences>),
    };
  }
  return DEFAULT_NOTIFICATION_PREFERENCES;
}

export async function saveNotificationPreferences(
  userId: string,
  prefs: NotificationPreferences,
): Promise<string | null> {
  if (!supabase) return "Supabase não configurado.";
  const { error } = await supabase.from("notification_preferences").upsert(
    { user_id: userId, ...prefs, updated_at: new Date().toISOString() },
    { onConflict: "user_id" },
  );
  if (!error) return null;
  // Migration pendente: tira as colunas novas (renovação, depois
  // atualizações) e salva o resto — preferência antiga nunca deixa
  // de salvar por causa de coluna que ainda não existe.
  const { renewals: _renewals, renewal_days: _renewalDays, ...withoutRenewal } =
    prefs;
  const { error: withoutRenewalError } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        user_id: userId,
        ...withoutRenewal,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  if (!withoutRenewalError) return null;
  const { updates: _updates, ...legacyPrefs } = withoutRenewal;
  const { error: legacyError } = await supabase
    .from("notification_preferences")
    .upsert(
      { user_id: userId, ...legacyPrefs, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
  return legacyError ? legacyError.message : null;
}
