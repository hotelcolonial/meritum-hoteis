-- Configurações do RH (Painel interno > Configurações): privacidade (encarregado e prazos de guarda, que aparecem
-- no Aviso de Privacidade), prazos do Canal de Ética e versões do questionário das avaliações. Toda alteração
-- entra no histórico (quem, quando, o que mudou), na mesma transação, pelas funções configuracoes_salvar e
-- questionario_salvar. Regras em src/lib/jobs/configuracoes.ts.

/* ---------------------------------------------------------------- Tabelas */

-- Uma linha só (id = 1)
create table public.configuracoes (
  id smallint primary key default 1 check (id = 1),
  encarregado_nome text not null check (length(btrim(encarregado_nome)) between 2 and 200),
  encarregado_email text not null check (encarregado_email = lower(btrim(encarregado_email)) and encarregado_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(encarregado_email) <= 200),
  -- Guarda do cadastro após o desligamento e de avaliações e denúncias após a conclusão (anos)
  guarda_cadastro_anos integer not null check (guarda_cadastro_anos between 1 and 50),
  guarda_avaliacoes_anos integer not null check (guarda_avaliacoes_anos between 1 and 50),
  -- Canal de Ética: prazos do primeiro retorno e da conclusão (dias), usados no indicador "Atrasada"
  prazo_retorno_dias integer not null check (prazo_retorno_dias between 1 and 365),
  prazo_conclusao_dias integer not null check (prazo_conclusao_dias between 1 and 730),
  -- Versão do Aviso de Privacidade em vigor: sobe (1.0 → 1.1) a cada mudança do encarregado ou dos prazos de guarda
  aviso_versao text not null check (aviso_versao ~ '^[0-9]+\.[0-9]+$'),
  aviso_versao_em date not null,
  check (prazo_conclusao_dias >= prazo_retorno_dias)
);

-- Cada alteração do questionário cria uma versão nova (as antigas nunca mudam). Formato: o de Dimensao[] em
-- src/lib/jobs/questionario.ts. Perguntas nunca são apagadas, só desativadas (os ids ficam nas respostas).
create table public.questionario_versoes (
  versao integer primary key check (versao >= 1),
  dimensoes jsonb not null check (jsonb_typeof(dimensoes) = 'array' and jsonb_array_length(dimensoes) > 0),
  criada_em timestamptz not null default now()
);

-- Histórico das alterações (é o RH alterando configurações, não dado de colaborador: data e hora)
create table public.configuracoes_historico (
  id uuid primary key default gen_random_uuid(),
  em timestamptz not null default now(),
  usuario_id uuid references public.usuarios_internos (id) on delete set null,
  usuario_nome text not null,
  secao text not null check (secao in ('privacidade', 'canal', 'questionario')),
  -- [{ "campo": "...", "de": "...", "para": "..." }]
  mudancas jsonb not null check (jsonb_typeof(mudancas) = 'array' and jsonb_array_length(mudancas) > 0)
);
create index configuracoes_historico_em on public.configuracoes_historico (em desc);

/* ---------------------------------------------------------------- Valores iniciais */

insert into public.configuracoes (encarregado_nome, encarregado_email, guarda_cadastro_anos, guarda_avaliacoes_anos,
                                  prazo_retorno_dias, prazo_conclusao_dias, aviso_versao, aviso_versao_em)
values ('Setor de Recursos Humanos', 'rh@meritumhoteis.com.br', 5, 5, 7, 30, '1.0', '2026-12-02');

