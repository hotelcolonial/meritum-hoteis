"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "../LocaleLink";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { Campo, CampoSelect, CampoTexto, Erro, TopBar, baixarArquivo, copiar, dataBr, useConfigPublica, useIr } from "./shared";
import { dias } from "@/lib/jobs/configuracoes";
import { CATEGORIAS, DESTINOS, getRepo, jobsModoDemo, type Categoria, type Destino, type Setor, type Unidade } from "@/lib/jobs";
import { DESCRICAO_MAX, DESCRICAO_MIN } from "@/lib/jobs/denuncia-regras";
import { apagarRascunho, retomarRascunho, salvarRascunho } from "@/lib/jobs/rascunho";
import { localePath } from "@/i18n/config";
import { useLocale } from "@/i18n/LocaleProvider";
import { ROUTES } from "@/lib/site";

type FormD = {
  categoria: Categoria | "";
  /** id da unidade, "nao" (prefiro não informar) ou "" (ainda não escolheu) */
  unidade: string;
  setorId: string;
  quandoTipo: "" | "data" | "frequente";
  quandoData: string;
  descricao: string;
  envolvidos: string;
  testemunhas: string;
  identificacao: "anonima" | "identificada";
  destino: Destino;
};

const INICIAL: FormD = {
  categoria: "", unidade: "", setorId: "", quandoTipo: "", quandoData: "", descricao: "", envolvidos: "", testemunhas: "",
  identificacao: "anonima", destino: "rh_diretoria",
};

const ICONES: Record<Categoria, ReactNode> = {
  assedio_moral: JOBS_ICONS.people,
  assedio_sexual: JOBS_ICONS.hand,
  discriminacao: JOBS_ICONS.scale,
  seguranca_saude: JOBS_ICONS.health,
  riscos_psicossociais: JOBS_ICONS.wave,
  condutas_inadequadas: JOBS_ICONS.alert,
  outro: JOBS_ICONS.chat,
};

const TEXTO_DESTINO: Record<Destino, string> = {
  rh_diretoria: "A manifestação vai para o RH e para a Diretoria.",
  diretoria: "Só a Diretoria vê. O RH não tem acesso.",
  rh: "Só o RH vê. A Diretoria não tem acesso.",
};

const ETAPAS = ["Tipo", "Detalhes", "Identificação", "Quem recebe"];
type Recibo = { protocolo: string; senha: string; criadaEm: string; identificada: boolean };

