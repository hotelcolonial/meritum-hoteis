# Regras para a versão Supabase do sistema de Carreiras

O modo demo (`demo-repo.ts`) guarda tudo no navegador. A versão definitiva deve implementar `JobsRepo` (`repo.ts`)
com o Supabase **sem mudar as telas** e mantendo as regras abaixo **no banco** (políticas RLS e funções),
não só no código da aplicação.

## Avaliações (anonimato)

- **Respostas brutas nunca acessíveis diretamente.** As tabelas `respostas` e `comentarios_avaliacao` ficam sem
  nenhuma política de `select` para usuários (nem RH, nem Diretoria). O acesso é só por funções no banco
  (`security definer`) que devolvem **resultados já agregados**, com o mínimo de **5 respondentes** por recorte
  (`MIN_RESPOSTAS` em `avaliacao-regras.ts`). Abaixo de 5, a função devolve apenas "oculto", sem número nenhum
  (nem a contagem). Vale para unidade, setor, líder, filtros combinados e comentários.
- **Respostas e comentários não têm `colaborador_id` nem data**: só o ciclo, o líder, a unidade, o setor, a pergunta
  e o valor. Nada de `created_at` com hora nessas tabelas (atenção ao padrão do Supabase, que cria essa coluna).
- **Participação** (`participacoes`) guarda só quem respondeu e a data, para o cartão "Respondida em" e para impedir
  resposta dupla (chave única ciclo + colaborador). Nunca é ligada às respostas.
- Gravar participação e respostas na **mesma transação** (uma função no banco), para não sobrar uma sem a outra.
- **Participação por unidade**, nunca por setor ou líder.
- Comentários devolvidos em ordem aleatória e sem data.
- Ciclos: só o RH cria, abre e encerra; a Diretoria só lê.

## Canal de Ética

- Denúncia anônima: `colaborador_id` nulo, só a data (sem hora), nada de IP ou navegador.
- Denúncia identificada: `colaborador_id` vem da sessão (`auth.uid()`), nunca de um campo enviado pelo formulário.
- Senha de acompanhamento guardada só como hash. Consulta por protocolo + senha numa função que devolve só a visão
  pública (sem notas internas e sem auditoria).
- Visibilidade por papel: RH vê "RH e Diretoria" e "Somente RH"; Diretoria vê "RH e Diretoria" e "Somente Diretoria".
- Sem `delete`: só arquivar, com justificativa. Toda abertura e mudança de status entra na auditoria.

## Cadastros

- Só o RH altera colaboradores, ações de melhoria e vagas; a Diretoria só lê.
- Senhas de colaboradores e usuários internos ficam no Supabase Auth (o hash do modo demo é só para apresentação).
