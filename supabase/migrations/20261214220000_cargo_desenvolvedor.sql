-- ============================================================================
-- Entre Salas — cargo de desenvolvedor (0.22.0)
-- ----------------------------------------------------------------------------
-- Novo papel 'desenvolvedor' em profiles.role, com as MESMAS permissões de
-- administração: is_admin() passa a aceitar admin OU desenvolvedor ativo, e
-- nenhuma policy muda. A conta do Henrique
-- (henriqueferreiraaf56@gmail.com) nasce/é promovida a desenvolvedor; a
-- Bianca continua admin. Idempotente: pode rodar de novo sem efeito colateral.
-- Rode no SQL Editor do Supabase. NÃO rode a migration de fundação de novo.
-- ============================================================================

-- 1. profiles.role aceita 'desenvolvedor'.
-- A constraint da fundação é inline e sem nome explícito; derruba qualquer
-- check sobre a coluna role (inclusive uma profiles_role_check de uma
-- rodada anterior desta migration) e recria nomeada.
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'profiles'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('desenvolvedor', 'admin', 'profissional'));

-- 2. Desenvolvedor ativo tem permissão de administração (todas as policies
-- de escrita chamam is_admin()).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'desenvolvedor')
      and p.status = 'ativo'
  );
$$;

comment on function public.is_admin() is
  'True se o usuário logado é admin ou desenvolvedor ativo. Usada nas policies de RLS.';

-- 3. Conta nova do Henrique já nasce desenvolvedor; Bianca continua admin.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, email, role, status)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(new.email, '@', 1)
    ),
    new.email,
    case
      when lower(new.email) = 'henriqueferreiraaf56@gmail.com' then 'desenvolvedor'
      when lower(new.email) = 'biancavianarodrigues10@gmail.com' then 'admin'
      else 'profissional'
    end,
    'ativo'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. Aplica o cargo à conta do Henrique.
-- Se o perfil ainda não existir mas a conta do Auth existir, cria o perfil;
-- se nem a conta existir, avisa sem falhar (crie a conta e rode de novo).
update public.profiles
set role = 'desenvolvedor', status = 'ativo'
where lower(email) = 'henriqueferreiraaf56@gmail.com';

insert into public.profiles (id, display_name, email, role, status)
select
  u.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    split_part(u.email, '@', 1)
  ),
  u.email,
  'desenvolvedor',
  'ativo'
from auth.users u
where lower(u.email) = 'henriqueferreiraaf56@gmail.com'
  and not exists (
    select 1 from public.profiles p where lower(p.email) = lower(u.email)
  )
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from public.profiles
    where lower(email) = 'henriqueferreiraaf56@gmail.com'
      and role = 'desenvolvedor'
  ) then
    raise notice 'Perfil de henriqueferreiraaf56@gmail.com não encontrado: crie a conta no Auth e rode esta migration de novo.';
  end if;
end $$;

-- Conferência: deve mostrar o perfil do Henrique como desenvolvedor/ativo.
select display_name, email, role, status
from public.profiles
where lower(email) = 'henriqueferreiraaf56@gmail.com';
