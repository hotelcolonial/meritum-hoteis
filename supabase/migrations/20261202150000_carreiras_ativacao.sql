-- Importação simplificada e ativação por código.
-- - CPF opcional no cadastro: a planilha real só tem nome, admissão e cargo; o colaborador informa o CPF no primeiro
--   acesso (validado e único).
-- - Código de ativação (substitui a conferência por CPF + data de admissão): 6 caracteres, válido por 30 dias,
--   guardado SÓ como hash (HMAC-SHA-256 com a chave do servidor). Nem o servidor lê o hash: só as funções abaixo.
-- - Setor pelo cargo: tabela de correspondência usada para sugerir o setor na importação, editável em Configurações
--   (com histórico). Regras em src/lib/jobs/ativacao.ts e src/lib/jobs/importacao.ts.

/* ---------------------------------------------------------------- Colaboradores: CPF opcional até a ativação */

alter table public.colaboradores alter column cpf drop not null;

/* ---------------------------------------------------------------- Códigos de ativação */

-- Um código por colaborador (gerar outro substitui o anterior). Apagado quando a pessoa ativa o acesso.
create table public.codigos_ativacao (
  colaborador_id uuid primary key references public.colaboradores (id) on delete cascade,
  codigo_hash text not null unique check (codigo_hash ~ '^[0-9a-f]{64}$'),
  -- Último dia em que vale (sem hora, como as outras datas do sistema)
  expira_em date not null
);

/* ---------------------------------------------------------------- Configurações: setor pelo cargo */

alter table public.configuracoes
  -- [{ "termo": "recepcionista", "setor_id": "<uuid>" }, ...]
  add column cargos_setores jsonb not null default '[]' check (jsonb_typeof(cargos_setores) = 'array'),
  -- Setor dos cargos sem correspondência
  add column setor_padrao_id uuid references public.setores (id);

update public.configuracoes c set
  setor_padrao_id = (select id from public.setores where nome = 'Administrativo'),
  cargos_setores = (
    select jsonb_agg(jsonb_build_object('termo', v.termo, 'setor_id', s.id) order by v.ordem)
      from (values
        (1, 'recepcionista', 'Recepção'), (2, 'recepção', 'Recepção'), (3, 'reservas', 'Recepção'), (4, 'reserva', 'Recepção'),
        (5, 'mensageiro', 'Recepção'), (6, 'concierge', 'Recepção'), (7, 'telefonista', 'Recepção'),
        (10, 'camareira', 'Governança'), (11, 'camareiro', 'Governança'), (12, 'governanta', 'Governança'),
        (13, 'governante', 'Governança'), (14, 'governança', 'Governança'), (15, 'lavanderia', 'Governança'),
        (16, 'arrumadeira', 'Governança'), (17, 'rouparia', 'Governança'),
        (20, 'garçom', 'Alimentos e Bebidas'), (21, 'garçonete', 'Alimentos e Bebidas'), (22, 'cozinheiro', 'Alimentos e Bebidas'),
        (23, 'cozinheira', 'Alimentos e Bebidas'), (24, 'cozinha', 'Alimentos e Bebidas'), (25, 'copeiro', 'Alimentos e Bebidas'),
        (26, 'copeira', 'Alimentos e Bebidas'), (27, 'bartender', 'Alimentos e Bebidas'), (28, 'barman', 'Alimentos e Bebidas'),
        (29, 'chef', 'Alimentos e Bebidas'), (30, 'confeiteiro', 'Alimentos e Bebidas'), (31, 'confeiteira', 'Alimentos e Bebidas'),
        (32, 'padeiro', 'Alimentos e Bebidas'), (33, 'maître', 'Alimentos e Bebidas'), (34, 'restaurante', 'Alimentos e Bebidas'),
        (40, 'manutenção', 'Manutenção'), (41, 'eletricista', 'Manutenção'), (42, 'jardineiro', 'Manutenção'),
        (43, 'jardineira', 'Manutenção'), (44, 'encanador', 'Manutenção'), (45, 'pintor', 'Manutenção'),
        (46, 'piscineiro', 'Manutenção'), (47, 'piscineira', 'Manutenção'), (48, 'marceneiro', 'Manutenção')
      ) as v (ordem, termo, setor)
      join public.setores s on s.nome = v.setor
  )
