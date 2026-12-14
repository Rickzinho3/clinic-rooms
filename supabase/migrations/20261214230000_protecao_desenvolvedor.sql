-- ============================================================================
-- Entre Salas — proteção do cargo de desenvolvedor (0.22.1)
-- ----------------------------------------------------------------------------
-- Papel e status de quem é desenvolvedor só o próprio desenvolvedor altera.
-- Promover alguém a desenvolvedor, idem: só um desenvolvedor ativo.
-- Vale no banco (trigger), não só na interface: outra administração não
-- rebaixa nem desativa o desenvolvedor nem pela API.
-- Chamadas sem usuário logado (SQL Editor, service_role) passam, para
-- manutenção manual continuar possível. Idempotente.
-- Rode no SQL Editor do Supabase, depois da migration do cargo
-- (20261214220000_cargo_desenvolvedor.sql).
-- ============================================================================

create or replace function public.protect_developer_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_role text;
begin
  -- Manutenção manual (dashboard/service_role) não tem auth.uid().
  if auth.uid() is null then
    return new;
  end if;

  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid() and p.status = 'ativo';

  -- Mexer no papel/status de um desenvolvedor: só ele mesmo.
  if old.role = 'desenvolvedor'
     and auth.uid() <> old.id
     and (new.role is distinct from old.role
          or new.status is distinct from old.status) then
    raise exception 'Papel e status do desenvolvedor só ele mesmo altera.'
      using errcode = '42501';
  end if;

  -- Promover alguém a desenvolvedor: só um desenvolvedor ativo.
  if new.role = 'desenvolvedor'
     and old.role <> 'desenvolvedor'
     and coalesce(v_caller_role, '') <> 'desenvolvedor' then
    raise exception 'Só o desenvolvedor pode promover alguém a desenvolvedor.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_developer_profile on public.profiles;
create trigger protect_developer_profile
  before update on public.profiles
  for each row execute function public.protect_developer_profile();

comment on function public.protect_developer_profile() is
  'Papel/status do desenvolvedor só ele mesmo altera; promover a desenvolvedor, só um desenvolvedor ativo.';
