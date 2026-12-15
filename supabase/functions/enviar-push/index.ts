// Edge Function `enviar-push` — remetente das notificações push (1.3.0).
//
// Chamada por Database Webhooks do Supabase:
//   * INSERT em public.notifications  -> troca pedida/aceita/recusada,
//     reserva criada para outra, lembrete de sessão, cancelamentos;
//   * INSERT em public.chat_messages  -> mensagem nova no chat, com
//     categoria de resposta rápida (campo de texto na notificação).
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
}

const DEFAULT_PREFS: Preferences = {
  enabled: true,
  exchanges: true,
  bookings: true,
  chat: true,
  reminders: true,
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
  return null;
}

type Admin = ReturnType<typeof createClient>;

async function prefsFor(admin: Admin, userId: string): Promise<Preferences> {
  const { data } = await admin
    .from("notification_preferences")
    .select("enabled, exchanges, bookings, chat, reminders")
    .eq("user_id", userId)
    .maybeSingle();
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

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const secret = Deno.env.get("PUSH_WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-push-secret") !== secret) {
    return json({ error: "Não autorizado." }, 401);
  }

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
    record?: Record<string, unknown>;
  };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Dados inválidos." }, 400);
  }

  const record = payload.record ?? {};

  // Aviso dentro do app nasceu -> push para a destinatária.
  if (payload.table === "notifications" && payload.type === "INSERT") {
    const type = String(record.type ?? "");
    const category = categoryForNotificationType(type);
    if (!category) return json({ sent: 0, skipped: type });

    const sent = await sendToUsers(
      admin,
      [String(record.user_id)],
      category.pref,
      () => ({
        title: String(record.title ?? "Superar"),
        body: String(record.body ?? ""),
        sound: "default",
        channelId: "default",
        data: { route: category.route, type },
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
      categoryId: "chat-reply",
      data: { route: "/chat", conversationId },
    }));
    return json({ sent });
  }

  return json({ sent: 0, skipped: payload.table ?? null });
});
