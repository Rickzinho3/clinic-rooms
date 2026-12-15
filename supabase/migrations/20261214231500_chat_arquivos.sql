-- ============================================================================
-- Entre Salas — Chat: arquivos pelo botão + (0.29.0)
-- ----------------------------------------------------------------------------
-- Rodar DEPOIS das migrations anteriores do chat (em especial a
-- 20261214123000_chat_fotos). Idempotente.
-- NÃO rode migrations antigas do chat depois desta.
--
-- Arquivo reusa kind='texto' + attachment_path, com metadados em
-- file_name/file_mime_type/file_size e o binário no bucket PRIVADO
-- chat-arquivos (10 MB). Caminho sempre <conversa>/<uid>/arquivo;
-- leitura só de participante da conversa da mensagem viva, igual
-- às fotos. Apagar a mensagem limpa corpo, foto e arquivo.
-- Nenhum dado de paciente.
-- ============================================================================

alter table public.chat_messages
  add column if not exists file_name text;
alter table public.chat_messages
  add column if not exists file_mime_type text;
alter table public.chat_messages
  add column if not exists file_size bigint;

-- Anexo é foto (dimensões, sem metadados de arquivo) OU arquivo
-- (metadados, sem dimensões) OU nada. Apagada não guarda nenhum.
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
        'chat_messages_deleted_body_check',
        'chat_messages_attachment_check'
      )
  loop
    execute format(
      'alter table public.chat_messages drop constraint %I',
      v_constraint.conname);
  end loop;
end $$;

alter table public.chat_messages
  add constraint chat_messages_deleted_body_check
  check (
    deleted_at is null
    or (
      body is null
      and attachment_path is null
      and file_name is null
      and file_mime_type is null
      and file_size is null
    )
  );

alter table public.chat_messages
  add constraint chat_messages_attachment_check
  check (
    (
      attachment_path is null
      and attachment_width is null
      and attachment_height is null
      and file_name is null
      and file_mime_type is null
      and file_size is null
    )
    or (
      attachment_path is not null
      and char_length(attachment_path) between 1 and 300
      and attachment_width between 1 and 20000
      and attachment_height between 1 and 20000
      and file_name is null
      and file_mime_type is null
      and file_size is null
    )
    or (
      attachment_path is not null
      and char_length(attachment_path) between 1 and 300
      and attachment_width is null
      and attachment_height is null
      and file_name is not null
      and char_length(file_name) between 1 and 255
      and file_mime_type is not null
      and char_length(file_mime_type) between 1 and 150
      and file_size between 1 and 10485760
    )
  );

-- Bucket privado: 10 MB, sem executáveis/scripts conhecidos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-arquivos',
  'chat-arquivos',
  false,
  10485760,
  null
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = null;

-- Mesmas funções das fotos: leitura exige mensagem viva de
-- participante; escrita exige caminho <conversa>/<uid>/arquivo.
drop policy if exists chat_arquivos_select on storage.objects;
create policy chat_arquivos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'chat-arquivos'
    and public.can_read_chat_attachment(name)
  );

drop policy if exists chat_arquivos_insert on storage.objects;
create policy chat_arquivos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'chat-arquivos'
    and public.can_upload_chat_attachment(name)
  );

drop policy if exists chat_arquivos_delete_own on storage.objects;
create policy chat_arquivos_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-arquivos'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- Insert incluindo metadados do arquivo (policy de insert da
-- 0.14.0 continua valendo: kind='texto', participante, caminho
-- na própria pasta).
revoke insert on public.chat_messages from authenticated;
grant insert (
  conversation_id, sender_id, kind, body, reply_to_id,
  attachment_path, attachment_width, attachment_height,
  file_name, file_mime_type, file_size
) on public.chat_messages to authenticated;

-- Soft delete também limpa os metadados do arquivo.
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
      file_name = null,
      file_mime_type = null,
      file_size = null,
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

notify pgrst, 'reload schema';
