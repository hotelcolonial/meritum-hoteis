"use client";

import { useEffect, useState } from "react";
import Link from "../LocaleLink";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import AvaliacaoResponder from "./AvaliacaoResponder";
import DenunciaView, { TAG_STATUS } from "./DenunciaView";
import { Carregando, TopBar, dataBr, useIr } from "./shared";
import { CATEGORIAS, STATUS, getRepo, type DenunciaPublica, type MinhaAvaliacao, type PerfilColaborador } from "@/lib/jobs";
import { ROUTES } from "@/lib/site";

/** /jobs/colaborador/painel: só com sessão de colaborador (sem sessão, volta para o login). */
export default function ColaboradorPainel() {
  const ir = useIr();
  const [perfil, setPerfil] = useState<PerfilColaborador | null>(null);
  const [minhas, setMinhas] = useState<DenunciaPublica[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [avaliacao, setAvaliacao] = useState<MinhaAvaliacao | null>(null);
  const [respondendo, setRespondendo] = useState(false);
  const [agradecimento, setAgradecimento] = useState(false);

  useEffect(() => {
    const repo = getRepo();
    Promise.all([repo.meuPerfil(), repo.minhasDenuncias(), repo.minhaAvaliacao()]).then(([p, m, a]) => {
      if (!p) { ir(ROUTES.jobsColaborador, true); return; }
      setPerfil(p);
      setMinhas(m);
      setAvaliacao(a);
    });
  }, [ir]);

  const enviada = async () => {
    setAvaliacao(await getRepo().minhaAvaliacao());
    setRespondendo(false);
    setAgradecimento(true);
    window.scrollTo({ top: 0 });
  };

  const responder = async (id: string, texto: string) => {
    const ok = await getRepo().responderMinhaDenuncia(id, texto);
    if (ok) setMinhas(await getRepo().minhasDenuncias());
    return ok;
  };
  const selecionada = minhas.find((m) => m.id === aberta);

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
        {agradecimento && <p className="js-success" role="status" style={{ marginBottom: 16 }}>Respostas enviadas. Obrigado por participar.</p>}
        {respondendo && avaliacao ? (
          <AvaliacaoResponder avaliacao={avaliacao} onEnviada={enviada} onCancelar={() => setRespondendo(false)} />
        ) : (
        <div className="js-tiles">
          <div className="js-card js-tile">
            <JobsIcon size={20}>{JOBS_ICONS.clipboard}</JobsIcon>
            <h2 className="js-h2">Avaliação aberta</h2>
            {!avaliacao ? (
              <>
                <p className="js-tile__text">Nenhuma avaliação aberta agora. Quando houver, ela aparece aqui.</p>
                <span className="js-tag">Sem avaliação aberta</span>
              </>
            ) : avaliacao.respondidaEm ? (
              <>
                <p className="js-tile__text">{avaliacao.ciclo.titulo}</p>
                <span className="js-tag js-tag--ok">Respondida em {dataBr(avaliacao.respondidaEm)}. Obrigado.</span>
              </>
            ) : (
              <>
                <p className="js-tile__text">{avaliacao.ciclo.titulo}. Responda até {dataBr(avaliacao.ciclo.fim)}. Suas respostas são anônimas.</p>
                <button type="button" className="js-btn js-btn--sm" onClick={() => { setAgradecimento(false); setRespondendo(true); }}>Responder</button>
              </>
            )}
          </div>
          <a href="#minhas" className="js-card js-tile mn-focus">
            <JobsIcon size={20}>{JOBS_ICONS.lock}</JobsIcon>
            <h2 className="js-h2">Minhas manifestações</h2>
            <p className="js-tile__text">As manifestações que você registrou de forma identificada.</p>
            <span className="js-tag">{minhas.length} {minhas.length === 1 ? "manifestação" : "manifestações"}</span>
          </a>
          <Link href={ROUTES.jobsDenuncia} className="js-card js-tile mn-focus">
            <JobsIcon size={20}>{JOBS_ICONS.megaphone}</JobsIcon>
            <h2 className="js-h2">Fazer denúncia sigilosa</h2>
            <p className="js-tile__text">Registre sua manifestação identificada ou anônima e acompanhe pelo protocolo.</p>
            <span className="js-link">Abrir formulário</span>
          </Link>
        </div>
        )}

        <section id="minhas" className="js-section" style={{ marginTop: 32 }}>
          <div className="js-pagehead" style={{ marginBottom: 16 }}>
            <div>
              <h2 className="js-h1" style={{ fontSize: 20 }}>Minhas manifestações</h2>
              <p className="js-sub">Só as identificadas. As anônimas você acompanha pelo protocolo e pela senha.</p>
            </div>
          </div>
          {selecionada ? (
            <div className="js-stack">
              <div><button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => setAberta(null)}>Voltar para a lista</button></div>
              <DenunciaView d={selecionada} onResponder={(t) => responder(selecionada.id, t)} />
            </div>
          ) : (
            <div className="js-card js-table-wrap">
              {minhas.length === 0 ? (
                <p className="js-empty">Você ainda não tem manifestações identificadas.</p>
              ) : (
                <table className="js-table">
                  <thead><tr><th scope="col">Protocolo</th><th scope="col">Tipo</th><th scope="col">Enviada em</th><th scope="col">Situação</th><th scope="col"><span className="js-sr">Abrir</span></th></tr></thead>
                  <tbody>
                    {minhas.map((m) => (
                      <tr key={m.id} className="js-table__click" onClick={() => setAberta(m.id)}>
                        <td className="js-nowrap js-table__strong">{m.protocolo}</td>
                        <td>{CATEGORIAS[m.categoria]}</td>
                        <td className="js-nowrap">{dataBr(m.criadaEm)}</td>
                        <td><span className={TAG_STATUS[m.status]}>{STATUS[m.status]}</span></td>
                        <td className="is-num"><button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={(e) => { e.stopPropagation(); setAberta(m.id); }}>Abrir</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      </main>
    </>
  );
}
