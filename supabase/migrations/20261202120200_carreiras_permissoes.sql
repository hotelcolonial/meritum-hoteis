-- Permissões. Ninguém acessa pela API pública do Supabase:
-- - RLS ativado em todas as tabelas, SEM nenhuma policy;
-- - anon e authenticated sem privilégio nenhum no schema public (nem uso do schema);
-- - service_role (o servidor do site) só com o que precisa. Sem DELETE (só arquivar/desativar), exceto sessões
--   e tentativas de login. Respostas e comentários: nenhum acesso direto, só pelas funções agregadas.

/* ---------------------------------------------------------------- RLS em tudo, sem policies */

alter table public.unidades enable row level security;
alter table public.setores enable row level security;
alter table public.lideres enable row level security;
alter table public.colaboradores enable row level security;
alter table public.usuarios_internos enable row level security;
alter table public.sessoes enable row level security;
alter table public.tentativas_login enable row level security;
alter table public.vagas enable row level security;
alter table public.denuncias enable row level security;
alter table public.mensagens_denuncia enable row level security;
alter table public.notas_denuncia enable row level security;
alter table public.auditoria_denuncia enable row level security;
alter table public.ciclos enable row level security;
alter table public.participacoes enable row level security;
alter table public.respostas enable row level security;
alter table public.comentarios enable row level security;
alter table public.acoes enable row level security;

/* ---------------------------------------------------------------- anon e authenticated: nada */

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke usage on schema public from anon, authenticated;

-- Objetos criados no futuro também não ficam abertos
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

/* ---------------------------------------------------------------- service_role: só o necessário */

revoke all on all tables in schema public from service_role;

grant select on public.unidades, public.setores to service_role;
grant select, insert, update on public.lideres to service_role;
grant select, insert, update on public.colaboradores to service_role;
grant select, insert, update on public.usuarios_internos to service_role;
grant select, insert, delete on public.sessoes to service_role;
grant select, insert, update on public.vagas to service_role;
grant select, insert, update on public.acoes to service_role;
grant select, insert, update on public.ciclos to service_role;

-- Denúncias: o servidor insere a nova denúncia e lê; mensagens, mudanças de status, notas e auditoria só pelas
-- funções. Sem DELETE e sem UPDATE direto.
grant select, insert on public.denuncias to service_role;
grant select on public.mensagens_denuncia to service_role;
grant select on public.notas_denuncia to service_role;
grant select on public.auditoria_denuncia to service_role;

-- Participações: só leitura ("Respondida em" e percentuais por unidade); gravação só por avaliacao_responder
grant select on public.participacoes to service_role;

-- respostas, comentarios e tentativas_login: NENHUM privilégio (só as funções security definer abaixo)

grant execute on function public.carreiras_hoje() to service_role;
grant execute on function public.login_bloqueado(text) to service_role;
grant execute on function public.login_falhou(text) to service_role;
grant execute on function public.login_acertou(text) to service_role;
grant execute on function public.avaliacao_agregado(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.avaliacao_comentarios(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.avaliacao_lideranca(uuid, uuid) to service_role;
grant execute on function public.avaliacao_responder(uuid, uuid, jsonb, text) to service_role;
grant execute on function public.denuncia_mensagem_denunciante(uuid, text) to service_role;
grant execute on function public.denuncia_visivel(uuid, uuid) to service_role;
grant execute on function public.denuncia_registrar_abertura(uuid, uuid) to service_role;
grant execute on function public.denuncia_mudar_status(uuid, uuid, text, text, text, text) to service_role;
grant execute on function public.denuncia_mensagem_comissao(uuid, uuid, text) to service_role;
grant execute on function public.denuncia_nota_interna(uuid, uuid, text) to service_role;
