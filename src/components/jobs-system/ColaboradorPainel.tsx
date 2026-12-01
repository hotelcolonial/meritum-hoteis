"use client";

import { useEffect, useState } from "react";
import Link from "../LocaleLink";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { Carregando, TopBar, useIr } from "./shared";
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

  if (!perfil) return <><TopBar titulo="Área do colaborador" /><Carregando /></>;

  return (
    <>
      <TopBar titulo="Área do colaborador" usuario={perfil.nome} papel="Colaborador" onSair={sair} inicio={ROUTES.jobsPainel} />
      <main className="js-page">
        <div className="js-pagehead">
          <div>
            <h1 className="js-h1">Olá, {perfil.nome.split(" ")[0]}</h1>
            <p className="js-sub">{perfil.cargo} · {perfil.unidade} · {perfil.setor}</p>
          </div>
        </div>
        <div className="js-tiles">
          <div className="js-card js-tile">
            <JobsIcon size={20}>{JOBS_ICONS.clipboard}</JobsIcon>
            <h2 className="js-h2">Avaliação aberta</h2>
            <p className="js-tile__text">Quando houver um ciclo de avaliação aberto, ele aparece aqui. Suas respostas são anônimas.</p>
            <span className="js-tag">Em breve</span>
          </div>
          <div className="js-card js-tile">
            <JobsIcon size={20}>{JOBS_ICONS.lock}</JobsIcon>
            <h2 className="js-h2">Minhas manifestações</h2>
            <p className="js-tile__text">Acompanhe as manifestações que você registrou de forma identificada.</p>
            <span className="js-tag">Em breve</span>
          </div>
          <Link href={ROUTES.jobsDenuncia} className="js-card js-tile mn-focus">
            <JobsIcon size={20}>{JOBS_ICONS.megaphone}</JobsIcon>
            <h2 className="js-h2">Fazer denúncia sigilosa</h2>
            <p className="js-tile__text">Registre sua manifestação identificada ou anônima e acompanhe pelo protocolo.</p>
            <span className="js-link">Abrir formulário</span>
          </Link>
        </div>
      </main>
    </>
  );
}