where c.id = 1;

alter table public.configuracoes alter column setor_padrao_id set not null;

alter table public.configuracoes_historico drop constraint configuracoes_historico_secao_check;
alter table public.configuracoes_historico add constraint configuracoes_historico_secao_check
  check (secao in ('privacidade', 'canal', 'questionario', 'cargos'));

/* ---------------------------------------------------------------- Funções */

-- Mesma função da migration anterior, com a seção 'cargos' (setor pelo cargo)
create or replace function public.configuracoes_salvar(p_usuario uuid, p_secao text, p_valores jsonb, p_mudancas jsonb)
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
  elsif p_secao = 'cargos' then
    if jsonb_typeof(p_valores->'cargos_setores') <> 'array'
       or exists (select 1 from jsonb_array_elements(p_valores->'cargos_setores') e
                   where length(btrim(coalesce(e->>'termo', ''))) = 0
                      or not exists (select 1 from setores s where s.id::text = e->>'setor_id'))
       or not exists (select 1 from setores s where s.id::text = p_valores->>'setor_padrao_id') then
      raise exception 'cargos';
    end if;
    update configuracoes set
      cargos_setores = p_valores->'cargos_setores',
      setor_padrao_id = (p_valores->>'setor_padrao_id')::uuid
    where id = 1 returning * into v_nova;
  else
    raise exception 'secao';
  end if;
  insert into configuracoes_historico (usuario_id, usuario_nome, secao, mudancas) values (p_usuario, v_nome, p_secao, p_mudancas);
  return v_nova;
end;
$$;

-- Gera (ou substitui) os códigos de colaboradores ativos sem senha. Só RH ativo. Tudo ou nada.
-- p_codigos: [{ "colaborador_id": "<uuid>", "codigo_hash": "<hex>" }]. Devolve o último dia de validade (hoje + 30).
-- Erros: 'sem_permissao', 'colaborador' (inexistente, inativo ou já com senha); hash repetido: unique_violation
-- (o servidor sorteia outros códigos e tenta de novo).
create function public.ativacao_gerar(p_usuario uuid, p_codigos jsonb)
returns date
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_expira date := carreiras_hoje() + 30;
  e jsonb;
begin
  if not exists (select 1 from usuarios_internos where id = p_usuario and papel = 'rh' and ativo) then raise exception 'sem_permissao'; end if;
  if jsonb_typeof(p_codigos) <> 'array' or jsonb_array_length(p_codigos) = 0 then raise exception 'colaborador'; end if;
  for e in select * from jsonb_array_elements(p_codigos) loop
    if not exists (select 1 from colaboradores where id = (e->>'colaborador_id')::uuid and ativo and senha_hash is null) then
      raise exception 'colaborador';
    end if;
    insert into codigos_ativacao (colaborador_id, codigo_hash, expira_em)
    values ((e->>'colaborador_id')::uuid, e->>'codigo_hash', v_expira)
    on conflict (colaborador_id) do update set codigo_hash = excluded.codigo_hash, expira_em = excluded.expira_em;
  end loop;
  return v_expira;
end;
$$;

-- Primeiro acesso, passo 1: o código vale? Devolve o nome (para a pessoa confirmar que é ela) ou null.
create function public.ativacao_conferir(p_hash text)
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$
  select c.nome
    from codigos_ativacao a
    join colaboradores c on c.id = a.colaborador_id
   where a.codigo_hash = p_hash and a.expira_em >= carreiras_hoje() and c.ativo and c.senha_hash is null
$$;

