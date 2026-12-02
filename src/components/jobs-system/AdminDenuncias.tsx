"use client";

import { useCallback, useEffect, useState } from "react";
import { LinhaDoTempo, TAG_STATUS } from "./DenunciaView";
import { Campo, CampoSelect, CampoTexto, Carregando, Erro, dataBr, dataHoraBr, useConfigPublica } from "./shared";
import { dias } from "@/lib/jobs/configuracoes";
import {
  CATEGORIAS, DESTINOS, STATUS, getRepo,
  type Categoria, type DenunciaDetalhe, type DenunciaResumo, type FiltroDenuncias, type SessaoInterna, type StatusDenuncia, type Unidade,
} from "@/lib/jobs";

const PAPEL = { rh: "RH", diretoria: "Diretoria" } as const;
const opcoes = <K extends string>(o: Record<K, string>) => (Object.keys(o) as K[]).map((id) => ({ id, nome: o[id] }));

/** Prazo na lista: atrasada, encerrada ou a próxima data a cumprir */
function Prazo({ d }: { d: DenunciaResumo }) {
  if (d.prazos.atrasada) return <span className="js-tag js-tag--err" title={d.prazos.motivo ?? undefined}>Atrasada</span>;
  if (d.status === "concluida" || d.status === "arquivada") return <span className="js-muted">Encerrada</span>;
  if (!d.primeiroRetornoEm) return <span className="js-muted js-nowrap">Retorno até {dataBr(d.prazos.retornoAte)}</span>;
  return <span className="js-muted js-nowrap">Concluir até {dataBr(d.prazos.conclusaoAte)}</span>;
}

