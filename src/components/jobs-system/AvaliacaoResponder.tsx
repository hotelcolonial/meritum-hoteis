"use client";

import { useState } from "react";
import { CampoTexto, Erro, dataBr } from "./shared";
import { getRepo, type MinhaAvaliacao } from "@/lib/jobs";
import { AVISO_COMENTARIO, COMENTARIO_MAX, ESCALA } from "@/lib/jobs/questionario";

type Rascunho = { etapa: number; respostas: Record<string, number>; comentario: string };

/** Rascunho só no sessionStorage desta aba (nada vai ao repositório antes de enviar) */
const chave = (cicloId: string) => `mn_jobs_rascunho_avaliacao_${cicloId}`;
function lerRascunho(cicloId: string): Rascunho | null {
  try {
    const s = sessionStorage.getItem(chave(cicloId));
    return s ? (JSON.parse(s) as Rascunho) : null;
  } catch {
    return null;
  }
}
function gravarRascunho(cicloId: string, r: Rascunho) {
  try {
    sessionStorage.setItem(chave(cicloId), JSON.stringify(r));
  } catch {}
}
function apagarRascunho(cicloId: string) {
  try {
    sessionStorage.removeItem(chave(cicloId));
  } catch {}
}

/** Questionário: introdução, uma dimensão por etapa, comentário opcional e envio */
export default function AvaliacaoResponder({ avaliacao, onEnviada, onCancelar }: { avaliacao: MinhaAvaliacao; onEnviada: () => void; onCancelar: () => void }) {
  const cicloId = avaliacao.ciclo.id;
  // etapa 0 = introdução; 1..n = dimensões; n + 1 = comentário
  // Retoma o rascunho da aba, se houver (por exemplo, depois de recarregar a página)
  const [r, setR] = useState<Rascunho>(() => lerRascunho(cicloId) ?? { etapa: 0, respostas: {}, comentario: "" });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const atualizar = (novo: Rascunho) => { setR(novo); gravarRascunho(cicloId, novo); };
  const irPara = (etapa: number) => { setErro(""); atualizar({ ...r, etapa }); window.scrollTo({ top: 0 }); };

  // Questionário do ciclo (só perguntas ativas): uma dimensão por etapa, mais o comentário
  const dimensoes = avaliacao.dimensoes;
  const TOTAL = dimensoes.length + 1;
  const dim = r.etapa >= 1 && r.etapa <= dimensoes.length ? dimensoes[r.etapa - 1] : null;

  const continuar = () => {
    if (dim && dim.perguntas.some((p) => !r.respostas[p.id])) { setErro("Responda todas as perguntas desta etapa."); return; }
    irPara(r.etapa + 1);
  };

  const enviar = async () => {
    setEnviando(true);
    setErro("");
    const res = await getRepo().responderAvaliacao(cicloId, r.respostas, r.comentario);
    setEnviando(false);
    if (res.ok) { apagarRascunho(cicloId); onEnviada(); }
    else setErro(res.erro);
  };

  if (r.etapa === 0) {
    return (
      <div className="js-card">
        <div className="js-card__body js-stack">
          <div>
            <h2 className="js-h1" style={{ fontSize: 22 }}>{avaliacao.ciclo.titulo}</h2>
            <p className="js-sub">Responda até {dataBr(avaliacao.ciclo.fim)}. Leva cerca de 5 minutos.</p>
          </div>
          <p className="js-info">
            <span>Suas respostas são anônimas. A empresa sabe apenas que você respondeu, nunca o que você respondeu. Os resultados só aparecem em grupos de 5 pessoas ou mais.</span>
          </p>
          <div className="js-wizard__nav">
            <button type="button" className="js-btn js-btn--secondary" onClick={onCancelar}>Agora não</button>
            <button type="button" className="js-btn" onClick={() => irPara(1)}>Começar</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="js-card">
      <div className="js-card__body js-stack">
        <div className="js-progress" aria-label={`Etapa ${r.etapa} de ${TOTAL}`} style={{ marginBottom: 0 }}>
          <span className="js-progress__label">Etapa {r.etapa} de {TOTAL} · {dim ? dim.nome : "Comentário"}</span>
          <div className="js-progress__bar" style={{ gridTemplateColumns: `repeat(${TOTAL}, 1fr)` }} aria-hidden="true">
            {Array.from({ length: TOTAL }, (_, i) => <span key={i} className={i < r.etapa ? "is-on" : ""} />)}
          </div>
        </div>

        {dim && (
          <>
            <h2 className="js-h2">{dim.nome}{dim.sobreLider && <span className="js-muted" style={{ fontWeight: 400 }}> · sobre seu líder direto</span>}</h2>
            {/* No celular os botões mostram só o número: a legenda da escala fica aqui, uma vez */}
            <p className="js-scale__legend" aria-hidden="true">{ESCALA.map((t, i) => `${i + 1} ${t}`).join(" · ")}</p>
            {dim.perguntas.map((p) => (
              <fieldset key={p.id} className="js-question">
                <legend className="js-question__text">{p.texto}</legend>
                <div className="js-scale">
                  {ESCALA.map((rotulo, i) => {
                    const valor = i + 1;
                    return (
                      <label key={valor} className="js-scale__opt">
                        <input type="radio" name={p.id} aria-label={`${valor}, ${rotulo}`} checked={r.respostas[p.id] === valor} onChange={() => atualizar({ ...r, respostas: { ...r.respostas, [p.id]: valor } })} />
                        <span className="js-scale__n">{valor}</span>
                        <span className="js-scale__t">{rotulo}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </>
        )}

        {!dim && (
          <>
            <h2 className="js-h2">Quer deixar um comentário?</h2>
            <p className="js-info"><span>{AVISO_COMENTARIO}</span></p>
            <CampoTexto
              label="Comentário"
              opcional
              rows={5}
              maxLength={COMENTARIO_MAX}
              value={r.comentario}
              onChange={(e) => atualizar({ ...r, comentario: e.target.value })}
              extra={<span className="js-counter">{r.comentario.length} / {COMENTARIO_MAX}</span>}
            />
          </>
        )}

        <Erro>{erro}</Erro>
        <div className="js-wizard__nav">
          <button type="button" className="js-btn js-btn--secondary" onClick={() => irPara(r.etapa - 1)}>Voltar</button>
          {dim ? (
            <button type="button" className="js-btn" onClick={continuar}>Continuar</button>
          ) : (
            <button type="button" className="js-btn" onClick={enviar} disabled={enviando}>{enviando ? "Enviando..." : "Enviar respostas"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