-- Versão 1: as perguntas atuais (QUESTIONARIO_INICIAL em configuracoes.ts)
insert into public.questionario_versoes (versao, dimensoes) values (1, '[{"id":"carga","nome":"Carga de trabalho","perguntas":[{"id":"carga_1","texto":"Consigo terminar minhas tarefas dentro do horário de trabalho.","negativa":false,"ativa":true},{"id":"carga_2","texto":"O ritmo de trabalho é intenso demais para o tempo disponível.","negativa":true,"ativa":true},{"id":"carga_3","texto":"Faço horas extras com frequência.","negativa":true,"ativa":true}]},{"id":"autonomia","nome":"Autonomia","perguntas":[{"id":"autonomia_1","texto":"Tenho liberdade para decidir como fazer meu trabalho.","negativa":false,"ativa":true},{"id":"autonomia_2","texto":"Posso dar opinião sobre mudanças que afetam meu setor.","negativa":false,"ativa":true}]},{"id":"clareza","nome":"Clareza de função","perguntas":[{"id":"clareza_1","texto":"Sei exatamente o que é esperado de mim.","negativa":false,"ativa":true},{"id":"clareza_2","texto":"Recebo orientações contraditórias de pessoas diferentes.","negativa":true,"ativa":true}]},{"id":"apoio","nome":"Apoio dos colegas","perguntas":[{"id":"apoio_1","texto":"Posso contar com meus colegas quando preciso de ajuda.","negativa":false,"ativa":true},{"id":"apoio_2","texto":"Existe um bom clima de convivência no meu setor.","negativa":false,"ativa":true}]},{"id":"reconhecimento","nome":"Reconhecimento","perguntas":[{"id":"reconhecimento_1","texto":"Meu trabalho é reconhecido.","negativa":false,"ativa":true},{"id":"reconhecimento_2","texto":"Sinto que tenho oportunidade de crescer aqui.","negativa":false,"ativa":true}]},{"id":"respeito","nome":"Respeito e assédio","perguntas":[{"id":"respeito_1","texto":"Sou tratado com respeito no trabalho.","negativa":false,"ativa":true},{"id":"respeito_2","texto":"Já presenciei ou sofri humilhações, gritos ou ameaças no trabalho.","negativa":true,"ativa":true},{"id":"respeito_3","texto":"Sinto que posso relatar um problema sem medo de retaliação.","negativa":false,"ativa":true}]},{"id":"equilibrio","nome":"Equilíbrio e saúde","perguntas":[{"id":"equilibrio_1","texto":"O trabalho me deixa esgotado no fim do dia.","negativa":true,"ativa":true},{"id":"equilibrio_2","texto":"Consigo descansar bem entre um turno e outro.","negativa":false,"ativa":true}]},{"id":"lideranca","nome":"Liderança imediata","sobreLider":true,"perguntas":[{"id":"lideranca_1","texto":"Meu líder me trata com respeito.","negativa":false,"ativa":true},{"id":"lideranca_2","texto":"Meu líder dá retorno claro sobre meu trabalho.","negativa":false,"ativa":true},{"id":"lideranca_3","texto":"Meu líder está disponível quando preciso.","negativa":false,"ativa":true},{"id":"lideranca_4","texto":"Meu líder trata todos da equipe de forma justa.","negativa":false,"ativa":true},{"id":"lideranca_5","texto":"Meu líder me ajuda a resolver problemas.","negativa":false,"ativa":true}]}]'::jsonb);

-- Cada ciclo guarda a versão do questionário que usou (fixada ao abrir); os ciclos existentes usaram a versão 1
alter table public.ciclos add column questionario_versao integer not null default 1 references public.questionario_versoes (versao);

/* ---------------------------------------------------------------- Funções (só o service_role executa) */

-- Grava uma seção ('privacidade' ou 'canal') e o histórico, na mesma transação. Só RH ativo.
-- Privacidade: sobe a versão do Aviso de Privacidade (nova ciência de todos no próximo acesso).
create function public.configuracoes_salvar(p_usuario uuid, p_secao text, p_valores jsonb, p_mudancas jsonb)
returns public.configuracoes
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_nome text;
  v_atual configuracoes;
  v_nova configuracoes;
  v_versao text;