/** Denúncias da comissão. Cada papel só recebe o que foi enviado para ele (regra no repositório). Sem apagar: só arquivar. */
export default function AdminDenuncias({ sessao }: { sessao: SessaoInterna }) {
  const [lista, setLista] = useState<DenunciaResumo[] | null>(null);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [filtro, setFiltro] = useState<FiltroDenuncias>({});
  const [aberta, setAberta] = useState<string | null>(null);
  const config = useConfigPublica();
  const setF = <K extends keyof FiltroDenuncias>(k: K, v: string) => setFiltro((f) => ({ ...f, [k]: v || undefined }));

  useEffect(() => {
    let vivo = true;
    const repo = getRepo();
    Promise.all([repo.listarDenuncias(filtro), repo.listarUnidades()]).then(([l, u]) => {
      if (!vivo) return;
      setLista(l);
      setUnidades(u);
    });
    return () => { vivo = false; };
  }, [filtro, aberta]);

  if (aberta) return <Detalhe id={aberta} onVoltar={() => setAberta(null)} />;
  if (!lista) return <Carregando />;

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Denúncias</h1>
          <p className="js-sub">Manifestações enviadas para {sessao.papel === "rh" ? "\"RH e Diretoria\" e \"Somente RH\"" : "\"RH e Diretoria\" e \"Somente Diretoria\""}.{config && <> Primeiro retorno em até {dias(config.prazoRetornoDias)} e conclusão em até {dias(config.prazoConclusaoDias)}.</>}</p>
        </div>
      </div>
      <div className="js-card">
        <div className="js-filters js-filters--5">
          <CampoSelect label="Status" value={filtro.status ?? ""} onChange={(e) => setF("status", e.target.value)} opcoes={opcoes(STATUS)} vazio="Todos" />
          <CampoSelect label="Tipo" value={filtro.categoria ?? ""} onChange={(e) => setF("categoria", e.target.value)} opcoes={opcoes(CATEGORIAS)} vazio="Todos" />
          <CampoSelect label="Unidade" value={filtro.unidadeId ?? ""} onChange={(e) => setF("unidadeId", e.target.value)} opcoes={unidades} vazio="Todas" />
          <Campo label="De" type="date" value={filtro.de ?? ""} onChange={(e) => setF("de", e.target.value)} />
          <Campo label="Até" type="date" value={filtro.ate ?? ""} onChange={(e) => setF("ate", e.target.value)} />
        </div>
        <div className="js-table-wrap">
          <table className="js-table">
            <thead>
              <tr>
                <th scope="col">Protocolo</th>
                <th scope="col">Tipo</th>
                <th scope="col">Unidade</th>
                <th scope="col">Recebida em</th>
                <th scope="col">Status</th>
                <th scope="col">Prazo</th>
                <th scope="col">Quem recebe</th>
                <th scope="col"><span className="js-sr">Abrir</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((d) => (
                <tr key={d.id} className="js-table__click" onClick={() => setAberta(d.id)}>
                  <td className="js-nowrap js-table__strong">{d.protocolo}</td>
                  <td>{CATEGORIAS[d.categoria as Categoria]}</td>
                  <td>{d.unidade ?? <span className="js-muted">Não informada</span>}</td>
                  <td className="js-nowrap">{dataBr(d.criadaEm)}</td>
                  <td><span className={TAG_STATUS[d.status]}>{STATUS[d.status]}</span></td>
                  <td><Prazo d={d} /></td>
                  <td className="js-nowrap">{DESTINOS[d.destino]}</td>
                  <td className="is-num"><button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={(e) => { e.stopPropagation(); setAberta(d.id); }}>Abrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {lista.length === 0 && <p className="js-empty">Nenhuma manifestação com esses filtros.</p>}
        </div>
      </div>
    </>
  );
}

function Detalhe({ id, onVoltar }: { id: string; onVoltar: () => void }) {
  const [d, setD] = useState<DenunciaDetalhe | null | undefined>(undefined);
  const [novoStatus, setNovoStatus] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [resposta, setResposta] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState<{ onde: string; texto: string } | null>(null);
  const [ok, setOk] = useState("");

  // Abrir registra "abriu" na auditoria (o repositório evita repetir em sequência)
  useEffect(() => {
    let vivo = true;
    getRepo().abrirDenuncia(id).then((r) => { if (vivo) setD(r); });
    return () => { vivo = false; };
  }, [id]);

  const aplicar = useCallback((onde: string, r: { ok: true; valor: DenunciaDetalhe } | { ok: false; erro: string }, msg: string, limpar: () => void) => {
    if (r.ok) { setD(r.valor); setErro(null); setOk(msg); limpar(); }
    else { setErro({ onde, texto: r.erro }); setOk(""); }
  }, []);

  if (d === undefined) return <Carregando />;
  if (d === null) return <><button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={onVoltar}>Voltar para a lista</button><p className="js-empty">Manifestação não encontrada.</p></>;

  const encerrada = d.status === "concluida" || d.status === "arquivada";
  const erroDe = (onde: string) => (erro?.onde === onde ? erro.texto : "");

  const mudarStatus = async () => {
    const r = await getRepo().mudarStatus(d.id, novoStatus as StatusDenuncia, justificativa, resposta);
    aplicar("status", r, "Status atualizado.", () => { setNovoStatus(""); setJustificativa(""); setResposta(""); });
  };
  const enviarMensagem = async () => aplicar("msg", await getRepo().enviarMensagemComissao(d.id, mensagem), "Mensagem enviada ao denunciante.", () => setMensagem(""));
  const adicionarNota = async () => aplicar("nota", await getRepo().adicionarNotaInterna(d.id, nota), "Nota interna adicionada.", () => setNota(""));

  const quando = d.quando.frequente ? "Acontece com frequência" : d.quando.data ? `Por volta de ${dataBr(d.quando.data)}` : "Não informado";

  return (
    <>
      <div style={{ marginBottom: 16 }}><button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={onVoltar}>Voltar para a lista</button></div>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">{d.protocolo}</h1>
          <p className="js-sub">{CATEGORIAS[d.categoria]} · recebida em {dataBr(d.criadaEm)}</p>
        </div>
        <div className="js-actions">
          <span className={TAG_STATUS[d.status]}>{STATUS[d.status]}</span>
          {d.prazos.atrasada && <span className="js-tag js-tag--err">Atrasada</span>}
          <span className="js-tag">{d.identificacao === "anonima" ? "Anônima" : "Identificada"}</span>
          <span className="js-tag">{DESTINOS[d.destino]}</span>
        </div>
      </div>
      {ok && <p className="js-success" role="status" style={{ marginBottom: 16 }}>{ok}</p>}

      <div className="js-detail">
        <div className="js-stack">
          <div className="js-card">
            <div className="js-card__head"><h2 className="js-h2">Manifestação</h2></div>
            <div className="js-card__body">
              <dl className="js-kv">
                <dt>Tipo</dt><dd>{CATEGORIAS[d.categoria]}</dd>
                <dt>Unidade</dt><dd>{d.unidade ?? "Não informada"}</dd>
                <dt>Setor</dt><dd>{d.setor ?? "Não informado"}</dd>
                <dt>Quando</dt><dd>{quando}</dd>
                <dt>Identificação</dt><dd>{d.colaborador ? `${d.colaborador.nome} (${d.colaborador.unidade}, ${d.colaborador.setor})` : "Anônima"}</dd>
                <dt>Descrição</dt><dd>{d.descricao}</dd>
                <dt>Envolvidos</dt><dd>{d.envolvidos || "Não informado"}</dd>
                <dt>Testemunhas</dt><dd>{d.testemunhas || "Não informado"}</dd>
                {d.respostaFinal && <><dt>Resposta final</dt><dd>{d.respostaFinal}</dd></>}
              </dl>
            </div>
          </div>

          <div className="js-card">
            <div className="js-card__head"><h2 className="js-h2">Mensagens com o denunciante</h2></div>
            <div className="js-card__body js-stack">
              {d.mensagens.length === 0 ? <p className="js-text js-muted">Nenhuma mensagem ainda.</p> : (
                <div className="js-msgs">
                  {d.mensagens.map((m) => (
                    <div key={m.id} className={"js-msg" + (m.autor === "comissao" ? " is-right" : "")}>
                      <span className="js-msg__meta">{m.autor === "comissao" ? "Comissão" : "Denunciante"} · {dataBr(m.criadaEm)}</span>
                      {m.texto}
                    </div>
                  ))}
                </div>
              )}
              {!encerrada && (
                <>
                  <CampoTexto label="Nova mensagem ao denunciante" rows={3} value={mensagem} onChange={(e) => setMensagem(e.target.value)} dica="O denunciante vê esta mensagem no acompanhamento." />
                  <Erro>{erroDe("msg")}</Erro>
                  <div className="js-actions"><button type="button" className="js-btn" onClick={enviarMensagem}>Enviar mensagem</button></div>
                </>
              )}
            </div>
          </div>

          <div className="js-card">
            <div className="js-card__head"><h2 className="js-h2">Notas internas</h2><span className="js-tag">Nunca visíveis ao denunciante</span></div>
            <div className="js-card__body js-stack">
              {d.notas.length === 0 ? <p className="js-text js-muted">Nenhuma nota.</p> : (
                <ul className="js-list">
                  {d.notas.map((n) => <li key={n.id}><span className="js-msg__meta">{n.autorNome} · {dataHoraBr(n.em)}</span><div className="js-note">{n.texto}</div></li>)}
                </ul>
              )}
              <CampoTexto label="Nova nota interna" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
              <Erro>{erroDe("nota")}</Erro>
              <div className="js-actions"><button type="button" className="js-btn js-btn--secondary" onClick={adicionarNota}>Adicionar nota</button></div>
            </div>
          </div>
        </div>

        <div className="js-stack">
          <div className="js-card">
            <div className="js-card__head"><h2 className="js-h2">Status</h2></div>
            <div className="js-card__body js-stack">
              <LinhaDoTempo status={d.status} historico={d.historico} />
              {encerrada ? (
                <p className="js-text js-muted">Manifestação encerrada em {dataBr(d.historico[d.historico.length - 1].data)}.</p>
              ) : (
                <>
                  <CampoSelect
                    label="Mudar para"
                    value={novoStatus}
                    onChange={(e) => setNovoStatus(e.target.value)}
                    opcoes={opcoes(STATUS).filter((o) => o.id !== d.status).map((o) => (o.id === "arquivada" ? { ...o, nome: "Arquivada (encerra sem conclusão)" } : o))}
                    vazio="Selecione"
                  />
                  <CampoTexto label="Justificativa" rows={2} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} dica="Obrigatória. Fica no histórico de auditoria." />
                  {novoStatus === "concluida" && (
                    <CampoTexto label="Resposta final ao denunciante" rows={4} value={resposta} onChange={(e) => setResposta(e.target.value)} dica="O denunciante vê esta resposta no acompanhamento." />
                  )}
                  <Erro>{erroDe("status")}</Erro>
                  <button type="button" className="js-btn js-btn--block" onClick={mudarStatus} disabled={!novoStatus}>Atualizar status</button>
                  <p className="js-hint">Não é possível apagar uma manifestação. Para encerrar sem conclusão, use Arquivada.</p>
                </>
              )}
            </div>
          </div>

          <div className="js-card">
            <div className="js-card__head"><h2 className="js-h2">Prazos</h2></div>
            <div className="js-card__body">
              <dl className="js-kv">
                <dt>Primeiro retorno</dt><dd>até {dataBr(d.prazos.retornoAte)}{d.primeiroRetornoEm ? `, feito em ${dataBr(d.primeiroRetornoEm)}` : ""}</dd>
                <dt>Conclusão</dt><dd>até {dataBr(d.prazos.conclusaoAte)}</dd>
                {d.prazos.motivo && <><dt>Situação</dt><dd><span className="js-tag js-tag--err">{d.prazos.motivo}</span></dd></>}
              </dl>
            </div>
          </div>

          <div className="js-card">
            <div className="js-card__head"><h2 className="js-h2">Auditoria</h2></div>
            <div className="js-card__body">
              <ul className="js-list">
                {[...d.auditoria].reverse().map((a) => (
                  <li key={a.id}>
                    <span className="js-msg__meta">{dataHoraBr(a.em)} · {a.usuarioNome} ({PAPEL[a.papel]})</span>
                    {a.detalhe}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
