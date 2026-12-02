"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "../LocaleLink";
import { CaixaAviso, Campo, Erro, TopBar, useConfigPublica, useIr } from "./shared";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import { formatarCpf, mascaraCpf, soDigitos } from "@/lib/jobs/cpf";
import { DEMO_ACESSOS } from "@/lib/jobs/demo-seed";
import { ERRO_BLOQUEADO, ERRO_CODIGO, normalizarCodigo } from "@/lib/jobs/ativacao";
import { ROUTES } from "@/lib/site";

const ERRO_LOGIN = "CPF ou senha inválidos.";
const ERRO_AVISO = "Para continuar, marque que leu e entendeu o Aviso de Privacidade.";

/** Veio do formulário de denúncia para se identificar: volta para ele depois de entrar (só esse destino é aceito) */
const destino = () => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("voltar") === "denuncia" ? ROUTES.jobsDenuncia : ROUTES.jobsPainel);

/**
 * /jobs/colaborador: entrar com CPF e senha. Primeiro acesso: o código de ativação entregue pelo RH → a pessoa
 * confirma o nome → informa o CPF (que passa a ser o login), dá ciência do Aviso de Privacidade e cria a senha. Ciência do Aviso de Privacidade: no primeiro acesso, na troca da senha temporária (se pendente) e quando o
 * aviso mudou desde a última ciência (etapa "aviso"); sem ela, nenhuma sessão é criada.
 */
