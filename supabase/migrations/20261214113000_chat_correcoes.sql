-- ============================================================================
-- Entre Salas — Correções do chat (0.12.1, auditoria)
-- ----------------------------------------------------------------------------
-- Rodar DEPOIS de 20261214101500_chat.sql (e da do perfil/foto, em qualquer
-- ordem entre elas). Idempotente.
--
-- Falhas fechadas aqui:
-- 1. chat_participants: a policy de update da própria linha permitia trocar
--    conversation_id — ou seja, entrar numa conversa direta alheia e ler as
--    mensagens. Agora o update é só na coluna last_read_at.
-- 2. chat_messages: o insert permitia preencher created_at (falsificar
--    horário/ordenação), payload (conteúdo arbitrário) e id. Agora o insert
--    é só nas colunas que o app usa.
-- 3. Delete de mensagem não tinha tela nem realtime: policy e grant fora
--    (menor privilégio; volta junto com a funcionalidade, se um dia houver).
-- 4. chat_conversations sai da publicação do Realtime: o app só assina
--    mensagens.
-- ============================================================================

-- 1. Participante só atualiza o próprio last_read_at, e só estando ativa.
drop policy if exists chat_participants_update_own on public.chat_participants;
create policy chat_participants_update_own on public.chat_participants
  for update to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid() and public.is_active_user());

revoke update on public.chat_participants from authenticated;
grant update (last_read_at) on public.chat_participants to authenticated;

-- 2. Mensagem nasce só com conversa, autora, tipo e texto; o resto é do banco.
revoke insert on public.chat_messages from authenticated;
grant insert (conversation_id, sender_id, kind, body)
  on public.chat_messages to authenticated;

-- 3. Sem delete pelo app.
drop policy if exists chat_messages_delete_own on public.chat_messages;
revoke delete on public.chat_messages from authenticated;

-- 4. Realtime só de mensagens.
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_conversations'
  ) then
    alter publication supabase_realtime
      drop table public.chat_conversations;
  end if;
end $$;

-- Paginação por cursor (created_at, id) sem varrer a conversa inteira.
create index if not exists chat_messages_conversation_cursor_idx
  on public.chat_messages (conversation_id, created_at desc, id desc);
