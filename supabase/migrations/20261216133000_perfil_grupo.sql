-- ============================================================================
-- Superar — perfil do grupo da equipe (1.11.0)
-- ----------------------------------------------------------------------------
-- Igual ao WhatsApp: o grupo tem nome, foto e descrição próprios, que só
-- admin/desenvolvedor altera; participantes só veem. As colunas ficam na
-- própria conversa da equipe (chat_conversations kind='equipe'); a foto
-- mora no bucket privado `avatars`, na pasta `grupo/`, lida por usuárias
-- ativas (policy avatars_select que já existe) e escrita só por admin/dev.
-- A edição passa pela RPC update_team_group_profile (is_admin() confere
-- admin OU desenvolvedor ativo). Sem nenhum dado de paciente.
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor do Supabase
-- (projeto entre-salas) e rode. Idempotente: pode rodar de novo.
-- ============================================================================

alter table public.chat_conversations
  add column if not exists name text,
  add column if not exists description text,
  add column if not exists avatar_path text;

-- Limites honestos: nome curto, descrição de grupo (WhatsApp usa 512).
alter table public.chat_conversations
  drop constraint if exists chat_conversations_name_len;
alter table public.chat_conversations
  add constraint chat_conversations_name_len
  check (name is null or length(btrim(name)) between 2 and 80);

alter table public.chat_conversations
  drop constraint if exists chat_conversations_description_len;
alter table public.chat_conversations
  add constraint chat_conversations_description_len
  check (description is null or length(description) <= 512);

-- Foto do grupo: pasta `grupo/` no bucket avatars, escrita só admin/dev.
drop policy if exists avatars_insert_grupo on storage.objects;
create policy avatars_insert_grupo on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = 'grupo'
    and public.is_admin()
  );

drop policy if exists avatars_update_grupo on storage.objects;
create policy avatars_update_grupo on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = 'grupo'
    and public.is_admin()
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = 'grupo'
    and public.is_admin()
  );

drop policy if exists avatars_delete_grupo on storage.objects;
create policy avatars_delete_grupo on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = 'grupo'
    and public.is_admin()
  );

-- Edita nome/descrição/foto do grupo. Só admin/desenvolvedor.
-- p_avatar_path: null = manter a foto atual; '' = remover a foto;
-- outro valor precisa estar na pasta grupo/.
create or replace function public.update_team_group_profile(
  p_name text,
  p_description text default null,
  p_avatar_path text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Só a administração pode editar o grupo.'
      using errcode = '42501';
  end if;
  if p_name is null
     or length(btrim(p_name)) < 2
     or length(btrim(p_name)) > 80 then
    raise exception 'Use um nome de 2 a 80 caracteres.' using errcode = '23514';
  end if;
  if p_description is not null and length(p_description) > 512 then
    raise exception 'A descrição pode ter no máximo 512 caracteres.'
      using errcode = '23514';
  end if;
  if p_avatar_path is not null
     and p_avatar_path <> ''
     and p_avatar_path not like 'grupo/%' then
    raise exception 'Caminho de foto inválido.' using errcode = '42501';
  end if;

  update public.chat_conversations
  set name = btrim(p_name),
      description = nullif(btrim(coalesce(p_description, '')), ''),
      avatar_path = case
        when p_avatar_path is null then avatar_path
        when p_avatar_path = '' then null
        else p_avatar_path
      end
  where kind = 'equipe';

  if not found then
    raise exception 'A conversa da equipe ainda não existe.'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.update_team_group_profile(text, text, text)
  from public, anon;
grant execute on function public.update_team_group_profile(text, text, text)
  to authenticated;

-- PostgREST enxergar as colunas/função novas sem esperar o cache.
notify pgrst, 'reload schema';
