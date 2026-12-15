-- ============================================================================
-- Entre Salas — Chat: limpar conversa só para mim (0.30.0)
-- ----------------------------------------------------------------------------
-- Rodar DEPOIS das migrations anteriores do chat (em especial a
-- 20261214113000_chat_correcoes, que fechou o update de
-- chat_participants por coluna). Idempotente.
-- NÃO rode migrations antigas do chat depois desta.
--
-- Estilo WhatsApp: limpar NÃO apaga mensagem nenhuma. As mensagens
-- continuam no servidor e visíveis para as outras participantes; o
-- que muda é só um marco por participante (cleared_at na própria
-- linha de chat_participants) — o app esconde, para quem limpou, as
-- mensagens até esse instante. Como o marco mora no banco, ele vale
-- em qualquer aparelho em que a pessoa entrar. Limpar também marca a
-- conversa como lida até o mesmo instante (last_read_at avança junto,
-- nunca volta). Nenhum dado de paciente.
-- ============================================================================

-- Marco de limpeza por participante; null = nunca limpou.
alter table public.chat_participants
  add column if not exists cleared_at timestamptz;

comment on column public.chat_participants.cleared_at is
  'Limpar conversa só para mim: o app esconde desta participante as '
  'mensagens até este instante. Nada é apagado do servidor.';

-- Update continua só nas colunas de marco da própria linha: a policy
-- chat_participants_update_own (própria linha + is_active_user, da
-- 20261214113000) segue valendo sem mudança — aqui só entra a coluna
-- nova no grant, sem abrir conversation_id/user_id/joined_at.
revoke update on public.chat_participants from authenticated;
grant update (last_read_at, cleared_at)
  on public.chat_participants to authenticated;

-- Limpar pelo app é só por esta RPC: exige usuária ativa e
-- participação na conversa, grava o marco na própria linha e o
-- devolve para o app aplicar na hora.
create or replace function public.clear_chat_conversation(
  p_conversation_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cleared_at timestamptz;
begin
  if not public.is_active_user() then
    raise exception 'É preciso estar ativa para usar o chat.'
      using errcode = '42501';
  end if;
  update public.chat_participants
  set cleared_at = now(),
      last_read_at = greatest(last_read_at, now())
  where conversation_id = p_conversation_id
    and user_id = auth.uid()
  returning cleared_at into v_cleared_at;
  if v_cleared_at is null then
    raise exception 'Conversa não encontrada ou você não participa dela.'
      using errcode = '42501';
  end if;
  return v_cleared_at;
end;
$$;

revoke execute on function public.clear_chat_conversation(uuid)
  from public, anon;
grant execute on function public.clear_chat_conversation(uuid)
  to authenticated;

notify pgrst, 'reload schema';