-- Primeiro acesso, passo 2: grava o CPF, a senha (hash argon2id feito no servidor) e a ciência do Aviso de
-- Privacidade, e apaga o código (não serve de novo). Tudo na mesma transação. Devolve o id do colaborador.
-- CPF: se o cadastro já tem um, precisa ser o mesmo; senão, não pode ser de outra pessoa.
-- Erros: 'codigo' (inexistente, vencido ou já usado), 'cpf_diferente', 'cpf_duplicado', 'aviso'.
create function public.ativacao_concluir(p_hash text, p_cpf text, p_senha_hash text, p_aviso_versao text)
returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_colab colaboradores;
begin
  select c.* into v_colab
    from codigos_ativacao a
    join colaboradores c on c.id = a.colaborador_id
   where a.codigo_hash = p_hash and a.expira_em >= carreiras_hoje() and c.ativo and c.senha_hash is null
     for update of a, c;
  if not found then raise exception 'codigo'; end if;
  if p_aviso_versao is distinct from (select aviso_versao from configuracoes where id = 1) then raise exception 'aviso'; end if;
  if v_colab.cpf is not null and v_colab.cpf <> p_cpf then raise exception 'cpf_diferente'; end if;
  if exists (select 1 from colaboradores where cpf = p_cpf and id <> v_colab.id) then raise exception 'cpf_duplicado'; end if;
  update colaboradores set
    cpf = p_cpf,
    senha_hash = p_senha_hash,
    troca_senha = false,
    aviso_privacidade_versao = p_aviso_versao,
    aviso_privacidade_ciencia_em = carreiras_hoje()
  where id = v_colab.id;
  delete from codigos_ativacao where colaborador_id = v_colab.id;
  return v_colab.id;
end;
$$;

-- Limite de tentativas do código de ativação. O código não identifica ninguém antes de ser conferido, então o
-- limite vale por endereço de rede (chave HMAC, como as outras: 5 erros = 15 minutos, pela login_falhou) e também
-- no total: 30 erros em 1 hora bloqueiam a ativação de todos por 15 minutos (contra tentativas espalhadas).
create function public.ativacao_bloqueada(p_chave text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select login_bloqueado(p_chave) or login_bloqueado('ativacao:total') $$;

create function public.ativacao_falhou(p_chave text)
returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  t tentativas_login;
  n integer;
  v_local boolean;
begin
  v_local := login_falhou(p_chave);
  select * into t from tentativas_login where chave = 'ativacao:total' for update;
  if not found then
    insert into tentativas_login (chave, falhas, ultima_falha) values ('ativacao:total', 1, now())
      on conflict (chave) do update set falhas = tentativas_login.falhas + 1, ultima_falha = now();
    return v_local;
  end if;
  if t.bloqueado_ate > now() then return true; end if;
  -- Janela de 1 hora contada a partir do primeiro erro dela (guardado em ultima_falha) ou bloqueio vencido: recomeça
  if t.bloqueado_ate is not null or t.ultima_falha < now() - interval '1 hour' then
    update tentativas_login set falhas = 1, ultima_falha = now(), bloqueado_ate = null where chave = 'ativacao:total';
    return v_local;
  end if;
  n := t.falhas + 1;
  update tentativas_login
     set falhas = n,
         bloqueado_ate = case when n >= 30 then now() + interval '15 minutes' else null end
   where chave = 'ativacao:total';
  return v_local or n >= 30;
end;
$$;

/* ---------------------------------------------------------------- Permissões (como as outras tabelas) */

alter table public.codigos_ativacao enable row level security;
revoke all on public.codigos_ativacao from public, anon, authenticated, service_role;
-- O servidor vê só se há código e até quando vale (para a lista do RH); o hash, nunca
grant select (colaborador_id, expira_em) on public.codigos_ativacao to service_role;

revoke all on function public.ativacao_gerar(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.ativacao_conferir(text) from public, anon, authenticated;
revoke all on function public.ativacao_concluir(text, text, text, text) from public, anon, authenticated;
revoke all on function public.ativacao_bloqueada(text) from public, anon, authenticated;
revoke all on function public.ativacao_falhou(text) from public, anon, authenticated;
grant execute on function public.ativacao_gerar(uuid, jsonb) to service_role;
grant execute on function public.ativacao_conferir(text) to service_role;
grant execute on function public.ativacao_concluir(text, text, text, text) to service_role;
grant execute on function public.ativacao_bloqueada(text) to service_role;
grant execute on function public.ativacao_falhou(text) to service_role;
