"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import Logo from "../Logo";
import { Campo, Erro, TopBar, useIr } from "./shared";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import { DEMO_ACESSOS } from "@/lib/jobs/demo-seed";
import { ROUTES } from "@/lib/site";

/** /jobs/admin: login do RH e da Diretoria */
export default function AdminLogin() {
  const ir = useIr();
  // Modo demo: já vem preenchido com o RH de teste
  const [email, setEmail] = useState(jobsModoDemo ? DEMO_ACESSOS.rh : "");
  const [senha, setSenha] = useState(jobsModoDemo ? DEMO_ACESSOS.senha : "");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    getRepo().sessaoInterna().then((s) => { if (s) ir(ROUTES.jobsAdminPainel, true); });
  }, [ir]);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const s = await getRepo().loginInterno(email, senha);
    setEnviando(false);
    if (s) ir(ROUTES.jobsAdminPainel);
    else setErro("E-mail ou senha inválidos.");
  };

  const usarTeste = (quem: "rh" | "diretoria") => {
    setErro("");
    setEmail(DEMO_ACESSOS[quem]);
    setSenha(DEMO_ACESSOS.senha);
  };

  return (
    <>
      <TopBar />
      <main className="js-auth">
        <Link href={ROUTES.jobs} className="js-auth__logo mn-focus" aria-label="Méritum Hotéis, Carreiras">
          <Logo variant="horizontal" tone="azul" height={36} />
        </Link>
        <div className="js-card js-auth__card">
          <h1 className="js-h1">Acesso interno</h1>
          <p className="js-sub">Painel do RH e da Diretoria.</p>
          <form className="js-form" onSubmit={entrar} noValidate>
            <Campo label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Campo label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            <Erro>{erro}</Erro>
            <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Entrando..." : "Entrar"}</button>
          </form>
          {jobsModoDemo && (
            <div className="js-testaccess">
              <span>Acessos de teste:</span>
              <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => usarTeste("rh")}>RH</button>
              <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => usarTeste("diretoria")}>Diretoria</button>
            </div>
          )}
        </div>
        <p className="js-auth__alt">
          <Link href={ROUTES.jobsColaborador} className="js-link">Acesso do colaborador</Link>
        </p>
      </main>
    </>
  );
}
