"use client";

import { useCallback, useEffect, useState } from "react";
import AdminColaboradores from "./AdminColaboradores";
import { Carregando, useIr } from "./shared";
import { getRepo, type Resumo, type SessaoInterna } from "@/lib/jobs";
import { ROUTES } from "@/lib/site";

const SECOES = [
  { id: "visao-geral", nome: "Visão geral" },
  { id: "colaboradores", nome: "Colaboradores" },
  { id: "denuncias", nome: "Denúncias" },
  { id: "avaliacoes", nome: "Avaliações" },
  { id: "acoes", nome: "Ações de melhoria" },
  { id: "vagas", nome: "Vagas" },
] as const;
type SecaoId = (typeof SECOES)[number]["id"];

const secaoDoHash = (): SecaoId => {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (SECOES.find((s) => s.id === h)?.id ?? "visao-geral") as SecaoId;
};

/** /jobs/admin/painel: só com sessão interna (sem sessão, volta para o login). A seção fica no #hash da URL. */
export default function AdminPainel() {
  const ir = useIr();
  const [sessao, setSessao] = useState<SessaoInterna | null>(null);
  const [secao, setSecao] = useState<SecaoId>("visao-geral");

  useEffect(() => {
    getRepo().sessaoInterna().then((s) => {
      if (!s) { ir(ROUTES.jobsAdmin, true); return; }
      setSessao(s);
      setSecao(secaoDoHash());
    });
    const onHash = () => setSecao(secaoDoHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [ir]);

  const sair = async () => {
    await getRepo().sairInterno();
    ir(ROUTES.jobsAdmin, true);
  };

  if (!sessao) return <section className="js-page"><div className="jb-wrap"><Carregando /></div></section>;

  const atual = SECOES.find((s) => s.id === secao)!;
  return (
    <section className="js-page js-admin">
      <div className="jb-wrap js-admin__grid">
        <aside className="js-side">
          <div className="js-side__user">
            <span className="js-side__name">{sessao.nome}</span>
            <span className="js-side__role">{sessao.papel === "rh" ? "RH" : "Diretoria: somente leitura"}</span>
          </div>
          <nav className="js-side__nav" aria-label="Painel interno">
            {SECOES.map((s) => (
              <a key={s.id} href={`#${s.id}`} className={"js-side__link mn-focus" + (s.id === secao ? " is-active" : "")} aria-current={s.id === secao ? "page" : undefined}>
                {s.nome}
              </a>
            ))}
          </nav>
          <button type="button" className="js-link js-side__out mn-focus" onClick={sair}>Sair</button>
        </aside>
        <div className="js-content">
          {secao === "visao-geral" && <VisaoGeral sessao={sessao} />}
          {secao === "colaboradores" && <AdminColaboradores podeEditar={sessao.papel === "rh"} />}
          {secao !== "visao-geral" && secao !== "colaboradores" && (
            <div className="js-card js-empty">
              <h1 className="js-title">{atual.nome}</h1>
              <p className="js-lead">Disponível na próxima etapa.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function VisaoGeral({ sessao }: { sessao: SessaoInterna }) {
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

  return (
    <>
      <h1 className="js-title">Visão geral</h1>
      <p className="js-lead">Olá, {sessao.nome}.</p>
      {!resumo ? <Carregando /> : (
        <div className="js-stats">
          <div className="js-card js-stat"><span className="js-stat__n">{resumo.colaboradoresAtivos}</span><span className="js-stat__l">Colaboradores ativos</span></div>
          <div className="js-card js-stat"><span className="js-stat__n">{resumo.primeirosAcessosPendentes}</span><span className="js-stat__l">Primeiros acessos pendentes</span></div>
          <div className="js-card js-stat"><span className="js-stat__n">{resumo.lideres}</span><span className="js-stat__l">Líderes</span></div>
          {resumo.porUnidade.map((u) => (
            <div key={u.unidade} className="js-card js-stat"><span className="js-stat__n">{u.ativos}</span><span className="js-stat__l">Ativos em {u.unidade}</span></div>
          ))}
        </div>
      )}
      {repo.restaurarDemo && (
        <div className="js-card js-restore">
          <div>
            <h2 className="js-subtitle">Dados da demonstração</h2>
            <p className="js-text">Apaga tudo o que foi alterado neste navegador e recarrega os dados fictícios.</p>
          </div>
          {confirmar ? (
            <div className="js-actions">
              <button type="button" className="jb-btn jb-btn--gold jb-btn--sm mn-focus" onClick={restaurar}>Confirmar</button>
              <button type="button" className="jb-btn jb-btn--navy jb-btn--sm mn-focus" onClick={() => setConfirmar(false)}>Cancelar</button>
            </div>
          ) : (
            <button type="button" className="jb-btn jb-btn--navy jb-btn--sm mn-focus" onClick={() => { setAviso(""); setConfirmar(true); }}>Restaurar dados da demonstração</button>
          )}
          {aviso && <p className="js-ok" role="status">{aviso}</p>}
        </div>
      )}
    </>
  );
}