begin
  select nome into v_nome from usuarios_internos where id = p_usuario and papel = 'rh' and ativo;
  if v_nome is null then raise exception 'sem_permissao'; end if;
  if jsonb_typeof(p_mudancas) <> 'array' or jsonb_array_length(p_mudancas) = 0 then raise exception 'sem_mudancas'; end if;
  select * into v_atual from configuracoes where id = 1 for update;
  if p_secao = 'privacidade' then
    v_versao := split_part(v_atual.aviso_versao, '.', 1) || '.' || (split_part(v_atual.aviso_versao, '.', 2)::integer + 1);
    update configuracoes set
      encarregado_nome = p_valores->>'encarregado_nome',
      encarregado_email = p_valores->>'encarregado_email',
      guarda_cadastro_anos = (p_valores->>'guarda_cadastro_anos')::integer,
      guarda_avaliacoes_anos = (p_valores->>'guarda_avaliacoes_anos')::integer,
      aviso_versao = v_versao,
      aviso_versao_em = carreiras_hoje()
    where id = 1 returning * into v_nova;
    p_mudancas := p_mudancas || jsonb_build_array(jsonb_build_object('campo', 'Versão do Aviso de Privacidade', 'de', v_atual.aviso_versao, 'para', v_versao));
  elsif p_secao = 'canal' then
    update configuracoes set
      prazo_retorno_dias = (p_valores->>'prazo_retorno_dias')::integer,
      prazo_conclusao_dias = (p_valores->>'prazo_conclusao_dias')::integer
    where id = 1 returning * into v_nova;
  else
    raise exception 'secao';
  end if;
  insert into configuracoes_historico (usuario_id, usuario_nome, secao, mudancas) values (p_usuario, v_nome, p_secao, p_mudancas);
  return v_nova;
end;
$$;

-- Nova versão do questionário e histórico, na mesma transação. Só RH ativo, sem ciclo aberto (a tabela de ciclos
-- fica travada até o fim da transação: ninguém abre um ciclo no meio) e só se ninguém salvou outra versão antes.
create function public.questionario_salvar(p_usuario uuid, p_dimensoes jsonb, p_mudancas jsonb, p_versao_atual integer)
returns public.questionario_versoes
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_nome text;
  v_ultima integer;
  v_nova questionario_versoes;
begin
  select nome into v_nome from usuarios_internos where id = p_usuario and papel = 'rh' and ativo;
  if v_nome is null then raise exception 'sem_permissao'; end if;
  if jsonb_typeof(p_mudancas) <> 'array' or jsonb_array_length(p_mudancas) = 0 then raise exception 'sem_mudancas'; end if;
  lock table ciclos in share row exclusive mode;
  if exists (select 1 from ciclos where status = 'aberto') then raise exception 'ciclo_aberto'; end if;
  lock table questionario_versoes in exclusive mode;
  select max(versao) into v_ultima from questionario_versoes;
  if v_ultima is distinct from p_versao_atual then raise exception 'versao_mudou'; end if;
  insert into questionario_versoes (versao, dimensoes) values (v_ultima + 1, p_dimensoes) returning * into v_nova;
  insert into configuracoes_historico (usuario_id, usuario_nome, secao, mudancas)
  values (p_usuario, v_nome, 'questionario',
          p_mudancas || jsonb_build_array(jsonb_build_object('campo', 'Versão do questionário', 'de', v_ultima::text, 'para', v_nova.versao::text)));
  return v_nova;
end;
$$;

/* ---------------------------------------------------------------- Permissões (como as outras tabelas) */

alter table public.configuracoes enable row level security;
alter table public.questionario_versoes enable row level security;
alter table public.configuracoes_historico enable row level security;

revoke all on public.configuracoes, public.questionario_versoes, public.configuracoes_historico from public, anon, authenticated, service_role;
-- O servidor só lê; toda escrita passa pelas funções acima (com o histórico)
grant select on public.configuracoes, public.questionario_versoes, public.configuracoes_historico to service_role;

revoke all on function public.configuracoes_salvar(uuid, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.questionario_salvar(uuid, jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.configuracoes_salvar(uuid, text, jsonb, jsonb) to service_role;
grant execute on function public.questionario_salvar(uuid, jsonb, jsonb, integer) to service_role;
