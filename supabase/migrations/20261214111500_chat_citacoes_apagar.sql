-- ============================================================================
-- Entre Salas — Chat: citações e apagar mensagem (0.13.0)
-- ----------------------------------------------------------------------------
-- Rodar DEPOIS de 20261214101500_chat.sql e 20261214113000_chat_correcoes.sql
-- (se já rodou o SQL único chat+perfil, é só rodar este). Idempotente.
-- NÃO rode a migration antiga do chat (20261214101500) sozinha depois
-- desta: ela reabriria as falhas fechadas na auditoria 0.12.1.
--
-- O que entra:
-- 1. Citação: chat_messages.reply_to_id aponta para a mensagem citada.
--    A RLS só aceita citar mensagem da MESMA conversa (função security
--    definer, para a policy não recursar na própria tabela).
-- 2. Apagar: soft delete pela RPC delete_chat_message — só a autora
--    apaga a própria mensagem; o corpo é limpo no banco (body = null,
--    payload = {}) e fica deleted_at, para o chat mostrar "Mensagem
--    apagada" para todas, em tempo real (UPDATE no Realtime).
-- 3. As travas da 0.12.1 continuam: insert só nas colunas do app
--    (agora incluindo reply_to_id), participants só last_read_at,
--    nenhum update/delete direto em chat_messages pelo app.
-- ============================================================================

-- 1. Colunas novas -----------------------------------------------------------
alter table public.chat_messages
  add column if not exists reply_to_id uuid
    references public.chat_messages (id) on delete set null;
alter table public.chat_messages
  add column if not exists deleted_at timestamptz;

create index if not exists chat_messages_reply_to_idx
  on public.chat_messages (reply_to_id)
  where reply_to_id is not null;

-- O corpo pode ser null depois de apagada: troca as checks antigas que
-- exigiam body em kind='texto' por versões que aceitam o soft delete
-- (e exigem body limpo quando deleted_at está preenchido).
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname, pg_get_constraintdef(oid) as definition
    from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%body is not null%'
        or pg_get_constraintdef(oid) ilike '%char_length(btrim(body))%'
      )
  loop
    execute format(
      'alter table public.chat_messages drop constraint %I',
      v_constraint.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_body_length_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_body_length_check
      check (body is null or char_length(btrim(body)) between 1 and 2000);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_texto_body_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_texto_body_check
      check (kind <> 'texto' or body is not null or deleted_at is not null);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_deleted_body_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_deleted_body_check
      check (deleted_at is null or body is null);
  end if;
end $$;

-- 2. Citação válida: a citada existe e é da mesma conversa -------------------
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

-- Insert continua restrito às colunas do app; reply_to_id entra na lista
-- e a policy valida a citação. kind='troca' segue barrado por aqui.
revoke insert on public.chat_messages from authenticated;
grant insert (conversation_id, sender_id, kind, body, reply_to_id)
  on public.chat_messages to authenticated;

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

-- 3. Apagar a própria mensagem (soft delete) ---------------------------------
-- Sem update/delete direto na tabela: só esta RPC, só a autora, só uma
-- vez. O corpo some do banco; quem lê depois (ou cita) vê "apagada".
revoke update, delete on public.chat_messages from authenticated;
drop policy if exists chat_messages_delete_own on public.chat_messages;
drop policy if exists chat_messages_update_own on public.chat_messages;

create or replace function public.delete_chat_message(p_message_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted_at timestamptz;
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.'
      using errcode = '42501';
  end if;
  update public.chat_messages
  set body = null,
      payload = '{}'::jsonb,
      deleted_at = now()
  where id = p_message_id
    and sender_id = auth.uid()
    and kind = 'texto'
    and deleted_at is null
  returning deleted_at into v_deleted_at;
  if v_deleted_at is null then
    raise exception 'Mensagem não encontrada, já apagada ou de outra pessoa.'
      using errcode = '42501';
  end if;
  return v_deleted_at;
end;
$$;

revoke execute on function public.delete_chat_message(uuid)
  from public, anon;
grant execute on function public.delete_chat_message(uuid) to authenticated;

-- Realtime: INSERT e UPDATE de chat_messages (a exclusão chega como
-- UPDATE com body null). A tabela já está na publicação desde a 0.11.0;
-- garante de novo por segurança, sem duplicar.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
