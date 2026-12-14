-- ============================================================================
-- Entre Salas — Fase 2: fundação do backend (Supabase / PostgreSQL)
-- ----------------------------------------------------------------------------
-- Agendamento compartilhado de salas de clínica: 1 admin + ~6 profissionais,
-- ~4 salas, modalidades convencional / lúdico infantil / casal / grupo,
-- sessão padrão de 50 min, horário livre, recorrência semanal/quinzenal e
-- trocas de sala com aprovação.
--
-- REGRA DE OURO: nenhum dado de paciente existe neste banco. Não há campo
-- para nome de paciente, prontuário, diagnóstico ou observação clínica.
-- A reserva guarda apenas sala, modalidade, profissional e horário.
--
-- Fuso de referência do negócio: America/Sao_Paulo. Os horários das reservas
-- são timestamptz (instante absoluto); a conversão para o fuso local é feita
-- na exibição e na geração de séries (ver create_booking_series).
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor do Supabase e rode,
-- ou use a CLI (`supabase db push`). O script é idempotente o quanto
-- razoável: pode ser rodado de novo sem duplicar tabelas, policies ou seeds.
-- Passo a passo completo em docs/backend.md.
--
-- Admin inicial: biancavianarodrigues10@gmail.com. Quando essa conta for
-- criada (convite), o trigger em auth.users já cria o perfil como admin.
-- As salas NÃO são semeadas: a admin cria as salas manualmente.
-- ============================================================================

-- btree_gist permite usar "=" (room_id) junto com "&&" (sobreposição de
-- intervalo) na mesma exclusion constraint — é a trava anti-conflito.
create extension if not exists btree_gist;

-- ============================================================================
-- 1. Tabelas
-- ============================================================================

-- Perfis: um por usuário do Supabase Auth. Criado automaticamente pelo
-- trigger handle_new_user (seção 5); ninguém se cadastra sozinho.
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  email        text not null check (btrim(email) <> ''),
  role         text not null default 'profissional'
               check (role in ('admin', 'profissional')),
  status       text not null default 'ativo'
               check (status in ('ativo', 'inativo')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
-- E-mail único sem diferenciar maiúsculas.
create unique index if not exists profiles_email_lower_key
  on public.profiles (lower(email));

-- Modalidades de atendimento (room_types). Semeadas na seção 9.
create table if not exists public.room_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (btrim(name) <> ''),
  description text,
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Salas físicas. Criadas manualmente pela admin (sem seed).
create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (btrim(name) <> ''),
  description text,
  capacity    integer check (capacity is null or capacity > 0),
  -- Cor opcional para a agenda identificar a sala de relance (ex.: '#4C8DFF').
  color       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Compatibilidade sala x modalidade: uma reserva só é aceita se existir a
-- linha (room_id, room_type_id) aqui. Ex.: sala lúdica aceita "Lúdico
-- infantil"; sala de casal aceita "Casal" etc. Quem define é a admin.
create table if not exists public.room_type_compatibility (
  room_id      uuid not null references public.rooms (id) on delete cascade,
  room_type_id uuid not null references public.room_types (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (room_id, room_type_id)
);

-- Série recorrente (semanal/quinzenal). As ocorrências concretas viram
-- linhas em bookings ligadas por series_id. Horário guardado como hora
-- local (America/Sao_Paulo) + datas, para a série não "andar" de horário.
create table if not exists public.booking_series (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.profiles (id) on delete restrict,
  room_id         uuid not null references public.rooms (id) on delete restrict,
  room_type_id    uuid not null references public.room_types (id) on delete restrict,
  frequency       text not null check (frequency in ('semanal', 'quinzenal')),
  starts_on       date not null,
  ends_on         date not null,
  start_time      time not null,
  end_time        time not null,
  status          text not null default 'ativa'
                  check (status in ('ativa', 'cancelada')),
  created_by      uuid not null references public.profiles (id) on delete restrict,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (ends_on >= starts_on),
  check (end_time > start_time)
);

-- Reservas concretas (avulsas ou ocorrências de uma série).
-- Sem nenhum campo de paciente, de propósito.
create table if not exists public.bookings (
  id              uuid primary key default gen_random_uuid(),
  room_id         uuid not null references public.rooms (id) on delete restrict,
  room_type_id    uuid not null references public.room_types (id) on delete restrict,
  professional_id uuid not null references public.profiles (id) on delete restrict,
  series_id       uuid references public.booking_series (id) on delete set null,
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  status          text not null default 'confirmada'
                  check (status in ('confirmada', 'cancelada')),
  created_by      uuid not null references public.profiles (id) on delete restrict,
  cancelled_by    uuid references public.profiles (id) on delete set null,
  cancelled_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (starts_at < ends_at)
);

-- Bloqueios de sala (manutenção, feriado, uso externo...). Criados só pela
-- admin. Reserva confirmada não pode sobrepor bloqueio e vice-versa
-- (triggers na seção 4 — exclusion constraint não cruza tabelas).
create table if not exists public.room_blocks (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms (id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  reason     text,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at)
);

-- Pedidos de troca de sala entre duas reservas de profissionais diferentes.
-- A efetivação (trocar os room_id) é exclusiva da RPC accept_room_exchange;
-- update direto só permite ao solicitante cancelar o próprio pedido.
create table if not exists public.room_exchanges (
  id                   uuid primary key default gen_random_uuid(),
  requester_booking_id uuid not null references public.bookings (id) on delete cascade,
  target_booking_id    uuid not null references public.bookings (id) on delete cascade,
  requester_id         uuid not null references public.profiles (id) on delete restrict,
  target_id            uuid not null references public.profiles (id) on delete restrict,
  status               text not null default 'pendente'
                       check (status in ('pendente', 'aceita', 'recusada', 'cancelada')),
  message              text,
  decided_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (requester_id <> target_id),
  check (requester_booking_id <> target_booking_id)
);
-- No máximo um pedido pendente para o mesmo par de reservas.
create unique index if not exists room_exchanges_pending_pair_key
  on public.room_exchanges (requester_booking_id, target_booking_id)
  where status = 'pendente';

-- Notificações dentro do app. Só funções/triggers (security definer) inserem;
-- o usuário apenas lê, marca como lida e apaga as próprias.
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null check (btrim(type) <> ''),
  title      text not null,
  body       text,
  reference  jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

-- Trilha de auditoria. Só triggers/RPCs inserem; só a admin lê.
create table if not exists public.activity_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null,
  action     text not null,
  entity     text not null,
  entity_id  uuid,
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Índices de leitura mais comuns (agenda por sala/período, minhas reservas,
-- notificações não lidas, pedidos pendentes...).
create index if not exists bookings_room_period_idx
  on public.bookings (room_id, starts_at, ends_at);
create index if not exists bookings_professional_period_idx
  on public.bookings (professional_id, starts_at);
create index if not exists bookings_series_idx
  on public.bookings (series_id) where series_id is not null;
create index if not exists booking_series_professional_idx
  on public.booking_series (professional_id);
create index if not exists room_blocks_room_period_idx
  on public.room_blocks (room_id, starts_at, ends_at);
create index if not exists room_exchanges_target_status_idx
  on public.room_exchanges (target_id, status);
create index if not exists room_exchanges_requester_status_idx
  on public.room_exchanges (requester_id, status);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, created_at desc) where read_at is null;
create index if not exists activity_logs_entity_idx
  on public.activity_logs (entity, entity_id, created_at desc);
create index if not exists activity_logs_created_idx
  on public.activity_logs (created_at desc);

-- ============================================================================
-- 2. Anti-conflito no banco (a trava que não depende do app)
-- ----------------------------------------------------------------------------
-- Exclusion constraint: na mesma sala, duas reservas CONFIRMADAS não podem
-- se sobrepor no tempo. O intervalo é [início, fim) — encostar é permitido:
-- uma reserva terminando às 10:00 e outra começando às 10:00 coexistem.
-- Reserva cancelada sai da constraint (where) e libera o horário.
--
-- DEFERRABLE INITIALLY IMMEDIATE: no uso normal o erro aparece na hora do
-- insert/update. A RPC de troca usa SET CONSTRAINTS ... DEFERRED para poder
-- trocar os room_id das duas reservas sem tropeçar no estado intermediário
-- (a conferência final acontece antes do commit, dentro da própria RPC).
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'bookings_room_no_overlap'
      and conrelid = 'public.bookings'::regclass
  ) then
    alter table public.bookings
      add constraint bookings_room_no_overlap
      exclude using gist (
        room_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
      )
      where (status = 'confirmada')
      deferrable initially immediate;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'room_blocks_room_no_overlap'
      and conrelid = 'public.room_blocks'::regclass
  ) then
    alter table public.room_blocks
      add constraint room_blocks_room_no_overlap
      exclude using gist (
        room_id with =,
        tstzrange(starts_at, ends_at, '[)') with &&
      )
      deferrable initially immediate;
  end if;
