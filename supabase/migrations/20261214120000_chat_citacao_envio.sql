-- ============================================================================
-- Entre Salas — Chat: envio com citação (0.13.1)
-- ----------------------------------------------------------------------------
-- Rodar por ÚLTIMO, depois de todas as migrations do chat anteriores
-- (20261214101500, 20261214113000 e 20261214111500). Idempotente.
--
-- Por que existe: enviar mensagem COM citação falhava mesmo com a
-- migration das citações rodada. Duas causas possíveis no banco, e
-- este arquivo fecha as duas:
-- 1. A migration de correções (20261214113000) revoga o insert e
--    concede só (conversation_id, sender_id, kind, body) — se ela for
--    a última palavra (ordem de execução), reply_to_id fica sem grant
--    e o insert citando é recusado por permissão.
-- 2. O cache de schema do PostgREST pode não ter recarregado depois
--    da coluna nova; o NOTIFY no fim força o recarregamento.
-- Aqui o estado final é reafirmado inteiro: coluna, função de
-- validação, grant com reply_to_id e policy — sem reabrir nenhuma
-- falha fechada na auditoria 0.12.1 (kind='troca' segue barrado,
-- insert só nas colunas do app, participants só last_read_at).
-- NÃO rode migrations antigas do chat depois desta.
-- ============================================================================

-- Coluna da citação (caso a 20261214111500 não tenha entrado).
alter table public.chat_messages
  add column if not exists reply_to_id uuid
    references public.chat_messages (id) on delete set null;
alter table public.chat_messages
  add column if not exists deleted_at timestamptz;

create index if not exists chat_messages_reply_to_idx
  on public.chat_messages (reply_to_id)
  where reply_to_id is not null;

-- Citação válida: a citada existe e é da mesma conversa.
create or replace function public.is_chat_message_in_conversation(
  p_message_id uuid,
  p_conversation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_messages m
    where m.id = p_message_id
      and m.conversation_id = p_conversation_id
  );
$$;

revoke execute on function
  public.is_chat_message_in_conversation(uuid, uuid) from public, anon;
grant execute on function
  public.is_chat_message_in_conversation(uuid, uuid) to authenticated;

-- Grant final do insert, incluindo reply_to_id (a última palavra).
revoke insert on public.chat_messages from authenticated;
grant insert (conversation_id, sender_id, kind, body, reply_to_id)
  on public.chat_messages to authenticated;

-- Policy final do insert, validando a citação na mesma conversa.
drop policy if exists chat_messages_insert on public.chat_messages;
create policy chat_messages_insert on public.chat_messages
  for insert to authenticated
  with check (
    public.is_active_user()
    and sender_id = auth.uid()
    and kind = 'texto'
    and exchange_id is null
    and public.is_chat_participant(conversation_id)
    and (
      reply_to_id is null
      or public.is_chat_message_in_conversation(reply_to_id, conversation_id)
    )
  );

-- Força o PostgREST a recarregar o cache de schema (coluna nova,
-- grants e policy entram sem esperar o próximo DDL).
notify pgrst, 'reload schema';
