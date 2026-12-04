-- Somente bancos isolados de desenvolvimento/QA. A aplicação usa lava_jato_auth.
-- O entrypoint oficial executa este arquivo apenas ao criar um volume novo.
SELECT 'CREATE DATABASE lava_jato_auth_test OWNER lava_jato'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lava_jato_auth_test')
\gexec
SELECT 'CREATE DATABASE lava_jato_auth_e2e OWNER lava_jato'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'lava_jato_auth_e2e')
\gexec
