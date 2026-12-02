import type { ReactNode } from "react";
import Image from "next/image";
import Link from "./LocaleLink";
import JobsHeader from "./JobsHeader";
import QuadroMelhorias from "./QuadroMelhorias";
import { DetalheVaga, ListaVagas, VagasCartao } from "./VagasPublicas";
import { JOBS_ICONS, JobsIcon } from "./JobsIcons";
import { localePath, type Locale } from "@/i18n/config";
import { getDict } from "@/i18n/dictionaries";
import { ROUTES } from "@/lib/site";

/** E-mail que recebe currículos */
const CV_EMAIL = "rh@meritumhoteis.com.br";

/** Onda da base do hero: faixa dourada fina subindo da esquerda para a direita, sobre a curva branca da seção seguinte */
function HeroWave() {
  return (
    <svg className="jb-wave" viewBox="0 0 1440 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 60V48C360 50 760 44 1100 26C1250 18 1360 9 1440 2V60Z" fill="#FFFFFF" />
      <path d="M0 48C360 50 760 44 1100 26C1250 18 1360 9 1440 2" fill="none" stroke="var(--gold)" strokeWidth="4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Hero({ locale }: { locale: Locale }) {
  const t = getDict(locale).jobs;
  return (
    <section className="jb-hero">
      {/* Desktop: metade direita até a borda da tela. Celular: abaixo dos botões, largura total. O degradê (::after) funde com o fundo. */}
      <div className="jb-hero__photo">
        <Image
          src="/jobs/equipe-recepcao.jpg"
          alt={t.heroPhotoAlt}
          fill
          preload
          sizes="(max-width: 767px) 100vw, 50vw"
          className="jb-hero__img"
        />
      </div>
      <div className="jb-wrap jb-hero__grid">
        <div className="jb-hero__text">
          <h1 className="jb-hero__title">
            <span>{t.heroTitle1}</span> <span className="jb-gold">{t.heroTitle2}</span>
          </h1>
          <p className="jb-hero__lead">{t.heroText}</p>
          <div className="jb-hero__btns">
            <a href="#vagas" className="jb-btn jb-btn--gold mn-focus">
              <JobsIcon size={18}>{JOBS_ICONS.search}</JobsIcon>{t.heroJobs}
            </a>
            <Link href={ROUTES.meritum} className="jb-btn jb-btn--light mn-focus">
              <JobsIcon size={18}>{JOBS_ICONS.play}</JobsIcon>{t.heroAbout}
            </Link>
          </div>
        </div>
      </div>
      <HeroWave />
    </section>
  );
}

function QuickAccess({ locale }: { locale: Locale }) {
  const t = getDict(locale).jobs;
  const items = [
    { icon: JOBS_ICONS.briefcase, href: "#vagas" },
    { icon: JOBS_ICONS.clipboard, href: ROUTES.jobsColaborador },
    { icon: JOBS_ICONS.shieldCheck, href: "#etica" },
  ];
  return (
    <nav className="jb-quick" aria-label={t.quickLabel}>
      <ul className="jb-wrap jb-quick__list">
        {t.quick.map((q, i) => {
          const { icon, href } = items[i];
          const body = (
            <>
              <JobsIcon size={40}>{icon}</JobsIcon>
              <span>
                <span className="jb-quick__title">{q.title}</span>
                <span className="jb-quick__text">{q.text}</span>
              </span>
            </>
          );
          return (
            <li key={q.title}>
              {/* <a> comum também para o sistema: recarrega a página e nenhum script de terceiros segue ativo (ThirdPartyScripts) */}
              <a href={href.startsWith("#") ? href : localePath(locale, href)} className="jb-quick__item mn-focus">{body}</a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Ethics({ locale }: { locale: Locale }) {
  const t = getDict(locale).jobs;
  const cards = [
    { icon: JOBS_ICONS.person, title: t.employeeTitle, text: t.employeeText, href: ROUTES.jobsColaborador },
    { icon: JOBS_ICONS.megaphone, title: t.reportTitle, text: t.reportText, href: ROUTES.jobsDenuncia },
  ];
  const topicIcons = [JOBS_ICONS.people, JOBS_ICONS.health, JOBS_ICONS.wave, JOBS_ICONS.alert];
  return (
    <section id="etica" className="jb-ethics" aria-labelledby="jb-ethics-title">
      <div className="jb-wrap">
        <div className="jb-ethics__card">
          <div className="jb-ethics__top">
            <div className="jb-ethics__intro">
              <div className="jb-ethics__head">
                <JobsIcon size={72}>{JOBS_ICONS.shieldCheck}</JobsIcon>
                <span className="jb-ethics__rule" aria-hidden="true" />
                <h2 id="jb-ethics-title" className="jb-ethics__title">
                  <span>{t.ethicsTitle1}</span> <span className="jb-gold">{t.ethicsTitle2}</span>
                </h2>
              </div>
              <p className="jb-ethics__text">{t.ethicsText}</p>
            </div>
            <div className="jb-ethics__cards">
              {cards.map((c) => (
                // <a> comum: entra no sistema recarregando a página (sem scripts de terceiros, ver ThirdPartyScripts)
                <a key={c.href} href={localePath(locale, c.href)} className="jb-access mn-focus">
                  <JobsIcon size={28}>{c.icon}</JobsIcon>
                  <JobsIcon size={20} className="jb-access__arrow">{JOBS_ICONS.arrow}</JobsIcon>
                  <span className="jb-access__title">{c.title}</span>
                  <span className="jb-access__text">{c.text}</span>
                  <JobsIcon size={20} className="jb-icon jb-access__lock">{JOBS_ICONS.lock}</JobsIcon>
                </a>
              ))}
            </div>
          </div>
          <div className="jb-ethics__bottom">
            <ul className="jb-topics" aria-label={t.topicsLabel}>
              {t.topics.map((topic, i) => (
                <li key={topic.title} className="jb-topic">
                  <JobsIcon size={32}>{topicIcons[i]}</JobsIcon>
                  <span>
                    {topic.title}
                    {topic.sub && <span className="jb-topic__sub">{topic.sub}</span>}
                  </span>
                </li>
              ))}
            </ul>
            <p className="jb-ethics__note">
              <JobsIcon size={18}>{JOBS_ICONS.shield}</JobsIcon>
              {t.ethicsNote}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Why({ locale }: { locale: Locale }) {
  const t = getDict(locale).jobs;
  return (
    <div className="jb-why">
      {/* Elemento visual: símbolo da Méritum em dourado (máscara sobre o SVG oficial), sem foto gerada */}
      <span className="jb-why__mark" aria-hidden="true" />
      <h2 className="jb-why__title">
        <span>{t.whyTitle1}</span> <span className="jb-gold">{t.whyTitle2}</span>
      </h2>
      <ul className="jb-why__list">
        {t.why.map((item) => (
          <li key={item}>
            <JobsIcon size={22}>{JOBS_ICONS.check}</JobsIcon>
            {item}
          </li>
        ))}
      </ul>
      <Link href={ROUTES.meritum} className="jb-btn jb-btn--light jb-btn--sm mn-focus">
        {t.whyCta} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}

/** Página /jobs (Carreiras), fase 1: só conteúdo público, com cabeçalho próprio. */
export default function JobsPage({ locale }: { locale: Locale }) {
  const t = getDict(locale).jobs;
  return (
    <div className="jb">
      <JobsHeader />
      <span id="mn-conteudo" tabIndex={-1} />
      <Hero locale={locale} />
      <QuickAccess locale={locale} />
      {/* FASE FUTURA: índice de satisfação e números entram aqui, logo após o hero, só quando houver dados reais. */}
      <Ethics locale={locale} />
      <section className="jb-cols" aria-label={`${t.whyTitle1} ${t.whyTitle2} · ${t.openingsTitle}`}>
        <div className="jb-wrap jb-cols__grid">
          <Why locale={locale} />
          {/* Vagas publicadas, lidas do repositório (Painel interno > Vagas) */}
          <VagasCartao />
        </div>
      </section>
      {/* "O que estamos melhorando": só aparece com ao menos uma ação de melhoria publicada pelo RH */}
      <QuadroMelhorias />
      {/* FASE FUTURA: gráficos e depoimentos entram aqui, abaixo das duas colunas (só com dados reais). */}
      <JoinTeam locale={locale} />
      <LinkPrivacidade className="jb-legal" />
    </div>
  );
}

/** Link para o Aviso de Privacidade dos Colaboradores (o aviso é só em português, em qualquer idioma do site) */
function LinkPrivacidade({ className }: { className: string }) {
  return (
    <footer className={className}>
      <Link href={ROUTES.jobsPrivacidade} className="mn-focus" lang="pt-BR">Aviso de Privacidade</Link>
    </footer>
  );
}

/** Faixa de fechamento "Faça parte do time": ícone | texto | botões (empilhado e centralizado no celular) */
function JoinTeam({ locale }: { locale: Locale }) {
  const t = getDict(locale).jobs;
  return (
    <section className="jb-join" aria-labelledby="jb-join-title">
      <div className="jb-wrap">
        <div className="jb-join__card">
          <span className="jb-join__icon" aria-hidden="true">
            <JobsIcon size={30}>{JOBS_ICONS.people}</JobsIcon>
          </span>
          <div className="jb-join__text">
            <h2 id="jb-join-title" className="jb-join__title">{t.ctaTitle}</h2>
            <p className="jb-join__lead">{t.ctaText}</p>
          </div>
          <div className="jb-join__btns">
            <a className="jb-btn jb-btn--gold mn-focus" href={`mailto:${CV_EMAIL}?subject=${encodeURIComponent(t.cvSubject)}`}>
              <JobsIcon size={18}>{JOBS_ICONS.mail}</JobsIcon>{t.openingsCv}
            </a>
            <Link href={ROUTES.meritum} className="jb-btn jb-btn--navy mn-focus">
              {t.heroAbout} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Páginas do sistema com ele desligado (sem NEXT_PUBLIC_JOBS_BACKEND): "em breve" (layout .soon do site) com o cabeçalho de Carreiras. */
export function JobsSoon({ locale, kind }: { locale: Locale; kind: "employee" | "report" | "admin" }) {
  const t = getDict(locale).jobs;
  const title = { employee: t.employeeTitle, report: t.reportTitle, admin: t.soonAdminTitle }[kind];
  const text = { employee: t.soonEmployeeText, report: t.soonReportText, admin: t.soonAdminText }[kind];
  return (
    <div className="jb">
      <JobsHeader />
      <span id="mn-conteudo" tabIndex={-1} />
      <section className="soon soon--center">
        <div className="soon__solo">
          <span className="soon__badge">{t.soonBadge}</span>
          <h1 className="soon__title">{title}</h1>
          <p className="soon__lead">{text}</p>
          <div className="soon__links">
            <Link className="soon__link mn-focus" href={ROUTES.jobs + "#etica"}>
              {t.soonBack} <span aria-hidden="true">→</span>
            </Link>
            <Link className="soon__link mn-focus" href="/">
              {t.soonHome} <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
      <LinkPrivacidade className="jb-legal" />
    </div>
  );
}

/**
 * Páginas do sistema de Carreiras (logins, painéis, denúncia e acompanhamento): visual de aplicativo, sem o
 * cabeçalho Jobs e sem o rodapé do site. Cada tela (components/jobs-system) monta a própria barra superior,
 * com a faixa do modo demo, e só fala com o backend pelo JobsRepo.
 */
export function JobsSystemPage({ children }: { children: ReactNode }) {
  return (
    <div className="js-app">
      <span id="mn-conteudo" tabIndex={-1} />
      {children}
      {/* Rodapé de todas as telas do sistema (logins, painéis, denúncia e acompanhamento) */}
      <LinkPrivacidade className="js-rodape" />
    </div>
  );
}

/** /jobs/vagas: todas as vagas publicadas, no visual da landing */
export function JobsVagasPage() {
  return (
    <div className="jb">
      <JobsHeader />
      <span id="mn-conteudo" tabIndex={-1} />
      <ListaVagas />
    </div>
  );
}

/** /jobs/vagas/[slug]: página da vaga, no visual da landing */
export function JobsVagaPage({ slug }: { slug: string }) {
  return (
    <div className="jb">
      <JobsHeader />
      <span id="mn-conteudo" tabIndex={-1} />
      <DetalheVaga slug={slug} />
    </div>
  );
}
