"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import { Campo, Erro, TopBar, useIr } from "./shared";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import { formatarCpf, mascaraCpf, soDigitos } from "@/lib/jobs/cpf";
import { DEMO_ACESSOS } from "@/lib/jobs/demo-seed";
import { AVISO_PRIVACIDADE_RESUMO, AVISO_PRIVACIDADE_VERSAO } from "@/lib/jobs/privacidade";
import { ROUTES } from "@/lib/site";

const ERRO_LOGIN = "CPF ou senha inválidos.";
const ERRO_PRIMEIRO = "Não foi possível confirmar seus dados. Confira o CPF e a data de admissão.";
const ERRO_AVISO = "Para continuar, marque que leu e entendeu o Aviso de Privacidade.";

/** Veio do formulário de denúncia para se identificar: volta para ele depois de entrar (só esse destino é aceito) */
const destino = () => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("voltar") === "denuncia" ? ROUTES.jobsDenuncia : ROUTES.jobsPainel);

/** /jobs/colaborador: entrar com CPF e senha; se ainda não há senha, "Primeiro acesso" (confere a admissão e cria a senha). */
export default function ColaboradorLogin() {
  const ir = useIr();
  const [etapa, setEtapa] = useState<"login" | "primeiro" | "trocar">("login");
  // Modo demo: já vem preenchido com o colaborador de teste
  const [cpf, setCpf] = useState(jobsModoDemo ? formatarCpf(DEMO_ACESSOS.cpf) : "");
  const [senha, setSenha] = useState(jobsModoDemo ? DEMO_ACESSOS.senha : "");
  const [admissao, setAdmissao] = useState("");
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  /** Primeiro acesso: ciência do Aviso de Privacidade (obrigatória) */
  const [ciente, setCiente] = useState(false);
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
    else if (r.motivo === "trocar_senha") { setNova(""); setConfirma(""); setEtapa("trocar"); }
    else setErro(ERRO_LOGIN);
  };

  const criarSenha = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== confirma) { setErro("As senhas não são iguais."); return; }
    if (soDigitos(cpf).length !== 11 || !admissao) { setErro(ERRO_PRIMEIRO); return; }
    if (!ciente) { setErro(ERRO_AVISO); return; }
    setEnviando(true);
    const r = await getRepo().definirSenha(soDigitos(cpf), admissao, nova, AVISO_PRIVACIDADE_VERSAO);
    setEnviando(false);
    if (r.ok) ir(destino());
    else setErro(ERRO_PRIMEIRO);
  };

  /** Senha temporária (redefinida pelo RH): troca obrigatória */
  const trocarSenha = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== confirma) { setErro("As senhas não são iguais."); return; }
    if (nova === senha) { setErro("A nova senha precisa ser diferente da temporária."); return; }
    setEnviando(true);
    const r = await getRepo().trocarSenhaColaborador?.(soDigitos(cpf), senha, nova);
    setEnviando(false);
    if (r?.ok) ir(destino());
    else { setErro(ERRO_LOGIN); setSenha(""); setEtapa("login"); }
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
      setCiente(false);
    }
  };

  return (
    <>
      <TopBar titulo="Acesso do colaborador" />
      <main className="js-auth">
        <div className={`js-card js-auth__card${etapa === "primeiro" ? " js-auth__card--largo" : ""}`}>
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
          ) : etapa === "trocar" ? (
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
          ) : (
            <>
              <h1 className="js-h1">Primeiro acesso</h1>
              <p className="js-sub">Leia o resumo do Aviso de Privacidade, confirme seu CPF e sua data de admissão e crie uma senha.</p>
              <form className="js-form" onSubmit={criarSenha} noValidate>
                <section className="js-aviso" aria-labelledby="js-aviso-titulo">
                  <h2 id="js-aviso-titulo" className="js-aviso__titulo">Aviso de Privacidade: em resumo</h2>
                  <ul className="js-aviso__lista">
                    {AVISO_PRIVACIDADE_RESUMO.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                  <Link href={ROUTES.jobsPrivacidade} className="js-link" target="_blank" rel="noopener">
                    Ler o aviso completo<span className="sr-only"> (abre em nova aba)</span>
                  </Link>
                  <label className="js-aviso__check">
                    <input type="checkbox" checked={ciente} onChange={(e) => { setCiente(e.target.checked); if (e.target.checked && erro === ERRO_AVISO) setErro(""); }} required aria-required="true" />
                    <span>Li e entendi o Aviso de Privacidade</span>
                  </label>
                </section>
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
