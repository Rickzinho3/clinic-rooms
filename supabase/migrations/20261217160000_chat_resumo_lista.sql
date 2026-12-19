-- ============================================================================
-- Superar — Chat: resumo da lista de conversas numa consulta só (1.16.0, corrigida na 1.16.1, 1.16.2, 1.16.3 e 1.16.4)
-- ----------------------------------------------------------------------------
-- Rodar DEPOIS das migrations anteriores do chat (em especial
-- 20261214111500 citações/apagar, 20261214123000 fotos, 20261214231500
-- arquivos e 20261215003000 limpar conversa — esta função lê
-- deleted_at, attachment_path, file_name e cleared_at). Idempotente:
-- pode rodar de novo sem duplicar nada.
-- NÃO rode migrations antigas do chat depois desta.
--
-- Antes: a lista fazia participações + conversas + participantes e,
-- por conversa, mais 2 consultas (última mensagem e contagem de não
-- lidas) — recarregado a cada mensagem que chegava. Agora a RPC
-- chat_conversation_summaries devolve tudo de uma vez, só das
-- conversas de quem chama (auth.uid()), com as mesmas regras do app:
-- prévia respeita o marco de limpar conversa, não lidas são as dos
-- outros, não apagadas, depois da leitura e do marco.
--
-- Sem esta migration rodada, o app cai para o caminho antigo sem
-- quebrar a lista (fallback em src/lib/chat.ts). Nenhum dado de
-- paciente: só profissional, sala, modalidade e horário.
-- ============================================================================

-- Schema real conferido nas migrations anteriores, coluna a coluna:
-- profiles(id, display_name, role, avatar_path) — fundação
-- 20261213230000 + foto 20261214110000; NÃO existem nome nem
-- avatar_url. chat_conversations(id, kind) e
-- chat_participants(conversation_id, user_id, last_read_at) —
-- 20261214101500, + cleared_at (20261215003000).
-- chat_messages(id, conversation_id, sender_id, kind, body, payload,
-- created_at) — 20261214101500, + deleted_at (20261214111500),
-- attachment_path (20261214123000) e file_name (arquivos).
-- Os add column if not exists deixam esta migration autossuficiente
-- se alguma delas não tiver rodado no banco.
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

-- Recria do zero: se uma versão anterior da função ficou no banco
-- com retorno ou corpo divergente (ex.: lendo c.tipo), o
-- create or replace sozinho pode não substituir (ele não troca o
-- tipo de retorno). O drop garante idempotência real: rodar esta
-- migration de novo sempre deixa a função exatamente como abaixo.
drop function if exists public.chat_conversation_summaries();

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
