-- Sistema de Carreiras (Canal de Ética, avaliações NR-1, cadastros e vagas).
-- Regras: src/lib/jobs/SUPABASE.md. O navegador nunca fala com o Supabase: só o servidor do site, com a chave
-- secreta (papel service_role). Os papéis anon e authenticated não têm acesso a nada.
--
-- Datas sem hora (tipo date) onde a hora poderia identificar alguém. Nenhuma tabela tem created_at automático.

set check_function_bodies = off;

/* ---------------------------------------------------------------- Cadastros */

create table public.unidades (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(btrim(nome)) > 0)
);

create table public.setores (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(btrim(nome)) > 0)
);

create table public.lideres (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) > 0),
  unidade_id uuid not null references public.unidades (id),
  setor_id uuid not null references public.setores (id),
  cargo text not null default ''
);

create table public.colaboradores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) > 0),
  -- Só dígitos (11)
  cpf text not null unique check (cpf ~ '^[0-9]{11}$'),
  unidade_id uuid not null references public.unidades (id),
  setor_id uuid not null references public.setores (id),
  cargo text not null,
  lider_id uuid references public.lideres (id) on delete set null,
  ativo boolean not null default true,
  -- Conferida no primeiro acesso
  data_admissao date,
  -- argon2id; nulo até o primeiro acesso
  senha_hash text,
  -- Senha temporária (redefinida pelo RH): troca obrigatória no próximo acesso
  troca_senha boolean not null default false
);

create table public.usuarios_internos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) > 0),
  email text not null unique check (email = lower(btrim(email)) and email like '%@%'),
  papel text not null check (papel in ('rh', 'diretoria')),
  -- argon2id
  senha_hash text not null,
  troca_senha boolean not null default true,
  ativo boolean not null default true
);

/* ---------------------------------------------------------------- Login e sessão */

-- Só o hash (SHA-256) do token do cookie. Sem data de criação nem de último acesso: só a validade (8 horas).
create table public.sessoes (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  colaborador_id uuid references public.colaboradores (id) on delete cascade,
  usuario_id uuid references public.usuarios_internos (id) on delete cascade,
  expira_em timestamptz not null,
  check ((colaborador_id is null) <> (usuario_id is null))
);
create index sessoes_expira_em on public.sessoes (expira_em);

-- Limite de tentativas: chave = HMAC do CPF, do e-mail ou do protocolo (nunca o valor em si)
create table public.tentativas_login (
  chave text primary key,
  falhas integer not null default 0,
  ultima_falha timestamptz not null default now(),
  bloqueado_ate timestamptz
);

/* ---------------------------------------------------------------- Vagas */

create table public.vagas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  titulo text not null check (length(btrim(titulo)) > 0),
  unidade_id uuid not null references public.unidades (id),
  setor_id uuid not null references public.setores (id),
  contrato text not null check (contrato in ('CLT', 'Temporário', 'Estágio', 'Jovem Aprendiz')),
  jornada text not null default '',
  descricao text not null,
  requisitos text[] not null default '{}',
  beneficios text[] not null default '{}',
  email text not null,
  status text not null default 'rascunho' check (status in ('rascunho', 'publicada', 'encerrada')),
  criada_em date not null,
  publicada_em date,
  encerrada_em date
);

/* ---------------------------------------------------------------- Canal de Ética */

create table public.denuncias (
  id uuid primary key default gen_random_uuid(),
  protocolo text not null unique check (protocolo ~ '^MRT-[0-9]{4}-[0-9]{6}$'),
  -- argon2id da senha de acompanhamento
  senha_hash text not null,
  categoria text not null check (categoria in ('assedio_moral', 'assedio_sexual', 'discriminacao', 'seguranca_saude', 'riscos_psicossociais', 'condutas_inadequadas', 'outro')),
  unidade_id uuid references public.unidades (id),
  setor_id uuid references public.setores (id),
  quando_data date,
  quando_frequente boolean not null default false,
  descricao text not null check (length(descricao) between 30 and 5000),
  envolvidos text not null default '',
  testemunhas text not null default '',
  destino text not null check (destino in ('rh_diretoria', 'diretoria', 'rh')),
  status text not null default 'recebida' check (status in ('recebida', 'em_analise', 'em_apuracao', 'concluida', 'arquivada')),
  -- Linha do tempo pública: [{ "status": "...", "data": "AAAA-MM-DD" }]
  historico jsonb not null default '[]',
  identificacao text not null check (identificacao in ('anonima', 'identificada')),
  -- Só nas identificadas (vem da sessão no servidor). Anônima: nenhum dado de quem enviou.
  colaborador_id uuid references public.colaboradores (id),
  -- Só a data, sem hora
  criada_em date not null,
  primeiro_retorno_em date,
  encerrada_em date,
  resposta_final text,
  check ((identificacao = 'anonima') = (colaborador_id is null))
);

