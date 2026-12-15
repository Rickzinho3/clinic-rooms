-- ============================================================================
-- Superar — Chat: fotos até 25 MB (1.3.2)
-- ----------------------------------------------------------------------------
-- "Tirar foto" estourava o limite antigo de 5 MB em qualquer foto de
-- câmera atual. Sobe o teto do bucket privado chat-fotos para 25 MB.
-- Idempotente: pode rodar de novo. Rodar no SQL Editor do Supabase;
-- sem esta migration, fotos acima de 5 MB continuam recusadas pelo
-- servidor mesmo com o app atualizado.
-- ============================================================================

update storage.buckets
set file_size_limit = 26214400
where id = 'chat-fotos';
