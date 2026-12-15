-- ============================================================================
-- Superar — Notificações push (1.3.0)
-- ----------------------------------------------------------------------------
-- Eventos (decisão do Henrique, 2026-12-15):
--   * troca de sala pedida/aceita/recusada (já nasciam em notifications);
--   * reserva criada para outra profissional (trigger novo abaixo);
--   * mensagens do chat (webhook em chat_messages -> Edge Function);
--   * lembrete antes da sessão (pg_cron abaixo, padrão 30 min).
--
-- O envio em si é da Edge Function `enviar-push`, chamada por Database
-- Webhooks (notifications INSERT e chat_messages INSERT) — passo manual
-- no painel, descrito em docs/notificacoes-push.md. Sem webhook/Firebase
-- nada quebra: os avisos continuam existindo dentro do app.
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor e rode.
-- Idempotente: pode rodar de novo sem duplicar nada.
-- ============================================================================

-- Token Expo de cada aparelho logado (uma usuária pode ter vários).
create table if not exists public.push_tokens (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  token      text not null unique check (btrim(token) <> ''),
  platform   text not null default 'android',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_idx
  on public.push_tokens (user_id);

-- Preferências por usuária: geral + por tipo + antecedência do lembrete.
create table if not exists public.notification_preferences (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  enabled          boolean not null default true,
  exchanges        boolean not null default true,
  bookings         boolean not null default true,
  chat             boolean not null default true,
  reminders        boolean not null default true,
  reminder_minutes integer not null default 30
                   check (reminder_minutes in (15, 30, 60)),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.push_tokens enable row level security;
alter table public.notification_preferences enable row level security;

-- Cada uma só enxerga/mexe nos próprios tokens e preferências.
-- A Edge Function usa a chave secreta no servidor e passa por cima.
drop policy if exists push_tokens_own on public.push_tokens;
create policy push_tokens_own on public.push_tokens
  for all to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists notification_preferences_own on public.notification_preferences;
create policy notification_preferences_own on public.notification_preferences
  for all to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid() and public.is_active_user());

revoke all on public.push_tokens, public.notification_preferences
  from public, anon;
grant select, insert, update, delete
  on public.push_tokens, public.notification_preferences
  to authenticated;

-- ----------------------------------------------------------------------------
-- Reserva criada PARA outra profissional avisa a dona da reserva.
-- Série recorrente avisa uma vez só (pela primeira ocorrência criada).
-- ----------------------------------------------------------------------------
create or replace function public.notify_booking_created_for_other()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator_name text;
  v_room_name text;
  v_when text;
begin
  if new.created_by = new.professional_id
     or new.status <> 'confirmada' then
    return new;
  end if;

  if new.series_id is not null and exists (
    select 1 from public.notifications n
    where n.user_id = new.professional_id
      and n.type = 'booking_created'
      and n.reference ->> 'series_id' = new.series_id::text
  ) then
    return new;
  end if;

  select p.display_name into v_creator_name
  from public.profiles p where p.id = new.created_by;

  select r.name into v_room_name
  from public.rooms r where r.id = new.room_id;

  v_when := to_char(new.starts_at at time zone 'America/Sao_Paulo',
                    'DD/MM "às" HH24:MI');

  insert into public.notifications (user_id, type, title, body, reference)
  values (
    new.professional_id,
    'booking_created',
    'Nova reserva para você',
    coalesce(v_creator_name, 'A administração')
      || ' reservou ' || coalesce(v_room_name, 'uma sala')
      || ' para você em ' || v_when || '.',
    jsonb_build_object(
      'booking_id', new.id,
      'series_id', new.series_id
    )
  );

  return new;
end;
$$;

drop trigger if exists bookings_notify_created_for_other on public.bookings;
create trigger bookings_notify_created_for_other
  after insert on public.bookings
  for each row execute function public.notify_booking_created_for_other();

revoke execute on function public.notify_booking_created_for_other()
  from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Lembrete de sessão: a cada 5 minutos, avisa quem tem reserva
-- confirmada começando dentro da antecedência escolhida (padrão 30).
-- Dedupe: um lembrete por reserva, garantido pelo índice único parcial.
-- ----------------------------------------------------------------------------
create unique index if not exists notifications_session_reminder_key
  on public.notifications (user_id, (reference ->> 'booking_id'))
  where type = 'session_reminder';

create or replace function public.create_session_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created integer;
begin
  with due as (
    select
      b.id as booking_id,
      b.professional_id,
      b.starts_at,
      r.name as room_name
    from public.bookings b
    join public.rooms r on r.id = b.room_id
    join public.profiles p
      on p.id = b.professional_id and p.status = 'ativo'
    left join public.notification_preferences pref
      on pref.user_id = b.professional_id
    where b.status = 'confirmada'
      and coalesce(pref.enabled, true)
      and coalesce(pref.reminders, true)
      and b.starts_at > now()
      and b.starts_at <= now()
        + make_interval(mins => coalesce(pref.reminder_minutes, 30))
  ),
  inserted as (
    insert into public.notifications (user_id, type, title, body, reference)
    select
      d.professional_id,
      'session_reminder',
      'Sessão em breve',
      'Você tem ' || d.room_name || ' às '
        || to_char(d.starts_at at time zone 'America/Sao_Paulo', 'HH24:MI')
        || '.',
      jsonb_build_object('booking_id', d.booking_id)
    from due d
    on conflict (user_id, (reference ->> 'booking_id'))
      where type = 'session_reminder'
      do nothing
    returning 1
  )
  select count(*) into v_created from inserted;

  return v_created;
end;
$$;

revoke execute on function public.create_session_reminders()
  from public, anon, authenticated;

-- Agendamento com pg_cron (extensão gratuita do Supabase).
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'superar-lembretes-sessao') then
    perform cron.unschedule('superar-lembretes-sessao');
  end if;
  perform cron.schedule(
    'superar-lembretes-sessao',
    '*/5 * * * *',
    'select public.create_session_reminders()'
  );
end $$;
