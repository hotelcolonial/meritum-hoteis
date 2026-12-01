"use client";

import { useRouter } from "next/navigation";
import { useCallback, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { localePath } from "@/i18n/config";
import { useLocale } from "@/i18n/LocaleProvider";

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

/** Campo com rótulo (o id liga label e input) */
export function Campo({ label, dica, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; dica?: string }) {
  const id = useId();
  return (
    <label className="js-field" htmlFor={id}>
      <span className="js-field__label">{label}</span>
      <input id={id} className="js-input" {...props} />
      {dica && <span className="js-field__hint">{dica}</span>}
    </label>
  );
}

export function Erro({ children }: { children: ReactNode }) {
  return children ? <p className="js-error" role="alert">{children}</p> : null;
}

export function Carregando() {
  return <p className="js-loading" role="status">Carregando...</p>;
}

/** Acessos de teste do modo demo (texto cinza na tela de login) */
export function DicasDemo({ itens }: { itens: [string, string][] }) {
  return (
    <div className="js-hints">
      <p className="js-hints__title">Acessos de teste</p>
      <dl>
        {itens.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** "2024-03-15" → "15/03/2024" */
export const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
