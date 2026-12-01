"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import { Campo, DicasDemo, Erro, dataBr, useIr } from "./shared";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import { formatarCpf, mascaraCpf, soDigitos } from "@/lib/jobs/cpf";
import { DEMO_ACESSOS } from "@/lib/jobs/demo-seed";
import { ROUTES } from "@/lib/site";

const ERRO_LOGIN = "CPF ou senha inválidos.";
const ERRO_PRIMEIRO = "Não foi possível confirmar seus dados. Confira o CPF e a data de admissão.";

/** /jobs/colaborador: entrar com CPF e senha; se ainda não há senha, "Primeiro acesso" (confere a admissão e cria a senha). */
export default function ColaboradorLogin() {
  const ir = useIr();
  const [etapa, setEtapa] = useState<"login" | "primeiro">("login");
  const [cpf, setCpf] = useState("");
  const [senha, setSenha] = useState("");
  const [admissao, setAdmissao] = useState("");
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Já está logado: vai direto para o painel
  useEffect(() => {
    getRepo().sessaoColaborador().then((s) => { if (s) ir(ROUTES.jobsPainel, true); });
  }, [ir]);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (soDigitos(cpf).length !== 11 || !senha) { setErro(ERRO_LOGIN); return; }
    setEnviando(true);
    const r = await getRepo().loginColaborador(soDigitos(cpf), senha);
    setEnviando(false);
    if (r.ok) ir(ROUTES.jobsPainel);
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
    if (r.ok) ir(ROUTES.jobsPainel);
    else setErro(ERRO_PRIMEIRO);
  };

  return (
    <section className="js-auth">
      <div className="js-card js-auth__card">
        {etapa === "login" ? (
          <>
            <h1 className="js-title">Acesso do colaborador</h1>
            <p className="js-lead">Entre com seu CPF e senha para responder às avaliações e acompanhar suas manifestações.</p>
            <form className="js-form" onSubmit={entrar} noValidate>
              <Campo label="CPF" inputMode="numeric" autoComplete="username" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} required />
              <Campo label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
              <Erro>{erro}</Erro>
              <button type="submit" className="jb-btn jb-btn--gold js-submit mn-focus" disabled={enviando}>{enviando ? "Entrando..." : "Entrar"}</button>
            </form>
            <button type="button" className="js-link mn-focus" onClick={() => { setErro(""); setEtapa("primeiro"); }}>É seu primeiro acesso? Crie sua senha</button>
          </>
        ) : (
          <>
            <h1 className="js-title">Primeiro acesso</h1>
            <p className="js-lead">Confirme seu CPF e sua data de admissão e crie uma senha com pelo menos 8 caracteres.</p>
            <form className="js-form" onSubmit={criarSenha} noValidate>
              <Campo label="CPF" inputMode="numeric" autoComplete="username" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} required />
              <Campo label="Data de admissão" type="date" value={admissao} onChange={(e) => setAdmissao(e.target.value)} required />
              <Campo label="Nova senha" type="password" autoComplete="new-password" minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} dica="Mínimo de 8 caracteres." required />
              <Campo label="Confirme a senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
              <Erro>{erro}</Erro>
              <button type="submit" className="jb-btn jb-btn--gold js-submit mn-focus" disabled={enviando}>{enviando ? "Salvando..." : "Criar senha e entrar"}</button>
            </form>
            <button type="button" className="js-link mn-focus" onClick={() => { setEtapa("login"); setErro(""); }}>Voltar</button>
          </>
        )}
        {jobsModoDemo && (
          <DicasDemo
            itens={[
              ["Colaborador", `${formatarCpf(DEMO_ACESSOS.cpf)} · senha ${DEMO_ACESSOS.senha}`],
              ["Primeiro acesso", `${formatarCpf(DEMO_ACESSOS.cpfPrimeiroAcesso)} · admissão ${dataBr(DEMO_ACESSOS.admissaoPrimeiroAcesso)}`],
              ["RH", `${DEMO_ACESSOS.rh} · senha ${DEMO_ACESSOS.senha}`],
              ["Diretoria", `${DEMO_ACESSOS.diretoria} · senha ${DEMO_ACESSOS.senha}`],
            ]}
          />
        )}
        <p className="js-alt">
          <Link href={ROUTES.jobsAdmin} className="js-link mn-focus">Acesso do RH e da Diretoria</Link>
        </p>
      </div>
    </section>
  );
}
