"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import Link from "../LocaleLink";
import Logo from "../Logo";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { localePath } from "@/i18n/config";
import { useLocale } from "@/i18n/LocaleProvider";
import { jobsModoDemo } from "@/lib/jobs";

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
 * Topo das telas do sistema: barra do modo demo + barra superior de 56px (logo azul, título da área,
 * usuário, papel e Sair). Nos logins, só a barra do modo demo.
 */
export function TopBar({ titulo, usuario, papel, onSair, onMenu, menuAberto, direita, inicio = "/jobs" }: {
  titulo?: string;
  usuario?: string;
  papel?: string;
  onSair?: () => void;
  /** Celular: botão que abre o menu lateral */
  onMenu?: () => void;
  menuAberto?: boolean;
  direita?: ReactNode;
  inicio?: string;
}) {
  return (
    <div className="js-top">
      <DemoBar />
      {titulo && (
        <header className="js-topbar">
          {onMenu && (
            <button type="button" className="js-menubtn" onClick={onMenu} aria-label="Abrir menu" aria-expanded={menuAberto} aria-controls="js-sidebar">
              <JobsIcon size={18}>{JOBS_ICONS.menu}</JobsIcon>
            </button>
          )}
          <Link href={inicio} className="js-topbar__brand mn-focus" aria-label={`Méritum Hotéis, ${titulo}`}>
            <Logo variant="horizontal" tone="azul" height={24} />
            <span className="js-topbar__sep" aria-hidden="true" />
            <span className="js-topbar__title">{titulo}</span>
          </Link>
          <div className="js-topbar__right">
            {direita}
            {usuario && <span className="js-topbar__name">{usuario}</span>}
            {papel && <span className="js-tag">{papel}</span>}
            {onSair && (
              <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={onSair}>
                <JobsIcon size={16}>{JOBS_ICONS.logout}</JobsIcon>Sair
              </button>
            )}
          </div>
        </header>
      )}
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
export function baixarArquivo(nome: string, conteudo: string, tipo = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
