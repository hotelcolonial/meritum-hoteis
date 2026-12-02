"use client";

import { useEffect, useState, type ReactNode } from "react";
import JobsHeader from "./JobsHeader";
import { getRepo, jobsSistemaAtivo } from "@/lib/jobs";
import { anos, CONFIG_INICIAL, mesAno, type Configuracoes } from "@/lib/jobs/configuracoes";
import { AVISO_PRIVACIDADE_RESUMO } from "@/lib/jobs/privacidade";

const Lista = ({ itens }: { itens: ReactNode[] }) => (
  <ul className="jp-lista">
    {itens.map((item, i) => <li key={i}>{item}</li>)}
  </ul>
);

/**
 * /jobs/privacidade: Aviso de Privacidade dos Colaboradores. Só em português (também em /es e /en), noindex.
 * Encarregado, prazos de guarda e versão vêm das Configurações do RH (com o sistema desligado, os valores iniciais).
 * Ao mudar o texto fixo, suba a versão do aviso (nova ciência de todos no próximo acesso).
 */
export default function AvisoPrivacidade() {
  const [c, setC] = useState<Configuracoes | null>(jobsSistemaAtivo ? null : CONFIG_INICIAL);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (!jobsSistemaAtivo) return;
    let vivo = true;
    getRepo().configuracoesPublicas().then((r) => { if (vivo) setC(r); }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, []);
  return (
    <div className="jb jp">
      <JobsHeader />
      <span id="mn-conteudo" tabIndex={-1} />
      <main className="jp-main" lang="pt-BR">
        {c ? <Texto c={c} /> : (
          <div className="jp-card" role="status">
            <p>{falhou ? "Não foi possível carregar o Aviso de Privacidade agora. Atualize a página em instantes." : "Carregando..."}</p>
          </div>
        )}
      </main>
    </div>
  );
}

