# Regras para a versão Supabase do sistema de Carreiras

O modo demo (`demo-repo.ts`) guarda tudo no navegador. A versão definitiva implementa o mesmo `JobsRepo` (`repo.ts`)
com o Supabase **sem mudar as telas**. O backend é escolhido no build por `NEXT_PUBLIC_JOBS_BACKEND` (`demo` ou
`supabase`). As regras abaixo valem **no banco** (permissões e funções), não só no código da aplicação.

## Arquitetura: o navegador nunca fala com o Supabase

```
navegador ──(http-repo.ts)──> POST /api/jobs/[metodo] ──(server/servidor-repo.ts)──> Supabase (chave secreta)
```

- `http-repo.ts`: o `JobsRepo` do navegador. Só chama as rotas do próprio site; nunca vê URL nem chave do Supabase.
- `src/app/api/jobs/[metodo]/route.ts` → `server/rota.ts`: confere **Origin** (e `Sec-Fetch-Site`), exige JSON, só
  aceita os métodos da lista (`METODOS` em `http-repo.ts`; `restaurarDemo` não existe) e nunca registra o conteúdo
  do pedido nos logs.
- `server/servidor-repo.ts`: o `JobsRepo` do servidor, um por pedido, com a sessão lida do cookie. **Toda permissão
  é conferida aqui, a partir da sessão**, nunca de dados enviados pelo navegador. Os argumentos vêm da rede: cada
  método confere tipos e tamanhos.
- `server/supabase.ts`: cliente com `SUPABASE_URL` e `SUPABASE_SECRET_KEY` (papel `service_role`). Todos os arquivos
  de `server/` têm `import "server-only"`.
- Variáveis: `SUPABASE_URL` e `SUPABASE_SECRET_KEY` (servidor, também na Hostinger). `SUPABASE_DB_URL` só local,
  para migrations e testes. `SUPABASE_ANON_KEY` só local, para o teste da API pública. **Nunca** `NEXT_PUBLIC_` com
  chaves, e nunca imprimir URL, senha ou chave em terminal, logs ou commits.

## Banco (`supabase/migrations/`)

- Aplicar: `npm run jobs:migrations` (lista o que falta) e `npm run jobs:migrations -- --aplicar`. Faz o mesmo que
  `supabase db push --db-url` (o executável do CLI é bloqueado pelo Controle de Aplicativo do Windows nesta máquina)
  e grava o mesmo histórico (`supabase_migrations.schema_migrations`).
- **RLS ativado em todas as tabelas, sem nenhuma policy.** `anon` e `authenticated` não têm privilégio nenhum
  (nem uso do schema `public`); os privilégios padrão para objetos futuros também foram revogados.
- `service_role` só com o necessário: **sem DELETE** (só arquivar/desativar), exceto `sessoes`. Denúncias, mensagens,
  notas e auditoria: escrita só pelas funções. `respostas`, `comentarios` e `tentativas_login`: **nenhum** acesso
  direto, nem do servidor. `codigos_ativacao`: o servidor só lê `colaborador_id` e `expira_em` (nunca o hash);
  gravar, conferir e usar o código, só pelas funções `ativacao_*`.
- Funções: `security definer`, `search_path` fixo, executáveis só pelo `service_role`.
- Nova tabela ou função: incluir em `20261202120200_carreiras_permissoes.sql` (ou numa nova migration de permissões)
  e no teste `supabase/migrations.test.ts`, que confere tudo num Postgres em memória (PGlite) no `npm test`.

## Login e sessão (próprios, no servidor; não usa o Supabase Auth)

- Senhas com **argon2id** (`hash-wasm`, WebAssembly; 19 MiB, 2 iterações, 1 linha). Nunca em texto.
- Sessão: token aleatório (32 bytes) em cookie `HttpOnly; Secure; SameSite=Strict`, `Path=/api/jobs`, 8 horas.
  No banco, só o SHA-256 do token e a validade (sem data de criação nem de último acesso). Sair apaga a sessão.
- **5 erros seguidos** no mesmo CPF, e-mail ou protocolo bloqueiam por **15 minutos** (`login_falhou`). A chave
  guardada é um HMAC, nunca o valor.
