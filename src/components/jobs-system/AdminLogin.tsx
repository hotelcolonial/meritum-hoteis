"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import { Campo, DicasDemo, Erro, useIr } from "./shared";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import { formatarCpf } from "@/lib/jobs/cpf";
import { DEMO_ACESSOS } from "@/lib/jobs/demo-seed";
import { ROUTES } from "@/lib/site";

/** /jobs/admin: login do RH e da Diretoria */
export default function AdminLogin() {
  const ir = useIr();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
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

  return (
    <section className="js-auth">
      <div className="js-card js-auth__card">
        <h1 className="js-title">Acesso interno</h1>
        <p className="js-lead">Painel do RH e da Diretoria.</p>
        <form className="js-form" onSubmit={entrar} noValidate>
          <Campo label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Campo label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
          <Erro>{erro}</Erro>
          <button type="submit" className="jb-btn jb-btn--gold js-submit mn-focus" disabled={enviando}>{enviando ? "Entrando..." : "Entrar"}</button>
        </form>
        {jobsModoDemo && (
          <DicasDemo
            itens={[
              ["RH", `${DEMO_ACESSOS.rh} · senha ${DEMO_ACESSOS.senha}`],
              ["Diretoria", `${DEMO_ACESSOS.diretoria} · senha ${DEMO_ACESSOS.senha}`],
              ["Colaborador", `${formatarCpf(DEMO_ACESSOS.cpf)} · senha ${DEMO_ACESSOS.senha}`],
            ]}
          />
        )}
        <p className="js-alt">
          <Link href={ROUTES.jobsColaborador} className="js-link mn-focus">Acesso do colaborador</Link>
        </p>
      </div>
    </section>
  );
}
