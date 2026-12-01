"use client";

import { useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import DenunciaView from "./DenunciaView";
import { Campo, Erro, TopBar } from "./shared";
import { getRepo, jobsModoDemo, type DenunciaPublica } from "@/lib/jobs";
import { DEMO_DENUNCIA } from "@/lib/jobs/demo-seed";
import { ROUTES } from "@/lib/site";

/**
 * /jobs/denuncia/acompanhar: protocolo + senha. Os dois ficam só na memória da página (nunca na URL,
 * para não aparecerem no histórico nem em analytics) e somem ao sair.
 */
export default function Acompanhar() {
  // Modo demo: já vem preenchido com a manifestação de teste
  const [protocolo, setProtocolo] = useState(jobsModoDemo ? DEMO_DENUNCIA.protocolo : "");
  const [senha, setSenha] = useState(jobsModoDemo ? DEMO_DENUNCIA.senha : "");
  const [d, setD] = useState<DenunciaPublica | null>(null);
  const [erro, setErro] = useState("");
  const [buscando, setBuscando] = useState(false);

  const buscar = async (e?: FormEvent) => {
    e?.preventDefault();
    setErro("");
    if (!protocolo.trim() || !senha.trim()) { setErro("Informe o protocolo e a senha."); return; }
    setBuscando(true);
    const r = await getRepo().acompanharDenuncia(protocolo, senha);
    setBuscando(false);
    if (r) setD(r);
    else setErro("Protocolo ou senha incorretos.");
  };

  const responder = async (texto: string) => {
    const ok = await getRepo().responderComoDenunciante(protocolo, senha, texto);
    if (ok) setD(await getRepo().acompanharDenuncia(protocolo, senha));
    return ok;
  };

  const sair = () => {
    setD(null);
    setProtocolo("");
    setSenha("");
  };

  return (
    <>
      <TopBar titulo="Canal de Ética" direita={<Link href={ROUTES.jobsDenuncia} className="js-barlink"><span className="js-hide-mob">Nova manifestação</span><span className="js-show-mob">Nova</span></Link>} />
      {d ? (
        <main className="js-page js-page--narrow">
          <div className="js-pagehead">
            <div>
              <h1 className="js-h1">Acompanhar manifestação</h1>
              <p className="js-sub">Ao terminar, clique em Sair para não deixar a manifestação aberta neste aparelho.</p>
            </div>
            <div className="js-actions"><button type="button" className="js-btn js-btn--secondary" onClick={sair}>Sair</button></div>
          </div>
          <DenunciaView d={d} onResponder={responder} />
        </main>
      ) : (
        <main className="js-auth">
          <div className="js-card js-auth__card">
            <h1 className="js-h1">Acompanhar manifestação</h1>
            <p className="js-sub">Use o protocolo e a senha que você recebeu ao enviar.</p>
            {/* form só para o Enter funcionar; sem action e sem nome, os campos não vão a lugar nenhum além do repositório */}
            <form className="js-form" onSubmit={buscar} noValidate autoComplete="off">
              <Campo label="Protocolo" placeholder="MRT-0000-000000" value={protocolo} onChange={(e) => setProtocolo(e.target.value.toUpperCase())} spellCheck={false} required />
              <Campo label="Senha de acompanhamento" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
              <Erro>{erro}</Erro>
              <button type="submit" className="js-btn js-btn--block" disabled={buscando}>{buscando ? "Buscando..." : "Acompanhar"}</button>
            </form>
            {jobsModoDemo && (
              <div className="js-testaccess">
                <span>Acesso de teste:</span>
                <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => { setErro(""); setProtocolo(DEMO_DENUNCIA.protocolo); setSenha(DEMO_DENUNCIA.senha); }}>Manifestação concluída</button>
              </div>
            )}
          </div>
          <p className="js-auth__alt">Não tem protocolo? <Link href={ROUTES.jobsDenuncia} className="js-link">Fazer uma manifestação</Link></p>
        </main>
      )}
    </>
  );
}