- **Código de ativação** (primeiro acesso; substitui a conferência por CPF + data de admissão): 6 caracteres do
  alfabeto sem ambíguos (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), um por colaborador ativo sem senha, válido por **30 dias**.
  No banco (`codigos_ativacao`), só o HMAC-SHA256 com a `SUPABASE_SECRET_KEY`; o RH vê a lista **uma vez** (na
  importação ou em "Gerar código de ativação", que invalida o anterior) e baixa PDF/CSV. Fluxo: código → a pessoa
  confirma o nome → CPF (válido, único e, se o cadastro já tem CPF, igual a ele) + ciência do aviso + senha →
  `ativacao_concluir` grava tudo e apaga o código na mesma transação. Depois, CPF e senha.
- Limite do código: **5 erros por endereço** (HMAC do último `x-forwarded-for`) bloqueiam o endereço por 15 minutos,
  e **30 erros por hora no total** (chave `ativacao:total`) bloqueiam o código para todos por 15 minutos (cobre
  endereços falsos ou trocados). Acertar o código não zera o contador. Num Wi-Fi compartilhado, erros de várias
  pessoas somam no mesmo endereço.
- **Trocar a `SUPABASE_SECRET_KEY` invalida os códigos ainda não usados** (o hash muda): gere novos para quem não
  ativou. Também invalida os bloqueios em andamento (as chaves de tentativas são HMAC com ela).
- Senha temporária (`troca_senha`): gerada pelo RH ("Redefinir senha" na lista de colaboradores) ou pelo script de
  admin. O login devolve `trocar_senha`/`trocarSenha` e só cria a sessão depois da troca. Redefinir derruba as
  sessões abertas da pessoa.
- **Aviso de Privacidade** (`/jobs/privacidade`): a versão em vigor fica em `configuracoes.aviso_versao`. O primeiro
  acesso só ativa a conta com a ciência dessa versão e grava no cadastro `aviso_privacidade_versao` e
  `aviso_privacidade_ciencia_em` (só a data). Se a versão mudou desde a última ciência, o login devolve
  `aviso_privacidade` (com a versão) e **só cria a sessão** quando o pedido traz a ciência da versão atual; na troca
  da senha temporária, idem. Ao mudar o texto fixo do aviso, subir a versão.
- Primeiro usuário interno: `npm run jobs:criar-admin` (pergunta nome, e-mail e papel; mostra a senha temporária uma
  vez). Não criar usuários de teste no banco real.

## Configurações do RH (painel interno > Configurações)

- Tabelas `configuracoes` (uma linha, `id = 1`), `questionario_versoes` e `configuracoes_historico`: RLS sem
  policies; o `service_role` só lê. Escrita só por `configuracoes_salvar` e `questionario_salvar`, que conferem que
  o usuário é do RH e ativo e gravam o histórico (quem, quando, o que mudou) na mesma transação. A Diretoria só vê.
- **Privacidade** (encarregado, e-mail, guarda do cadastro e de avaliações/denúncias, em anos): aparecem no Aviso de
  Privacidade. Qualquer mudança sobe a versão do aviso (1.0 → 1.1 → 1.2...) e todos dão ciência de novo no próximo
  acesso.
- **Canal de Ética**: prazos do primeiro retorno e da conclusão (dias), usados no indicador "Atrasada".
- **Questionário**: cada alteração cria uma versão nova em `questionario_versoes` (perguntas não são excluídas, só
  desativadas; dimensões fixas). Bloqueado no banco enquanto houver ciclo aberto (`ciclo_aberto`). Cada ciclo guarda
  `questionario_versao` ao abrir, e os resultados são calculados com a versão do ciclo.

## Avaliações (anonimato)

- **Respostas brutas nunca acessíveis.** O servidor só usa `avaliacao_agregado`, `avaliacao_comentarios` e
  `avaliacao_lideranca`, que devolvem **médias por pergunta** já agregadas e aplicam o mínimo de **5 respondentes**
  (`MIN_RESPOSTAS` em `avaliacao-regras.ts`) no banco. Abaixo de 5: `null`/nada, sem número nenhum (nem a contagem).
  Vale para unidade, setor, líder, filtros combinados e comentários. O servidor calcula as notas com
  `notasDeMedias` (o mesmo resultado de `notasPorDimensao`).