end $$;

-- ============================================================================
-- 3. Funções auxiliares para as policies (RLS)
-- ----------------------------------------------------------------------------
-- security definer + search_path fixo: leem profiles sem disparar a RLS da
-- própria profiles (evita recursão infinita nas policies). stable porque o
-- resultado não muda dentro da mesma consulta.
-- ============================================================================
create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'ativo'
  );
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'ativo'
  );
$$;

comment on function public.is_admin() is
  'True se o usuário logado é admin ativo. Usada nas policies de RLS.';
comment on function public.is_active_user() is
  'True se o usuário logado tem perfil ativo. Usada nas policies de RLS.';

-- ============================================================================
-- 4. Triggers de validação e manutenção
-- ============================================================================

-- updated_at automático.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- Validação de reserva: compatibilidade sala x modalidade, sala/modalidade/
-- profissional ativos e sobreposição com bloqueio da sala.
--
-- Por que trigger para reserva x bloqueio? Exclusion constraint só enxerga
-- a própria tabela; cruzar bookings com room_blocks exige trigger dos dois
-- lados (este e validate_room_block). Para fechar a corrida entre duas
-- transações simultâneas (uma criando reserva, outra criando bloqueio na
-- mesma sala), os dois triggers pegam um advisory lock transacional por
-- sala antes de conferir: quem chega depois espera o commit do primeiro e
-- então enxerga a linha dele. Reserva x reserva já é garantido pela
-- exclusion constraint, mesmo sob concorrência.
--
-- As conferências de "ativo/compatível" só rodam na criação ou quando sala,
-- modalidade, horário ou status mudam de um jeito que cria ocupação nova.
-- Assim, cancelar uma reserva antiga continua funcionando mesmo se a sala
-- foi desativada ou a compatibilidade foi removida depois.
-- ----------------------------------------------------------------------------
create or replace function public.validate_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room_active boolean;
  v_type_active boolean;
  v_professional_active boolean;
  v_needs_check boolean;
begin
  if new.status <> 'confirmada' then
    return new;
  end if;

  v_needs_check :=
    tg_op = 'INSERT'
    or old.status <> 'confirmada'
    or old.room_id is distinct from new.room_id
    or old.room_type_id is distinct from new.room_type_id
    or old.professional_id is distinct from new.professional_id
    or old.starts_at is distinct from new.starts_at
    or old.ends_at is distinct from new.ends_at;

  if not v_needs_check then
    return new;
  end if;

  -- Serializa criações/alterações de ocupação por sala (ver comentário acima).
  perform pg_advisory_xact_lock(hashtext('entre_salas_room:' || new.room_id::text));

  select r.is_active into v_room_active
  from public.rooms r where r.id = new.room_id;
  if v_room_active is null then
    raise exception 'Sala não encontrada.' using errcode = '23503';
  end if;
  if not v_room_active then
    raise exception 'Esta sala está inativa e não aceita novas reservas.'
      using errcode = '23514';
  end if;

  select t.is_active into v_type_active
  from public.room_types t where t.id = new.room_type_id;
  if v_type_active is null then
    raise exception 'Modalidade não encontrada.' using errcode = '23503';
  end if;
  if not v_type_active then
    raise exception 'Esta modalidade está inativa e não aceita novas reservas.'
      using errcode = '23514';
  end if;

  select (p.status = 'ativo') into v_professional_active
  from public.profiles p where p.id = new.professional_id;
  if v_professional_active is null then
    raise exception 'Profissional não encontrado.' using errcode = '23503';
  end if;
  if not v_professional_active then
    raise exception 'Profissional inativo não pode receber novas reservas.'
      using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.room_type_compatibility c
    where c.room_id = new.room_id and c.room_type_id = new.room_type_id
  ) then
    raise exception 'Esta sala não é compatível com a modalidade escolhida.'
      using errcode = '23514';
  end if;

  if exists (
    select 1 from public.room_blocks b
    where b.room_id = new.room_id
      and tstzrange(b.starts_at, b.ends_at, '[)')
          && tstzrange(new.starts_at, new.ends_at, '[)')
  ) then
    raise exception 'A sala está bloqueada neste horário.'
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

-- Lado do bloqueio: não pode nascer/mudar por cima de reserva confirmada.
-- Mesmo advisory lock por sala do validate_booking.
create or replace function public.validate_room_block()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and old.room_id is not distinct from new.room_id
     and old.starts_at is not distinct from new.starts_at
     and old.ends_at is not distinct from new.ends_at then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('entre_salas_room:' || new.room_id::text));

  if exists (
    select 1 from public.bookings bk
    where bk.room_id = new.room_id
      and bk.status = 'confirmada'
      and tstzrange(bk.starts_at, bk.ends_at, '[)')
          && tstzrange(new.starts_at, new.ends_at, '[)')
  ) then
    raise exception
      'Existe reserva confirmada nesta sala no período do bloqueio. Cancele ou troque a reserva antes de bloquear.'
      using errcode = '23P01';
  end if;

  return new;
