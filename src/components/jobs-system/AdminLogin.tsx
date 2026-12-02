"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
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
  // Senha temporária: troca obrigatória antes de entrar
  const [trocar, setTrocar] = useState(false);
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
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
    if (s && "trocarSenha" in s) setTrocar(true);
    else if (s) ir(ROUTES.jobsAdminPainel);
    else setErro("E-mail ou senha inválidos.");
  };

  const trocarSenha = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== confirma) { setErro("As senhas não são iguais."); return; }
    if (nova === senha) { setErro("A nova senha precisa ser diferente da temporária."); return; }
    setEnviando(true);
    const s = await getRepo().trocarSenhaInterna?.(email, senha, nova);
    setEnviando(false);
    if (s) ir(ROUTES.jobsAdminPainel);
    else { setErro("Não foi possível trocar a senha. Entre de novo."); setTrocar(false); setSenha(""); }
  };

  const usarTeste = (quem: "rh" | "diretoria") => {
    setErro("");
    setEmail(DEMO_ACESSOS[quem]);
    setSenha(DEMO_ACESSOS.senha);
  };

  return (
    <>
      <TopBar titulo="Acesso interno" />
      <main className="js-auth">
        <div className="js-card js-auth__card">
          {trocar ? (
            <>
              <h1 className="js-h1">Crie uma nova senha</h1>
              <p className="js-sub">Você entrou com uma senha temporária. Crie a sua para continuar.</p>
              <form className="js-form" onSubmit={trocarSenha} noValidate>
                <Campo label="Nova senha" type="password" autoComplete="new-password" minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} dica="Mínimo de 8 caracteres." required />
                <Campo label="Confirme a senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Salvando..." : "Salvar senha e entrar"}</button>
              </form>
            </>
          ) : (<>
          <h1 className="js-h1">Acesso interno</h1>
          <p className="js-sub">Painel do RH e da Diretoria.</p>
          <form className="js-form" onSubmit={entrar} noValidate>
            <Campo label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Campo label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
            <Erro>{erro}</Erro>
            <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Entrando..." : "Entrar"}</button>
          </form>
          </>)}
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
