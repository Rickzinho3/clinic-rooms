import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";

import { useAuth } from "../lib/auth";
import {
  registerBackgroundNotificationTask,
  sendChatReplyFromNotification,
} from "../lib/push-reply-task";
import {
  CHAT_REPLY_ACTION,
  registerPushToken,
  setupPushNotifications,
} from "../lib/push-notifications";

/**
 * Liga o push à sessão: registra o token ao entrar e trata o toque
 * na notificação e a resposta rápida do chat.
 *
 * Responder pela notificação envia a mensagem de verdade, com a
 * sessão persistida (a RLS do chat continua valendo), mesmo fora
 * da conversa ou com o app fechado: quem trata é a tarefa headless
 * de src/lib/push-reply-task.ts. Este componente registra a tarefa,
 * cobre o app aberto e a resposta que abriu o app do zero.
 */
export function PushNotifications() {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    void setupPushNotifications().catch(() => undefined);
    void registerBackgroundNotificationTask();
    // Resposta/toque que abriu o app encerrado não passa pelo
    // ouvinte: lê a última resposta uma vez ao montar.
    void Notifications.getLastNotificationResponseAsync()
      .then(async (response) => {
        if (!response) return;
        if (response.actionIdentifier === CHAT_REPLY_ACTION) {
          await sendChatReplyFromNotification(response);
        } else {
          // Toque que abriu o app do zero (ex.: notificação de nova
          // versão): abre a rota guardada, igual ao toque com o app
          // já aberto.
          const route = (
            response.notification.request.content.data ?? {}
          ).route;
          if (typeof route === "string" && route) {
            router.push(route as never);
          }
        }
        await Notifications.clearLastNotificationResponseAsync().catch(
          () => undefined,
        );
      })
      .catch(() => undefined);
  }, [router]);

  useEffect(() => {
    if (userId) void registerPushToken(userId);
  }, [userId]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = (response.notification.request.content.data ?? {}) as {
          route?: string;
          conversationId?: string;
        };

        if (response.actionIdentifier === CHAT_REPLY_ACTION) {
          void sendChatReplyFromNotification(response);
          return;
        }

        if (data.route) {
          router.push(data.route as never);
        }
      },
    );
    return () => subscription.remove();
  }, [router]);

  return null;
}
