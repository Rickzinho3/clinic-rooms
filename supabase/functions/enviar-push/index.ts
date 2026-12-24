// Edge Function `enviar-push` — remetente das notificações push (1.3.0).
//
// Chamada por Database Webhooks do Supabase:
//   * INSERT em public.notifications  -> troca pedida/aceita/recusada,
//     reserva criada para outra, lembrete de sessão, cancelamentos;
//   * INSERT em public.chat_messages  -> mensagem nova no chat, com
//     categoria de resposta rápida (campo de texto na notificação).
//
// E pelo pg_cron (1.19.0), a cada 15 min, com
// {"type":"app_update_check"}: confere a release mais recente do
// clinic-rooms no GitHub e avisa por push, mesmo com o app
// fechado, quem ainda está numa versão anterior e não desligou a
// preferência "Atualizações do app". Essa chamada não leva o
// segredo (o cron do banco não o conhece): o abuso é limitado por
// throttle de 10 min entre checagens e dedupe por aparelho+versão
// — no máximo, alguém adianta o aviso que sairia de qualquer jeito.
// {"type":"app_update","version":"x.y.z"} com o segredo dispara
// direto, sem esperar o cron.
//
// Segurança: o webhook manda o cabeçalho `x-push-secret` com o mesmo
// valor do segredo PUSH_WEBHOOK_SECRET desta função (criado pelo
// Henrique no painel, nunca no chat/repo). Sem ele, 401 e nada sai.
// A chave secreta do Supabase só existe aqui, no servidor.
//
// Implantação: docs/notificacoes-push.md (Verify JWT DESLIGADO nesta
// função, porque quem chama é o webhook do banco, não uma usuária).

import { createClient } from "jsr:@supabase/supabase-js@2";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

interface Preferences {
  enabled: boolean;
  exchanges: boolean;
  bookings: boolean;
  chat: boolean;
  reminders: boolean;
  updates: boolean;
  renewals: boolean;
}

const DEFAULT_PREFS: Preferences = {
  enabled: true,
  exchanges: true,
  bookings: true,
  chat: true,
  reminders: true,
  updates: true,
  renewals: true,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Tipo do aviso -> chave de preferência + rota que o toque abre. */
function categoryForNotificationType(type: string): {
  pref: keyof Preferences;
  route: string;
} | null {
  if (type.startsWith("room_exchange_")) {
    return { pref: "exchanges", route: "/trocas" };
  }
  if (type === "booking_created" || type === "booking_cancelled") {
    return { pref: "bookings", route: "/avisos" };
  }
  if (type === "session_reminder") {
    return { pref: "reminders", route: "/agenda" };
  }
  if (type === "series_renewal") {
    // A rota de verdade leva o series_id (montada no handler, a
    // partir do reference) e abre o formulário de renovação já
    // preenchido; sem series_id cai em Avisos.
    return { pref: "renewals", route: "/avisos" };
  }
  return null;
}

type Admin = ReturnType<typeof createClient>;

async function prefsFor(admin: Admin, userId: string): Promise<Preferences> {
  const { data, error } = await admin
    .from("notification_preferences")
    .select("enabled, exchanges, bookings, chat, reminders, updates, renewals")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    // Migration da renovação ainda não rodou: lê sem a coluna nova
    // em vez de perder as preferências que a usuária já escolheu.
    const { data: legacy } = await admin
      .from("notification_preferences")
      .select("enabled, exchanges, bookings, chat, reminders, updates")
      .eq("user_id", userId)
      .maybeSingle();
    return { ...DEFAULT_PREFS, ...((legacy as Preferences | null) ?? {}) };
  }
  return { ...DEFAULT_PREFS, ...((data as Preferences | null) ?? {}) };
}

interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: "default";
  channelId: "default";
  categoryId?: string;
  data: Record<string, unknown>;
}

async function sendToUsers(
  admin: Admin,
  userIds: string[],
  prefKey: keyof Preferences,
  build: (userId: string) => Omit<PushMessage, "to">,
): Promise<number> {
  const messages: PushMessage[] = [];

  for (const userId of userIds) {
    const prefs = await prefsFor(admin, userId);
    if (!prefs.enabled || !prefs[prefKey]) continue;

    const { data: tokens } = await admin
      .from("push_tokens")
      .select("token")
      .eq("user_id", userId);
    for (const row of (tokens ?? []) as { token: string }[]) {
      messages.push({ to: row.token, ...build(userId) });
    }
  }

  if (messages.length === 0) return 0;

  const response = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(messages),
  });
  const result = (await response.json().catch(() => null)) as {
    data?: { status: string; details?: { error?: string } }[];
  } | null;

  // Token morto (app desinstalado): limpa para não tentar de novo.
  const tickets = result?.data ?? [];
  for (let i = 0; i < tickets.length; i++) {
    if (tickets[i]?.details?.error === "DeviceNotRegistered") {
      await admin.from("push_tokens").delete().eq("token", messages[i].to);
    }
  }

  return messages.length;
}


