"use client";

import { useEffect, useState } from "react";
import Link from "./LocaleLink";
import { JOBS_ICONS, JobsIcon } from "./JobsIcons";
import { useDict } from "@/i18n/LocaleProvider";
import { EMAIL_CANDIDATURA, getRepo, jobsSistemaAtivo, type VagaPublica } from "@/lib/jobs";
import { ROUTES, rotaVaga } from "@/lib/site";

/** Vagas mostradas no cartão da landing antes de "Ver todas as vagas" */
const PREVIA = 4;

/**
 * Vagas publicadas, lidas do repositório (na demo, do navegador). Sistema desligado: nenhuma vaga.
 * undefined = carregando.
 */
function useVagasPublicadas() {
  const [vagas, setVagas] = useState<VagaPublica[] | undefined>(jobsSistemaAtivo ? undefined : []);
  useEffect(() => {
    if (!jobsSistemaAtivo) return;
    let vivo = true;
    getRepo().vagasPublicadas().then((v) => { if (vivo) setVagas(v); });
    return () => { vivo = false; };
  }, []);
  return vagas;
}

function LinhaVaga({ v }: { v: VagaPublica }) {
  return (
    <li>
      <Link href={rotaVaga(v.slug)} className="jb-job mn-focus">
        <JobsIcon size={22}>{JOBS_ICONS.briefcase}</JobsIcon>
        <span className="jb-job__info">
          <span className="jb-job__title">{v.titulo}</span>
          <span className="jb-job__type">{v.setor} · {v.contrato}</span>
        </span>
        <span className="jb-job__unit">{v.unidade}</span>
      </Link>
    </li>
  );
}

/** Sem vagas publicadas: o texto de sempre, com o endereço de currículos e o botão dourado */
function SemVagas() {
  const t = useDict().jobs;
  const [antes, depois] = t.openingsEmpty.split("{email}");
  return (
    <div className="jb-jobs__empty">
      <p>
        {antes}
        <a className="jb-mail mn-focus" href={`mailto:${EMAIL_CANDIDATURA}`}>{EMAIL_CANDIDATURA}</a>
        {depois}
      </p>
      <a className="jb-btn jb-btn--gold mn-focus" href={`mailto:${EMAIL_CANDIDATURA}?subject=${encodeURIComponent(t.cvSubject)}`}>
        <JobsIcon size={18}>{JOBS_ICONS.mail}</JobsIcon>{t.openingsCv}
      </a>
    </div>
  );
}

/** Cartão "Vagas abertas" da landing /jobs */
export function VagasCartao() {
  const t = useDict().jobs;
  const vagas = useVagasPublicadas();
  return (
    <div id="vagas" className="jb-jobs">
      <div className="jb-jobs__head">
        <JobsIcon size={28}>{JOBS_ICONS.star}</JobsIcon>
        <div>
          <h2 className="jb-jobs__title">{t.openingsTitle}</h2>
          <p className="jb-jobs__sub">{t.openingsSub}</p>
        </div>
      </div>
      {vagas === undefined ? (
        <p className="jb-jobs__sub" style={{ marginTop: 24 }}>{t.vagaCarregando}</p>
      ) : vagas.length === 0 ? (
        <SemVagas />
      ) : (
        <>
          <ul className="jb-jobs__list">{vagas.slice(0, PREVIA).map((v) => <LinhaVaga key={v.slug} v={v} />)}</ul>
          <Link href={ROUTES.jobsVagas} className="jb-jobs__all mn-focus">{t.openingsAll} <span aria-hidden="true">→</span></Link>
        </>
      )}
    </div>
  );
}

/** /jobs/vagas: lista completa das vagas publicadas */
export function ListaVagas() {
  const t = useDict().jobs;
  const vagas = useVagasPublicadas();
  return (
    <section className="jb-vagas">
      <div className="jb-wrap">
        <Link href={ROUTES.jobs} className="jb-vaga__back mn-focus"><span aria-hidden="true">←</span> {t.vagasVoltarCarreiras}</Link>
        <h1 className="jb-vagas__title">{t.openingsTitle}</h1>
        <p className="jb-vagas__sub">{t.vagasPageSub}</p>
        <div className="jb-jobs jb-vagas__card">
          {vagas === undefined ? <p className="jb-jobs__sub">{t.vagaCarregando}</p> : vagas.length === 0 ? <SemVagas /> : (
            <ul className="jb-jobs__list" style={{ marginTop: 0 }}>{vagas.map((v) => <LinhaVaga key={v.slug} v={v} />)}</ul>
          )}
        </div>
      </div>
    </section>
  );
}

