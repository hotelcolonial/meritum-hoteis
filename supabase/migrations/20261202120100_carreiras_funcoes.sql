-- Funções do sistema de Carreiras. Todas: security definer, search_path fixo e executáveis SÓ pelo service_role.
-- O servidor do site nunca lê as tabelas respostas e comentarios: só estas funções, que devolvem resultados já
-- agregados e aplicam o mínimo de 5 respondentes aqui no banco (MIN_RESPOSTAS em avaliacao-regras.ts).

/* ---------------------------------------------------------------- Utilitários */

-- Hoje no fuso de Brasília (as datas do sistema não têm hora)
create function public.carreiras_hoje() returns date
language sql stable
set search_path = public, pg_temp
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

/* ---------------------------------------------------------------- Limite de tentativas (5 erros = 15 minutos) */

-- Está bloqueado agora?
create function public.login_bloqueado(p_chave text) returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce((select bloqueado_ate > now() from tentativas_login where chave = p_chave), false)
$$;

-- Registra um erro. Devolve true se a chave ficou (ou já estava) bloqueada.
create function public.login_falhou(p_chave text) returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  t tentativas_login;
  n integer;
begin
  select * into t from tentativas_login where chave = p_chave for update;
  if not found then
    insert into tentativas_login (chave, falhas, ultima_falha) values (p_chave, 1, now())
      on conflict (chave) do update set falhas = tentativas_login.falhas + 1, ultima_falha = now();
    return false;
  end if;
  if t.bloqueado_ate > now() then
    return true;
  end if;
  -- Bloqueio vencido ou erros antigos (mais de 24 horas): recomeça a contagem
  if t.bloqueado_ate is not null or t.ultima_falha < now() - interval '24 hours' then
    n := 1;
  else
    n := t.falhas + 1;
  end if;
  update tentativas_login
     set falhas = n,
         ultima_falha = now(),
         bloqueado_ate = case when n >= 5 then now() + interval '15 minutes' else null end
   where chave = p_chave;
  return n >= 5;
end
$$;

-- Acerto: zera os erros seguidos
create function public.login_acertou(p_chave text) returns void
language sql security definer
set search_path = public, pg_temp
as $$ delete from tentativas_login where chave = p_chave $$;

/* ---------------------------------------------------------------- Avaliações: resultados agregados */

-- Resultado de um recorte (ciclo + unidade/setor/líder opcionais).
-- Menos de 5 respondentes: devolve NULL (nenhum número, nem a contagem).
-- Senão: { "respondentes": n, "perguntas": { "<pergunta_id>": média, ... } }
create function public.avaliacao_agregado(p_ciclo uuid, p_unidade uuid default null, p_setor uuid default null, p_lider uuid default null)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
  medias jsonb;
begin
  -- Todas as perguntas são obrigatórias: cada respondente tem uma resposta por pergunta
  select coalesce(max(qtd), 0), jsonb_object_agg(pergunta_id, media)
    into n, medias
    from (
      select pergunta_id, count(*) as qtd, avg(valor)::float8 as media
        from respostas
       where ciclo_id = p_ciclo
         and (p_unidade is null or unidade_id = p_unidade)
         and (p_setor is null or setor_id = p_setor)
         and (p_lider is null or lider_id = p_lider)
       group by pergunta_id
    ) q;
  if n < 5 then
    return null;
  end if;
  return jsonb_build_object('respondentes', n, 'perguntas', medias);
end
$$;

-- Comentários de um recorte: só com 5 ou mais respondentes, em ordem aleatória e sem data
create function public.avaliacao_comentarios(p_ciclo uuid, p_unidade uuid default null, p_setor uuid default null, p_lider uuid default null)
returns setof text
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  select coalesce(max(qtd), 0) into n
    from (
      select count(*) as qtd
        from respostas
       where ciclo_id = p_ciclo
         and (p_unidade is null or unidade_id = p_unidade)
         and (p_setor is null or setor_id = p_setor)
         and (p_lider is null or lider_id = p_lider)
       group by pergunta_id
    ) q;
  if n < 5 then
    return;
  end if;
  return query
    select c.valor
      from comentarios c
     where c.ciclo_id = p_ciclo
       and (p_unidade is null or c.unidade_id = p_unidade)
       and (p_setor is null or c.setor_id = p_setor)
       and (p_lider is null or c.lider_id = p_lider)
     order by random();
end
$$;