/** Compara semver "x.y.z": positivo se a > b, negativo se a < b. */
function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Aviso de nova versão (1.19.0): só para aparelhos ainda numa
 * versão anterior (app_version do token; sem versão registrada,
 * avisa — é aparelho antigo) e com a preferência ligada. Dedupe
 * por (versão, token) em app_update_push_deliveries: a linha é
 * reservada antes do envio e apagada se o envio falhar, pra
 * próxima checagem tentar de novo sem duplicar quem já recebeu.
 */
async function sendAppUpdate(
  admin: Admin,
  version: string,
): Promise<{ sent: number; skipped: number }> {
  const { data: tokenRows } = await admin
    .from("push_tokens")
    .select("token, user_id, app_version");
  const candidates = (
    (tokenRows ?? []) as {
      token: string;
      user_id: string;
      app_version: string | null;
    }[]
  ).filter(
    (row) =>
      !row.app_version || compareVersions(row.app_version, version) < 0,
  );

  const prefsCache = new Map<string, Preferences>();
  const eligible: typeof candidates = [];
  for (const row of candidates) {
    let prefs = prefsCache.get(row.user_id);
    if (!prefs) {
      prefs = await prefsFor(admin, row.user_id);
      prefsCache.set(row.user_id, prefs);
    }
    if (prefs.enabled && prefs.updates) eligible.push(row);
  }
  if (eligible.length === 0) return { sent: 0, skipped: candidates.length };

  // Reserva o dedupe: só quem entrou agora recebe nesta rodada.
  const { data: claimed } = await admin
    .from("app_update_push_deliveries")
    .upsert(
      eligible.map((row) => ({ version, token: row.token })),
      { onConflict: "version,token", ignoreDuplicates: true },
    )
    .select("token");
  const claimedTokens = new Set(
    ((claimed ?? []) as { token: string }[]).map((row) => row.token),
  );
  const messages: PushMessage[] = eligible
    .filter((row) => claimedTokens.has(row.token))
    .map((row) => ({
      to: row.token,
      title: "Nova versão do Superar disponível",
      body: `A versão ${version} já pode ser instalada. Toque para atualizar.`,
      sound: "default" as const,
      channelId: "default" as const,
      data: { route: "/configuracoes/atualizacoes", type: "app_update", version },
    }));
  if (messages.length === 0) return { sent: 0, skipped: eligible.length };

  const releaseClaims = async (tokens: string[]) => {
    if (tokens.length === 0) return;
    await admin
      .from("app_update_push_deliveries")
      .delete()
      .eq("version", version)
      .in("token", tokens);
  };

  let result: {
    data?: { status: string; details?: { error?: string } }[];
  } | null;
  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(messages),
    });
    if (!response.ok) throw new Error(`Expo respondeu ${response.status}`);
    result = (await response.json().catch(() => null)) as typeof result;
  } catch {
    // Nada saiu: solta as reservas pra próxima checagem tentar.
    await releaseClaims(messages.map((m) => m.to));
    return { sent: 0, skipped: eligible.length };
  }

  const tickets = result?.data ?? [];
  const failed: string[] = [];
  let sent = 0;
  for (let i = 0; i < messages.length; i++) {
    const ticket = tickets[i];
    if (ticket?.status === "ok") {
      sent += 1;
    } else if (ticket?.details?.error === "DeviceNotRegistered") {
      await admin.from("push_tokens").delete().eq("token", messages[i].to);
      failed.push(messages[i].to);
    } else {
      failed.push(messages[i].to);
    }
  }
  await releaseClaims(failed);
  return { sent, skipped: eligible.length - sent };
}

/**
 * Checagem periódica da release (pg_cron, sem segredo): throttle
 * de 10 min gravado no banco, então chamada repetida/fora de hora
 * não vira spam nem estoura o limite da API do GitHub.
 */
