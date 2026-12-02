# Backup e restauração do banco do sistema de Carreiras

Banco: Supabase `meritum-sensiveis`. Regras do banco em `SUPABASE.md`. **Nenhuma chave neste arquivo.**

## Como o backup funciona

Repositório **privado** `hotelcolonial/meritum-backups`, workflow `.github/workflows/backup.yml`:

- roda todo dia às **03:17 (Brasília)** e também pelo botão *Actions → Backup diário cifrado → Run workflow*;
- `pg_dump` (PostgreSQL 17) dos schemas `public` e `supabase_migrations`, **formato custom**. A saída é dividida
  por um *named pipe* (em memória) entre um `pg_restore` num **Postgres 17 temporário** (service container
  `postgres:17` do próprio job) e o `age`, que cifra com a chave **pública**. O dump sem cifra nunca é gravado em
  disco nem enviado;
- **verificação de restauração, todo dia**: no banco restaurado, confere que existem as 20 tabelas, todas com RLS,
  que `unidades` e `setores` têm linhas e que o histórico de migrations veio junto. Se a restauração ou qualquer
  conferência falhar, o `.age` é apagado, **nada é enviado** e o job falha. O Postgres temporário some com o job;
- só depois disso, guarda `meritum-AAAA-MM-DD.dump.age` como *artifact* `meritum-backup-AAAA-MM-DD`, por **30 dias**;
- por fim, `select count(*) from unidades`, para o projeto gratuito não pausar por inatividade (roda mesmo que o
  backup falhe);
- qualquer falha faz o job falhar, e o GitHub avisa por e-mail;
- os logs não mostram URL, host, usuário, senha nem dados: só "ok"/"falhou". Host, usuário e ref do projeto também
  ficam mascarados, e as mensagens de erro saem sem aspas, IPs nem hosts.

Um run verde já é, portanto, um teste de restauração daquele backup. O que o GitHub não testa é a **decifragem**,
porque a chave privada nunca vai para lá: ela é testada à parte (passo 2 abaixo).

Secrets do repositório (*Settings → Secrets and variables → Actions*):

| Secret | O que é |
|---|---|
| `SUPABASE_DB_URL` | URL do Postgres pelo **session pooler** (porta 5432, IPv4: os runners do GitHub não têm IPv6) |
| `AGE_PUBLIC_KEY` | chave **pública** do age (`age1...`). Só cifra; não decifra nada |

A chave **privada** (`AGE-SECRET-KEY-1...`) **não fica no GitHub nem no computador**: duas cópias guardadas
(Raquel e Sr. Alício). Sem ela, nenhum backup pode ser decifrado. Ao trocar a senha do banco, atualizar
`SUPABASE_DB_URL` no `.env.local` e no secret do GitHub.

## Restaurar

Precisa de: a chave privada, Node.js e este repositório (`npm install`), e as ferramentas do **PostgreSQL 17**
(`pg_restore` e `psql`). O Controle de Aplicativo do Windows desta máquina bloqueia executáveis baixados (o
Supabase CLI e módulos nativos foram bloqueados): restaurar num computador ou ambiente que permita (Linux ou macOS
com `postgresql-client-17`, Docker com a imagem `postgres:17`, ou os binários oficiais para Windows em
<https://www.enterprisedb.com/download-postgresql-binaries>, conferindo o SHA-256 publicado).

### 1. Baixar o backup

Repositório `meritum-backups` → **Actions** → o run do dia (verde) → seção **Artifacts** →
`meritum-backup-AAAA-MM-DD`. Vem um `.zip`; extraia o `meritum-AAAA-MM-DD.dump.age`.

### 2. Decifrar (funciona nesta máquina: só JavaScript, sem executáveis)

Com a chave privada num arquivo temporário (por exemplo, `chave.txt`, fora de qualquer repositório):

```
npm run jobs:decifrar-backup -- meritum-AAAA-MM-DD.dump.age chave.txt meritum.dump
```

O script usa a biblioteca oficial do age em JavaScript e confere que o resultado é um dump do `pg_dump` (formato
custom). Com o executável do age, o equivalente é `age -d -i chave.txt -o meritum.dump meritum-AAAA-MM-DD.dump.age`.

`meritum.dump` **não está cifrado**: apague-o (e o `chave.txt`) logo depois de usar.

### 3a. Restaurar num Postgres local (opcional: o workflow já faz isso todo dia)

```
initdb -D teste-pg -U postgres -A trust --encoding=UTF8 --no-locale
pg_ctl -D teste-pg -o "-p 54329" -l teste-pg.log start
psql -h localhost -p 54329 -U postgres -c "create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;"
psql -h localhost -p 54329 -U postgres -c "drop schema public;"
pg_restore -h localhost -p 54329 -U postgres -d postgres --no-owner --exit-on-error meritum.dump
psql -h localhost -p 54329 -U postgres -c "select count(*) from pg_tables where schemaname = 'public';"   -- 20
psql -h localhost -p 54329 -U postgres -c "select nome from unidades order by nome;"                       -- 2 unidades
psql -h localhost -p 54329 -U postgres -c "select count(*) from setores;"                                  -- 5 setores
pg_ctl -D teste-pg stop
```

Depois, apagar a pasta `teste-pg`, o `meritum.dump` e o `chave.txt`.

Por que esses passos: os papéis `anon`, `authenticated` e `service_role` existem no Supabase, mas no Postgres local
precisam ser criados antes, porque o dump guarda os `GRANT`/`REVOKE`. O dump traz `CREATE SCHEMA public` (o schema
foi pedido explicitamente ao `pg_dump`), então o `public` vazio do banco novo é removido antes. `--no-owner`: o dono
local é `postgres`.

### 3b. Restauração de verdade (projeto Supabase novo, ou substituir o banco inteiro)

1. Criar o projeto (se for novo) e pegar a URL do **session pooler** (porta 5432).
2. Remover o `public` vazio (o dump o recria, com as permissões certas) e restaurar:
   ```
   psql "<URL do session pooler>" -c "drop schema public cascade;"
   pg_restore --dbname="<URL do session pooler>" --no-owner --exit-on-error meritum.dump
   ```
   **Atenção:** `drop schema public cascade` apaga tudo o que estiver no `public`. Só num projeto novo ou num banco
   que se quer substituir inteiro pelo backup. Se o schema `supabase_migrations` já existir no projeto, remova-o
   também (`drop schema supabase_migrations cascade;`) antes do `pg_restore`.
3. Conferir: as consultas do passo 3a, e que RLS e permissões vieram junto:
   ```
   select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;          -- 0
   select count(*) from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated');            -- 0
   ```
4. Projeto novo: trocar `SUPABASE_URL` e `SUPABASE_SECRET_KEY` na Hostinger e no `.env.local`, e
   `SUPABASE_DB_URL` no `.env.local` e no secret do `meritum-backups`. Rodar `npm run test:supabase` (cria e apaga
   os próprios dados de teste) para conferir o sistema inteiro.

As sessões (`sessoes`) também voltam do backup: quem estava logado continua até a validade de 8 horas. Para
derrubar todas: `delete from sessoes;`.