end;
$$;

-- Série recorrente: mesma compatibilidade/ativos da reserva, conferidos já
-- na criação da série para falhar cedo com mensagem clara. Cada ocorrência
-- ainda passa pelo validate_booking ao ser inserida.
create or replace function public.validate_booking_series()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> 'ativa' then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.status = 'ativa'
     and old.room_id is not distinct from new.room_id
     and old.room_type_id is not distinct from new.room_type_id
     and old.professional_id is not distinct from new.professional_id then
    return new;
  end if;

  if not exists (
    select 1 from public.rooms r where r.id = new.room_id and r.is_active
  ) then
    raise exception 'Sala inexistente ou inativa.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.room_types t where t.id = new.room_type_id and t.is_active
  ) then
    raise exception 'Modalidade inexistente ou inativa.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = new.professional_id and p.status = 'ativo'
  ) then
    raise exception 'Profissional inexistente ou inativo.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.room_type_compatibility c
    where c.room_id = new.room_id and c.room_type_id = new.room_type_id
  ) then
    raise exception 'Esta sala não é compatível com a modalidade escolhida.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

-- Campos que o dono da reserva não pode trocar num update direto:
-- professional_id (não transferir a reserva para outra pessoa nem "roubar"
-- reserva alheia), created_by e series_id. A admin pode. auth.uid() nulo =
-- SQL Editor/service_role (manutenção), liberado.
-- Também carimba cancelled_by/cancelled_at na transição para cancelada e
-- limpa os dois se a reserva voltar a confirmada.
create or replace function public.guard_booking_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.professional_id is distinct from old.professional_id
       or new.created_by is distinct from old.created_by
       or new.series_id is distinct from old.series_id then
      raise exception 'Não é permitido alterar profissional, criador ou série da reserva.'
        using errcode = '42501';
    end if;
  end if;

  if old.status <> 'cancelada' and new.status = 'cancelada' then
    new.cancelled_at := coalesce(new.cancelled_at, now());
    new.cancelled_by := coalesce(new.cancelled_by, auth.uid());
  elsif old.status = 'cancelada' and new.status = 'confirmada' then
    new.cancelled_at := null;
    new.cancelled_by := null;
  end if;

  return new;
end;
$$;

-- Transições de troca: aceitar/recusar só pelas RPCs (que ligam a flag
-- transacional entre_salas.via_rpc). Update direto do app só cancela o
-- próprio pedido pendente. decided_at é carimbado aqui.
create or replace function public.guard_room_exchange_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.requester_booking_id is distinct from old.requester_booking_id
     or new.target_booking_id is distinct from old.target_booking_id
     or new.requester_id is distinct from old.requester_id
     or new.target_id is distinct from old.target_id then
    raise exception 'As reservas e pessoas de um pedido de troca não podem ser alteradas.'
      using errcode = '42501';
  end if;

  if old.status <> 'pendente' and new.status is distinct from old.status then
    raise exception 'Este pedido de troca já foi decidido e não pode mudar de status.'
      using errcode = '23514';
  end if;

  if new.status in ('aceita', 'recusada')
     and old.status = 'pendente'
     and auth.uid() is not null
     and coalesce(current_setting('entre_salas.via_rpc', true), '') <> 'on' then
    raise exception 'Aceitar ou recusar uma troca só é possível pelas funções accept_room_exchange/reject_room_exchange.'
      using errcode = '42501';
  end if;

  if old.status = 'pendente' and new.status <> 'pendente' then
    new.decided_at := coalesce(new.decided_at, now());
  end if;

  return new;
end;
$$;

-- Notificação só pode ser marcada como lida/não lida pelo destinatário;
-- título, corpo etc. são imutáveis via update direto.
create or replace function public.guard_notification_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null
     and coalesce(current_setting('entre_salas.via_rpc', true), '') <> 'on' then
    if new.user_id is distinct from old.user_id
       or new.type is distinct from old.type
       or new.title is distinct from old.title
       or new.body is distinct from old.body
       or new.reference is distinct from old.reference
       or new.created_at is distinct from old.created_at then
      raise exception 'Só é permitido marcar a notificação como lida ou não lida.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Auditoria genérica: registra insert/update/delete das tabelas principais.
-- security definer para conseguir inserir em activity_logs mesmo sem policy
-- de insert para authenticated. Metadata enxuta (sem despejar a linha toda).
create or replace function public.log_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb;
  v_entity_id uuid;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  begin
    v_entity_id := (v_row ->> 'id')::uuid;
  exception when others then
    v_entity_id := null;
  end;

  insert into public.activity_logs (user_id, action, entity, entity_id, metadata)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    v_entity_id,
    jsonb_build_object(
      'status', v_row ->> 'status',
      'room_id', v_row ->> 'room_id',
      'professional_id', v_row ->> 'professional_id'
    )
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- Novo pedido de troca avisa o destinatário.
create or replace function public.notify_room_exchange_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_requester_name text;
begin
  select p.display_name into v_requester_name
  from public.profiles p where p.id = new.requester_id;

  insert into public.notifications (user_id, type, title, body, reference)
  values (
    new.target_id,
    'room_exchange_requested',
    'Pedido de troca de sala',
    coalesce(v_requester_name, 'Um profissional')
      || ' pediu para trocar de sala com você. Abra o app para aceitar ou recusar.',
    jsonb_build_object('room_exchange_id', new.id)
  );
  return new;
end;
$$;

-- Reserva cancelada por outra pessoa (ex.: admin) avisa o profissional.
create or replace function public.notify_booking_cancelled()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status <> 'cancelada' and new.status = 'cancelada'
     and new.cancelled_by is not null
     and new.cancelled_by <> new.professional_id
     -- Cancelamento em lote (série) avisa uma vez só, pela própria RPC.
     and coalesce(current_setting('entre_salas.via_rpc', true), '') <> 'on' then
    insert into public.notifications (user_id, type, title, body, reference)
    values (
      new.professional_id,
      'booking_cancelled',
      'Reserva cancelada',
      'Uma reserva sua foi cancelada. Confira a agenda no app.',
      jsonb_build_object('booking_id', new.id)
    );
  end if;
  return new;
end;
$$;

-- Liga os triggers (drop + create para o script ser reexecutável).
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists room_types_set_updated_at on public.room_types;
create trigger room_types_set_updated_at
  before update on public.room_types
  for each row execute function public.set_updated_at();

drop trigger if exists rooms_set_updated_at on public.rooms;
create trigger rooms_set_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

