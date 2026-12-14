-- ============================================================================
-- Entre Salas — Chat: card da minha próxima reserva (0.15.0)
-- ----------------------------------------------------------------------------
-- Rodar por ÚLTIMO, depois de todas as migrations anteriores do chat
-- (20261214101500, 20261214113000, 20261214111500, 20261214120000 e
-- 20261214123000; se rodou o SQL único/final + fotos, é só este).
-- Idempotente. NÃO rode migrations antigas do chat depois desta: elas
-- reabririam as falhas fechadas na auditoria 0.12.1 e desfariam
-- grants/policies (inclusive o kind novo abaixo).
--
-- O que entra:
-- 1. chat_messages.kind ganha 'reserva': card de agendamento enviado
--    pela ação "Minha próxima reserva" do botão + do chat.
-- 2. O card NÃO nasce por insert direto (a policy continua só
--    kind='texto' e o grant não inclui payload): nasce só pela RPC
--    send_chat_booking_card, que valida participante ativa, reserva
--    confirmada e futura DA PRÓPRIA remetente, e monta o payload a
--    partir do banco (profissional, sala, modalidade, dia/horário).
--    Ninguém forja card de outra profissional nem de reserva alheia.
--    Sem nenhum dado de paciente, como todo o app.
-- 3. Apagar o card funciona como texto/foto: soft delete limpa corpo,
--    payload e anexo; todas veem "Mensagem apagada", ao vivo.
--    kind='troca' continua barrado por insert direto.
-- ============================================================================

-- 1. kind 'reserva' ------------------------------------------------------------
-- A check original do kind nasceu sem nome explícito; remove qualquer
-- check que restrinja kind e recria com nome, incluindo 'reserva'.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%kind%texto%troca%'
  loop
    execute format(
      'alter table public.chat_messages drop constraint %I',
      v_constraint.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_kind_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_kind_check
      check (kind in ('texto', 'troca', 'reserva'));
  end if;
  -- Card de reserva vivo precisa do payload com a reserva; apagado,
  -- o payload é limpo pelo soft delete (check de apagada já cobre
  -- corpo/anexo; aqui cobre o payload).
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.chat_messages'::regclass
      and conname = 'chat_messages_reserva_payload_check'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_reserva_payload_check
      check (
        kind <> 'reserva'
        or deleted_at is not null
        or payload ? 'booking_id'
      );
  end if;
end $$;

-- 2. RPC que envia o card (único caminho) --------------------------------------
create or replace function public.send_chat_booking_card(
  p_conversation_id uuid,
  p_booking_id uuid,
  p_reply_to_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking record;
  v_message_id uuid;
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.'
      using errcode = '42501';
  end if;
  if not public.is_chat_participant(p_conversation_id) then
    raise exception 'Você não participa desta conversa.'
      using errcode = '42501';
  end if;
  if p_reply_to_id is not null
     and not public.is_chat_message_in_conversation(
       p_reply_to_id, p_conversation_id) then
    raise exception 'A mensagem citada não é desta conversa.'
      using errcode = '42501';
  end if;

  -- Só a própria reserva, confirmada e ainda por acontecer. Os dados
  -- do card vêm do banco, nunca do aparelho.
  select
    b.id,
    b.starts_at,
    b.ends_at,
    p.display_name as professional_name,
    r.name as room_name,
    t.name as room_type_name
  into v_booking
  from public.bookings b
  join public.profiles p on p.id = b.professional_id
  join public.rooms r on r.id = b.room_id
  join public.room_types t on t.id = b.room_type_id
  where b.id = p_booking_id
    and b.professional_id = auth.uid()
    and b.status = 'confirmada'
    and b.ends_at > now();

  if v_booking.id is null then
    raise exception
      'Reserva não encontrada, cancelada, já encerrada ou de outra profissional.'
      using errcode = '42501';
  end if;

  insert into public.chat_messages (
    conversation_id, sender_id, kind, body, payload, reply_to_id
  ) values (
    p_conversation_id,
    auth.uid(),
    'reserva',
    null,
    jsonb_build_object(
      'booking_id', v_booking.id,
      'professional_name', v_booking.professional_name,
      'room_name', v_booking.room_name,
      'room_type_name', v_booking.room_type_name,
      'starts_at', v_booking.starts_at,
      'ends_at', v_booking.ends_at
    ),
    p_reply_to_id
  )
  returning id into v_message_id;

  return v_message_id;
end;
$$;

revoke execute on function
  public.send_chat_booking_card(uuid, uuid, uuid)
  from public, anon;
grant execute on function
  public.send_chat_booking_card(uuid, uuid, uuid)
  to authenticated;

-- 3. Apagar também vale para o card --------------------------------------------
create or replace function public.delete_chat_message(p_message_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted_at timestamptz;
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.'
      using errcode = '42501';
  end if;
  update public.chat_messages
  set body = null,
      payload = '{}'::jsonb,
      attachment_path = null,
      attachment_width = null,
      attachment_height = null,
      deleted_at = now()
  where id = p_message_id
    and sender_id = auth.uid()
    and kind in ('texto', 'reserva')
    and deleted_at is null
  returning deleted_at into v_deleted_at;
  if v_deleted_at is null then
    raise exception 'Mensagem não encontrada, já apagada ou de outra pessoa.'
      using errcode = '42501';
  end if;
  return v_deleted_at;
end;
$$;

revoke execute on function public.delete_chat_message(uuid)
  from public, anon;
grant execute on function public.delete_chat_message(uuid) to authenticated;

-- Força o PostgREST a recarregar o cache de schema (kind/RPC novos).
notify pgrst, 'reload schema';
