"use client";

import { useEffect, useState } from "react";
import { JOBS_ICONS, JobsIcon } from "./JobsIcons";
import { STATUS_ACAO, getRepo, jobsSistemaAtivo, type AcaoPublica } from "@/lib/jobs";

/**
 * Quadro "O que estamos melhorando" da landing /jobs (visual da landing): ações de melhoria publicadas pelo RH.
 * Só aparece com o sistema ligado e com ao menos uma ação publicada. Na demo, os dados vêm do navegador.
 */
export default function QuadroMelhorias() {
  const [acoes, setAcoes] = useState<AcaoPublica[]>([]);

  useEffect(() => {
    if (!jobsSistemaAtivo) return;
    let vivo = true;
    getRepo().acoesPublicadas().then((a) => { if (vivo) setAcoes(a); });
    return () => { vivo = false; };
  }, []);

  if (!acoes.length) return null;
  return (
    <section className="jb-improve" aria-labelledby="jb-improve-title">
      <div className="jb-wrap">
        <div className="jb-improve__card">
          <div className="jb-jobs__head">
            <JobsIcon size={28}>{JOBS_ICONS.check}</JobsIcon>
            <div>
              <h2 id="jb-improve-title" className="jb-jobs__title">O que estamos melhorando</h2>
              <p className="jb-jobs__sub">Ações a partir do que nossos colaboradores nos contaram nas avaliações.</p>
            </div>
          </div>
          <ul className="jb-improve__list">
            {acoes.map((a) => (
              <li key={a.id} className="jb-improve__item">
                <span className="jb-improve__info">
                  <span className="jb-improve__title">{a.titulo}</span>
                  {a.dimensao && <span className="jb-improve__dim">{a.dimensao}</span>}
                </span>
                <span className={`jb-improve__pill jb-improve__pill--${a.status}`}>{STATUS_ACAO[a.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
