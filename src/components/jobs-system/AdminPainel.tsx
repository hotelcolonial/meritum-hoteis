"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import AdminAcoes from "./AdminAcoes";
import AdminAvaliacoes from "./AdminAvaliacoes";
import AdminColaboradores from "./AdminColaboradores";
import AdminConfiguracoes from "./AdminConfiguracoes";
import AdminDenuncias from "./AdminDenuncias";
import AdminVagas from "./AdminVagas";
import { Carregando, TopBar, useIr } from "./shared";
import { STATUS, getRepo, type Resumo, type SessaoInterna, type StatusDenuncia } from "@/lib/jobs";
import { ROUTES } from "@/lib/site";

type Secao = { id: string; nome: string; icone: ReactNode; disponivel: boolean };

const SECOES: Secao[] = [
  { id: "visao-geral", nome: "Visão geral", icone: JOBS_ICONS.grid, disponivel: true },
  { id: "colaboradores", nome: "Colaboradores", icone: JOBS_ICONS.people, disponivel: true },
  { id: "denuncias", nome: "Denúncias", icone: JOBS_ICONS.shield, disponivel: true },
  { id: "avaliacoes", nome: "Avaliações", icone: JOBS_ICONS.clipboard, disponivel: true },
  { id: "acoes", nome: "Ações de melhoria", icone: JOBS_ICONS.check, disponivel: true },
  { id: "vagas", nome: "Vagas", icone: JOBS_ICONS.briefcase, disponivel: true },
  { id: "configuracoes", nome: "Configurações", icone: JOBS_ICONS.sliders, disponivel: true },
];

const secaoDoHash = (): string => {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return SECOES.find((s) => s.id === h && s.disponivel)?.id ?? "visao-geral";
};

const PAPEL = { rh: "RH", diretoria: "Diretoria" } as const;

