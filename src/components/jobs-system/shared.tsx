"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import Link from "../LocaleLink";
import Logo from "../Logo";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { localePath } from "@/i18n/config";
import { useLocale } from "@/i18n/LocaleProvider";
import { getRepo, jobsModoDemo } from "@/lib/jobs";
import type { Configuracoes } from "@/lib/jobs/configuracoes";
import { AVISO_PRIVACIDADE_RESUMO } from "@/lib/jobs/privacidade";
import { ROUTES } from "@/lib/site";

const ROUTES_JOBS = "/jobs";

/** Navegação que mantém o idioma (/es, /en) */
export function useIr() {
  const router = useRouter();
  const locale = useLocale();
  return useCallback((path: string, replace = false) => {
    const url = localePath(locale, path);
    if (replace) router.replace(url);
    else router.push(url);
  }, [router, locale]);
}

/** Barra do modo demo (só com NEXT_PUBLIC_JOBS_BACKEND=demo) */
export function DemoBar() {
  if (!jobsModoDemo) return null;
  return (
    <p className="js-demobar" role="note">
      <JobsIcon size={16}>{JOBS_ICONS.info}</JobsIcon>
      Modo demonstração: dados fictícios salvos só neste navegador.
    </p>
  );
}

/**
 * Topo das telas do sistema: barra azul do Jobs (64px, logo branco + "Jobs" em dourado, igual à landing) e,
 * logo abaixo, a faixa do modo demo. Sem os itens públicos (Início, Vagas...).
 * Logins: à direita só "Voltar para Carreiras". Painéis: usuário, selo do papel e Sair; no celular, o botão do
 * menu lateral fica à esquerda do logo.
 */
export function TopBar({ titulo, usuario, papel, onSair, onMenu, menuAberto, direita, inicio = ROUTES_JOBS }: {
  /** Nome da área (leitores de tela) */
  titulo?: string;
  usuario?: string;
  papel?: string;
  onSair?: () => void;
  /** Celular: botão que abre o menu lateral */
  onMenu?: () => void;
  menuAberto?: boolean;
  /** Links à direita (no lugar de "Voltar para Carreiras") */
  direita?: ReactNode;
  inicio?: string;
}) {
  const logado = !!(usuario || onSair);
  return (
    <div className="js-top">
      <header className="js-bar">
        {onMenu && (
          <button type="button" className="js-menubtn" onClick={onMenu} aria-label="Abrir menu" aria-expanded={menuAberto} aria-controls="js-sidebar">
            <JobsIcon size={20}>{JOBS_ICONS.menu}</JobsIcon>
          </button>
        )}
        <Link href={inicio} className="jh__brand js-bar__brand mn-focus" aria-label={`Méritum Hotéis Jobs${titulo ? `, ${titulo}` : ""}`}>
          <span className="js-bar__logo js-bar__logo--desk"><Logo variant="horizontal" tone="branco" height={34} /></span>
          <span className="js-bar__logo js-bar__logo--mob"><Logo variant="horizontal" tone="branco" height={26} /></span>
          <span className="jh__sep" aria-hidden="true" />
          <span className="jh__jobs">Jobs</span>
        </Link>
        <div className="js-bar__right">
          {direita}
          {!logado && !direita && <Link href={ROUTES_JOBS} className="js-barlink"><span className="js-hide-mob">Voltar para Carreiras</span><span className="js-show-mob">Carreiras</span></Link>}
          {usuario && <span className="js-bar__name">{usuario}</span>}
          {papel && <span className="js-rolepill">{papel}</span>}
          {onSair && <button type="button" className="js-barbtn" onClick={onSair}>Sair</button>}
        </div>
      </header>
      <DemoBar />
    </div>
  );
}

type Rotulo = { label: string; opcional?: boolean; dica?: ReactNode; extra?: ReactNode };

function Rotulo({ id, label, opcional }: { id: string } & Rotulo) {
  return (
    <label className="js-label" htmlFor={id}>
      {label}{opcional && <small> (opcional)</small>}
    </label>
  );
}