/** /jobs/denuncia: manifestação em 4 etapas + revisão, sem login (identificada só com o colaborador logado). */
export default function DenunciaForm() {
  const ir = useIr();
  const locale = useLocale();
  const [etapa, setEtapa] = useState(1);
  const [f, setF] = useState<FormD>(INICIAL);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [setores, setSetores] = useState<Setor[]>([]);
  const [logado, setLogado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Protocolo e senha só ficam na memória da página: nunca na URL, nem no armazenamento
  const [recibo, setRecibo] = useState<Recibo | null>(null);
  const set = <K extends keyof FormD>(k: K, v: FormD[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    const repo = getRepo();
    Promise.all([repo.listarUnidades(), repo.listarSetores(), repo.meuPerfil()]).then(([u, s, perfil]) => {
      setUnidades(u);
      setSetores(s);
      setLogado(perfil?.nome ?? null);
      // Voltou do login: retoma o que já estava escrito, na etapa de identificação
      const r = retomarRascunho<{ form: FormD; etapa: number }>();
      if (r) { setF(r.form); setEtapa(r.etapa); }
    });
  }, []);

  const irPara = (n: number) => { setErro(""); setEtapa(n); window.scrollTo({ top: 0 }); };

  const validar = (n: number): string => {
    if (n === 1 && !f.categoria) return "Escolha o tipo da manifestação.";
    if (n === 2) {
      if (!f.unidade) return "Informe a unidade (ou escolha \"Prefiro não informar\").";
      if (f.quandoTipo === "data" && !f.quandoData) return "Informe a data aproximada ou escolha outra opção.";
      const t = f.descricao.trim().length;
      if (t < DESCRICAO_MIN) return `A descrição precisa ter pelo menos ${DESCRICAO_MIN} caracteres.`;
      if (t > DESCRICAO_MAX) return `A descrição pode ter no máximo ${DESCRICAO_MAX} caracteres.`;
    }
    if (n === 3 && f.identificacao === "identificada" && !logado) return "Para se identificar, entre com seu CPF e senha, ou escolha \"Anônima\".";
    return "";
  };

  const continuar = () => {
    const e = validar(etapa);
    if (e) { setErro(e); return; }
    irPara(etapa + 1);
  };

  const entrarParaIdentificar = () => {
    salvarRascunho({ form: { ...f, identificacao: "identificada" }, etapa: 3 });
    ir(`${ROUTES.jobsColaborador}?voltar=denuncia`);
  };

  const enviar = async () => {
    for (const n of [1, 2, 3]) { const e = validar(n); if (e) { setErro(e); setEtapa(n); return; } }
    setEnviando(true);
    setErro("");
    try {
      const r = await getRepo().criarDenuncia({
        categoria: f.categoria as Categoria,
        unidadeId: f.unidade && f.unidade !== "nao" ? f.unidade : null,
        setorId: f.setorId || null,
        quando: { data: f.quandoTipo === "data" ? f.quandoData : null, frequente: f.quandoTipo === "frequente" },
        descricao: f.descricao,
        envolvidos: f.envolvidos,
        testemunhas: f.testemunhas,
        identificacao: f.identificacao,
        destino: f.destino,
      });
      apagarRascunho();
      setRecibo({ ...r, identificada: f.identificacao === "identificada" });
      setF(INICIAL);
      setEtapa(6);
      window.scrollTo({ top: 0 });
      // Sem analytics nas páginas do sistema: nenhum evento é enviado (nem dataLayer)
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  const nomeUnidade = f.unidade === "nao" ? "Prefiro não informar" : unidades.find((u) => u.id === f.unidade)?.nome ?? "";
  const quandoTexto = f.quandoTipo === "frequente" ? "Acontece com frequência" : f.quandoTipo === "data" ? `Por volta de ${dataBr(f.quandoData)}` : "Não informado";
  const tamanho = f.descricao.trim().length;

  return (
    <>
      <TopBar titulo="Canal de Ética" direita={<Link href={ROUTES.jobsAcompanhar} className="js-barlink"><span className="js-hide-mob">Acompanhar manifestação</span><span className="js-show-mob">Acompanhar</span></Link>} />
      <main className="js-page js-page--narrow">
        {jobsModoDemo && (
          <p className="js-demo-warning" role="note">
            Esta é uma versão de demonstração. Não registre denúncias reais aqui: os dados não são enviados a ninguém.
          </p>
        )}
        {etapa <= 5 && (
          <div className="js-pagehead">
            <div>
              <h1 className="js-h1">Denúncia sigilosa</h1>
              <p className="js-sub">Canal de Ética e Segurança Psicossocial. Você pode se manifestar sem se identificar.</p>
            </div>
          </div>
        )}

        {etapa <= 4 && (
          <div className="js-progress" aria-label={`Etapa ${etapa} de 4`}>
            <span className="js-progress__label">Etapa {etapa} de 4 · {ETAPAS[etapa - 1]}</span>
            <div className="js-progress__bar" aria-hidden="true">{ETAPAS.map((_, i) => <span key={i} className={i < etapa ? "is-on" : ""} />)}</div>
          </div>
        )}
        {etapa === 5 && (
          <div className="js-progress">
            <span className="js-progress__label">Revisão final</span>
            <div className="js-progress__bar" aria-hidden="true">{ETAPAS.map((_, i) => <span key={i} className="is-on" />)}</div>
          </div>
        )}

        {etapa <= 5 && (
          <div className="js-card">
            <div className="js-card__body js-form">
              {etapa === 1 && (
                <fieldset className="js-field" style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend className="js-h2" style={{ marginBottom: 12 }}>Qual é o tipo da manifestação?</legend>
                  <div className="js-options">
                    {(Object.keys(CATEGORIAS) as Categoria[]).map((c) => (
                      <label key={c} className="js-option">
                        <input type="radio" name="categoria" value={c} checked={f.categoria === c} onChange={() => set("categoria", c)} />
                        <JobsIcon size={22}>{ICONES[c]}</JobsIcon>
                        <span className="js-option__title">{CATEGORIAS[c]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {etapa === 2 && (
                <>
                  <h2 className="js-h2">Detalhes</h2>
                  <p className="js-info">
                    <JobsIcon size={18}>{JOBS_ICONS.info}</JobsIcon>
                    <span>Se quiser manter o anonimato, evite escrever detalhes que permitam identificar você.</span>
                  </p>
                  <div className="js-grid2">
                    <CampoSelect label="Unidade" value={f.unidade} onChange={(e) => set("unidade", e.target.value)} opcoes={[...unidades, { id: "nao", nome: "Prefiro não informar" }]} vazio="Selecione" required />
                    <CampoSelect label="Setor" opcional value={f.setorId} onChange={(e) => set("setorId", e.target.value)} opcoes={setores} vazio="Não informar" />
                  </div>
                  <fieldset className="js-field" style={{ border: 0, padding: 0, margin: 0 }}>
                    <legend className="js-label" style={{ marginBottom: 6 }}>Quando aconteceu <small>(opcional)</small></legend>
                    <div className="js-radios">
                      <label><input type="radio" name="quando" checked={f.quandoTipo === "data"} onChange={() => set("quandoTipo", "data")} />Data aproximada</label>
                      <label><input type="radio" name="quando" checked={f.quandoTipo === "frequente"} onChange={() => set("quandoTipo", "frequente")} />Acontece com frequência</label>
                      <label><input type="radio" name="quando" checked={f.quandoTipo === ""} onChange={() => set("quandoTipo", "")} />Não sei dizer</label>
                    </div>
                  </fieldset>
                  {f.quandoTipo === "data" && <Campo label="Data aproximada" type="date" value={f.quandoData} onChange={(e) => set("quandoData", e.target.value)} />}
                  <CampoTexto
                    label="Descrição"
                    value={f.descricao}
                    maxLength={DESCRICAO_MAX}
                    rows={7}
                    onChange={(e) => set("descricao", e.target.value)}
                    dica={`Conte o que aconteceu. Mínimo de ${DESCRICAO_MIN} caracteres.`}
                    extra={<span className={"js-counter" + (tamanho > 0 && tamanho < DESCRICAO_MIN ? " is-bad" : "")} aria-live="polite">{tamanho} / {DESCRICAO_MAX}</span>}
                    required
                  />
                  <div className="js-grid2">
                    <CampoTexto label="Pessoas envolvidas" opcional rows={2} maxLength={1000} value={f.envolvidos} onChange={(e) => set("envolvidos", e.target.value)} />
                    <CampoTexto label="Testemunhas" opcional rows={2} maxLength={1000} value={f.testemunhas} onChange={(e) => set("testemunhas", e.target.value)} />
                  </div>
                  <Campo label="Anexos" opcional type="file" disabled dica="Disponível na versão final." />
                </>
              )}

              {etapa === 3 && (
                <>
                  <h2 className="js-h2">Como você quer enviar?</h2>
                  <div className="js-options js-options--1">
                    <label className="js-option">
                      <input type="radio" name="identificacao" checked={f.identificacao === "anonima"} onChange={() => set("identificacao", "anonima")} />
                      <JobsIcon size={22}>{JOBS_ICONS.lock}</JobsIcon>
                      <span><span className="js-option__title">Anônima</span><span className="js-option__text">Nenhum dado seu é guardado. Você acompanha pelo protocolo e pela senha.</span></span>
                    </label>
                    <label className="js-option">
                      <input type="radio" name="identificacao" checked={f.identificacao === "identificada"} onChange={() => set("identificacao", "identificada")} />
                      <JobsIcon size={22}>{JOBS_ICONS.person}</JobsIcon>
                      <span><span className="js-option__title">Identificada</span><span className="js-option__text">A comissão sabe quem enviou e pode falar com você. Exige entrar com CPF e senha.</span></span>
                    </label>
                  </div>
                  {f.identificacao === "identificada" && (logado ? (
                    <p className="js-info"><JobsIcon size={18}>{JOBS_ICONS.person}</JobsIcon><span>Você vai se identificar como <strong>{logado}</strong>.</span></p>
                  ) : (
                    <div className="js-info js-info--strong">
                      <JobsIcon size={18}>{JOBS_ICONS.info}</JobsIcon>
                      <div className="js-stack" style={{ gap: 10 }}>
                        <span>Para se identificar, entre com seu CPF e senha. O que você já escreveu fica guardado e você volta para cá.</span>
                        <div><button type="button" className="js-btn js-btn--sm" onClick={entrarParaIdentificar}>Entrar com CPF e senha</button></div>
                      </div>
                    </div>
                  ))}
                  {/* Abre em nova aba: o que já foi escrito continua aqui */}
                  <p className="js-text js-muted js-privacidade">
                    <Link href={ROUTES.jobsPrivacidade} className="js-link" target="_blank" rel="noopener">Saiba como tratamos seus dados</Link>
                  </p>
                </>
              )}

              {etapa === 4 && (
                <>
                  <h2 className="js-h2">Quem recebe?</h2>
                  <p className="js-text js-muted">Escolha &quot;Somente&quot; se a situação envolver alguém do RH ou da Diretoria.</p>
                  <div className="js-options js-options--1">
                    {(Object.keys(DESTINOS) as Destino[]).map((d) => (
                      <label key={d} className="js-option">
                        <input type="radio" name="destino" checked={f.destino === d} onChange={() => set("destino", d)} />
                        <JobsIcon size={22}>{d === "rh_diretoria" ? JOBS_ICONS.people : JOBS_ICONS.person}</JobsIcon>
                        <span><span className="js-option__title">{DESTINOS[d]}</span><span className="js-option__text">{TEXTO_DESTINO[d]}</span></span>
                      </label>
                    ))}
                  </div>
                </>
              )}

              {etapa === 5 && (
                <>
                  <h2 className="js-h2">Confira antes de enviar</h2>
                  <dl className="js-review">
                    <dt>Tipo</dt><dd>{f.categoria ? CATEGORIAS[f.categoria] : ""}</dd>
                    <dt>Unidade</dt><dd>{nomeUnidade}</dd>
                    <dt>Setor</dt><dd>{setores.find((s) => s.id === f.setorId)?.nome ?? "Não informado"}</dd>
                    <dt>Quando aconteceu</dt><dd>{quandoTexto}</dd>
                    <dt>Descrição</dt><dd>{f.descricao.trim()}</dd>
                    <dt>Pessoas envolvidas</dt><dd>{f.envolvidos.trim() || "Não informado"}</dd>
                    <dt>Testemunhas</dt><dd>{f.testemunhas.trim() || "Não informado"}</dd>
                    <dt>Identificação</dt><dd>{f.identificacao === "anonima" ? "Anônima" : `Identificada (${logado ?? ""})`}</dd>
                    <dt>Quem recebe</dt><dd>{DESTINOS[f.destino]}</dd>
                  </dl>
                </>
              )}

              <Erro>{erro}</Erro>
              <div className="js-wizard__nav">
                {etapa > 1 ? <button type="button" className="js-btn js-btn--secondary" onClick={() => irPara(etapa - 1)}>Voltar</button> : <span />}
                {etapa < 5 && <button type="button" className="js-btn" onClick={continuar}>{etapa === 4 ? "Revisar" : "Continuar"}</button>}
                {etapa === 5 && <button type="button" className="js-btn" onClick={enviar} disabled={enviando}>{enviando ? "Enviando..." : "Enviar manifestação"}</button>}
              </div>
            </div>
          </div>
        )}

        {etapa === 6 && recibo && <Confirmacao recibo={recibo} linkAcompanhar={`${window.location.origin}${localePath(locale, ROUTES.jobsAcompanhar)}`} />}
      </main>
    </>
  );
}

function Confirmacao({ recibo, linkAcompanhar }: { recibo: Recibo; linkAcompanhar: string }) {
  const [copiado, setCopiado] = useState(false);
  const config = useConfigPublica();
  const texto = `Protocolo: ${recibo.protocolo}\nSenha de acompanhamento: ${recibo.senha}`;
  const comprovante = [
    "Canal de Ética e Segurança Psicossocial, Méritum Hotéis",
    "Comprovante de manifestação",
    "",
    `Protocolo: ${recibo.protocolo}`,
    `Senha de acompanhamento: ${recibo.senha}`,
    `Data de envio: ${dataBr(recibo.criadaEm)}`,
    `Acompanhe em: ${linkAcompanhar}`,
    "",
    "Guarde estes dados. Sem eles não é possível acompanhar uma manifestação anônima, e a senha não pode ser recuperada.",
    "",
  ].join("\r\n");

  return (
    <div className="js-card">
      <div className="js-card__body js-stack">
        <div>
          <h1 className="js-h1">Manifestação enviada</h1>
          <p className="js-sub">Recebida em {dataBr(recibo.criadaEm)}. {config && <>A comissão dá o primeiro retorno em até {dias(config.prazoRetornoDias)}.</>}</p>
        </div>
        <p className="js-info js-info--strong">
          <JobsIcon size={18}>{JOBS_ICONS.alert}</JobsIcon>
          <strong>Guarde estes dados. Sem eles não é possível acompanhar uma manifestação anônima, e a senha não pode ser recuperada.</strong>
        </p>
        <div className="js-receipt">
          <div className="js-receipt__item"><span className="js-receipt__label">Protocolo</span><span className="js-mono">{recibo.protocolo}</span></div>
          <div className="js-receipt__item"><span className="js-receipt__label">Senha de acompanhamento</span><span className="js-mono">{recibo.senha}</span></div>
        </div>
        <div className="js-actions">
          <button type="button" className="js-btn js-btn--secondary" onClick={async () => setCopiado(await copiar(texto))}>
            <JobsIcon size={16}>{JOBS_ICONS.copy}</JobsIcon>{copiado ? "Copiado" : "Copiar"}
          </button>
          <button type="button" className="js-btn js-btn--secondary" onClick={() => baixarArquivo("comprovante-manifestacao.txt", comprovante)}>
            <JobsIcon size={16}>{JOBS_ICONS.download}</JobsIcon>Baixar comprovante
          </button>
          <Link href={ROUTES.jobsAcompanhar} className="js-btn">Acompanhar manifestação</Link>
        </div>
        {recibo.identificada && <p className="js-text js-muted">Como você se identificou, ela também aparece em &quot;Minhas manifestações&quot;, na área do colaborador.</p>}
      </div>
    </div>
  );
}