/** /jobs/admin/painel: só com sessão interna (sem sessão, volta para o login). A seção fica no #hash da URL. */
export default function AdminPainel() {
  const ir = useIr();
  const [sessao, setSessao] = useState<SessaoInterna | null>(null);
  const [secao, setSecao] = useState("visao-geral");
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    getRepo().sessaoInterna().then((s) => {
      if (!s) { ir(ROUTES.jobsAdmin, true); return; }
      setSessao(s);
      setSecao(secaoDoHash());
    });
    const onHash = () => { setSecao(secaoDoHash()); setMenu(false); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [ir]);

  // Gaveta do celular: Esc fecha
  useEffect(() => {
    if (!menu) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [menu]);

  const sair = async () => {
    await getRepo().sairInterno();
    ir(ROUTES.jobsAdmin, true);
  };

  if (!sessao) return <><TopBar titulo="Painel interno" /><Carregando /></>;

  return (
    <>
      <TopBar titulo="Painel interno" usuario={sessao.nome} papel={PAPEL[sessao.papel]} onSair={sair} onMenu={() => setMenu(true)} menuAberto={menu} inicio={ROUTES.jobsAdminPainel} />
      <div className="js-shell">
        <nav id="js-sidebar" className={"js-sidebar" + (menu ? " is-open" : "")} aria-label="Painel interno">
          {SECOES.map((s) =>
            s.disponivel ? (
              <a key={s.id} href={`#${s.id}`} className={"js-nav mn-focus" + (s.id === secao ? " is-active" : "")} aria-current={s.id === secao ? "page" : undefined} onClick={() => setMenu(false)}>
                <JobsIcon size={18}>{s.icone}</JobsIcon>{s.nome}
              </a>
            ) : (
              <span key={s.id} className="js-nav is-disabled" aria-disabled="true">
                <JobsIcon size={18}>{s.icone}</JobsIcon>{s.nome}<span className="js-soonpill">Em breve</span>
              </span>
            ),
          )}
        </nav>
        <div className={"js-overlay" + (menu ? " is-open" : "")} onClick={() => setMenu(false)} aria-hidden="true" />
        <main className="js-content">
          {secao === "visao-geral" && <VisaoGeral />}
          {secao === "colaboradores" && <AdminColaboradores podeEditar={sessao.papel === "rh"} />}
          {secao === "denuncias" && <AdminDenuncias sessao={sessao} />}
          {secao === "avaliacoes" && <AdminAvaliacoes podeEditar={sessao.papel === "rh"} />}
          {secao === "acoes" && <AdminAcoes podeEditar={sessao.papel === "rh"} />}
          {secao === "vagas" && <AdminVagas podeEditar={sessao.papel === "rh"} />}
          {secao === "configuracoes" && <AdminConfiguracoes podeEditar={sessao.papel === "rh"} />}
        </main>
      </div>
    </>
  );
}

function Numero({ rotulo, valor, icone, alerta }: { rotulo: string; valor: number; icone: ReactNode; alerta?: boolean }) {
  return (
    <div className={"js-card js-stat" + (alerta && valor > 0 ? " js-stat--alert" : "")}>
      <span className="js-stat__label">{rotulo}</span>
      <span className="js-stat__value">{valor}</span>
      <JobsIcon size={18}>{icone}</JobsIcon>
    </div>
  );
}

function VisaoGeral() {
  const repo = getRepo();
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState("");
  const [versao, setVersao] = useState(0);
  const carregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    getRepo().resumo().then((r) => { if (vivo) setResumo(r); });
    return () => { vivo = false; };
  }, [versao]);

  const restaurar = async () => {
    await repo.restaurarDemo?.();
    setConfirmar(false);
    setAviso("Dados da demonstração restaurados.");
    carregar();
  };

  if (!resumo) return <Carregando />;
  const abertas = resumo.denunciasPorStatus.recebida + resumo.denunciasPorStatus.em_analise + resumo.denunciasPorStatus.em_apuracao;

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Visão geral</h1>
          <p className="js-sub">Resumo do cadastro e do Canal de Ética.</p>
        </div>
      </div>
      <div className="js-stats js-stats--5">
        <Numero rotulo="Colaboradores ativos" valor={resumo.colaboradoresAtivos} icone={JOBS_ICONS.people} />
        <Numero rotulo="Primeiros acessos pendentes" valor={resumo.primeirosAcessosPendentes} icone={JOBS_ICONS.person} />
        <Numero rotulo="Líderes" valor={resumo.lideres} icone={JOBS_ICONS.star} />
        <Numero rotulo="Denúncias abertas" valor={abertas} icone={JOBS_ICONS.shield} />
        <Numero rotulo="Vagas publicadas" valor={resumo.vagasPublicadas} icone={JOBS_ICONS.briefcase} />
      </div>
      <div className="js-card js-section" style={{ marginTop: 16 }}>
        <div className="js-card__head"><h2 className="js-h2">Colaboradores por unidade</h2></div>
        <div className="js-table-wrap">
          <table className="js-table">
            <thead><tr><th scope="col">Unidade</th><th scope="col" className="is-num">Ativos</th><th scope="col" className="is-num">Primeiro acesso pendente</th></tr></thead>
            <tbody>
              {resumo.porUnidade.map((u) => (
                <tr key={u.unidade}><td className="js-table__strong">{u.unidade}</td><td className="is-num">{u.ativos}</td><td className="is-num">{u.pendentes}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="js-card js-section" style={{ marginTop: 16 }}>
        <div className="js-card__head"><h2 className="js-h2">Avaliações</h2><a href="#avaliacoes" className="js-link">Ver avaliações</a></div>
        <div className="js-card__body">
          <dl className="js-kv">
            <dt>Ciclo aberto</dt>
            <dd>{resumo.avaliacaoAberta ? <>{resumo.avaliacaoAberta.titulo}: <strong>{resumo.avaliacaoAberta.percentual}%</strong> de participação</> : <span className="js-muted">Nenhum ciclo aberto</span>}</dd>
            <dt>Risco alto</dt>
            <dd>{!resumo.ultimoEncerrado ? <span className="js-muted">Nenhum ciclo encerrado</span> : resumo.ultimoEncerrado.dimensoesAlto.length ? <>{resumo.ultimoEncerrado.dimensoesAlto.map((d) => <span key={d} className="js-risk js-risk--alto" style={{ marginRight: 6 }}>{d}</span>)}<span className="js-muted"> no ciclo {resumo.ultimoEncerrado.titulo}</span></> : <span className="js-muted">Nenhuma dimensão em risco alto no ciclo {resumo.ultimoEncerrado.titulo}</span>}</dd>
          </dl>
        </div>
      </div>
      <div className="js-card js-section" style={{ marginTop: 16 }}>
        <div className="js-card__head">
          <h2 className="js-h2">Denúncias por status</h2>
          {resumo.denunciasAtrasadas > 0 ? <span className="js-tag js-tag--err">{resumo.denunciasAtrasadas} {resumo.denunciasAtrasadas === 1 ? "atrasada" : "atrasadas"}</span> : <span className="js-tag js-tag--ok">Nenhuma atrasada</span>}
        </div>
        <div className="js-table-wrap">
          <table className="js-table">
            <thead><tr><th scope="col">Status</th><th scope="col" className="is-num">Manifestações</th></tr></thead>
            <tbody>
              {(Object.keys(STATUS) as StatusDenuncia[]).map((st) => (
                <tr key={st}><td>{STATUS[st]}</td><td className="is-num">{resumo.denunciasPorStatus[st]}</td></tr>
              ))}
              <tr><td className="js-table__strong">Atrasadas</td><td className="is-num js-table__strong">{resumo.denunciasAtrasadas}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      {repo.restaurarDemo && (
        <div className="js-card js-democard">
          <div>
            <h2 className="js-h2">Dados da demonstração</h2>
            <p className="js-sub">Apaga o que foi alterado neste navegador e recarrega os dados fictícios.</p>
          </div>
          {confirmar ? (
            <div className="js-actions">
              <button type="button" className="js-btn js-btn--sm" onClick={restaurar}>Confirmar</button>
              <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => setConfirmar(false)}>Cancelar</button>
            </div>
          ) : (
            <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => { setAviso(""); setConfirmar(true); }}>Restaurar dados da demonstração</button>
          )}
          {aviso && <p className="js-success" role="status">{aviso}</p>}
        </div>
      )}
    </>
  );
}