/** /jobs/vagas/[slug]: página da vaga (rascunho ou inexistente = não encontrada; encerrada = aviso) */
export function DetalheVaga({ slug }: { slug: string }) {
  const t = useDict().jobs;
  const [v, setV] = useState<VagaPublica | null | undefined>(jobsSistemaAtivo ? undefined : null);

  useEffect(() => {
    if (!jobsSistemaAtivo) return;
    let vivo = true;
    getRepo().vagaPorSlug(slug).then((r) => { if (vivo) setV(r); });
    return () => { vivo = false; };
  }, [slug]);

  // Título da aba com o nome da vaga (o servidor não conhece os dados da demo). Aplica depois que o Next
  // termina de atualizar o <head> da navegação, senão ele volta para o título genérico "Vaga".
  useEffect(() => {
    if (!v) return;
    const titulo = `${v.titulo} | Méritum Hotéis`;
    document.title = titulo;
    const t = setTimeout(() => { document.title = titulo; }, 400);
    return () => clearTimeout(t);
  }, [v]);

  const voltar = <Link href={ROUTES.jobsVagas} className="jb-vaga__back mn-focus"><span aria-hidden="true">←</span> {t.vagaVoltar}</Link>;

  if (v === undefined) return <section className="jb-vagas"><div className="jb-wrap"><p className="jb-vagas__sub">{t.vagaCarregando}</p></div></section>;
  if (v === null) {
    return (
      <section className="jb-vagas">
        <div className="jb-wrap">
          {voltar}
          <h1 className="jb-vagas__title">{t.vagaNaoEncontrada}</h1>
          <Link href={ROUTES.jobsVagas} className="jb-btn jb-btn--gold mn-focus" style={{ marginTop: 24 }}>{t.vagaVerAbertas}</Link>
        </div>
      </section>
    );
  }

  const assunto = encodeURIComponent(`${t.vagaAssunto}: ${v.titulo}`);
  return (
    <section className="jb-vagas">
      <div className="jb-wrap">
        {voltar}
        <h1 className="jb-vagas__title">{v.titulo}</h1>
        <div className="jb-vaga__meta">
          <span className="jb-job__unit">{v.unidade}</span>
          <span className="jb-vaga__pill">{v.setor}</span>
          <span className="jb-vaga__pill">{v.contrato}</span>
          {v.jornada && <span className="jb-vaga__pill">{v.jornada}</span>}
        </div>

        {v.status === "encerrada" ? (
          <div className="jb-vaga__closed">
            <p>{t.vagaEncerrada}</p>
            <Link href={ROUTES.jobsVagas} className="jb-btn jb-btn--gold mn-focus">{t.vagaVerAbertas}</Link>
          </div>
        ) : (
          <div className="jb-vaga__grid">
            <div className="jb-vaga__main">
              <h2 className="jb-vaga__h2">{t.vagaSobre}</h2>
              <p className="jb-vaga__text">{v.descricao}</p>
              {v.requisitos.length > 0 && (
                <>
                  <h2 className="jb-vaga__h2">{t.vagaRequisitos}</h2>
                  <ul className="jb-vaga__list">{v.requisitos.map((r) => <li key={r}><JobsIcon size={20}>{JOBS_ICONS.check}</JobsIcon>{r}</li>)}</ul>
                </>
              )}
              {v.beneficios.length > 0 && (
                <>
                  <h2 className="jb-vaga__h2">{t.vagaBeneficios}</h2>
                  <ul className="jb-vaga__list">{v.beneficios.map((b) => <li key={b}><JobsIcon size={20}>{JOBS_ICONS.star}</JobsIcon>{b}</li>)}</ul>
                </>
              )}
            </div>
            <aside className="jb-vaga__aside">
              <dl className="jb-vaga__facts">
                <dt>{t.vagaUnidade}</dt><dd>{v.unidade}</dd>
                <dt>{t.vagaContrato}</dt><dd>{v.contrato}</dd>
                {v.jornada && <><dt>{t.vagaJornada}</dt><dd>{v.jornada}</dd></>}
              </dl>
              <p className="jb-vaga__apply-text">{t.vagaCandidatarTexto}</p>
              <a className="jb-btn jb-btn--gold jb-vaga__apply mn-focus" href={`mailto:${v.email}?subject=${assunto}`}>
                <JobsIcon size={18}>{JOBS_ICONS.mail}</JobsIcon>{t.vagaCandidatar}
              </a>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
