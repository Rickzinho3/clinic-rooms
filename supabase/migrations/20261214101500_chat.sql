-- ============================================================================
-- Entre Salas — Chat da equipe (0.11.0)
-- ----------------------------------------------------------------------------
-- Conversa da equipe (todas as profissionais ativas) + conversas diretas
-- entre duas pessoas. Sem nenhum dado de paciente, como todo o app:
-- a mensagem guarda só autora, conversa, texto e horário.
--
-- Preparado para o futuro pedido de troca pelo chat: chat_messages.kind
-- aceita 'troca' ligado a um room_exchanges (exchange_id). Hoje o app só
-- envia kind='texto' — a RLS barra 'troca' por insert direto; quando a
-- funcionalidade nascer, ela entra por RPC security definer que cria o
-- pedido e a mensagem juntos, e o aceite acontece na conversa.
--
-- Como aplicar: cole este arquivo inteiro no SQL Editor do Supabase
-- (projeto entre-salas) e rode, ou use a CLI (`supabase db push`).
-- Idempotente: pode rodar de novo sem duplicar nada.
-- ============================================================================

create table if not exists public.chat_conversations (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('equipe', 'direta')),
  -- Par ordenado "uuid-menor:uuid-maior" nas diretas; null na equipe.
  direct_key      text unique,
  created_by      uuid references public.profiles (id) on delete set null,
  last_message_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((kind = 'direta') = (direct_key is not null))
);
-- Uma única conversa da equipe.
create unique index if not exists chat_conversations_equipe_key
  on public.chat_conversations (kind) where kind = 'equipe';

create table if not exists public.chat_participants (
  conversation_id uuid not null
    references public.chat_conversations (id) on delete cascade,
  user_id         uuid not null
    references public.profiles (id) on delete cascade,
  last_read_at    timestamptz,
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists chat_participants_user_idx
  on public.chat_participants (user_id);

create table if not exists public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.chat_conversations (id) on delete cascade,
  sender_id       uuid not null
    references public.profiles (id) on delete restrict,
  kind            text not null default 'texto'
                  check (kind in ('texto', 'troca')),
  body            text check (body is null or char_length(btrim(body)) between 1 and 2000),
  -- Futuro: mensagem de pedido de troca aponta para o pedido real.
  exchange_id     uuid references public.room_exchanges (id) on delete set null,
  payload         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  check (kind <> 'texto' or body is not null),
  check (kind <> 'troca' or exchange_id is not null)
);
create index if not exists chat_messages_conversation_idx
  on public.chat_messages (conversation_id, created_at);

-- Participante? (security definer para a RLS não recursar nas tabelas)
create or replace function public.is_chat_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_participants cp
    where cp.conversation_id = p_conversation_id
      and cp.user_id = auth.uid()
  );
$$;

-- Garante a conversa da equipe e inclui todas as profissionais ativas
-- (quem entrou depois da criação entra na próxima abertura do chat).
create or replace function public.ensure_team_chat()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.' using errcode = '42501';
  end if;
  insert into public.chat_conversations (kind, created_by)
  values ('equipe', auth.uid())
  on conflict (kind) where kind = 'equipe' do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.chat_conversations where kind = 'equipe';
  end if;
  insert into public.chat_participants (conversation_id, user_id)
  select v_id, p.id from public.profiles p where p.status = 'ativo'
  on conflict do nothing;
  return v_id;
end;
$$;

-- Garante a conversa direta com outra profissional ativa.
create or replace function public.ensure_direct_chat(p_other_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_key text;
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.' using errcode = '42501';
  end if;
  if p_other_id is null or p_other_id = auth.uid() then
    raise exception 'Escolha outra profissional para conversar.' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_other_id and p.status = 'ativo'
  ) then
    raise exception 'Profissional não encontrada ou inativa.' using errcode = '23514';
  end if;
  v_key := least(auth.uid()::text, p_other_id::text)
        || ':' || greatest(auth.uid()::text, p_other_id::text);
  insert into public.chat_conversations (kind, direct_key, created_by)
  values ('direta', v_key, auth.uid())
  on conflict (direct_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.chat_conversations where direct_key = v_key;
  end if;
  insert into public.chat_participants (conversation_id, user_id)
  values (v_id, auth.uid()), (v_id, p_other_id)
  on conflict do nothing;
  return v_id;
end;
$$;

-- Última mensagem + leitura da autora, na mesma transação do insert.
create or replace function public.touch_chat_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chat_conversations
  set last_message_at = new.created_at, updated_at = now()
  where id = new.conversation_id;
  update public.chat_participants
  set last_read_at = new.created_at
  where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end;
$$;

drop trigger if exists chat_messages_touch on public.chat_messages;
create trigger chat_messages_touch
  after insert on public.chat_messages
  for each row execute function public.touch_chat_conversation();

-- RLS: só participantes leem; mensagem nasce só da própria autora e só
-- como texto (troca, no futuro, nasce por RPC). Conversa/participante
-- só nascem pelas funções ensure_*.
alter table public.chat_conversations enable row level security;
alter table public.chat_participants enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists chat_conversations_select on public.chat_conversations;
create policy chat_conversations_select on public.chat_conversations
  for select to authenticated
  using (public.is_active_user() and public.is_chat_participant(id));

drop policy if exists chat_participants_select on public.chat_participants;
create policy chat_participants_select on public.chat_participants
  for select to authenticated
  using (public.is_active_user() and public.is_chat_participant(conversation_id));

drop policy if exists chat_participants_update_own on public.chat_participants;
create policy chat_participants_update_own on public.chat_participants
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists chat_messages_select on public.chat_messages;
create policy chat_messages_select on public.chat_messages
  for select to authenticated
  using (public.is_active_user() and public.is_chat_participant(conversation_id));

drop policy if exists chat_messages_insert on public.chat_messages;
create policy chat_messages_insert on public.chat_messages
  for insert to authenticated
  with check (
    public.is_active_user()
    and sender_id = auth.uid()
    and kind = 'texto'
    and exchange_id is null
    and public.is_chat_participant(conversation_id)
  );

drop policy if exists chat_messages_delete_own on public.chat_messages;
create policy chat_messages_delete_own on public.chat_messages
  for delete to authenticated
  using (sender_id = auth.uid() or public.is_admin());

revoke all on
  public.chat_conversations, public.chat_participants, public.chat_messages
from public, anon;
grant select on public.chat_conversations to authenticated;
grant select, update on public.chat_participants to authenticated;
grant select, insert, delete on public.chat_messages to authenticated;

revoke execute on function public.is_chat_participant(uuid) from public, anon;
revoke execute on function public.ensure_team_chat() from public, anon;
revoke execute on function public.ensure_direct_chat(uuid) from public, anon;
revoke execute on function public.touch_chat_conversation()
  from public, anon, authenticated;
grant execute on function public.is_chat_participant(uuid) to authenticated;
grant execute on function public.ensure_team_chat() to authenticated;
grant execute on function public.ensure_direct_chat(uuid) to authenticated;

-- Realtime: mensagens e conversas ao vivo (a RLS continua valendo).
do $$
declare
  v_table text;
begin
  foreach v_table in array array['chat_messages', 'chat_conversations']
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
