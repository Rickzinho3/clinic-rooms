import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, useColorScheme, View } from "react-native";

import { BookingSummary, ExchangeSection } from "../../src/components/exchange-ui";
import { Button } from "../../src/components/button";
import { EmptyState } from "../../src/components/EmptyState";
import { Input } from "../../src/components/input";
import { Loader } from "../../src/components/loader";
import { MaterialSymbol } from "../../src/components/MaterialSymbol";
import { Screen } from "../../src/components/Screen";
import { toast } from "../../src/components/toast";
import type { BookingDetailed } from "../../src/lib/agenda-data";
import { useAuth } from "../../src/lib/auth";
import { isSupabaseConfigured } from "../../src/lib/config";
import {
  dayKeyOf,
  formatDayFull,
  formatDayLong,
  formatTimeRange,
} from "../../src/lib/dates";
import {
  createExchangeRequest,
  crossCompatibility,
  fetchExchangeCandidates,
  traduzErroTroca,
  type ExchangeCandidatesData,
} from "../../src/lib/exchanges";
import { palette } from "../../src/lib/theme";

/**
 * Pedir troca de sala (fase 5), a partir da minha reserva futura.
 *
 * As guardas aqui espelham o servidor: a RLS de insert exige reserva
 * própria confirmada pedindo para reserva confirmada de outra pessoa
 * (a administração também só pede das próprias), e o aceite exige as
 * duas futuras e compatibilidade cruzada — por isso candidatas
 * incompatíveis, da mesma sala ou já com pedido pendente aparecem
 * desabilitadas com o motivo, em vez de falharem depois.
 */

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

interface CandidateView {
  booking: BookingDetailed;
  /** Motivos que impedem selecionar (vazio = pode pedir). */
  blockers: string[];
}