drop trigger if exists booking_series_set_updated_at on public.booking_series;
create trigger booking_series_set_updated_at
  before update on public.booking_series
  for each row execute function public.set_updated_at();

drop trigger if exists bookings_set_updated_at on public.bookings;
create trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

drop trigger if exists room_blocks_set_updated_at on public.room_blocks;
create trigger room_blocks_set_updated_at
  before update on public.room_blocks
  for each row execute function public.set_updated_at();

drop trigger if exists room_exchanges_set_updated_at on public.room_exchanges;
create trigger room_exchanges_set_updated_at
  before update on public.room_exchanges
  for each row execute function public.set_updated_at();

drop trigger if exists bookings_validate on public.bookings;
create trigger bookings_validate
  before insert or update on public.bookings
  for each row execute function public.validate_booking();

drop trigger if exists bookings_guard_update on public.bookings;
create trigger bookings_guard_update
  before update on public.bookings
  for each row execute function public.guard_booking_update();

drop trigger if exists room_blocks_validate on public.room_blocks;
create trigger room_blocks_validate
  before insert or update on public.room_blocks
  for each row execute function public.validate_room_block();

drop trigger if exists booking_series_validate on public.booking_series;
create trigger booking_series_validate
  before insert or update on public.booking_series
  for each row execute function public.validate_booking_series();

drop trigger if exists room_exchanges_guard_update on public.room_exchanges;
create trigger room_exchanges_guard_update
  before update on public.room_exchanges
  for each row execute function public.guard_room_exchange_update();

drop trigger if exists notifications_guard_update on public.notifications;
create trigger notifications_guard_update
  before update on public.notifications
  for each row execute function public.guard_notification_update();

drop trigger if exists room_exchanges_notify_created on public.room_exchanges;
create trigger room_exchanges_notify_created
  after insert on public.room_exchanges
  for each row execute function public.notify_room_exchange_created();

drop trigger if exists bookings_notify_cancelled on public.bookings;
create trigger bookings_notify_cancelled
  after update on public.bookings
  for each row execute function public.notify_booking_cancelled();

-- Auditoria nas tabelas principais (não em notifications/activity_logs,
-- para não gerar ruído nem recursão).
drop trigger if exists profiles_log_activity on public.profiles;
create trigger profiles_log_activity
  after insert or update or delete on public.profiles
  for each row execute function public.log_activity();

drop trigger if exists room_types_log_activity on public.room_types;
create trigger room_types_log_activity
  after insert or update or delete on public.room_types
  for each row execute function public.log_activity();

drop trigger if exists rooms_log_activity on public.rooms;
create trigger rooms_log_activity
  after insert or update or delete on public.rooms
  for each row execute function public.log_activity();

drop trigger if exists room_type_compatibility_log_activity
  on public.room_type_compatibility;
create trigger room_type_compatibility_log_activity
  after insert or update or delete on public.room_type_compatibility
  for each row execute function public.log_activity();

drop trigger if exists booking_series_log_activity on public.booking_series;
create trigger booking_series_log_activity
  after insert or update or delete on public.booking_series
  for each row execute function public.log_activity();

drop trigger if exists bookings_log_activity on public.bookings;
create trigger bookings_log_activity
  after insert or update or delete on public.bookings
  for each row execute function public.log_activity();

drop trigger if exists room_blocks_log_activity on public.room_blocks;
create trigger room_blocks_log_activity
  after insert or update or delete on public.room_blocks
  for each row execute function public.log_activity();

drop trigger if exists room_exchanges_log_activity on public.room_exchanges;
create trigger room_exchanges_log_activity
  after insert or update or delete on public.room_exchanges
  for each row execute function public.log_activity();

-- ============================================================================
-- 5. Perfil automático ao criar conta no Supabase Auth
-- ----------------------------------------------------------------------------
-- Cadastro público deve ficar DESATIVADO (ver docs/backend.md): contas só
-- nascem por convite da admin. Ao aceitar o convite e definir a senha, este
-- trigger cria o perfil. A conta da admin inicial já nasce com role=admin
-- pelo e-mail; todas as outras nascem profissional/ativo.
-- ============================================================================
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

-- Se alguma conta já existia antes desta migration (ex.: convite enviado
-- antes de rodar o SQL), cria o perfil que faltava, com a mesma regra.
insert into public.profiles (id, display_name, email, role, status)
select
  u.id,
  coalesce(
    nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    split_part(u.email, '@', 1)
  ),
  u.email,
  case
    when lower(u.email) = 'biancavianarodrigues10@gmail.com' then 'admin'
    else 'profissional'
  end,
  'ativo'
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- ============================================================================
-- 6. RPCs transacionais
-- ----------------------------------------------------------------------------
-- Todas security definer com search_path fixo: rodam com privilégio do dono
-- (passam por cima da RLS) e por isso validam o chamador na mão, linha por
-- linha. auth.uid() continua sendo o usuário logado mesmo em security
-- definer, porque vem do JWT da requisição.
-- ============================================================================