-- Liderança: só líderes com 5 ou mais respondentes (médias por pergunta); ha_ocultos = algum líder com 1 a 4.
-- { "linhas": [{ "lider_id": "...", "perguntas": { ... } }], "ha_ocultos": bool }
create function public.avaliacao_lideranca(p_ciclo uuid, p_unidade uuid default null)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  resultado jsonb;
begin
  with por_pergunta as (
    select lider_id, pergunta_id, count(*) as qtd, avg(valor)::float8 as media
      from respostas
     where ciclo_id = p_ciclo
       and lider_id is not null
       and (p_unidade is null or unidade_id = p_unidade)
     group by lider_id, pergunta_id
  ), por_lider as (
    select lider_id, max(qtd) as n, jsonb_object_agg(pergunta_id, media) as perguntas
      from por_pergunta
     group by lider_id
  )
  select jsonb_build_object(
           'linhas', coalesce((select jsonb_agg(jsonb_build_object('lider_id', lider_id, 'perguntas', perguntas)) from por_lider where n >= 5), '[]'::jsonb),
           'ha_ocultos', exists (select 1 from por_lider where n < 5)
         )
    into resultado;
  return resultado;
end
$$;

/* ---------------------------------------------------------------- Avaliações: responder */

-- Grava, na MESMA transação, a participação (quem respondeu, com a data) e, separadas e sem colaborador_id,
-- as respostas e o comentário. Líder, unidade e setor vêm do cadastro (nunca do navegador).
-- p_respostas: { "<pergunta_id>": 1..5, ... } (o servidor já conferiu que todas as perguntas foram respondidas)
-- Erros: 'sessao', 'fechado', 'ja_respondeu', 'respostas'
create function public.avaliacao_responder(p_ciclo uuid, p_colaborador uuid, p_respostas jsonb, p_comentario text)
returns date
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  c colaboradores;
  ci ciclos;
  hoje date := carreiras_hoje();
  texto text := left(btrim(coalesce(p_comentario, '')), 1000);
begin
  select * into c from colaboradores where id = p_colaborador and ativo;
  if not found then
    raise exception 'sessao';
  end if;
  select * into ci from ciclos where id = p_ciclo;
  if not found or ci.status <> 'aberto' or not (c.unidade_id = any (ci.unidade_ids)) then
    raise exception 'fechado';
  end if;
  if jsonb_typeof(p_respostas) <> 'object' or (select count(*) from jsonb_object_keys(p_respostas)) = 0 then
    raise exception 'respostas';
  end if;

  begin
    insert into participacoes (ciclo_id, colaborador_id, data) values (p_ciclo, c.id, hoje);
  exception when unique_violation then
    raise exception 'ja_respondeu';
  end;

  insert into respostas (ciclo_id, lider_id, unidade_id, setor_id, pergunta_id, valor)
    select p_ciclo, c.lider_id, c.unidade_id, c.setor_id, r.key, (r.value)::smallint
      from jsonb_each_text(p_respostas) r;

  if texto <> '' then
    insert into comentarios (ciclo_id, lider_id, unidade_id, setor_id, valor)
      values (p_ciclo, c.lider_id, c.unidade_id, c.setor_id, texto);
  end if;

  -- Reescreve as linhas do ciclo nas três tabelas: todas ficam com o mesmo identificador de transação (xmin),
  -- para que nem quem administra o banco consiga ligar uma participação às respostas pelo xmin.
  update participacoes set data = data where ciclo_id = p_ciclo;
  update respostas set valor = valor where ciclo_id = p_ciclo;
  update comentarios set valor = valor where ciclo_id = p_ciclo;

  return hoje;
end
$$;

/* ---------------------------------------------------------------- Canal de Ética: denunciante */

-- Mensagem do denunciante (o servidor já conferiu protocolo + senha, ou que a denúncia identificada é da sessão).
-- Só a data; nada de quem enviou. false se a denúncia já foi encerrada.
create function public.denuncia_mensagem_denunciante(p_denuncia uuid, p_texto text) returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  -- Trava a denúncia: duas mensagens ao mesmo tempo não pegam a mesma ordem
  perform 1 from denuncias where id = p_denuncia and status not in ('concluida', 'arquivada') for update;
  if not found then
    return false;
  end if;
  insert into mensagens_denuncia (denuncia_id, autor, texto, criada_em, ordem)
    select p_denuncia, 'denunciante', p_texto, carreiras_hoje(), coalesce(max(ordem), 0) + 1 from mensagens_denuncia where denuncia_id = p_denuncia;
  return true;
end
$$;

/* ---------------------------------------------------------------- Canal de Ética: comissão */

