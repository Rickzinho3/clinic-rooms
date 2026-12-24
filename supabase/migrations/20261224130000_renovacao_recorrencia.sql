-- ============================================================================
-- Superar — Aviso de renovação de reserva recorrente (1.21.0)
-- ----------------------------------------------------------------------------
-- Pedido da Bianca (2026-12-24): quando a série de 8 semanas está
-- acabando, avisar a dona e oferecer renovar por mais 8 semanas.
-- Configurável em Configurações → Notificações: ligar/desligar e
-- antecedência (1 semana antes, 1 dia antes ou no dia da última
-- reserva). Padrão: ligado, 1 semana antes.
--
-- Mesmo mecanismo do lembrete de sessão: função no servidor +
-- pg_cron, inserindo em notifications (o webhook existente chama a
-- Edge Function enviar-push). Roda 1×/dia às 8h de Brasília
-- (pg_cron agenda em UTC: 8h BRT = 11h UTC).
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor e rode.
-- Idempotente: pode rodar de novo sem duplicar nada.
-- Depois, reimplante a Edge Function enviar-push (ela precisa
-- conhecer o tipo series_renewal pra mandar o push; sem isso o
-- aviso aparece em Avisos, mas não vira notificação no aparelho).
-- ============================================================================

alter table public.notification_preferences
  add column if not exists renewals boolean not null default true;

alter table public.notification_preferences
  add column if not exists renewal_days integer not null default 7
    check (renewal_days in (0, 1, 7));

-- Dedupe: um aviso de renovação por série, pra sempre.
create unique index if not exists notifications_series_renewal_key
  on public.notifications (user_id, (reference ->> 'series_id'))
  where type = 'series_renewal';

create or replace function public.create_series_renewal_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_created integer;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  with last_occurrence as (
    -- Última ocorrência CONFIRMADA de cada série ativa. Se a última
    -- semana foi cancelada individualmente, o aviso se baseia na
    -- última que restou — antecipa um pouco, comportamento aceito.
    select
      s.id as series_id,
      s.professional_id,
      s.room_id,
      s.start_time,
      s.ends_on,
      max(b.starts_at) as last_starts_at,
      (array_agg(b.id order by b.starts_at desc))[1] as last_booking_id
    from public.booking_series s
    join public.bookings b
      on b.series_id = s.id and b.status = 'confirmada'
    where s.status = 'ativa'
    group by s.id, s.professional_id, s.room_id, s.start_time, s.ends_on
  ),
  due as (
    select
      lo.series_id,
      lo.professional_id,
      lo.last_booking_id,
      lo.last_starts_at,
      r.name as room_name
    from last_occurrence lo
    join public.rooms r on r.id = lo.room_id
    join public.profiles p
      on p.id = lo.professional_id and p.status = 'ativo'
    left join public.notification_preferences pref
      on pref.user_id = lo.professional_id
    where coalesce(pref.enabled, true)
      and coalesce(pref.renewals, true)
      -- Janela da preferência: de (última - antecedência) até a última.
      and (lo.last_starts_at at time zone 'America/Sao_Paulo')::date
            - coalesce(pref.renewal_days, 7) <= v_today
      and v_today <= (lo.last_starts_at at time zone 'America/Sao_Paulo')::date
      -- Já renovou na mão? Se existe série ativa da mesma
      -- profissional, sala e horário começando depois do fim desta,
      -- não avisa — a renovação já aconteceu.
      and not exists (
        select 1
        from public.booking_series newer
        where newer.id <> lo.series_id
          and newer.status = 'ativa'
          and newer.professional_id = lo.professional_id
          and newer.room_id = lo.room_id
          and newer.start_time = lo.start_time
          and newer.starts_on > lo.ends_on
      )
  ),
  inserted as (
    insert into public.notifications (user_id, type, title, body, reference)
    select
      d.professional_id,
      'series_renewal',
      'Renovar reserva recorrente?',
      'Sua reserva recorrente de ' || d.room_name || ' termina em '
        || to_char(d.last_starts_at at time zone 'America/Sao_Paulo', 'DD/MM')
        || '. Quer renovar por mais 8 semanas?',
      jsonb_build_object(
        'series_id', d.series_id,
        'booking_id', d.last_booking_id
      )
    from due d
    on conflict (user_id, (reference ->> 'series_id'))
      where type = 'series_renewal'
      do nothing
    returning 1
  )
  select count(*) into v_created from inserted;

  return v_created;
end;
$$;

revoke execute on function public.create_series_renewal_reminders()
  from public, anon, authenticated;

-- Agendamento com pg_cron: diário às 11h UTC = 8h em Brasília.
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'superar-renovacao-recorrencia') then
    perform cron.unschedule('superar-renovacao-recorrencia');
  end if;
  perform cron.schedule(
    'superar-renovacao-recorrencia',
    '0 11 * * *',
    'select public.create_series_renewal_reminders()'
  );
end $$;
