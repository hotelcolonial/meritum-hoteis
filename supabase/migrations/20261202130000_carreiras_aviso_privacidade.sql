-- Ciência do Aviso de Privacidade dos Colaboradores (/jobs/privacidade), registrada no primeiro acesso.
-- Só a versão do aviso e a data (sem hora), no próprio cadastro. As permissões da tabela (service_role: select,
-- insert, update; anon e authenticated: nada) valem também para as colunas novas.

alter table public.colaboradores
  add column aviso_privacidade_versao text check (aviso_privacidade_versao ~ '^[0-9]+\.[0-9]+$'),
  add column aviso_privacidade_ciencia_em date,
  -- As duas juntas: ou nenhuma, ou as duas
  add constraint colaboradores_aviso_privacidade_ck
    check ((aviso_privacidade_versao is null) = (aviso_privacidade_ciencia_em is null));

comment on column public.colaboradores.aviso_privacidade_versao is 'Versão do Aviso de Privacidade de que o colaborador declarou ciência (ex.: 1.0)';
comment on column public.colaboradores.aviso_privacidade_ciencia_em is 'Data em que declarou ciência do Aviso de Privacidade';
