"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "./LocaleLink";
import Logo from "./Logo";
import { JOBS_ICONS, JobsIcon } from "./JobsIcons";
import { ROUTES } from "@/lib/site";
import { localePath, splitLocale } from "@/i18n/config";
import { useDict, useLocale } from "@/i18n/LocaleProvider";

/**
 * Cabeçalho próprio de Carreiras (/jobs e /jobs/*), no lugar do cabeçalho do site.
 * Celular: logo + "Jobs", botão "Acessar" e menu com os outros itens.
 * O menu usa a classe .sh-menu do site: assim o pop-up e o balão do chat esperam enquanto ele está aberto.
 */
export default function JobsHeader() {
  const d = useDict();
  const t = d.jobs;
  const onJobs = splitLocale(usePathname() || "/").path === ROUTES.jobs;
  // "Acessar" leva ao sistema com <a> comum (recarrega): nenhum script de terceiros da landing segue ativo lá
  const sistema = localePath(useLocale(), ROUTES.jobsColaborador);
  const [open, setOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Menu aberto: página travada (mesma técnica do SiteHeader, que funciona no iPhone), Esc fecha, foco volta ao ☰
  useEffect(() => {
    const b = document.body;
    if (open) {
      const y = window.scrollY;
      b.dataset.lockY = String(y);
      document.documentElement.style.overflow = "hidden";
      Object.assign(b.style, { position: "fixed", top: `-${y}px`, left: "0", right: "0", width: "100%" });
    } else if (b.dataset.lockY !== undefined) {
      const y = Number(b.dataset.lockY);
      delete b.dataset.lockY;
      document.documentElement.style.overflow = "";
      Object.assign(b.style, { position: "", top: "", left: "", right: "", width: "" });
      window.scrollTo(0, y);
    }
    if (!open && wasOpen.current) burgerRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    if (open) document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  // "Início" em /jobs rola ao topo; nas páginas /jobs/* leva de volta a /jobs
  const toTop = (e: MouseEvent) => {
    setOpen(false);
    if (!onJobs) return;
    e.preventDefault();
    history.replaceState(null, "", window.location.pathname);
    // Com o menu aberto o body está fixo: rola depois de destravar
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };
  const close = () => setOpen(false);
  // Âncora no menu do celular: fecha o menu (que devolve a rolagem) e só depois rola até a seção
  const toSection = (id: string) => (e: MouseEvent) => {
    setOpen(false);
    if (!onJobs) return;
    e.preventDefault();
    history.replaceState(null, "", "#" + id);
    setTimeout(() => document.getElementById(id)?.scrollIntoView(), 50);
  };

  return (
    <header className="jh">
      <div className="jh__inner">
        <Link href={ROUTES.jobs} className="jh__brand mn-focus" onClick={toTop} aria-label={`Méritum Hotéis ${d.nav.careers}`}>
          <span className="sh-desk"><Logo variant="horizontal" tone="branco" height={40} /></span>
          <span className="sh-mob"><Logo variant="horizontal" tone="branco" height={28} /></span>
          <span className="jh__sep" aria-hidden="true" />
          <span className="jh__jobs">Jobs</span>
        </Link>
        <nav className="jh__nav sh-desk" aria-label={t.menuLabel}>
          <Link href={ROUTES.jobs} className={"jh__link mn-focus" + (onJobs ? " is-active" : "")} aria-current={onJobs ? "page" : undefined} onClick={toTop}>{t.home}</Link>
          <Link href={ROUTES.jobs + "#vagas"} className="jh__link mn-focus">{t.jobsLink}</Link>
          <Link href={ROUTES.jobs + "#etica"} className="jh__pill jh__pill--gold mn-focus">
            <JobsIcon size={16}>{JOBS_ICONS.shield}</JobsIcon>{t.ethics}
          </Link>
          <a href={sistema} className="jh__pill mn-focus">
            <JobsIcon size={16}>{JOBS_ICONS.person}</JobsIcon>{t.access}
          </a>
        </nav>
        <div className="jh__mob sh-mob">
          <a href={sistema} className="jh__pill mn-focus">
            <JobsIcon size={16}>{JOBS_ICONS.person}</JobsIcon>{t.access}
          </a>
          <button ref={burgerRef} type="button" aria-label={d.nav.openMenu} aria-expanded={open} onClick={() => setOpen(true)} className="mn-focus sh-burger">
            <span />
            <span />
          </button>
        </div>
      </div>
      {open && (
        <div className="sh-menu jh-menu" role="dialog" aria-modal="true" aria-label={t.menuLabel}>
          <div className="jh-menu__top">
            <span className="jh__brand">
              <Logo variant="horizontal" tone="branco" height={28} />
              <span className="jh__sep" aria-hidden="true" />
              <span className="jh__jobs">Jobs</span>
            </span>
            <button type="button" aria-label={d.nav.closeMenu} onClick={close} className="mn-focus sh-close" autoFocus>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" /></svg>
            </button>
          </div>
          <nav className="jh-menu__nav" aria-label={t.menuLabel}>
            <Link href={ROUTES.jobs} className="jh-menu__item mn-focus" onClick={toTop}>{t.home}</Link>
            <Link href={ROUTES.jobs + "#vagas"} className="jh-menu__item mn-focus" onClick={toSection("vagas")}>{t.jobsLink}</Link>
            <Link href={ROUTES.jobs + "#etica"} className="jh-menu__item mn-focus" onClick={toSection("etica")}>{t.ethics}</Link>
            <a href={sistema} className="jh-menu__item mn-focus" onClick={close}>{t.access}</a>
          </nav>
          <Link href="/" className="jh-menu__site mn-focus" onClick={close}>{t.siteLink}</Link>
        </div>
      )}
    </header>
  );
}