-- O usuário pode ver esta denúncia? RH: "RH e Diretoria" e "Somente RH"; Diretoria: "RH e Diretoria" e "Somente Diretoria"
create function public.denuncia_visivel(p_denuncia uuid, p_usuario uuid) returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from denuncias d
      join usuarios_internos u on u.id = p_usuario and u.ativo
     where d.id = p_denuncia
       and (d.destino = 'rh_diretoria' or d.destino = u.papel)
  )
$$;

-- Registra "abriu" (uma vez a cada 30 minutos por pessoa). Devolve false se o usuário não pode ver a denúncia.
create function public.denuncia_registrar_abertura(p_denuncia uuid, p_usuario uuid) returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  u usuarios_internos;
begin
  if not denuncia_visivel(p_denuncia, p_usuario) then
    return false;
  end if;
  select * into u from usuarios_internos where id = p_usuario;
  if not exists (
    select 1 from auditoria_denuncia
     where denuncia_id = p_denuncia and usuario_id = p_usuario and acao = 'abriu' and em > now() - interval '30 minutes'
  ) then
    insert into auditoria_denuncia (denuncia_id, usuario_id, usuario_nome, papel, acao, detalhe)
      values (p_denuncia, u.id, u.nome, u.papel, 'abriu', 'Abriu a manifestação');
  end if;
  return true;
end
$$;

-- Muda o status e registra na auditoria (mesma transação). p_de: status lido pelo servidor (evita corrida).
create function public.denuncia_mudar_status(p_denuncia uuid, p_usuario uuid, p_de text, p_para text, p_resposta_final text, p_detalhe text)
returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  u usuarios_internos;
  hoje date := carreiras_hoje();
begin
  if not denuncia_visivel(p_denuncia, p_usuario) then
    return false;
  end if;
  select * into u from usuarios_internos where id = p_usuario;
  update denuncias
     set status = p_para,
         historico = historico || jsonb_build_array(jsonb_build_object('status', p_para, 'data', hoje)),
         primeiro_retorno_em = coalesce(primeiro_retorno_em, hoje),
         encerrada_em = case when p_para in ('concluida', 'arquivada') then hoje else null end,
         resposta_final = case when p_para = 'concluida' then p_resposta_final else resposta_final end
   where id = p_denuncia and status = p_de and status not in ('concluida', 'arquivada');
  if not found then
    return false;
  end if;
  insert into auditoria_denuncia (denuncia_id, usuario_id, usuario_nome, papel, acao, detalhe)
    values (p_denuncia, u.id, u.nome, u.papel, 'status', p_detalhe);
  return true;
end
$$;

-- Mensagem da comissão ao denunciante (marca o primeiro retorno e registra na auditoria)
create function public.denuncia_mensagem_comissao(p_denuncia uuid, p_usuario uuid, p_texto text) returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  u usuarios_internos;
  hoje date := carreiras_hoje();
begin
  if not denuncia_visivel(p_denuncia, p_usuario) then
    return false;
  end if;
  select * into u from usuarios_internos where id = p_usuario;
  -- (o update também trava a denúncia para a ordem da mensagem)
  update denuncias set primeiro_retorno_em = coalesce(primeiro_retorno_em, hoje)
   where id = p_denuncia and status not in ('concluida', 'arquivada');
  if not found then
    return false;
  end if;
  insert into mensagens_denuncia (denuncia_id, autor, texto, criada_em, ordem)
    select p_denuncia, 'comissao', p_texto, hoje, coalesce(max(ordem), 0) + 1 from mensagens_denuncia where denuncia_id = p_denuncia;
  insert into auditoria_denuncia (denuncia_id, usuario_id, usuario_nome, papel, acao, detalhe)
    values (p_denuncia, u.id, u.nome, u.papel, 'mensagem', 'Enviou mensagem ao denunciante');
  return true;
end
$$;

-- Nota interna (registra na auditoria)
create function public.denuncia_nota_interna(p_denuncia uuid, p_usuario uuid, p_texto text) returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  u usuarios_internos;
begin
  if not denuncia_visivel(p_denuncia, p_usuario) then
    return false;
  end if;
  select * into u from usuarios_internos where id = p_usuario;
  insert into notas_denuncia (denuncia_id, usuario_id, autor_nome, texto) values (p_denuncia, u.id, u.nome, p_texto);
  insert into auditoria_denuncia (denuncia_id, usuario_id, usuario_nome, papel, acao, detalhe)
    values (p_denuncia, u.id, u.nome, u.papel, 'nota', 'Adicionou nota interna');
  return true;
end
$$;
