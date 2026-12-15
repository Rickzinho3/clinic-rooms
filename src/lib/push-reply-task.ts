import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";

import { CHAT_REPLY_ACTION, CHAT_REPLY_CATEGORY } from "./push-notifications";
import { supabase } from "./supabase";

/**
 * Responder o chat pela notificação (1.3.2), igual ao WhatsApp:
 * funciona com o app fora da conversa, em segundo plano ou fechado.
 *
 * Causa do bug da 1.3.1: a categoria usa opensAppToForeground:false
 * e o único ouvinte era um componente React. Com o app fechado, o
 * Android não entrega a ação a listeners JS comuns — a resposta
 * nunca saía e o RemoteInput ficava no loader para sempre.
 *
 * Correção: tarefa headless registrada no escopo do módulo (importada
 * na raiz, antes de qualquer tela). No Android, a tarefa roda também
 * em resposta ao toque numa ação com o app em segundo plano ou
 * encerrado. O envio usa a sessão persistida (AsyncStorage), com a
 * RLS do chat valendo.
 *
 * Ao concluir, a notificação é substituída (mesmo identificador)
 * mostrando a mensagem recebida e, logo abaixo, "Você: <resposta>" —
 * é isso que encerra o loader do RemoteInput. Limite honesto: o
 * expo-notifications não expõe MessagingStyle nativo, então não é a
 * conversa empilhada do WhatsApp; é a mesma notificação atualizada
 * com as duas mensagens. Se o envio falhar, a notificação vira aviso
 * de falha com o campo de resposta de novo, pra tentar outra vez.
 */

export const BACKGROUND_NOTIFICATION_TASK = "superar-background-notification";

const REPLY_CLAIM_PREFIX = "entre-salas:push-reply:";

type ReplyPayload = {
  identifier?: string;
  title?: string | null;
  body?: string | null;
  conversationId?: string;
  text?: string;
};

function payloadFromResponse(
  response: Notifications.NotificationResponse,
): ReplyPayload {
  const content = response.notification.request.content;
  const data = (content.data ?? {}) as { conversationId?: string };
  return {
    identifier: response.notification.request.identifier,
    title: content.title,
    body: content.body,
    conversationId: data.conversationId,
    text: response.userText?.trim(),
  };
}

/**
 * Reivindica a resposta uma única vez: a tarefa headless e o ouvinte
 * em primeiro plano podem receber a mesma ação. Quem reivindicar
 * primeiro envia; em caso de falha a reivindicação é liberada.
 */
async function claimReply(key: string): Promise<boolean> {
  const existing = await AsyncStorage.getItem(key);
  if (existing) return false;
  await AsyncStorage.setItem(key, String(Date.now()));
  return true;
}

async function replaceNotification(
  payload: ReplyPayload,
  body: string,
): Promise<void> {
  if (!payload.identifier) return;
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: payload.identifier,
      content: {
        title: payload.title ?? "Superar",
        body,
        categoryIdentifier: CHAT_REPLY_CATEGORY,
        data: { route: "/chat", conversationId: payload.conversationId },
      },
      trigger: null,
    });
  } catch {
    // Se nem substituir der, dispensa: loader infinito nunca.
    await Notifications.dismissNotificationAsync(payload.identifier).catch(
      () => undefined,
    );
  }
}

export async function sendChatReplyFromNotification(
  response: Notifications.NotificationResponse,
): Promise<boolean> {
  if (response.actionIdentifier !== CHAT_REPLY_ACTION) return false;
  const payload = payloadFromResponse(response);
  const text = payload.text?.slice(0, 2000);
  if (!text || !payload.conversationId || !supabase) return false;

  const claimKey =
    REPLY_CLAIM_PREFIX +
    (payload.identifier ?? payload.conversationId) +
    ":" +
    text;
  if (!(await claimReply(claimKey))) return true;

  try {
    // Sessão persistida: com o app fechado não há componente nem
    // contexto de auth — quem responde é o armazenamento.
    let {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      const refreshed = await supabase.auth.refreshSession();
      session = refreshed.data.session;
    }
    if (!session) throw new Error("Sessão expirada. Abra o app e entre de novo.");

    const { error } = await supabase.from("chat_messages").insert({
      conversation_id: payload.conversationId,
      sender_id: session.user.id,
      kind: "texto",
      body: text,
    });
    if (error) throw error;

    const received = payload.body?.trim();
    await replaceNotification(
      payload,
      received ? `${received}\nVocê: ${text}` : `Você: ${text}`,
    );
    return true;
  } catch {
    await AsyncStorage.removeItem(claimKey).catch(() => undefined);
    await replaceNotification(
      payload,
      "Não foi possível enviar sua resposta. Toque em Responder para tentar de novo.",
    );
    return false;
  }
}

// Definição no escopo do módulo: precisa existir antes de qualquer
// tela montar, porque a tarefa acorda o JS sem interface.
TaskManager.defineTask<Notifications.NotificationTaskPayload>(
  BACKGROUND_NOTIFICATION_TASK,
  async ({ data, error }) => {
    if (error || !data) return;
    if ("actionIdentifier" in data) {
      await sendChatReplyFromNotification(
        data as Notifications.NotificationResponse,
      );
    }
  },
);

export async function registerBackgroundNotificationTask(): Promise<void> {
  try {
    await Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK);
  } catch {
    // Expo Go/sem suporte: o ouvinte em primeiro plano continua.
  }
}
