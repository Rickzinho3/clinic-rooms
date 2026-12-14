-- ============================================================================
-- Entre Salas — foto de perfil (0.12.0)
-- ----------------------------------------------------------------------------
-- Adiciona profiles.avatar_path e o bucket PRIVADO `avatars` no Storage.
-- A foto só é lida por usuárias ativas da clínica, via URL assinada gerada
-- pelo app; cada pessoa só escreve/apaga dentro da própria pasta
-- (<uid>/arquivo). Nome + foto são atualizados pela RPC update_my_profile,
-- para ninguém promover a si mesma a admin mexendo direto na tabela.
-- Sem nenhum dado de paciente, como todo o banco.
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor do Supabase
-- (projeto entre-salas) e rode. Idempotente: pode rodar de novo.
-- ============================================================================

alter table public.profiles
  add column if not exists avatar_path text;

-- Bucket privado: 2 MB por foto, só imagem.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Leitura: qualquer usuária ativa da clínica (a foto aparece na agenda e
-- no chat para a equipe). Escrita: só na própria pasta.
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and public.is_active_user());

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Atualiza o próprio perfil: nome de exibição + foto.
-- p_avatar_path: null = manter a foto atual; '' = remover a foto;
-- outro valor precisa ser um caminho dentro da própria pasta.
create or replace function public.update_my_profile(
  p_display_name text,
  p_avatar_path text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = '42501';
  end if;
  if p_display_name is null
     or length(btrim(p_display_name)) < 2
     or length(btrim(p_display_name)) > 80 then
    raise exception 'Use um nome de 2 a 80 caracteres.' using errcode = '23514';
  end if;
  if p_avatar_path is not null
     and p_avatar_path <> ''
     and p_avatar_path not like auth.uid()::text || '/%' then
    raise exception 'Caminho de foto inválido.' using errcode = '42501';
  end if;

  update public.profiles
  set display_name = btrim(p_display_name),
      avatar_path = case
        when p_avatar_path is null then avatar_path
        when p_avatar_path = '' then null
        else p_avatar_path
      end
  where id = auth.uid();
end;
$$;

revoke execute on function public.update_my_profile(text, text)
  from public, anon;
grant execute on function public.update_my_profile(text, text)
  to authenticated;