async function checkAppUpdate(
  admin: Admin,
): Promise<{ sent: number; version?: string; skipped?: string }> {
  const { data: check } = await admin
    .from("app_update_checks")
    .select("last_checked_at")
    .eq("id", 1)
    .maybeSingle();
  const last = (check as { last_checked_at?: string } | null)
    ?.last_checked_at;
  if (last && Date.now() - new Date(last).getTime() < 10 * 60 * 1000) {
    return { sent: 0, skipped: "throttle" };
  }
  await admin.from("app_update_checks").upsert({
    id: 1,
    last_checked_at: new Date().toISOString(),
  });

  const response = await fetch(
    "https://api.github.com/repos/Rickzinho3/clinic-rooms/releases/latest",
    {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "superar-enviar-push",
      },
    },
  );
  if (!response.ok) return { sent: 0, skipped: `github ${response.status}` };
  const release = (await response.json().catch(() => null)) as {
    tag_name?: string;
  } | null;
  const version = (release?.tag_name ?? "")
    .replace(/^app-v/, "")
    .replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    return { sent: 0, skipped: "tag sem versão" };
  }
  await admin
    .from("app_update_checks")
    .upsert({ id: 1, last_version: version });
  const { sent } = await sendAppUpdate(admin, version);
  return { sent, version };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);


  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Função mal configurada no servidor." }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let payload: {
    type?: string;
    table?: string;
    version?: string;
    record?: Record<string, unknown>;
  };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Dados inválidos." }, 400);
  }

  // Checagem do cron não leva segredo (ver cabeçalho): throttle +
  // dedupe limitam o que ela pode fazer.
  if (payload.type === "app_update_check") {
    return json(await checkAppUpdate(admin));
  }

  const secret = Deno.env.get("PUSH_WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-push-secret") !== secret) {
    return json({ error: "Não autorizado." }, 401);
  }

  // Disparo direto de uma versão (com segredo), sem esperar o cron.
  if (payload.type === "app_update") {
    const version = String(payload.version ?? "").replace(/^v/, "");
    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      return json({ error: "Versão inválida." }, 400);
    }
    return json(await sendAppUpdate(admin, version));
  }

  const record = payload.record ?? {};

  // Aviso dentro do app nasceu -> push para a destinatária.
  if (payload.table === "notifications" && payload.type === "INSERT") {
    const type = String(record.type ?? "");
    const category = categoryForNotificationType(type);
    if (!category) return json({ sent: 0, skipped: type });

    // Renovação: o toque abre o formulário pré-preenchido da série.
    const reference = (record.reference ?? {}) as Record<string, unknown>;
    const route =
      type === "series_renewal" && reference.series_id
        ? `/reserva/nova?renovar=${String(reference.series_id)}`
        : category.route;

    const sent = await sendToUsers(
      admin,
      [String(record.user_id)],
      category.pref,
      () => ({
        title: String(record.title ?? "Superar"),
        body: String(record.body ?? ""),
        sound: "default",
        channelId: "default",
        data: { route, type },
      }),
    );
    return json({ sent });
  }

  // Mensagem nova no chat -> push para as outras participantes,
  // com campo de resposta na própria notificação.
  if (payload.table === "chat_messages" && payload.type === "INSERT") {
    if (record.deleted_at) return json({ sent: 0 });

    const conversationId = String(record.conversation_id);
    const senderId = String(record.sender_id);

    const [{ data: participants }, { data: sender }, { data: conversation }] =
      await Promise.all([
        admin
          .from("chat_participants")
          .select("user_id")
          .eq("conversation_id", conversationId),
        admin
          .from("profiles")
          .select("display_name")
          .eq("id", senderId)
          .maybeSingle(),
        admin
          .from("chat_conversations")
          .select("kind")
          .eq("id", conversationId)
          .maybeSingle(),
      ]);

    const recipients = ((participants ?? []) as { user_id: string }[])
      .map((p) => p.user_id)
      .filter((id) => id !== senderId);
    if (recipients.length === 0) return json({ sent: 0 });

    const senderName =
      (sender as { display_name?: string } | null)?.display_name ?? "Equipe";
    const isTeam =
      (conversation as { kind?: string } | null)?.kind === "equipe";

    const body =
      typeof record.body === "string" && record.body.trim()
        ? record.body.trim().slice(0, 180)
        : record.file_name
          ? `Enviou um arquivo: ${String(record.file_name)}`
          : record.attachment_path
            ? "Enviou uma foto"
            : record.kind === "reserva"
              ? "Compartilhou uma reserva"
              : "Nova mensagem";

    const sent = await sendToUsers(admin, recipients, "chat", () => ({
      title: isTeam ? `Equipe · ${senderName}` : senderName,
      body,
      sound: "default",
      channelId: "default",
      categoryId: "chatReply",
      data: { route: "/chat", conversationId },
    }));
    return json({ sent });
  }

  return json({ sent: 0, skipped: payload.table ?? null });
});
