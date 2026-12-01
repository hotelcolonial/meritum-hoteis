"use client";

import { useState } from "react";
import { CampoTexto, Erro, dataBr } from "./shared";
import { CATEGORIAS, STATUS, type DenunciaPublica, type StatusDenuncia } from "@/lib/jobs";
import { DESCRICAO_MAX } from "@/lib/jobs/denuncia-regras";

export const TAG_STATUS: Record<StatusDenuncia, string> = {
  recebida: "js-tag js-tag--info",
  em_analise: "js-tag js-tag--warn",
  em_apuracao: "js-tag js-tag--warn",
  concluida: "js-tag js-tag--ok",
  arquivada: "js-tag",
};

/** Linha do tempo: Recebida, Em análise, Em apuração e o fim (Concluída ou Arquivada) */
export function LinhaDoTempo({ status, historico }: { status: StatusDenuncia; historico: { status: StatusDenuncia; data: string }[] }) {
  const fim: StatusDenuncia = status === "arquivada" ? "arquivada" : "concluida";
  const etapas: StatusDenuncia[] = ["recebida", "em_analise", "em_apuracao", fim];
  const dataDe = (s: StatusDenuncia) => [...historico].reverse().find((h) => h.status === s)?.data ?? null;
  const ordemAtual = etapas.indexOf(status);
  return (
    <ol className="js-timeline">
      {etapas.map((e, i) => {
        const data = dataDe(e);
        // Arquivar pode pular etapas: só conta como feita a etapa que aconteceu de fato (ou a anterior ao status atual)
        const feita = !!data || i < ordemAtual;
        return (
          <li key={e} className={(feita ? "is-done" : "") + (e === status ? " is-current" : "")} aria-current={e === status ? "step" : undefined}>
            {STATUS[e]}
            <span className="js-timeline__date">{data ? dataBr(data) : feita ? "" : "Pendente"}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** O que o denunciante vê: dados básicos, linha do tempo, mensagens, resposta final e campo para responder */
export default function DenunciaView({ d, onResponder }: { d: DenunciaPublica; onResponder: (texto: string) => Promise<boolean> }) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [enviando, setEnviando] = useState(false);
  const encerrada = d.status === "concluida" || d.status === "arquivada";

  const responder = async () => {
    setErro("");
    setOk("");
    if (!texto.trim()) { setErro("Escreva sua mensagem."); return; }
    setEnviando(true);
    const r = await onResponder(texto);
    setEnviando(false);
    if (r) { setTexto(""); setOk("Mensagem enviada à comissão."); }
    else setErro("Não foi possível enviar a mensagem.");
  };

  return (
    <div className="js-stack">
      <div className="js-card">
        <div className="js-card__head">
          <div>
            <h2 className="js-h2">{CATEGORIAS[d.categoria]}</h2>
            <p className="js-sub">Protocolo {d.protocolo} · enviada em {dataBr(d.criadaEm)}{d.unidade ? ` · ${d.unidade}` : ""}</p>
          </div>
          <div className="js-actions">
            <span className="js-tag">{d.identificacao === "anonima" ? "Anônima" : "Identificada"}</span>
            <span className={TAG_STATUS[d.status]}>{STATUS[d.status]}</span>
          </div>
        </div>
        <div className="js-card__body">
          <LinhaDoTempo status={d.status} historico={d.historico} />
        </div>
      </div>

      {d.respostaFinal && (
        <div className="js-card">
          <div className="js-card__head"><h2 className="js-h2">Resposta final</h2></div>
          <div className="js-card__body"><p className="js-final">{d.respostaFinal}</p></div>
        </div>
      )}

      <div className="js-card">
        <div className="js-card__head"><h2 className="js-h2">Mensagens com a comissão</h2></div>
        <div className="js-card__body js-stack">
          {d.mensagens.length === 0 ? (
            <p className="js-text js-muted">Nenhuma mensagem ainda. Quando a comissão escrever, a mensagem aparece aqui.</p>
          ) : (
            <div className="js-msgs">
              {d.mensagens.map((m, i) => (
                <div key={i} className={"js-msg" + (m.autor === "denunciante" ? " is-right" : "")}>
                  <span className="js-msg__meta">{m.autor === "comissao" ? "Comissão" : "Você"} · {dataBr(m.criadaEm)}</span>
                  {m.texto}
                </div>
              ))}
            </div>
          )}
          {encerrada ? (
            <p className="js-text js-muted">Esta manifestação foi encerrada e não recebe novas mensagens.</p>
          ) : (
            <>
              <CampoTexto label="Responder à comissão" value={texto} maxLength={DESCRICAO_MAX} onChange={(e) => setTexto(e.target.value)} rows={3} />
              <Erro>{erro}</Erro>
              {ok && <p className="js-success" role="status">{ok}</p>}
              <div className="js-actions">
                <button type="button" className="js-btn" onClick={responder} disabled={enviando}>{enviando ? "Enviando..." : "Enviar mensagem"}</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