-- Aceita um pedido de troca: troca o room_id das duas reservas de forma
-- atômica. Só o destinatário do pedido (ou a admin) pode chamar.
create or replace function public.accept_room_exchange(p_exchange_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exchange public.room_exchanges%rowtype;
  v_requester_booking public.bookings%rowtype;
  v_target_booking public.bookings%rowtype;
  v_room_a uuid;
  v_room_b uuid;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'É preciso estar logado com perfil ativo.' using errcode = '42501';
  end if;

  select * into v_exchange
  from public.room_exchanges
  where id = p_exchange_id
  for update;
  if not found then
    raise exception 'Pedido de troca não encontrado.' using errcode = 'P0002';
  end if;
  if v_exchange.status <> 'pendente' then
    raise exception 'Este pedido de troca já foi decidido.' using errcode = '23514';
  end if;
  if auth.uid() <> v_exchange.target_id and not public.is_admin() then
    raise exception 'Só quem recebeu o pedido (ou a admin) pode aceitar a troca.'
      using errcode = '42501';
  end if;

  -- Trava as duas reservas em ordem fixa de id (evita deadlock entre trocas
  -- simultâneas envolvendo as mesmas reservas).
  perform 1 from public.bookings
  where id in (v_exchange.requester_booking_id, v_exchange.target_booking_id)
  order by id
  for update;

  select * into v_requester_booking from public.bookings
  where id = v_exchange.requester_booking_id;
  select * into v_target_booking from public.bookings
  where id = v_exchange.target_booking_id;

  if v_requester_booking.id is null or v_target_booking.id is null then
    raise exception 'Uma das reservas da troca não existe mais.' using errcode = 'P0002';
  end if;
  -- As reservas precisam continuar sendo das mesmas pessoas do pedido.
  if v_requester_booking.professional_id <> v_exchange.requester_id
     or v_target_booking.professional_id <> v_exchange.target_id then
    raise exception 'As reservas mudaram de dono desde o pedido; peça uma nova troca.'
      using errcode = '23514';
  end if;
  if v_requester_booking.status <> 'confirmada'
     or v_target_booking.status <> 'confirmada' then
    raise exception 'As duas reservas precisam estar confirmadas para trocar.'
      using errcode = '23514';
  end if;
  -- Trocar reserva que já começou/passou não faz sentido.
  if v_requester_booking.starts_at <= now()
     or v_target_booking.starts_at <= now() then
    raise exception 'Só é possível trocar reservas futuras.' using errcode = '23514';
  end if;

  -- Compatibilidade cruzada: a sala de um precisa aceitar a modalidade
  -- do outro, nos dois sentidos. (O trigger validate_booking confere de
  -- novo no update; aqui é para a mensagem ser clara antes de mexer.)
  if not exists (
    select 1 from public.room_type_compatibility c
    where c.room_id = v_target_booking.room_id
      and c.room_type_id = v_requester_booking.room_type_id
  ) or not exists (
    select 1 from public.room_type_compatibility c
    where c.room_id = v_requester_booking.room_id
      and c.room_type_id = v_target_booking.room_type_id
  ) then
    raise exception 'Uma das salas não é compatível com a modalidade da outra reserva.'
      using errcode = '23514';
  end if;

  -- Advisory locks das duas salas em ordem fixa (mesma trava dos triggers
  -- de bloqueio), para a troca não cruzar com criação de bloqueio/reserva.
  v_room_a := least(v_requester_booking.room_id::text, v_target_booking.room_id::text)::uuid;
  v_room_b := greatest(v_requester_booking.room_id::text, v_target_booking.room_id::text)::uuid;
  perform pg_advisory_xact_lock(hashtext('entre_salas_room:' || v_room_a::text));
  if v_room_b <> v_room_a then
    perform pg_advisory_xact_lock(hashtext('entre_salas_room:' || v_room_b::text));
  end if;

  -- A troca em si. A exclusion constraint é adiada dentro desta transação
  -- para o estado intermediário (as duas reservas momentaneamente na mesma
  -- sala, se os horários se sobrepõem) não gerar falso conflito; o
  -- SET CONSTRAINTS ... IMMEDIATE abaixo força a conferência final ainda
  -- dentro da RPC — se houver conflito com uma terceira reserva ou com
  -- bloqueio (trigger), tudo é desfeito e o pedido continua pendente.
  perform set_config('entre_salas.via_rpc', 'on', true);
  begin
    set constraints bookings_room_no_overlap deferred;

    update public.bookings
    set room_id = v_target_booking.room_id
    where id = v_requester_booking.id;

    update public.bookings
    set room_id = v_requester_booking.room_id
    where id = v_target_booking.id;

    set constraints bookings_room_no_overlap immediate;
  exception
    when exclusion_violation then
      raise exception 'A troca geraria conflito de horário em uma das salas. Nada foi alterado.'
        using errcode = '23P01';
  end;

  update public.room_exchanges
  set status = 'aceita', decided_at = now()
  where id = v_exchange.id;

  insert into public.notifications (user_id, type, title, body, reference)
  values
    (v_exchange.requester_id, 'room_exchange_accepted', 'Troca de sala aceita',
     'Seu pedido de troca foi aceito. Confira a nova sala na agenda.',
     jsonb_build_object('room_exchange_id', v_exchange.id)),
    (v_exchange.target_id, 'room_exchange_accepted', 'Troca de sala concluída',
     'A troca de sala foi concluída. Confira a nova sala na agenda.',
     jsonb_build_object('room_exchange_id', v_exchange.id));

  insert into public.activity_logs (user_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'room_exchange_accepted', 'room_exchanges', v_exchange.id,
          jsonb_build_object(
            'requester_booking_id', v_exchange.requester_booking_id,
            'target_booking_id', v_exchange.target_booking_id));
end;
$$;

-- Recusa um pedido de troca. Só o destinatário (ou a admin).
create or replace function public.reject_room_exchange(p_exchange_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exchange public.room_exchanges%rowtype;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'É preciso estar logado com perfil ativo.' using errcode = '42501';
  end if;

  select * into v_exchange
  from public.room_exchanges
  where id = p_exchange_id
  for update;
  if not found then
    raise exception 'Pedido de troca não encontrado.' using errcode = 'P0002';
  end if;
  if v_exchange.status <> 'pendente' then
    raise exception 'Este pedido de troca já foi decidido.' using errcode = '23514';
  end if;
  if auth.uid() <> v_exchange.target_id and not public.is_admin() then
    raise exception 'Só quem recebeu o pedido (ou a admin) pode recusar a troca.'
      using errcode = '42501';
  end if;

  perform set_config('entre_salas.via_rpc', 'on', true);

  update public.room_exchanges
  set status = 'recusada', decided_at = now()
  where id = v_exchange.id;

  insert into public.notifications (user_id, type, title, body, reference)
  values (v_exchange.requester_id, 'room_exchange_rejected', 'Troca de sala recusada',
          'Seu pedido de troca de sala foi recusado.',
          jsonb_build_object('room_exchange_id', v_exchange.id));

  insert into public.activity_logs (user_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'room_exchange_rejected', 'room_exchanges', v_exchange.id,
          jsonb_build_object(
            'requester_booking_id', v_exchange.requester_booking_id,
            'target_booking_id', v_exchange.target_booking_id));
end;
$$;

-- Cancela um pedido de troca ainda pendente. Só o solicitante (ou a admin).
-- (Update direto na tabela também cancela, mas esta RPC avisa o outro lado.)
create or replace function public.cancel_room_exchange(p_exchange_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exchange public.room_exchanges%rowtype;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'É preciso estar logado com perfil ativo.' using errcode = '42501';
  end if;

  select * into v_exchange
  from public.room_exchanges
  where id = p_exchange_id
  for update;
  if not found then
    raise exception 'Pedido de troca não encontrado.' using errcode = 'P0002';
  end if;
  if v_exchange.status <> 'pendente' then
    raise exception 'Este pedido de troca já foi decidido.' using errcode = '23514';
  end if;
  if auth.uid() <> v_exchange.requester_id and not public.is_admin() then
    raise exception 'Só quem pediu a troca (ou a admin) pode cancelar o pedido.'
      using errcode = '42501';
  end if;

  perform set_config('entre_salas.via_rpc', 'on', true);

  update public.room_exchanges
  set status = 'cancelada', decided_at = now()
  where id = v_exchange.id;

  insert into public.notifications (user_id, type, title, body, reference)
  values (v_exchange.target_id, 'room_exchange_cancelled', 'Pedido de troca cancelado',
          'O pedido de troca de sala foi cancelado por quem pediu.',
          jsonb_build_object('room_exchange_id', v_exchange.id));

  insert into public.activity_logs (user_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'room_exchange_cancelled', 'room_exchanges', v_exchange.id,
          jsonb_build_object(
            'requester_booking_id', v_exchange.requester_booking_id,
            'target_booking_id', v_exchange.target_booking_id));
end;
$$;

-- ----------------------------------------------------------------------------
-- Cria uma série recorrente e gera as ocorrências uma a uma.
-- Um conflito numa data NÃO derruba a série inteira: a ocorrência é pulada
-- e reportada no retorno. Retorna jsonb:
--   { "series_id": uuid, "created": ["2027-01-04", ...],
--     "conflicts": [{"date": "2027-01-11", "reason": "..."}],
--     "created_count": n, "conflict_count": m }
-- Horários são locais (America/Sao_Paulo): p_start_time/p_end_time valem
-- para todas as ocorrências, nas datas de starts_on até ends_on inclusive,
-- a cada 7 dias (semanal) ou 14 dias (quinzenal).
-- p_professional_id nulo = o próprio chamador; só a admin cria para outro.
-- ----------------------------------------------------------------------------
create or replace function public.create_booking_series(
  p_room_id uuid,
  p_room_type_id uuid,
  p_frequency text,
  p_starts_on date,
  p_ends_on date,
  p_start_time time,
  p_end_time time,
  p_professional_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_professional_id uuid;
  v_series_id uuid;
  v_step_days integer;
  v_date date;
  v_created jsonb := '[]'::jsonb;
  v_conflicts jsonb := '[]'::jsonb;
  v_occurrences integer := 0;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'É preciso estar logado com perfil ativo.' using errcode = '42501';
  end if;

  v_professional_id := coalesce(p_professional_id, auth.uid());
  if v_professional_id <> auth.uid() and not public.is_admin() then
    raise exception 'Só a admin pode criar série para outro profissional.'
      using errcode = '42501';
  end if;

  if p_frequency not in ('semanal', 'quinzenal') then
    raise exception 'Frequência inválida: use semanal ou quinzenal.'
      using errcode = '23514';
  end if;
  if p_ends_on < p_starts_on then
    raise exception 'A data final da série é anterior à inicial.'
      using errcode = '23514';
  end if;
  if p_end_time <= p_start_time then
    raise exception 'O horário final precisa ser depois do inicial.'
      using errcode = '23514';
  end if;
  -- Trava de sanidade: no máximo ~2 anos de série semanal.
  if p_ends_on > p_starts_on + interval '2 years' then
    raise exception 'A série pode ter no máximo 2 anos. Crie em duas partes.'
      using errcode = '23514';
  end if;

  v_step_days := case when p_frequency = 'semanal' then 7 else 14 end;

  -- A série é criada primeiro (o trigger valida sala/modalidade/
  -- compatibilidade/profissional e falha cedo se algo estiver errado).
  insert into public.booking_series (
    professional_id, room_id, room_type_id, frequency,
    starts_on, ends_on, start_time, end_time, status, created_by
  ) values (
    v_professional_id, p_room_id, p_room_type_id, p_frequency,
    p_starts_on, p_ends_on, p_start_time, p_end_time, 'ativa', auth.uid()
  )
  returning id into v_series_id;

  v_date := p_starts_on;
  while v_date <= p_ends_on loop
    v_occurrences := v_occurrences + 1;
    if v_occurrences > 120 then
      raise exception 'A série geraria ocorrências demais (máximo 120).'
        using errcode = '23514';
    end if;

    begin
      insert into public.bookings (
        room_id, room_type_id, professional_id, series_id,
        starts_at, ends_at, status, created_by
      ) values (
        p_room_id, p_room_type_id, v_professional_id, v_series_id,
        (v_date + p_start_time) at time zone 'America/Sao_Paulo',
        (v_date + p_end_time) at time zone 'America/Sao_Paulo',
        'confirmada', auth.uid()
      );
      v_created := v_created || to_jsonb(v_date::text);
    exception
      when exclusion_violation then
        -- Sala ocupada ou bloqueada nesta data: pula e reporta.
        v_conflicts := v_conflicts || jsonb_build_object(
          'date', v_date::text,
          'reason', 'Sala ocupada ou bloqueada neste horário.');
      when others then
        v_conflicts := v_conflicts || jsonb_build_object(
          'date', v_date::text,
          'reason', sqlerrm);
    end;

    v_date := v_date + v_step_days;
  end loop;

  insert into public.activity_logs (user_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'booking_series_created', 'booking_series', v_series_id,
          jsonb_build_object(
            'created_count', jsonb_array_length(v_created),
            'conflict_count', jsonb_array_length(v_conflicts)));

  return jsonb_build_object(
    'series_id', v_series_id,
    'created', v_created,
    'conflicts', v_conflicts,
    'created_count', jsonb_array_length(v_created),
    'conflict_count', jsonb_array_length(v_conflicts)
  );
end;
$$;

-- Cancela uma série e as ocorrências futuras confirmadas dela (a partir de
-- p_from, padrão hoje no fuso da clínica). Ocorrências passadas ficam como
-- estão, para o histórico não mudar. Só o dono da série ou a admin.
create or replace function public.cancel_booking_series(
  p_series_id uuid,
  p_from date default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_series public.booking_series%rowtype;
  v_from date;
  v_cancelled integer;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'É preciso estar logado com perfil ativo.' using errcode = '42501';
  end if;

  select * into v_series
  from public.booking_series
  where id = p_series_id
  for update;
  if not found then
    raise exception 'Série não encontrada.' using errcode = 'P0002';
  end if;
  if v_series.professional_id <> auth.uid() and not public.is_admin() then
    raise exception 'Só o dono da série (ou a admin) pode cancelá-la.'
      using errcode = '42501';
  end if;

  v_from := coalesce(
    p_from,
    (now() at time zone 'America/Sao_Paulo')::date
  );

  perform set_config('entre_salas.via_rpc', 'on', true);

  update public.bookings
  set status = 'cancelada',
      cancelled_by = auth.uid(),
      cancelled_at = now()
  where series_id = p_series_id
    and status = 'confirmada'
    and (starts_at at time zone 'America/Sao_Paulo')::date >= v_from;
  get diagnostics v_cancelled = row_count;

  update public.booking_series
  set status = 'cancelada'
  where id = p_series_id;

  if v_cancelled > 0 and auth.uid() <> v_series.professional_id then
    insert into public.notifications (user_id, type, title, body, reference)
    values (v_series.professional_id, 'booking_series_cancelled',
            'Série de reservas cancelada',
            'Uma série de reservas sua foi cancelada (' || v_cancelled
              || ' ocorrência(s) futura(s)). Confira a agenda no app.',
            jsonb_build_object('booking_series_id', p_series_id));
  end if;

  insert into public.activity_logs (user_id, action, entity, entity_id, metadata)
  values (auth.uid(), 'booking_series_cancelled', 'booking_series', p_series_id,
          jsonb_build_object('cancelled_count', v_cancelled, 'from', v_from::text));

  return v_cancelled;
end;
$$;

-- O próprio usuário pode trocar o nome de exibição sem abrir a tabela
-- profiles para update direto (o que permitiria trocar o próprio papel).
create or replace function public.update_my_display_name(p_display_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'É preciso estar logado.' using errcode = '42501';
  end if;
  if p_display_name is null or btrim(p_display_name) = '' then
    raise exception 'O nome não pode ficar vazio.' using errcode = '23514';
  end if;

  update public.profiles
  set display_name = btrim(p_display_name)
  where id = auth.uid();
end;
$$;

-- ============================================================================
-- 7. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
-- Leitura compartilhada da agenda para usuários autenticados ATIVOS (todo
-- mundo vê a agenda de todo mundo — é o ponto do app). Escrita é restrita:
-- profissional só mexe nas próprias reservas; salas, modalidades,
-- compatibilidade, bloqueios e perfis são só da admin. anon não lê nada.
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.room_types enable row level security;
alter table public.rooms enable row level security;
alter table public.room_type_compatibility enable row level security;
alter table public.booking_series enable row level security;
alter table public.bookings enable row level security;
alter table public.room_blocks enable row level security;
alter table public.room_exchanges enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;

-- ---- profiles --------------------------------------------------------------
-- Ativos veem todos os perfis (para saber quem é quem na agenda). Quem está
-- inativo ainda enxerga o próprio perfil, para o app explicar a situação.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (public.is_active_user() or id = auth.uid());

-- Perfil nasce pelo trigger do Auth; insert manual só a admin (correção).
drop policy if exists profiles_insert_admin on public.profiles;
create policy profiles_insert_admin on public.profiles
  for insert to authenticated
  with check (public.is_admin());

-- Papel/status/nome de terceiros: só a admin. O próprio nome vai pela RPC
-- update_my_display_name, para ninguém promover a si mesmo a admin.
drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists profiles_delete_admin on public.profiles;
create policy profiles_delete_admin on public.profiles
  for delete to authenticated
  using (public.is_admin());

-- ---- room_types / rooms / room_type_compatibility --------------------------
drop policy if exists room_types_select on public.room_types;
create policy room_types_select on public.room_types
  for select to authenticated
  using (public.is_active_user());

drop policy if exists room_types_insert_admin on public.room_types;
create policy room_types_insert_admin on public.room_types
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists room_types_update_admin on public.room_types;
create policy room_types_update_admin on public.room_types
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists room_types_delete_admin on public.room_types;
create policy room_types_delete_admin on public.room_types
  for delete to authenticated
  using (public.is_admin());

drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms
  for select to authenticated
  using (public.is_active_user());

drop policy if exists rooms_insert_admin on public.rooms;
create policy rooms_insert_admin on public.rooms
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists rooms_update_admin on public.rooms;
create policy rooms_update_admin on public.rooms
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists rooms_delete_admin on public.rooms;
create policy rooms_delete_admin on public.rooms
  for delete to authenticated
  using (public.is_admin());

drop policy if exists room_type_compatibility_select
  on public.room_type_compatibility;
create policy room_type_compatibility_select
  on public.room_type_compatibility
  for select to authenticated
  using (public.is_active_user());

drop policy if exists room_type_compatibility_insert_admin
  on public.room_type_compatibility;
create policy room_type_compatibility_insert_admin
  on public.room_type_compatibility
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists room_type_compatibility_update_admin
  on public.room_type_compatibility;
create policy room_type_compatibility_update_admin
  on public.room_type_compatibility
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists room_type_compatibility_delete_admin
  on public.room_type_compatibility;
create policy room_type_compatibility_delete_admin
  on public.room_type_compatibility
  for delete to authenticated
  using (public.is_admin());

-- ---- bookings ---------------------------------------------------------------
drop policy if exists bookings_select on public.bookings;
create policy bookings_select on public.bookings
  for select to authenticated
  using (public.is_active_user());

-- Profissional cria só para si; admin pode criar para qualquer um.
-- created_by é sempre quem está logado (rastreabilidade).
drop policy if exists bookings_insert on public.bookings;
create policy bookings_insert on public.bookings
  for insert to authenticated
  with check (
    public.is_active_user()
    and created_by = auth.uid()
    and (professional_id = auth.uid() or public.is_admin())
  );

-- Edita/cancela só as próprias (admin, todas). O with check impede
-- transferir a reserva para outra pessoa; o trigger guard_booking_update
-- reforça professional_id/created_by/series_id imutáveis para não-admin.
drop policy if exists bookings_update on public.bookings;
create policy bookings_update on public.bookings
  for update to authenticated
  using (
    public.is_active_user()
    and (professional_id = auth.uid() or public.is_admin())
  )
  with check (
    public.is_active_user()
    and (professional_id = auth.uid() or public.is_admin())
  );

-- Apagar de vez, só a admin. O caminho normal é cancelar (status).
drop policy if exists bookings_delete_admin on public.bookings;
create policy bookings_delete_admin on public.bookings
  for delete to authenticated
  using (public.is_admin());

-- ---- booking_series ----------------------------------------------------------
drop policy if exists booking_series_select on public.booking_series;
create policy booking_series_select on public.booking_series
  for select to authenticated
  using (public.is_active_user());

drop policy if exists booking_series_insert on public.booking_series;
create policy booking_series_insert on public.booking_series
  for insert to authenticated
  with check (
    public.is_active_user()
    and created_by = auth.uid()
    and (professional_id = auth.uid() or public.is_admin())
  );

drop policy if exists booking_series_update on public.booking_series;
create policy booking_series_update on public.booking_series
  for update to authenticated
  using (
    public.is_active_user()
    and (professional_id = auth.uid() or public.is_admin())
  )
  with check (
    public.is_active_user()
    and (professional_id = auth.uid() or public.is_admin())
  );

drop policy if exists booking_series_delete_admin on public.booking_series;
create policy booking_series_delete_admin on public.booking_series
  for delete to authenticated
  using (public.is_admin());

-- ---- room_blocks -------------------------------------------------------------
drop policy if exists room_blocks_select on public.room_blocks;
create policy room_blocks_select on public.room_blocks
  for select to authenticated
  using (public.is_active_user());

drop policy if exists room_blocks_insert_admin on public.room_blocks;
create policy room_blocks_insert_admin on public.room_blocks
  for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());

drop policy if exists room_blocks_update_admin on public.room_blocks;
create policy room_blocks_update_admin on public.room_blocks
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists room_blocks_delete_admin on public.room_blocks;
create policy room_blocks_delete_admin on public.room_blocks
  for delete to authenticated
  using (public.is_admin());

-- ---- room_exchanges ------------------------------------------------------------
-- Só os envolvidos (e a admin) veem o pedido.
drop policy if exists room_exchanges_select on public.room_exchanges;
create policy room_exchanges_select on public.room_exchanges
  for select to authenticated
  using (
    public.is_active_user()
    and (
      requester_id = auth.uid()
      or target_id = auth.uid()
      or public.is_admin()
    )
  );

-- Quem pede precisa ser dono da reserva de origem, e a reserva alvo
-- precisa ser de outra pessoa; as duas confirmadas. A admin também pede
-- apenas como solicitante das próprias reservas (para trocar reserva de
-- terceiros, ela edita as reservas diretamente).
drop policy if exists room_exchanges_insert on public.room_exchanges;
create policy room_exchanges_insert on public.room_exchanges
  for insert to authenticated
  with check (
    public.is_active_user()
    and requester_id = auth.uid()
    and target_id <> auth.uid()
    and status = 'pendente'
    and exists (
      select 1 from public.bookings b
      where b.id = requester_booking_id
        and b.professional_id = auth.uid()
        and b.status = 'confirmada'
    )
    and exists (
      select 1 from public.bookings b
      where b.id = target_booking_id
        and b.professional_id = target_id
        and b.status = 'confirmada'
    )
  );

-- Update direto: só o solicitante cancelando o próprio pedido pendente
-- (ou a admin). Aceitar/recusar é exclusivo das RPCs — o trigger
-- guard_room_exchange_update barra qualquer tentativa direta.
drop policy if exists room_exchanges_update on public.room_exchanges;
create policy room_exchanges_update on public.room_exchanges
  for update to authenticated
  using (
    public.is_active_user()
    and (
      (requester_id = auth.uid() and status = 'pendente')
      or public.is_admin()
    )
  )
  with check (
    public.is_active_user()
    and (
      (requester_id = auth.uid() and status = 'cancelada')
      or public.is_admin()
    )
  );

drop policy if exists room_exchanges_delete_admin on public.room_exchanges;
create policy room_exchanges_delete_admin on public.room_exchanges
  for delete to authenticated
  using (public.is_admin());

-- ---- notifications --------------------------------------------------------------
-- Só o destinatário lê/marca lida/apaga. Sem policy de insert: notificação
-- só nasce de trigger/RPC (security definer).
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- ---- activity_logs ----------------------------------------------------------------
-- Só a admin lê (e pode apagar registros antigos). Sem insert/update direto:
-- quem escreve são triggers e RPCs.
drop policy if exists activity_logs_select_admin on public.activity_logs;
create policy activity_logs_select_admin on public.activity_logs
  for select to authenticated
  using (public.is_admin());

drop policy if exists activity_logs_delete_admin on public.activity_logs;
create policy activity_logs_delete_admin on public.activity_logs
  for delete to authenticated
  using (public.is_admin());

-- ============================================================================
-- 8. Grants (permissões de tabela/função; quem decide a linha é a RLS)
-- ----------------------------------------------------------------------------
-- anon não acessa tabela nenhuma. authenticated recebe DML básico e a RLS
-- filtra; em notifications/activity_logs o insert é revogado de propósito
-- (defesa em profundidade, além da ausência de policy).
-- ============================================================================
revoke all on
  public.profiles, public.room_types, public.rooms,
  public.room_type_compatibility, public.booking_series, public.bookings,
  public.room_blocks, public.room_exchanges, public.notifications,
  public.activity_logs
from public, anon;

grant select, insert, update, delete on
  public.profiles,
  public.room_types,
  public.rooms,
  public.room_type_compatibility,
  public.booking_series,
  public.bookings,
  public.room_blocks,
  public.room_exchanges
to authenticated;

grant select, update, delete on public.notifications to authenticated;
grant select, delete on public.activity_logs to authenticated;

-- Funções auxiliares e RPCs: só authenticated executa.
revoke execute on function public.current_profile_role() from public, anon;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_active_user() from public, anon;
grant execute on function public.current_profile_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_user() to authenticated;

revoke execute on function public.accept_room_exchange(uuid) from public, anon;
revoke execute on function public.reject_room_exchange(uuid) from public, anon;
revoke execute on function public.cancel_room_exchange(uuid) from public, anon;
revoke execute on function public.create_booking_series(
  uuid, uuid, text, date, date, time, time, uuid) from public, anon;
revoke execute on function public.cancel_booking_series(uuid, date)
  from public, anon;
revoke execute on function public.update_my_display_name(text)
  from public, anon;

grant execute on function public.accept_room_exchange(uuid) to authenticated;
grant execute on function public.reject_room_exchange(uuid) to authenticated;
grant execute on function public.cancel_room_exchange(uuid) to authenticated;
grant execute on function public.create_booking_series(
  uuid, uuid, text, date, date, time, time, uuid) to authenticated;
grant execute on function public.cancel_booking_series(uuid, date)
  to authenticated;
grant execute on function public.update_my_display_name(text)
  to authenticated;

-- Funções de trigger não são chamáveis pela API.
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.validate_booking() from public, anon, authenticated;
revoke execute on function public.validate_room_block() from public, anon, authenticated;
revoke execute on function public.validate_booking_series() from public, anon, authenticated;
revoke execute on function public.guard_booking_update() from public, anon, authenticated;
revoke execute on function public.guard_room_exchange_update() from public, anon, authenticated;
revoke execute on function public.guard_notification_update() from public, anon, authenticated;
revoke execute on function public.log_activity() from public, anon, authenticated;
revoke execute on function public.notify_room_exchange_created() from public, anon, authenticated;
revoke execute on function public.notify_booking_cancelled() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ============================================================================
-- 9. Seed das modalidades (salas NÃO são semeadas — a admin cria as dela)
-- ============================================================================
insert into public.room_types (name, description, sort_order) values
  ('Convencional', 'Atendimento individual convencional.', 1),
  ('Lúdico infantil', 'Atendimento infantil com recursos lúdicos.', 2),
  ('Casal', 'Atendimento de casal.', 3),
  ('Grupo', 'Atendimento em grupo.', 4)
on conflict (name) do nothing;

-- ============================================================================
-- 10. Realtime: agenda e avisos atualizam ao vivo no app.
-- A RLS continua valendo para quem assina (cada um só recebe o que pode ler).
-- Bloco idempotente: só adiciona a tabela se ainda não estiver publicada.
-- ============================================================================
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'bookings', 'room_exchanges', 'notifications', 'rooms', 'room_blocks'
  ]
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $$;

-- Fim da fundação. Próximos passos (fora do SQL): desativar cadastro público,
-- convidar a admin e os profissionais, e a admin cadastrar as salas —
-- passo a passo em docs/backend.md.
