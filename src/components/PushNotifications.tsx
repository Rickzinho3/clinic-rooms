import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";

import { useAuth } from "../lib/auth";
import {
  CHAT_REPLY_ACTION,
  registerPushToken,
  setupPushNotifications,
} from "../lib/push-notifications";
import { supabase } from "../lib/supabase";
import { toast } from "./toast";

/**
 * Liga o push à sessão: registra o token ao entrar e trata o toque
 * na notificação e a resposta rápida do chat.
 *
 * Responder pela notificação envia a mensagem de verdade, com a
 * sessão da usuária (a RLS do chat continua valendo). Limite honesto
 * do Android/Expo: a ação acorda o app em segundo plano; se o
 * sistema matar o processo ou a sessão tiver expirado, a resposta
 * pode não sair — nesse caso avisamos ao abrir o app.
 */
export function PushNotifications() {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    void setupPushNotifications().catch(() => undefined);
  }, []);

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
          const text = response.userText?.trim();
          if (text && data.conversationId && userId && supabase) {
            void supabase
              .from("chat_messages")
              .insert({
                conversation_id: data.conversationId,
                sender_id: userId,
                kind: "texto",
                body: text.slice(0, 2000),
              })
              .then(({ error }) => {
                if (error) {
                  toast("Não foi possível enviar a resposta", {
                    status: "error",
                    description: error.message,
                  });
                }
              });
          }
          return;
        }

        if (data.route) {
          router.push(data.route as never);
        }
      },
    );
    return () => subscription.remove();
  }, [router, userId]);

  return null;
}
