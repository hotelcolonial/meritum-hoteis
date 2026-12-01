"use client";

import { useEffect, useState } from "react";
import Link from "../LocaleLink";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { Carregando, useIr } from "./shared";
import { getRepo, type PerfilColaborador } from "@/lib/jobs";
import { ROUTES } from "@/lib/site";

/** /jobs/colaborador/painel: só com sessão de colaborador (sem sessão, volta para o login). */
export default function ColaboradorPainel() {
  const ir = useIr();
  const [perfil, setPerfil] = useState<PerfilColaborador | null>(null);

  useEffect(() => {
    getRepo().meuPerfil().then((p) => {
      if (p) setPerfil(p);
      else ir(ROUTES.jobsColaborador, true);
    });
  }, [ir]);

  const sair = async () => {
    await getRepo().sairColaborador();
    ir(ROUTES.jobsColaborador, true);
  };

  if (!perfil) return <section className="js-page"><div className="jb-wrap"><Carregando /></div></section>;

  return (
    <section className="js-page">
      <div className="jb-wrap">
        <header className="js-head">
          <div>
            <h1 className="js-title">Olá, {perfil.nome.split(" ")[0]}</h1>
            <p className="js-lead">{perfil.unidade} · {perfil.setor}</p>
          </div>
          <button type="button" className="jb-btn jb-btn--navy jb-btn--sm mn-focus" onClick={sair}>Sair</button>
        </header>
        <div className="js-tiles">
          <div className="js-card js-tile">
            <JobsIcon size={32}>{JOBS_ICONS.clipboard}</JobsIcon>
            <h2 className="js-tile__title">Avaliação aberta</h2>
            <p className="js-tile__text">Quando houver um ciclo de avaliação aberto, ele aparece aqui. Suas respostas são anônimas.</p>
            <span className="js-soon">Disponível na próxima etapa</span>
          </div>
          <div className="js-card js-tile">
            <JobsIcon size={32}>{JOBS_ICONS.lock}</JobsIcon>
            <h2 className="js-tile__title">Minhas manifestações</h2>
            <p className="js-tile__text">Acompanhe as manifestações que você registrou de forma identificada.</p>
            <span className="js-soon">Disponível na próxima etapa</span>
          </div>
          <Link href={ROUTES.jobsDenuncia} className="js-card js-tile js-tile--link mn-focus">
            <JobsIcon size={32}>{JOBS_ICONS.megaphone}</JobsIcon>
            <h2 className="js-tile__title">Fazer denúncia sigilosa</h2>
            <p className="js-tile__text">Registre sua manifestação identificada ou anônima e acompanhe pelo protocolo.</p>
            <span className="js-tile__go">Abrir <span aria-hidden="true">→</span></span>
          </Link>
        </div>
      </div>
    </section>
  );
}
