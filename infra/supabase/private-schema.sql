-- Execute antes das migrations. Este projeto usa somente PostgreSQL, não a Data API.
-- Desative a Data API no painel Supabase. Não adicione lava_jato aos schemas expostos.
CREATE SCHEMA IF NOT EXISTS lava_jato;
REVOKE ALL ON SCHEMA lava_jato FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA lava_jato FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA lava_jato FROM PUBLIC, anon, authenticated;
-- Aplicável a objetos futuros criados pelo usuário postgres das migrations:
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA lava_jato
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA lava_jato
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
