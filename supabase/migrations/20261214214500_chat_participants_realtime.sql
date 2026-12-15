-- ============================================================================
-- Entre Salas — Leitura do chat em tempo real (0.25.0)
-- ----------------------------------------------------------------------------
-- Rodar DEPOIS das migrations do chat (20261214101500 e seguintes), no
-- SQL Editor do Supabase. Idempotente: rodar de novo não faz nada.
--
-- O que muda: public.chat_participants entra na publicação
-- supabase_realtime. Com isso, quando uma participante abre a conversa
-- e o app atualiza o last_read_at dela, o evento UPDATE chega ao vivo
-- no aparelho de quem enviou — o tick fica azul na hora, sem esperar
-- a reconsulta periódica que o app fazia como reserva.
--
-- Nenhuma policy nova é necessária: chat_participants_select (migration
-- 20261214101500) já permite a uma participante ativa ler as linhas dos
-- outros participantes da MESMA conversa
-- (is_active_user() and is_chat_participant(conversation_id)), e é essa
-- policy que o Realtime aplica para decidir quem recebe o evento.
-- Quem não participa da conversa não recebe nada. O update continua
-- restrito à própria linha e só na coluna last_read_at
-- (20261214113000). Nenhum dado de paciente envolvido.
-- ============================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_participants'
  ) then
    alter publication supabase_realtime
      add table public.chat_participants;
  end if;
end $$;