function Texto({ c }: { c: Configuracoes }) {
  return (
        <article className="jp-card">
          <h1 className="jp-h1">Aviso de Privacidade dos Colaboradores</h1>
          <p className="jp-versao">Versão {c.avisoVersao}, {mesAno(c.avisoVersaoEm)}</p>

          <section className="jp-resumo" aria-labelledby="jp-resumo">
            <h2 id="jp-resumo" className="jp-h2">Em resumo</h2>
            <Lista itens={[...AVISO_PRIVACIDADE_RESUMO]} />
          </section>

          <section aria-labelledby="jp-1">
            <h2 id="jp-1" className="jp-h2">1. Quem é responsável pelos seus dados</h2>
            <p>
              Meritum Serviços Hoteleiros Integrados Ltda, CNPJ 63.854.324/0001-07, Rodovia BR 469, 11237, Cataratas, Foz do
              Iguaçu, PR, CEP 85853-881.
            </p>
            <p>
              Encarregado de dados: {c.encarregadoNome}, pelo e-mail <a href={`mailto:${c.encarregadoEmail}`}>{c.encarregadoEmail}</a>.
            </p>
          </section>

          <section aria-labelledby="jp-2">
            <h2 id="jp-2" className="jp-h2">2. Quais dados usamos</h2>
            <Lista
              itens={[
                <><strong>Cadastro:</strong> nome, CPF, unidade, setor, cargo, líder e data de admissão, informados pelo RH.</>,
                <><strong>Acesso:</strong> sua senha, guardada de forma cifrada (nem o RH consegue vê-la), e registros técnicos de login para proteger sua conta.</>,
                <><strong>Avaliações:</strong> registramos apenas que você respondeu a um ciclo. Suas respostas e comentários ficam guardados sem seu nome, sem seu CPF e sem data, ligados somente à unidade, ao setor e ao líder.</>,
                <><strong>Denúncias:</strong> na denúncia anônima, não guardamos nenhum dado de quem enviou, nem endereço de internet. Na denúncia identificada, ela fica ligada ao seu cadastro, porque você escolheu se identificar.</>,
              ]}
            />
          </section>

          <section aria-labelledby="jp-3">
            <h2 id="jp-3" className="jp-h2">3. Para que usamos</h2>
            <Lista
              itens={[
                "Permitir seu acesso ao sistema de Carreiras.",
                "Identificar e prevenir riscos psicossociais no trabalho, como exige a NR-1.",
                "Receber e apurar denúncias de assédio e outras condutas, como exige a Lei 14.457/2022.",
                "Planejar ações de melhoria do ambiente de trabalho.",
              ]}
            />
            <p>Não usamos esses dados para avaliação de desempenho individual nem para punir quem responde às avaliações.</p>
          </section>

          <section aria-labelledby="jp-4">
            <h2 id="jp-4" className="jp-h2">4. Por que podemos usar</h2>
            <p>
              Cumprimento de obrigação legal (NR-1 e Lei 14.457/2022) e legítimo interesse da empresa em manter um ambiente
              de trabalho seguro, conforme os artigos 7º e 11 da Lei Geral de Proteção de Dados (Lei 13.709/2018).
            </p>
          </section>

          <section aria-labelledby="jp-5">
            <h2 id="jp-5" className="jp-h2">5. Quem tem acesso</h2>
            <Lista
              itens={[
                "RH e Diretoria veem o cadastro e os resultados das avaliações sempre agrupados, só em grupos de 5 pessoas ou mais.",
                "Cada denúncia é vista apenas por quem você escolher: RH, Diretoria ou ambos.",
                "Seus dados ficam guardados com empresas que prestam serviço de tecnologia para nós: Supabase (banco de dados, com servidores nos Estados Unidos), Hostinger (hospedagem do site) e GitHub (cópias de segurança, sempre cifradas). Elas seguem regras de proteção compatíveis com a LGPD e não podem usar seus dados para outros fins.",
              ]}
            />
          </section>

          <section aria-labelledby="jp-6">
            <h2 id="jp-6" className="jp-h2">6. Por quanto tempo guardamos</h2>
            <Lista
              itens={[
                <><strong>Cadastro:</strong> enquanto você trabalhar conosco e por {anos(c.guardaCadastroAnos)} após o desligamento, salvo quando a lei exigir mais tempo.</>,
                <><strong>Resultados das avaliações e registros das denúncias:</strong> pelo prazo exigido pela legislação trabalhista e de saúde e segurança do trabalho, {anos(c.guardaAvaliacoesAnos)} após a conclusão.</>,
                <><strong>Cópias de segurança:</strong> 30 dias.</>,
              ]}
            />
          </section>

          <section aria-labelledby="jp-7">
            <h2 id="jp-7" className="jp-h2">7. Como protegemos</h2>
            <p>
              Senhas cifradas, cópias de segurança cifradas, acesso restrito por função e regras no próprio banco de dados
              que impedem ligar uma resposta de avaliação a uma pessoa.
            </p>
          </section>

          <section aria-labelledby="jp-8">
            <h2 id="jp-8" className="jp-h2">8. Seus direitos</h2>
            <p>
              Você pode pedir a confirmação de que tratamos seus dados, o acesso a eles, a correção de dados incorretos e
              informações sobre com quem compartilhamos. Também pode apresentar reclamação à Autoridade Nacional de Proteção
              de Dados (ANPD). Para isso, fale com o encarregado pelo e-mail acima.
            </p>
            <p>
              Como as respostas das avaliações e as denúncias anônimas não têm ligação com você, não é possível localizá-las
              nem excluí-las individualmente. Isso existe para proteger o seu anonimato.
            </p>
          </section>

          <section aria-labelledby="jp-9">
            <h2 id="jp-9" className="jp-h2">9. Mudanças neste aviso</h2>
            <p>Se este aviso mudar, avisaremos no seu próximo acesso.</p>
          </section>
        </article>
  );
}