/** Campo de texto com rótulo (o id liga label e input) */
export function Campo({ label, opcional, dica, extra, ...props }: InputHTMLAttributes<HTMLInputElement> & Rotulo) {
  const id = useId();
  return (
    <div className="js-field">
      <Rotulo id={id} label={label} opcional={opcional} />
      <input id={id} className="js-input" {...props} />
      {dica && <span className="js-hint">{dica}</span>}
      {extra}
    </div>
  );
}

export function CampoTexto({ label, opcional, dica, extra, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & Rotulo) {
  const id = useId();
  return (
    <div className="js-field">
      <Rotulo id={id} label={label} opcional={opcional} />
      <textarea id={id} className="js-input" {...props} />
      {dica && <span className="js-hint">{dica}</span>}
      {extra}
    </div>
  );
}

export function CampoSelect({ label, opcional, dica, opcoes, vazio, ...props }: SelectHTMLAttributes<HTMLSelectElement> & Rotulo & { opcoes: { id: string; nome: string }[]; vazio?: string }) {
  const id = useId();
  return (
    <div className="js-field">
      <Rotulo id={id} label={label} opcional={opcional} />
      <select id={id} className="js-input" {...props}>
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select>
      {dica && <span className="js-hint">{dica}</span>}
    </div>
  );
}

export function Erro({ children }: { children: ReactNode }) {
  return children ? <p className="js-error" role="alert">{children}</p> : null;
}

/** Configurações públicas (encarregado, prazos, versão do Aviso de Privacidade); null enquanto carrega */
export function useConfigPublica(): Configuracoes | null {
  const [c, setC] = useState<Configuracoes | null>(null);
  useEffect(() => {
    let vivo = true;
    getRepo().configuracoesPublicas().then((r) => { if (vivo) setC(r); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return c;
}

/** Resumo do Aviso de Privacidade, link para o texto completo e a caixa obrigatória "Li e entendi" */
export function CaixaAviso({ titulo, ciente, onCiente }: { titulo: string; ciente: boolean; onCiente: (v: boolean) => void }) {
  const id = useId();
  return (
    <section className="js-aviso" aria-labelledby={id}>
      <h2 id={id} className="js-aviso__titulo">{titulo}</h2>
      <ul className="js-aviso__lista">
        {AVISO_PRIVACIDADE_RESUMO.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <Link href={ROUTES.jobsPrivacidade} className="js-link" target="_blank" rel="noopener">
        Ler o aviso completo<span className="sr-only"> (abre em nova aba)</span>
      </Link>
      <label className="js-aviso__check">
        <input type="checkbox" checked={ciente} onChange={(e) => onCiente(e.target.checked)} required aria-required="true" />
        <span>Li e entendi o Aviso de Privacidade</span>
      </label>
    </section>
  );
}

export function Carregando() {
  return <p className="js-loading" role="status">Carregando...</p>;
}

/** Menu de ações de uma linha (três pontos). Fecha com clique fora ou Esc. */
export function MenuLinha({ rotulo, itens }: { rotulo: string; itens: { texto: string; acao: () => void }[] }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  return (
    <div className="js-rowmenu" ref={ref}>
      <button type="button" className="js-rowmenu__btn" aria-label={rotulo} aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
        <JobsIcon size={18}>{JOBS_ICONS.dots}</JobsIcon>
      </button>
      {aberto && (
        <div className="js-menu" role="menu">
          {itens.map((i) => (
            <button key={i.texto} type="button" role="menuitem" className="js-menu__item" onClick={() => { setAberto(false); i.acao(); }}>{i.texto}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "2024-03-15" → "15/03/2024" */
export const dataBr = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
/** "2024-03-15T14:05:00" → "15/03/2024 14:05" */
export const dataHoraBr = (iso: string) => `${dataBr(iso)} ${iso.slice(11, 16)}`;

/** Copia texto (com alternativa para quando a página não está em HTTPS, como pelo IP da rede) */
export async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = texto;
    t.setAttribute("readonly", "");
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}

/** Gera um arquivo para a pessoa salvar (comprovante, modelo CSV) */
export function baixarArquivo(nome: string, conteudo: BlobPart, tipo = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