export default function PedirTroca() {
  const router = useRouter();
  const { loading, session, profile, profileError } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const colors = palette[scheme];

  const [data, setData] = useState<ExchangeCandidatesData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const loadingData = loadedForId !== id;

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    if (!profile || !id) return;
    try {
      const fresh = await fetchExchangeCandidates(id, profile.id);
      setData(fresh);
      setLoadError(null);
    } catch (err) {
      setLoadError(traduzErroTroca(err));
    } finally {
      setLoadedForId(id);
    }
  }, [id, profile]);

  useEffect(() => {
    if (!session || !profile || !id) return;
    let mounted = true;
    fetchExchangeCandidates(id, profile.id)
      .then((fresh) => {
        if (!mounted) return;
        setData(fresh);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (mounted) setLoadError(traduzErroTroca(err));
      })
      .finally(() => {
        if (mounted) setLoadedForId(id);
      });
    return () => {
      mounted = false;
    };
  }, [session, profile, id]);

  const myBooking = data?.myBooking ?? null;

  const blocked: { title: string; description: string } | null = (() => {
    if (!data || !profile) return null;
    if (!myBooking) {
      return {
        title: "Reserva não encontrada",
        description:
          "Esta reserva não foi encontrada — ela pode já ter sido alterada. Volte à agenda e confira.",
      };
    }
    if (myBooking.professional_id !== profile.id) {
      return {
        title: "Reserva de outra profissional",
        description:
          profile.role === "admin"
            ? "Pedido de troca só a dona da reserva faz — nem a administração pede por outra pessoa. Como administração, você pode editar a reserva diretamente na Agenda."
            : "Pedido de troca só a dona da reserva faz. Abra uma reserva sua futura na Agenda para pedir a troca dela.",
      };
    }
    if (myBooking.status !== "confirmada") {
      return {
        title: "Reserva já cancelada",
        description:
          "Esta reserva foi cancelada e o horário está livre. Para trocar de sala, abra uma reserva confirmada e futura.",
      };
    }
    if (new Date(myBooking.starts_at).getTime() <= nowMs) {
      return {
        title: "Reserva já começou ou passou",
        description:
          "Só dá para pedir troca de reservas futuras. Abra uma reserva sua que ainda vai acontecer.",
      };
    }
    return null;
  })();

  const candidates = useMemo<CandidateView[]>(() => {
    if (!data || !myBooking) return [];
    const pendingWith = new Set<string>();
    for (const pair of data.pendingPairs) {
      if (pair.requester_booking_id === myBooking.id) {
        pendingWith.add(pair.target_booking_id);
      }
      if (pair.target_booking_id === myBooking.id) {
        pendingWith.add(pair.requester_booking_id);
      }
    }
    return data.candidates.map((booking) => {
      const blockers: string[] = [];
      if (pendingWith.has(booking.id)) {
        blockers.push(
          "Já existe um pedido de troca pendente envolvendo essas duas reservas.",
        );
      }
      if (booking.room_id === myBooking.room_id) {
        blockers.push(
          "Mesma sala da sua reserva — a troca não mudaria nada.",
        );
      } else {
        const cross = crossCompatibility(myBooking, booking, data.compatSet);
        if (!cross.bTypeFitsInARoom) {
          blockers.push(
            `A modalidade dessa reserva (${booking.roomTypeName}) não cabe na sua sala (${myBooking.roomName}).`,
          );
        }
        if (!cross.aTypeFitsInBRoom) {
          blockers.push(
            `Sua modalidade (${myBooking.roomTypeName}) não cabe na sala dessa reserva (${booking.roomName}).`,
          );
        }
      }
      return { booking, blockers };
    });
  }, [data, myBooking]);

  const visibleCandidates = useMemo(() => {
    const query = normalize(search.trim());
    if (!query) return candidates;
    return candidates.filter(({ booking }) => {
      const day = dayKeyOf(new Date(booking.starts_at));
      const haystack = normalize(
        [
          booking.professionalName,
          booking.roomName,
          booking.roomTypeName,
          formatDayLong(day),
          formatDayFull(day),
          formatTimeRange(booking.starts_at, booking.ends_at),
        ].join(" "),
      );
      return query.split(/\s+/).every((word) => haystack.includes(word));
    });
  }, [candidates, search]);

  const selected =
    candidates.find(
      (candidate) =>
        candidate.booking.id === selectedId && candidate.blockers.length === 0,
    )?.booking ?? null;

  async function handleSend() {
    if (!profile || !myBooking || !selected || sending) return;
    // Validação local espelhando o servidor, na hora do envio.
    if (new Date(myBooking.starts_at).getTime() <= Date.now()) {
      setSendError(
        "Sua reserva já começou ou passou, então não dá mais para pedir a troca dela.",
      );
      return;
    }
    if (new Date(selected.starts_at).getTime() <= Date.now()) {
      setSendError(
        "A reserva escolhida já começou ou passou. Escolha outra reserva futura.",
      );
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      await createExchangeRequest({
        requesterBooking: myBooking,
        targetBooking: selected,
        requesterId: profile.id,
        message,
      });
      toast("Pedido de troca enviado", {
        status: "success",
        description: `${selected.professionalName} recebeu um aviso no app. As salas só mudam se ela aceitar.`,
      });
      router.replace("/(tabs)/trocas");
    } catch (err) {
      // Mantém seleção e mensagem: o erro aparece aqui, sem perder nada.
      setSendError(traduzErroTroca(err));
    } finally {
      setSending(false);
    }
  }

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (!loading && !session) return <Redirect href="/(auth)/login" />;

  return (
    <Screen
      title="Pedir troca"
      subtitle="Troque de sala com outra profissional, com aprovação dela."
      onBack={() => router.back()}
    >
      {session && !profile && profileError ? (
        <View className="gap-4">
          <EmptyState
            icon="warning"
            title="Perfil não carregado"
            description="Não foi possível carregar o seu perfil, então não dá para pedir a troca agora. Saia e entre de novo; se continuar, fale com a administração."
          />
          <Button size="lg" className="w-full" onPress={() => router.back()}>
            Voltar
          </Button>
        </View>
      ) : loading || (session && !profile) || (profile && loadingData) ? (
        <View className="items-center gap-3 rounded-3xl bg-surface px-6 py-10">
          <Loader
            variant="spinner"
            size={36}
            color={colors.primary}
            label="Carregando reservas para troca"
          />
          <Text className="text-sm text-muted">
            Buscando reservas futuras para trocar…
          </Text>
        </View>
      ) : loadError && !data ? (
        <View className="gap-3 rounded-3xl bg-surface p-5">
          <View className="flex-row items-start gap-2.5">
            <MaterialSymbol name="warning" size={20} color={colors.destructive} />
            <Text className="flex-1 text-sm leading-5 text-foreground">
              {loadError}
            </Text>
          </View>
          <Button
            size="lg"
            className="w-full"
            onPress={() => {
              setLoadedForId(null);
              void load();
            }}
          >
            Tentar de novo
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="w-full"
            onPress={() => router.back()}
          >
            Voltar
          </Button>
        </View>
      ) : blocked || !myBooking ? (
        <View className="gap-4">
          <EmptyState
            icon="event_busy"
            title={blocked?.title ?? "Reserva não encontrada"}
            description={
              blocked?.description ??
              "Volte à agenda e abra uma reserva sua futura para pedir a troca."
            }
          />
          <Button size="lg" className="w-full" onPress={() => router.back()}>
            Voltar
          </Button>
        </View>
      ) : (
        <>
          <ExchangeSection title="Sua reserva">
            <View className="flex-row">
              <BookingSummary label="Você quer sair desta sala" booking={myBooking} />
            </View>
          </ExchangeSection>

          <ExchangeSection
            title="Trocar com qual reserva?"
            description="Reservas futuras de outras profissionais. Só as salas invertem — dias, horários e modalidades ficam como estão."
          >
            <Input
              label="Buscar"
              value={search}
              onChangeText={setSearch}
              placeholder="Profissional, sala, modalidade ou data"
              autoCapitalize="none"
              leftIcon={({ size, color }) => (
                <MaterialSymbol name="search" size={size} color={color} />
              )}
            />

            {candidates.length === 0 ? (
              <EmptyState
                icon="swap_horiz"
                title="Ninguém tem reserva futura para trocar"
                description="Quando outra profissional tiver uma reserva futura confirmada, ela aparece aqui para você pedir a troca de sala."
              />
            ) : visibleCandidates.length === 0 ? (
              <View className="rounded-3xl bg-surface px-5 py-5">
                <Text className="text-sm leading-5 text-muted">
                  Nenhuma reserva futura combina com essa busca. Tente outro
                  nome, sala, modalidade ou data.
                </Text>
              </View>
            ) : (
              visibleCandidates.map(({ booking, blockers }) => {
                const disabled = blockers.length > 0;
                const isSelected = selectedId === booking.id && !disabled;
                return (
                  <Pressable
                    key={booking.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected, disabled }}
                    accessibilityLabel={`Reserva de ${booking.professionalName}, ${booking.roomName}, ${booking.roomTypeName}, ${formatDayLong(dayKeyOf(new Date(booking.starts_at)))}, ${formatTimeRange(booking.starts_at, booking.ends_at)}${disabled ? `. Não dá para trocar: ${blockers.join(" ")}` : ""}`}
                    disabled={disabled}
                    onPress={() => {
                      setSelectedId(booking.id);
                      setSendError(null);
                    }}
                    className={`gap-2 rounded-3xl p-4 ${
                      isSelected
                        ? "border-2 border-primary bg-primary-soft"
                        : "border-2 border-transparent bg-surface"
                    } ${disabled ? "opacity-60" : "active:opacity-70"}`}
                  >
                    <View className="flex-row items-start gap-3">
                      <MaterialSymbol
                        name={isSelected ? "check_circle" : "swap_horiz"}
                        size={22}
                        color={isSelected ? colors.primary : colors.muted}
                        filled={isSelected}
                      />
                      <View className="flex-1">
                        <Text className="text-sm font-semibold text-foreground">
                          {booking.professionalName}
                        </Text>
                        <Text className="mt-0.5 text-sm leading-5 text-muted">
                          {booking.roomName} · {booking.roomTypeName}
                        </Text>
                        <Text className="text-sm leading-5 text-muted">
                          {formatDayLong(dayKeyOf(new Date(booking.starts_at)))},{" "}
                          {formatTimeRange(booking.starts_at, booking.ends_at)}
                        </Text>
                      </View>
                    </View>
                    {blockers.map((blocker) => (
                      <View key={blocker} className="flex-row items-start gap-2">
                        <MaterialSymbol
                          name="info"
                          size={16}
                          color={colors.accentStrong}
                        />
                        <Text className="flex-1 text-xs leading-4 text-foreground">
                          {blocker}
                        </Text>
                      </View>
                    ))}
                  </Pressable>
                );
              })
            )}
          </ExchangeSection>

          {selected ? (
            <ExchangeSection title="Resumo do pedido">
              <View className="gap-3 rounded-3xl bg-surface p-4">
                <View className="flex-row items-stretch gap-2">
                  <BookingSummary label="Sua reserva" booking={myBooking} />
                  <View className="items-center justify-center">
                    <MaterialSymbol
                      name="swap_horiz"
                      size={20}
                      color={colors.primary}
                    />
                  </View>
                  <BookingSummary
                    label={`Reserva de ${selected.professionalName}`}
                    booking={selected}
                  />
                </View>
                <Text className="text-sm leading-5 text-foreground">
                  Sua reserva na {myBooking.roomName} ↔ reserva de{" "}
                  {selected.professionalName} na {selected.roomName}. Nada
                  muda agora: a troca só acontece se{" "}
                  {selected.professionalName} aceitar, e aí só as salas
                  invertem — horários e modalidades continuam os mesmos.
                </Text>
                <Input
                  label="Mensagem (opcional)"
                  value={message}
                  onChangeText={setMessage}
                  placeholder="Ex.: preciso da sala maior nesse dia, pode ser?"
                  multiline
                />
                {sendError ? (
                  <View
                    accessibilityRole="alert"
                    className="flex-row items-start gap-2.5 rounded-2xl bg-surface-muted p-4"
                  >
                    <MaterialSymbol
                      name="warning"
                      size={20}
                      color={colors.destructive}
                    />
                    <Text className="flex-1 text-sm leading-5 text-foreground">
                      {sendError}
                    </Text>
                  </View>
                ) : null}
                <Button
                  size="lg"
                  className="w-full"
                  disabled={sending}
                  onPress={() => void handleSend()}
                >
                  {sending ? "Enviando pedido…" : "Enviar pedido de troca"}
                </Button>
              </View>
            </ExchangeSection>
          ) : candidates.length > 0 ? (
            <Text className="text-sm leading-5 text-muted">
              Escolha uma reserva acima para ver o resumo e enviar o pedido.
            </Text>
          ) : null}
        </>
      )}
    </Screen>
  );
}
