-- ============================================================================
-- Entre Salas — Chat: fotos pelo botão + (0.14.0)
-- ----------------------------------------------------------------------------
-- Rodar por ÚLTIMO, depois de todas as migrations anteriores do chat
-- (20261214101500, 20261214113000, 20261214111500 e 20261214120000;
-- se rodou o SQL único/final, é só este). Idempotente.
-- NÃO rode migrations antigas do chat depois desta: elas reabririam
-- as falhas fechadas na auditoria 0.12.1 e desfariam grants/policies.
--
-- O que entra:
-- 1. chat_messages.attachment_path/width/height: foto opcional, com
--    ou sem legenda (body). Apagar a mensagem limpa corpo E foto.
-- 2. Bucket PRIVADO chat-fotos (5 MB, só imagem). Caminho sempre
--    <conversa>/<uid>/arquivo: só participante da conversa sobe, só
--    a autora apaga o arquivo, e a LEITURA exige uma mensagem viva
--    (não apagada) apontando para o caminho, lida por participante
--    daquela conversa — foto apagada ou órfã fica inacessível.
-- 3. Travas anteriores intactas: insert só nas colunas do app
--    (agora incluindo o anexo, validado), kind='troca' barrado,
--    participants só last_read_at, sem update/delete direto.
-- ============================================================================

-- 1. Colunas do anexo ---------------------------------------------------------
alter table public.chat_messages
  add column if not exists attachment_path text;
alter table public.chat_messages
  add column if not exists attachment_width integer;
alter table public.chat_messages
  add column if not exists attachment_height integer;

-- Checks: texto precisa de corpo OU foto (ou estar apagada); apagada
-- não guarda corpo nem foto; dimensões vêm juntas e plausíveis.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and contype = 'c'
      and conname in (
        'chat_messages_texto_body_check',
        'chat_messages_deleted_body_check'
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
      and conname = 'chat_messages_texto_body_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_texto_body_check
      check (
        kind <> 'texto'
        or body is not null
        or attachment_path is not null
        or deleted_at is not null
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_deleted_body_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_deleted_body_check
      check (
        deleted_at is null
        or (body is null and attachment_path is null)
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_attachment_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_attachment_check
      check (
        (
          attachment_path is null
          and attachment_width is null
          and attachment_height is null
        )
        or (
          attachment_path is not null
          and char_length(attachment_path) between 1 and 300
          and attachment_width between 1 and 20000
          and attachment_height between 1 and 20000
        )
      );
  end if;
end $$;

-- 2. Bucket privado + policies do Storage ------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-fotos',
  'chat-fotos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Leitura: só participante da conversa da mensagem viva que aponta
-- para este caminho (security definer para não recursar na RLS).
create or replace function public.can_read_chat_attachment(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_active_user() and exists (
    select 1
    from public.chat_messages m
    join public.chat_participants cp
      on cp.conversation_id = m.conversation_id
     and cp.user_id = auth.uid()
    where m.attachment_path = p_path
      and m.deleted_at is null
  );
$$;

-- Escrita: caminho <conversa>/<uid>/arquivo, de participante ativa.
-- plpgsql com exceção tratada: caminho malformado vira false, não erro.
create or replace function public.can_upload_chat_attachment(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_parts text[] := string_to_array(p_path, '/');
begin
  if array_length(v_parts, 1) <> 3
     or v_parts[2] <> auth.uid()::text
     or v_parts[3] = ''
     or p_path like '%..%' then
    return false;
  end if;
  return public.is_active_user()
    and public.is_chat_participant(v_parts[1]::uuid);
exception
  when others then
    return false;
end;
$$;

revoke execute on function public.can_read_chat_attachment(text)
  from public, anon;
revoke execute on function public.can_upload_chat_attachment(text)
  from public, anon;
grant execute on function public.can_read_chat_attachment(text)
  to authenticated;
grant execute on function public.can_upload_chat_attachment(text)
  to authenticated;

drop policy if exists chat_fotos_select on storage.objects;
create policy chat_fotos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-fotos'
    and public.can_read_chat_attachment(name)
  );

drop policy if exists chat_fotos_insert on storage.objects;
create policy chat_fotos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-fotos'
    and public.can_upload_chat_attachment(name)
  );

drop policy if exists chat_fotos_delete_own on storage.objects;
create policy chat_fotos_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-fotos'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- 3. Insert com anexo validado + apagar limpa a foto --------------------------
revoke insert on public.chat_messages from authenticated;
grant insert (
  conversation_id, sender_id, kind, body, reply_to_id,
  attachment_path, attachment_width, attachment_height
) on public.chat_messages to authenticated;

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
    and (
      attachment_path is null
      or attachment_path like
        conversation_id::text || '/' || auth.uid()::text || '/%'
    )
  );

-- Soft delete também limpa o anexo (o app remove o arquivo em
-- seguida; mesmo se falhar, a leitura já caiu pela policy acima).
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
      attachment_path = null,
      attachment_width = null,
      attachment_height = null,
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

-- Força o PostgREST a recarregar o cache de schema (colunas novas).
notify pgrst, 'reload schema';
