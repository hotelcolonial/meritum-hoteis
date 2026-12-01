"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import Logo from "../Logo";
import { Campo, Erro, TopBar, useIr } from "./shared";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import { formatarCpf, mascaraCpf, soDigitos } from "@/lib/jobs/cpf";
import { DEMO_ACESSOS } from "@/lib/jobs/demo-seed";
import { ROUTES } from "@/lib/site";

const ERRO_LOGIN = "CPF ou senha inválidos.";
const ERRO_PRIMEIRO = "Não foi possível confirmar seus dados. Confira o CPF e a data de admissão.";

/** Veio do formulário de denúncia para se identificar: volta para ele depois de entrar (só esse destino é aceito) */
const destino = () => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("voltar") === "denuncia" ? ROUTES.jobsDenuncia : ROUTES.jobsPainel);

/** /jobs/colaborador: entrar com CPF e senha; se ainda não há senha, "Primeiro acesso" (confere a admissão e cria a senha). */
export default function ColaboradorLogin() {
  const ir = useIr();
  const [etapa, setEtapa] = useState<"login" | "primeiro">("login");
  // Modo demo: já vem preenchido com o colaborador de teste
  const [cpf, setCpf] = useState(jobsModoDemo ? formatarCpf(DEMO_ACESSOS.cpf) : "");
  const [senha, setSenha] = useState(jobsModoDemo ? DEMO_ACESSOS.senha : "");
  const [admissao, setAdmissao] = useState("");
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Já está logado: segue direto
  useEffect(() => {
    getRepo().sessaoColaborador().then((s) => { if (s) ir(destino(), true); });
  }, [ir]);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (soDigitos(cpf).length !== 11 || !senha) { setErro(ERRO_LOGIN); return; }
    setEnviando(true);
    const r = await getRepo().loginColaborador(soDigitos(cpf), senha);
    setEnviando(false);
    if (r.ok) ir(destino());
    else if (r.motivo === "primeiro_acesso") { setSenha(""); setEtapa("primeiro"); }
    else setErro(ERRO_LOGIN);
  };

  const criarSenha = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== confirma) { setErro("As senhas não são iguais."); return; }
    if (soDigitos(cpf).length !== 11 || !admissao) { setErro(ERRO_PRIMEIRO); return; }
    setEnviando(true);
    const r = await getRepo().definirSenha(soDigitos(cpf), admissao, nova);
    setEnviando(false);
    if (r.ok) ir(destino());
    else setErro(ERRO_PRIMEIRO);
  };

  const usarTeste = (tipo: "colaborador" | "primeiro") => {
    setErro("");
    if (tipo === "colaborador") {
      setEtapa("login");
      setCpf(formatarCpf(DEMO_ACESSOS.cpf));
      setSenha(DEMO_ACESSOS.senha);
    } else {
      setEtapa("primeiro");
      setCpf(formatarCpf(DEMO_ACESSOS.cpfPrimeiroAcesso));
      setAdmissao(DEMO_ACESSOS.admissaoPrimeiroAcesso);
      setNova("");
      setConfirma("");
    }
  };

  return (
    <>
      <TopBar />
      <main className="js-auth">
        <Link href={ROUTES.jobs} className="js-auth__logo mn-focus" aria-label="Méritum Hotéis, Carreiras">
          <Logo variant="horizontal" tone="azul" height={36} />
        </Link>
        <div className="js-card js-auth__card">
          {etapa === "login" ? (
            <>
              <h1 className="js-h1">Acesso do colaborador</h1>
              <p className="js-sub">Entre com seu CPF e senha.</p>
              <form className="js-form" onSubmit={entrar} noValidate>
                <Campo label="CPF" inputMode="numeric" autoComplete="username" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} required />
                <Campo label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Entrando..." : "Entrar"}</button>
              </form>
              <p className="js-auth__alt">
                <button type="button" className="js-link" onClick={() => { setErro(""); setEtapa("primeiro"); }}>Primeiro acesso? Crie sua senha</button>
              </p>
            </>
          ) : (
            <>
              <h1 className="js-h1">Primeiro acesso</h1>
              <p className="js-sub">Confirme seu CPF e sua data de admissão e crie uma senha.</p>
              <form className="js-form" onSubmit={criarSenha} noValidate>
                <Campo label="CPF" inputMode="numeric" autoComplete="username" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} required />
                <Campo label="Data de admissão" type="date" value={admissao} onChange={(e) => setAdmissao(e.target.value)} required />
                <Campo label="Nova senha" type="password" autoComplete="new-password" minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} dica="Mínimo de 8 caracteres." required />
                <Campo label="Confirme a senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Salvando..." : "Criar senha e entrar"}</button>
              </form>
              <p className="js-auth__alt">
                <button type="button" className="js-link" onClick={() => { setEtapa("login"); setErro(""); }}>Voltar para o login</button>
              </p>
            </>
          )}
          {jobsModoDemo && (
            <div className="js-testaccess">
              <span>Acessos de teste:</span>
              <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => usarTeste("colaborador")}>Colaborador</button>
              <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => usarTeste("primeiro")}>Primeiro acesso</button>
            </div>
          )}
        </div>
        <p className="js-auth__alt">
          <Link href={ROUTES.jobsAdmin} className="js-link">Acesso do RH e da Diretoria</Link>
        </p>
      </main>
    </>
  );
}
