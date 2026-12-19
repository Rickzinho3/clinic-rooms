-- ============================================================================
-- Superar — Chat: correção da função do resumo da lista (1.16.3)
-- ----------------------------------------------------------------------------
-- A função instalada no banco ficou com c.tipo, coluna que não existe
-- em chat_conversations (a coluna real é kind, desde
-- 20261214101500_chat.sql) — o app mostrava 42703 ao abrir a lista.
-- Como plpgsql só valida coluna na execução, o create passou e o erro
-- só apareceu no uso. Esta migration recria a função com as colunas
-- reais (kind, display_name, avatar_path) e confere o corpo gravado
-- no fim, falhando na hora se voltar coluna traduzida.
-- Idempotente: pode rodar de novo. NÃO rode migrations antigas do
-- chat depois desta.
-- ============================================================================

alter table public.profiles
  add column if not exists avatar_path text;
alter table public.chat_messages
  add column if not exists deleted_at timestamptz;
alter table public.chat_messages
  add column if not exists attachment_path text;
alter table public.chat_messages
  add column if not exists file_name text;
alter table public.chat_participants
  add column if not exists cleared_at timestamptz;

-- Última mensagem e não lidas leem por (conversa, horário, id): o
-- índice antigo (conversation_id, created_at) ganha o desempate por
-- id que a ordenação da prévia usa.
create index if not exists chat_messages_conversation_created_id_idx
  on public.chat_messages (conversation_id, created_at desc, id desc);

create or replace function public.chat_conversation_summaries()
returns table (
  conversation_id uuid,
  kind text,
  other_person_id uuid,
  cleared_at timestamptz,
  unread_count bigint,
  participants_read_at jsonb,
  last_message jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.'
      using errcode = '42501';
  end if;

  return query
  select
    c.id,
    c.kind,
    case
      when c.kind = 'direta' then (
        select cp2.user_id
        from public.chat_participants cp2
        where cp2.conversation_id = c.id
          and cp2.user_id <> auth.uid()
        limit 1
      )
    end,
    mine.cleared_at,
    (
      select count(*)
      from public.chat_messages m
      where m.conversation_id = c.id
        and m.sender_id <> auth.uid()
        and m.deleted_at is null
        and (
          greatest(mine.last_read_at, mine.cleared_at) is null
          or m.created_at > greatest(mine.last_read_at, mine.cleared_at)
        )
    ),
    (
      select coalesce(
        jsonb_object_agg(cp3.user_id::text, cp3.last_read_at),
        '{}'::jsonb
      )
      from public.chat_participants cp3
      where cp3.conversation_id = c.id
    ),
    (
      select jsonb_build_object(
        'id', m.id,
        'sender_id', m.sender_id,
        'sender_name', p.display_name,
        'sender_role', p.role,
        'sender_avatar_path', p.avatar_path,
        'kind', m.kind,
        'body', m.body,
        'deleted_at', m.deleted_at,
        'attachment_path', m.attachment_path,
        'file_name', m.file_name,
        'payload', m.payload,
        'created_at', m.created_at
      )
      from public.chat_messages m
      left join public.profiles p on p.id = m.sender_id
      where m.conversation_id = c.id
        and (mine.cleared_at is null or m.created_at > mine.cleared_at)
      order by m.created_at desc, m.id desc
      limit 1
    )
  from public.chat_participants mine
  join public.chat_conversations c on c.id = mine.conversation_id
  where mine.user_id = auth.uid();
end;
$$;

revoke execute on function public.chat_conversation_summaries()
  from public, anon;
grant execute on function public.chat_conversation_summaries()
  to authenticated;

notify pgrst, 'reload schema';

-- Validação: o corpo gravado precisa usar as colunas reais e nenhuma
-- traduzida. Se falhar aqui, a função NÃO ficou corrigida.
do $$
declare
  v_src text;
begin
  select prosrc into v_src
  from pg_proc
  where pronamespace = 'public'::regnamespace
    and proname = 'chat_conversation_summaries';
  if v_src is null then
    raise exception 'chat_conversation_summaries não foi criada';
  end if;
  if v_src like '%c.tipo%' or v_src like '%p.nome%' or v_src like '%p.avatar_url%' then
    raise exception 'chat_conversation_summaries ainda usa coluna traduzida (tipo/nome/avatar_url)';
  end if;
  if v_src not like '%c.kind%' then
    raise exception 'chat_conversation_summaries sem c.kind no corpo';
  end if;
end;
$$;