- **Respostas e comentários não têm `colaborador_id` nem data/hora**: só `ciclo_id`, `lider_id`, `unidade_id`,
  `setor_id`, `pergunta_id` e `valor`. Ids aleatórios (uuid), nunca sequenciais.
- **Participação** (`participacoes`) guarda só quem respondeu e a data (chave ciclo + colaborador). Nunca é ligada às
  respostas.
- `avaliacao_responder` grava participação, respostas e comentário na **mesma transação**; líder, unidade e setor vêm
  do cadastro. Depois reescreve as linhas do ciclo nas três tabelas, para que todas fiquem com o mesmo `xmin` (nem
  quem administra o banco liga participação a respostas pelo identificador da transação).
- Participação por unidade, nunca por setor ou líder. Comentários em ordem aleatória e sem data.
- Ciclos: só o RH cria, abre e encerra (um aberto por vez, garantido por índice); a Diretoria só lê.

## Canal de Ética

- Denúncia anônima: `colaborador_id` nulo, só a data (`date`), nada de IP ou navegador. **A sessão nem é
  consultada**, mesmo com o colaborador logado.
- Denúncia identificada: `colaborador_id` vem da sessão no servidor, nunca de um campo do formulário.
- Senha de acompanhamento: só o hash (argon2id). Protocolo + senha devolvem só a visão pública (sem notas internas
  e sem auditoria).
- Mensagens: só a data e um número de ordem dentro da denúncia (sem hora).
- Visibilidade por papel: RH vê "RH e Diretoria" e "Somente RH"; Diretoria vê "RH e Diretoria" e "Somente
  Diretoria". O servidor filtra e as funções da comissão conferem de novo no banco (`denuncia_visivel`).
- Sem `delete`: só arquivar, com justificativa. Abertura, status, mensagens e notas entram na auditoria (na mesma
  transação da mudança).

## Cadastros

- Só o RH altera colaboradores, líderes, ações e vagas; a Diretoria só lê.
- Unidades e setores vêm da migration de dados iniciais.
- CPF é opcional no cadastro (quem foi importado sem CPF informa no primeiro acesso); quando existe, é válido e
  único. Quem já ativou o acesso não pode ficar sem CPF.
- **Importação** (Colaboradores > Importar planilha): CSV ou XLSX (lido no navegador, sem biblioteca) com nome, data
  de admissão e cargo (CPF, setor e líder opcionais; cabeçalho reconhecido por nomes parecidos nas 15 primeiras
  linhas). O RH escolhe a unidade do arquivo, revisa todas as linhas (setor sugerido pelo cargo, editável; cargos sem
  correspondência destacados; mesmo nome na unidade ou repetido no arquivo é erro) e confirma. Líder fica vazio:
  filtro "Sem líder" na lista. Respostas de quem não tem líder entram nos resultados da unidade e do setor, nunca
  na liderança.
- **Setor pelo cargo** (Configurações): termos por setor (`configuracoes.cargos_setores`) e o setor dos demais
  (`setor_padrao_id`); palavras inteiras, sem acento, vale o termo mais longo. Alterações vão para o histórico.

## Modo de troca

- `supabase`: sem faixa de demonstração, sem acessos de teste preenchidos, sem "Restaurar demonstração" e sem o
  aviso amarelo na denúncia (tudo depende de `jobsModoDemo` ou de `restaurarDemo`, que só o demo tem).
- `demo`: tudo como antes.

## Testes

- `npm test`: regras, modo demo e migrations no PGlite (sem rede).
- `npm run test:supabase`: o caminho completo (repositório HTTP → rota → Supabase real), com admin criado pelo script,
  colaborador, primeiro acesso por código, importação sem CPF (código errado bloqueia, código usado não volta, CPF
  duplicado recusado, sem líder fora da liderança), bloqueio, denúncias, ciclo com 5 respostas, vagas e ações. Também testa a API pública
  com `SUPABASE_ANON_KEY` e os papéis `anon`/`authenticated` direto no banco. Usa nomes `TESTE <marca>` e e-mails
  `@teste.invalid`; no fim apaga tudo o que criou, devolve as Configurações aos valores de antes e confere que cada
  tabela voltou à contagem do início.