export default function ColaboradorLogin() {
  const ir = useIr();
  const [etapa, setEtapa] = useState<"login" | "codigo" | "ativar" | "trocar" | "aviso">("login");
  const config = useConfigPublica();
  /** Versão do aviso pedida pelo login (aviso atualizado) */
  const [versaoPedida, setVersaoPedida] = useState("");
  /** Troca da senha temporária com o aviso também pendente */
  const [avisoNaTroca, setAvisoNaTroca] = useState(false);
  // Modo demo: já vem preenchido com o colaborador de teste
  const [cpf, setCpf] = useState(jobsModoDemo ? formatarCpf(DEMO_ACESSOS.cpf) : "");
  const [senha, setSenha] = useState(jobsModoDemo ? DEMO_ACESSOS.senha : "");
  /** Primeiro acesso: código digitado e o nome do dono do código (a pessoa confirma que é ela) */
  const [codigo, setCodigo] = useState("");
  const [nomeCodigo, setNomeCodigo] = useState("");
  const [nova, setNova] = useState("");
  const [confirma, setConfirma] = useState("");
  /** Ciência do Aviso de Privacidade (obrigatória onde a caixa aparece) */
  const [ciente, setCiente] = useState(false);
  const marcarCiente = (v: boolean) => { setCiente(v); if (v && erro === ERRO_AVISO) setErro(""); };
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
    else if (r.motivo === "primeiro_acesso") { setSenha(""); setCodigo(""); setErro(""); setEtapa("codigo"); setAvisoPrimeiro(true); }
    else if (r.motivo === "trocar_senha") { setNova(""); setConfirma(""); setCiente(false); setAvisoNaTroca(r.avisoPendente); setEtapa("trocar"); }
    else if (r.motivo === "aviso_privacidade") { setCiente(false); setVersaoPedida(r.versao); setEtapa("aviso"); }
    else setErro(ERRO_LOGIN);
  };

  /** Veio do login com um CPF que ainda não ativou o acesso */
  const [avisoPrimeiro, setAvisoPrimeiro] = useState(false);

  const irParaCodigo = () => { setErro(""); setCodigo(""); setAvisoPrimeiro(false); setEtapa("codigo"); };

  /** Primeiro acesso, passo 1: confere o código e mostra de quem é */
  const conferirCodigo = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (!normalizarCodigo(codigo)) { setErro("O código tem 6 letras e números. Confira o que você recebeu do RH."); return; }
    setEnviando(true);
    const r = await getRepo().conferirCodigoAtivacao(codigo);
    setEnviando(false);
    if (!r.ok) { setErro(r.motivo === "bloqueado" ? ERRO_BLOQUEADO : ERRO_CODIGO); return; }
    setNomeCodigo(r.nome);
    setCpf(jobsModoDemo ? formatarCpf(DEMO_ACESSOS.cpfNovo) : avisoPrimeiro ? cpf : "");
    setNova("");
    setConfirma("");
    setCiente(false);
    setEtapa("ativar");
  };

  /** Passo 2: CPF, ciência do Aviso de Privacidade e senha */
  const ativar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (soDigitos(cpf).length !== 11) { setErro("Informe seu CPF com os 11 números."); return; }
    if (!ciente) { setErro(ERRO_AVISO); return; }
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== confirma) { setErro("As senhas não são iguais."); return; }
    if (!config) { setErro("Carregando o Aviso de Privacidade. Tente de novo em instantes."); return; }
    setEnviando(true);
    const r = await getRepo().ativarConta({ codigo, cpf: soDigitos(cpf), senha: nova, avisoVersao: config.avisoVersao });
    setEnviando(false);
    if (r.ok) { ir(destino()); return; }
    // Código vencido no meio do caminho ou bloqueio: volta para o código
    if (r.erro === ERRO_CODIGO || r.erro === ERRO_BLOQUEADO) { setEtapa("codigo"); setNomeCodigo(""); }
    setErro(r.erro);
  };

  /** Senha temporária (redefinida pelo RH): troca obrigatória */
  const trocarSenha = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (nova.length < 8) { setErro("A senha precisa ter pelo menos 8 caracteres."); return; }
    if (nova !== confirma) { setErro("As senhas não são iguais."); return; }
    if (nova === senha) { setErro("A nova senha precisa ser diferente da temporária."); return; }
    if (avisoNaTroca && !ciente) { setErro(ERRO_AVISO); return; }
    if (avisoNaTroca && !config) { setErro("Carregando o Aviso de Privacidade. Tente de novo em instantes."); return; }
    setEnviando(true);
    const r = await getRepo().trocarSenhaColaborador?.(soDigitos(cpf), senha, nova, avisoNaTroca ? config?.avisoVersao : undefined);
    setEnviando(false);
    if (r?.ok) ir(destino());
    else { setErro(ERRO_LOGIN); setSenha(""); setEtapa("login"); }
  };

  /** Aviso atualizado: registra a ciência e entra (a senha já foi conferida, e é conferida de novo) */
  const aceitarAviso = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    if (!ciente) { setErro(ERRO_AVISO); return; }
    setEnviando(true);
    const r = await getRepo().loginColaborador(soDigitos(cpf), senha, versaoPedida);
    setEnviando(false);
    if (r.ok) ir(destino());
    // O aviso mudou de novo nesse meio-tempo: mostra a versão nova
    else if (r.motivo === "aviso_privacidade") { setCiente(false); setVersaoPedida(r.versao); setErro("O Aviso de Privacidade acabou de ser atualizado. Confira e marque de novo."); }
    else { setErro(ERRO_LOGIN); setSenha(""); setEtapa("login"); }
  };

  const usarTeste = (tipo: "colaborador" | "primeiro") => {
    setErro("");
    if (tipo === "colaborador") {
      setEtapa("login");
      setCpf(formatarCpf(DEMO_ACESSOS.cpf));
      setSenha(DEMO_ACESSOS.senha);
    } else {
      irParaCodigo();
      setCodigo(DEMO_ACESSOS.codigoPrimeiroAcesso);
    }
  };

  return (
    <>
      <TopBar titulo="Acesso do colaborador" />
      <main className="js-auth">
        <div className={`js-card js-auth__card${etapa === "ativar" || etapa === "aviso" || (etapa === "trocar" && avisoNaTroca) ? " js-auth__card--largo" : ""}`}>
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
                <button type="button" className="js-link" onClick={irParaCodigo}>Primeiro acesso? Use o código de ativação</button>
              </p>
            </>
          ) : etapa === "aviso" ? (
            <>
              <h1 className="js-h1">O Aviso de Privacidade mudou</h1>
              <p className="js-sub">Antes de entrar, confira o resumo e confirme a leitura da versão {versaoPedida}.</p>
              <form className="js-form" onSubmit={aceitarAviso} noValidate>
                <CaixaAviso titulo={`Aviso de Privacidade, versão ${versaoPedida}: em resumo`} ciente={ciente} onCiente={marcarCiente} />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Entrando..." : "Continuar"}</button>
              </form>
              <p className="js-auth__alt">
                <button type="button" className="js-link" onClick={() => { setEtapa("login"); setSenha(""); setErro(""); }}>Voltar para o login</button>
              </p>
            </>
          ) : etapa === "trocar" ? (
            <>
              <h1 className="js-h1">Crie uma nova senha</h1>
              <p className="js-sub">Você entrou com uma senha temporária. Crie a sua para continuar.</p>
              <form className="js-form" onSubmit={trocarSenha} noValidate>
                {avisoNaTroca && <CaixaAviso titulo="Aviso de Privacidade: em resumo" ciente={ciente} onCiente={marcarCiente} />}
                <Campo label="Nova senha" type="password" autoComplete="new-password" minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} dica="Mínimo de 8 caracteres." required />
                <Campo label="Confirme a senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Salvando..." : "Salvar senha e entrar"}</button>
              </form>
            </>
          ) : etapa === "codigo" ? (
            <>
              <h1 className="js-h1">Primeiro acesso</h1>
              <p className="js-sub">
                {avisoPrimeiro ? "Você ainda não ativou seu acesso. " : ""}
                Digite o código de ativação que você recebeu do RH (6 letras e números).
              </p>
              <form className="js-form" onSubmit={conferirCodigo} noValidate>
                <Campo
                  label="Código de ativação" className="js-input js-input--codigo" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
                  maxLength={9} placeholder="ABC 234" value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                  dica="Não tem o código ou ele venceu? Peça um novo ao RH." required
                />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Conferindo..." : "Continuar"}</button>
              </form>
              <p className="js-auth__alt">
                <button type="button" className="js-link" onClick={() => { setEtapa("login"); setErro(""); }}>Voltar para o login</button>
              </p>
            </>
          ) : (
            <>
              <h1 className="js-h1">Ative seu acesso</h1>
              <p className="js-info" role="status">
                <span>Este código é de <strong>{nomeCodigo}</strong>. Não é você? <button type="button" className="js-link" onClick={irParaCodigo}>Volte e confira o código</button>.</span>
              </p>
              <form className="js-form" onSubmit={ativar} noValidate>
                <Campo label="Seu CPF" inputMode="numeric" autoComplete="username" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} dica="Daqui em diante, você entra com o CPF e a senha que vai criar agora." required />
                <CaixaAviso titulo="Aviso de Privacidade: em resumo" ciente={ciente} onCiente={marcarCiente} />
                <Campo label="Crie uma senha" type="password" autoComplete="new-password" minLength={8} value={nova} onChange={(e) => setNova(e.target.value)} dica="Mínimo de 8 caracteres." required />
                <Campo label="Confirme a senha" type="password" autoComplete="new-password" value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
                <Erro>{erro}</Erro>
                <button type="submit" className="js-btn js-btn--block" disabled={enviando}>{enviando ? "Ativando..." : "Ativar e entrar"}</button>
              </form>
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
