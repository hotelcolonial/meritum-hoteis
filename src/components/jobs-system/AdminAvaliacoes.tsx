"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Campo, CampoSelect, Carregando, Erro, baixarArquivo, dataBr } from "./shared";
import {
  getRepo,
  type Ciclo, type LiderancaLinha, type Lider, type ParticipacaoUnidade, type ResultadoAvaliacao, type Setor, type Unidade,
} from "@/lib/jobs";
import { AVISO_OCULTO, NOME_RISCO, type Risco } from "@/lib/jobs/avaliacao-regras";

const STATUS_CICLO = { rascunho: "Rascunho", aberto: "Aberto", encerrado: "Encerrado" } as const;
const TAG_CICLO = { rascunho: "js-tag", aberto: "js-tag js-tag--ok", encerrado: "js-tag js-tag--info" } as const;

export function SeloRisco({ risco }: { risco: Risco }) {
  return <span className={`js-risk js-risk--${risco}`}>{NOME_RISCO[risco]}</span>;
}

function Oculto() {
  return <p className="js-info"><span>{AVISO_OCULTO}</span></p>;
}

/** Avaliações: ciclos (só o RH cria, abre e encerra), participação por unidade, resultados com anonimato e exportação */
export default function AdminAvaliacoes({ podeEditar }: { podeEditar: boolean }) {
  const [ciclos, setCiclos] = useState<Ciclo[] | null>(null);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [setores, setSetores] = useState<Setor[]>([]);
  const [lideres, setLideres] = useState<Lider[]>([]);
  const [cicloId, setCicloId] = useState("");
  const [novo, setNovo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    const repo = getRepo();
    Promise.all([repo.listarCiclos(), repo.listarUnidades(), repo.listarSetores(), repo.listarLideres()]).then(([c, u, s, l]) => {
      if (!vivo) return;
      setCiclos(c);
      setUnidades(u);
      setSetores(s);
      setLideres(l);
      // Começa pelo ciclo aberto (ou o mais recente)
      setCicloId((atual) => atual || (c.find((x) => x.status === "aberto") ?? c[0])?.id || "");
    });
    return () => { vivo = false; };
  }, [versao]);

  if (!ciclos) return <Carregando />;
  const ciclo = ciclos.find((c) => c.id === cicloId) ?? null;

  const agir = async (acao: "abrir" | "encerrar", c: Ciclo) => {
    setAviso("");
    setErro("");
    const r = acao === "abrir" ? await getRepo().abrirCiclo(c.id) : await getRepo().encerrarCiclo(c.id);
    if (r.ok) { setAviso(`Ciclo "${c.titulo}" ${acao === "abrir" ? "aberto" : "encerrado"}.`); recarregar(); }
    else setErro(r.erro);
  };

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Avaliações</h1>
          <p className="js-sub">Riscos psicossociais e liderança (NR-1). Resultados só em grupos de 5 respostas ou mais{podeEditar ? "" : " · somente leitura"}.</p>
        </div>
        {podeEditar && <div className="js-actions"><button type="button" className="js-btn" onClick={() => { setNovo(true); setAviso(""); setErro(""); }}>Novo ciclo</button></div>}
      </div>

      <div className="js-stack">
        {novo && podeEditar && <NovoCiclo unidades={unidades} onCancelar={() => setNovo(false)} onCriado={(t) => { setNovo(false); setAviso(`Ciclo "${t}" criado como rascunho. Abra quando quiser começar a receber respostas.`); recarregar(); }} />}
        {aviso && <p className="js-success" role="status">{aviso}</p>}
        <Erro>{erro}</Erro>

        <div className="js-card">
          <div className="js-card__head"><h2 className="js-h2">Ciclos</h2></div>
          <div className="js-table-wrap">
            <table className="js-table">
              <thead><tr><th scope="col">Ciclo</th><th scope="col">Período</th><th scope="col">Unidades</th><th scope="col">Situação</th>{podeEditar && <th scope="col"><span className="js-sr">Ações</span></th>}</tr></thead>
              <tbody>
                {ciclos.map((c) => (
                  <tr key={c.id}>
                    <td className="js-table__strong">{c.titulo}</td>
                    <td className="js-nowrap">{dataBr(c.inicio)} a {dataBr(c.fim)}</td>
                    <td>{c.unidadeIds.map((id) => unidades.find((u) => u.id === id)?.nome).filter(Boolean).join(", ")}</td>
                    <td><span className={TAG_CICLO[c.status]}>{STATUS_CICLO[c.status]}</span></td>
                    {podeEditar && (
                      <td className="is-num">
                        {c.status === "rascunho" && <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => agir("abrir", c)}>Abrir</button>}
                        {c.status === "aberto" && <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => agir("encerrar", c)}>Encerrar</button>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {ciclos.length === 0 && <p className="js-empty">Nenhum ciclo criado.</p>}
          </div>
        </div>

        {ciclo && (
          <>
            <div className="js-card js-card__body" style={{ padding: "16px 20px" }}>
              <CampoSelect label="Ciclo analisado" value={ciclo.id} onChange={(e) => setCicloId(e.target.value)} opcoes={ciclos.map((c) => ({ id: c.id, nome: `${c.titulo} (${STATUS_CICLO[c.status].toLowerCase()})` }))} />
            </div>
            <Participacao cicloId={ciclo.id} versao={versao} />
            <Resultados ciclo={ciclo} unidades={unidades} setores={setores} lideres={lideres} />
          </>
        )}
      </div>
    </>
  );
}

function NovoCiclo({ unidades, onCancelar, onCriado }: { unidades: Unidade[]; onCancelar: () => void; onCriado: (titulo: string) => void }) {
  const [titulo, setTitulo] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [escolhidas, setEscolhidas] = useState<string[]>(unidades.map((u) => u.id));
  const [erro, setErro] = useState("");

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await getRepo().criarCiclo({ titulo, inicio, fim, unidadeIds: escolhidas });
    if (r.ok) onCriado(r.valor.titulo);
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={criar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">Novo ciclo</h2></div>
      <div className="js-card__body js-form">
        <Campo label="Nome do ciclo" placeholder="Ex.: 2027 · 2º semestre" value={titulo} onChange={(e) => setTitulo(e.target.value)} required />
        <div className="js-grid2">
          <Campo label="Início" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} required />
          <Campo label="Fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} required />
        </div>
        <fieldset className="js-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="js-label" style={{ marginBottom: 6 }}>Unidades incluídas</legend>
          <div className="js-radios">
            {unidades.map((u) => (
              <label key={u.id}>
                <input type="checkbox" checked={escolhidas.includes(u.id)} onChange={(e) => setEscolhidas((l) => (e.target.checked ? [...l, u.id] : l.filter((x) => x !== u.id)))} />
                {u.nome}
              </label>
            ))}
          </div>
        </fieldset>
        <Erro>{erro}</Erro>
        <div className="js-actions">
          <button type="submit" className="js-btn">Criar ciclo</button>
          <button type="button" className="js-btn js-btn--secondary" onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </form>
  );
}

/** Participação só por unidade (por setor ou líder daria para deduzir quem faltou) */
function Participacao({ cicloId, versao }: { cicloId: string; versao: number }) {
  const [p, setP] = useState<{ total: ParticipacaoUnidade; porUnidade: ParticipacaoUnidade[] } | null>(null);
  useEffect(() => {
    let vivo = true;
    getRepo().participacao(cicloId).then((r) => { if (vivo) setP(r); });
    return () => { vivo = false; };
  }, [cicloId, versao]);
  if (!p) return null;
  return (
    <div className="js-card">
      <div className="js-card__head">
        <h2 className="js-h2">Participação</h2>
        <span className="js-tag">{p.total.percentual}% · {p.total.respondentes} de {p.total.elegiveis}</span>
      </div>
      <div className="js-card__body js-stack">
        {p.porUnidade.map((u) => (
          <div key={u.unidade} className="js-barrow">
            <span className="js-barrow__name">{u.unidade}</span>
            <span className="js-barrow__track"><span className="js-barrow__fill" style={{ width: `${u.percentual}%` }} /></span>
            <span className="js-barrow__val">{u.percentual}%</span>
            <span className="js-barrow__extra js-muted">{u.respondentes} de {u.elegiveis}</span>
          </div>
        ))}
        <p className="js-hint">A participação aparece só por unidade, para não expor quem não respondeu.</p>
      </div>
    </div>
  );
}

function Resultados({ ciclo, unidades, setores, lideres }: { ciclo: Ciclo; unidades: Unidade[]; setores: Setor[]; lideres: Lider[] }) {
  const [f, setF] = useState<{ unidadeId: string; setorId: string; liderId: string }>({ unidadeId: "", setorId: "", liderId: "" });
  const [res, setRes] = useState<ResultadoAvaliacao | null>(null);
  const [lid, setLid] = useState<{ linhas: LiderancaLinha[]; haOcultos: boolean } | null>(null);

  useEffect(() => {
    let vivo = true;
    const repo = getRepo();
    Promise.all([
      repo.resultados({ cicloId: ciclo.id, unidadeId: f.unidadeId || undefined, setorId: f.setorId || undefined, liderId: f.liderId || undefined }),
      repo.resultadosLideranca(ciclo.id, f.unidadeId || undefined),
    ]).then(([r, l]) => { if (vivo) { setRes(r); setLid(l); } });
    return () => { vivo = false; };
  }, [ciclo.id, f]);

  const exportar = async () => {
    const linhas = await getRepo().relatorioPorUnidade(ciclo.id);
    const csv = [
      `Relatório de riscos psicossociais;${ciclo.titulo};${dataBr(ciclo.inicio)} a ${dataBr(ciclo.fim)}`,
      "Unidade;Dimensão;Nota (0 a 100);Nível de risco",
      ...linhas.flatMap((u) => (u.oculto ? [`${u.unidade};;;Oculto (menos de 5 respostas)`] : u.dimensoes.map((d) => `${u.unidade};${d.nome};${d.nota};${NOME_RISCO[d.risco]}`))),
    ].join("\r\n");
    baixarArquivo(`relatorio-avaliacao-${ciclo.titulo.replace(/[^\w]+/g, "-").toLowerCase()}.csv`, "﻿" + csv + "\r\n", "text/csv;charset=utf-8");
  };

  return (
    <>
      <div className="js-card">
        <div className="js-card__head">
          <h2 className="js-h2">Resultados por dimensão</h2>
          <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={exportar}>Exportar relatório</button>
        </div>
        <div className="js-filters">
          <CampoSelect label="Unidade" value={f.unidadeId} onChange={(e) => setF({ ...f, unidadeId: e.target.value })} opcoes={unidades.filter((u) => ciclo.unidadeIds.includes(u.id))} vazio="Todas" />
          <CampoSelect label="Setor" value={f.setorId} onChange={(e) => setF({ ...f, setorId: e.target.value })} opcoes={setores} vazio="Todos" />
          <CampoSelect label="Líder" value={f.liderId} onChange={(e) => setF({ ...f, liderId: e.target.value })} opcoes={lideres} vazio="Todos" />
        </div>
        <div className="js-card__body js-stack">
          {!res ? <Carregando /> : res.oculto ? <Oculto /> : (
            <>
              <p className="js-hint">{res.respondentes} respostas neste recorte. Nota de 0 a 100: Baixo risco a partir de 70, Moderado de 50 a 69, Alto abaixo de 50.{res.cicloAnterior ? ` Comparação com ${res.cicloAnterior}.` : ""}</p>
              {res.dimensoes.map((d) => {
                const dif = d.anterior === null ? null : d.nota - d.anterior;
                return (
                  <div key={d.id} className="js-barrow">
                    <span className="js-barrow__name">{d.nome}</span>
                    <span className="js-barrow__track"><span className={`js-barrow__fill js-barrow__fill--${d.risco}`} style={{ width: `${d.nota}%` }} /></span>
                    <span className="js-barrow__val">{d.nota}</span>
                    <span className="js-barrow__extra">
                      <SeloRisco risco={d.risco} />
                      {dif !== null && <span className={"js-delta" + (dif > 0 ? " is-up" : dif < 0 ? " is-down" : "")} title={`Antes: ${d.anterior}`}>{dif > 0 ? "↑" : dif < 0 ? "↓" : "="} {Math.abs(dif)} pts</span>}
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      <div className="js-card">
        <div className="js-card__head"><h2 className="js-h2">Liderança imediata por líder</h2></div>
        <div className="js-table-wrap">
          {lid && lid.linhas.length > 0 && (
            <table className="js-table">
              <thead><tr><th scope="col">Líder</th><th scope="col" className="is-num">Nota</th><th scope="col">Risco</th></tr></thead>
              <tbody>{lid.linhas.map((l) => <tr key={l.lider}><td className="js-table__strong">{l.lider}</td><td className="is-num">{l.nota}</td><td><SeloRisco risco={l.risco} /></td></tr>)}</tbody>
            </table>
          )}
          {lid && lid.linhas.length === 0 && <p className="js-empty">Nenhum líder com 5 ou mais respostas neste recorte.</p>}
        </div>
        {lid?.haOcultos && <div className="js-card__body"><p className="js-hint">Líderes com menos de 5 respostas não aparecem, para proteger o anonimato.</p></div>}
      </div>

      <div className="js-card">
        <div className="js-card__head"><h2 className="js-h2">Comentários</h2></div>
        <div className="js-card__body">
          {!res ? null : res.oculto ? <Oculto /> : res.comentarios.length === 0 ? (
            <p className="js-text js-muted">Nenhum comentário neste recorte.</p>
          ) : (
            <ul className="js-list">{res.comentarios.map((c, i) => <li key={i}>{c}</li>)}</ul>
          )}
          {res && !res.oculto && res.comentarios.length > 0 && <p className="js-hint" style={{ marginTop: 8 }}>Sem data e em ordem aleatória.</p>}
        </div>
      </div>
    </>
  );
}
