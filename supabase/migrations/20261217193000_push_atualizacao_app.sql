-- ============================================================================
-- Superar — Push de nova versão do app, mesmo fechado (1.19.0)
-- ----------------------------------------------------------------------------
-- A cada 15 min o pg_cron chama a Edge Function `enviar-push` com
-- {"type":"app_update_check"}; ela confere a release mais recente
-- do clinic-rooms no GitHub e avisa por push quem ainda está numa
-- versão anterior e não desligou "Atualizações do app" em
-- Configurações → Notificações.
--
-- Dedupe por (versão, token): cada aparelho recebe no máximo um
-- aviso por versão. Throttle de 10 min entre checagens gravado em
-- app_update_checks. A chamada do cron não leva segredo — o pior
-- abuso possível é adiantar o aviso que sairia de qualquer jeito.
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor e rode, e
-- reimplante a Edge Function `enviar-push` com o código novo
-- (docs/notificacoes-push.md). Idempotente: pode rodar de novo.
-- ============================================================================

-- Preferência "Atualizações do app" (ligada por padrão).
alter table public.notification_preferences
  add column if not exists updates boolean not null default true;

-- Versão instalada em cada aparelho: o servidor só avisa quem
-- está atrás da release. Token antigo sem versão também avisa.
alter table public.push_tokens
  add column if not exists app_version text;

-- Dedupe do aviso: um por aparelho e versão.
create table if not exists public.app_update_push_deliveries (
  version    text not null,
  token      text not null,
  created_at timestamptz not null default now(),
  primary key (version, token)
);

-- Throttle da checagem periódica (linha única).
create table if not exists public.app_update_checks (
  id              integer primary key check (id = 1),
  last_checked_at timestamptz,
  last_version    text
);

-- Só a Edge Function (chave secreta no servidor) mexe nestas
-- tabelas: RLS ligado e nenhuma política para usuárias.
alter table public.app_update_push_deliveries enable row level security;
alter table public.app_update_checks enable row level security;
revoke all on public.app_update_push_deliveries, public.app_update_checks
  from public, anon, authenticated;

-- Agendamento com pg_cron + pg_net (extensões gratuitas do Supabase).
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'superar-atualizacao-app') then
    perform cron.unschedule('superar-atualizacao-app');
  end if;
  perform cron.schedule(
    'superar-atualizacao-app',
    '*/15 * * * *',
    $job$
    select net.http_post(
      url := 'https://vmucpzevspztfbajfctl.supabase.co/functions/v1/enviar-push',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"type": "app_update_check"}'::jsonb
    )
    $job$
  );
end $$;