create table public.mensagens_denuncia (
  id uuid primary key default gen_random_uuid(),
  denuncia_id uuid not null references public.denuncias (id),
  autor text not null check (autor in ('denunciante', 'comissao')),
  texto text not null check (length(btrim(texto)) between 1 and 5000),
  -- Só a data; a ordem dentro da denúncia (1, 2, 3...) mantém a conversa em sequência sem guardar hora
  criada_em date not null,
  ordem integer not null,
  unique (denuncia_id, ordem)
);

-- Notas internas da comissão: nunca aparecem para o denunciante
create table public.notas_denuncia (
  id uuid primary key default gen_random_uuid(),
  denuncia_id uuid not null references public.denuncias (id),
  usuario_id uuid references public.usuarios_internos (id),
  autor_nome text not null,
  texto text not null check (length(btrim(texto)) between 1 and 5000),
  em timestamptz not null default now()
);
create index notas_denuncia_denuncia on public.notas_denuncia (denuncia_id);

-- Auditoria (é a comissão, não o denunciante: data e hora). Só inserção.
create table public.auditoria_denuncia (
  id uuid primary key default gen_random_uuid(),
  denuncia_id uuid not null references public.denuncias (id),
  usuario_id uuid references public.usuarios_internos (id),
  usuario_nome text not null,
  papel text not null check (papel in ('rh', 'diretoria')),
  acao text not null check (acao in ('abriu', 'status', 'mensagem', 'nota')),
  detalhe text not null default '',
  em timestamptz not null default now()
);
create index auditoria_denuncia_denuncia on public.auditoria_denuncia (denuncia_id);

/* ---------------------------------------------------------------- Avaliações (NR-1) */

create table public.ciclos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) > 0),
  inicio date not null,
  fim date not null check (fim >= inicio),
  unidade_ids uuid[] not null check (cardinality(unidade_ids) > 0),
  status text not null default 'rascunho' check (status in ('rascunho', 'aberto', 'encerrado'))
);
-- No máximo um ciclo aberto
create unique index ciclos_um_aberto on public.ciclos ((true)) where status = 'aberto';

-- Só QUE a pessoa respondeu (e a data), para "Respondida em" e para impedir resposta dupla. Nunca ligada às respostas.
create table public.participacoes (
  ciclo_id uuid not null references public.ciclos (id),
  colaborador_id uuid not null references public.colaboradores (id),
  data date not null,
  primary key (ciclo_id, colaborador_id)
);

-- Respostas: SEM colaborador_id e SEM data/hora. Id aleatório (uuid), nunca sequencial.
create table public.respostas (
  id uuid primary key default gen_random_uuid(),
  ciclo_id uuid not null references public.ciclos (id),
  lider_id uuid references public.lideres (id),
  unidade_id uuid not null references public.unidades (id),
  setor_id uuid not null references public.setores (id),
  pergunta_id text not null check (pergunta_id ~ '^[a-z_]+[0-9]+$'),
  valor smallint not null check (valor between 1 and 5)
);
create index respostas_ciclo on public.respostas (ciclo_id);

-- Comentários: separados das respostas, também sem colaborador_id e sem data/hora
create table public.comentarios (
  id uuid primary key default gen_random_uuid(),
  ciclo_id uuid not null references public.ciclos (id),
  lider_id uuid references public.lideres (id),
  unidade_id uuid not null references public.unidades (id),
  setor_id uuid not null references public.setores (id),
  valor text not null check (length(btrim(valor)) between 1 and 1000)
);
create index comentarios_ciclo on public.comentarios (ciclo_id);

/* ---------------------------------------------------------------- Ações de melhoria */

create table public.acoes (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) > 0),
  dimensao_id text,
  unidade_id uuid references public.unidades (id),
  responsavel text not null default '',
  prazo date,
  status text not null default 'planejada' check (status in ('planejada', 'em_andamento', 'concluida')),
  publicada boolean not null default false
);
