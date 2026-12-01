"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Campo, CampoSelect, Carregando, Erro, MenuLinha, dataBr } from "./shared";
import { STATUS_ACAO, getRepo, type Acao, type AcaoInput, type StatusAcao, type Unidade } from "@/lib/jobs";
import { DIMENSOES, NOME_DIMENSAO } from "@/lib/jobs/questionario";

const TAG_ACAO: Record<StatusAcao, string> = { planejada: "js-tag js-tag--info", em_andamento: "js-tag js-tag--warn", concluida: "js-tag js-tag--ok" };
const VAZIA: AcaoInput & { id?: string } = { titulo: "", dimensaoId: null, unidadeId: null, responsavel: "", prazo: null, status: "planejada", publicada: false };

/** Ações de melhoria (plano de ação do PGR). O RH cadastra; a Diretoria vê. "Publicar" mostra a ação na landing /jobs. */
export default function AdminAcoes({ podeEditar }: { podeEditar: boolean }) {
  const [acoes, setAcoes] = useState<Acao[] | null>(null);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [form, setForm] = useState<(AcaoInput & { id?: string }) | null>(null);
  const [aviso, setAviso] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    Promise.all([getRepo().listarAcoes(), getRepo().listarUnidades()]).then(([a, u]) => { if (vivo) { setAcoes(a); setUnidades(u); } });
    return () => { vivo = false; };
  }, [versao]);

  if (!acoes) return <Carregando />;

  const alternarPublicacao = async (a: Acao) => {
    const r = await getRepo().salvarAcao({ ...a, publicada: !a.publicada });
    setAviso(r.ok ? (a.publicada ? `"${a.titulo}" saiu da página de Carreiras.` : `"${a.titulo}" publicada na página de Carreiras.`) : r.erro);
    recarregar();
  };

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Ações de melhoria</h1>
          <p className="js-sub">Plano de ação a partir das avaliações. As publicadas aparecem no quadro &quot;O que estamos melhorando&quot; da página de Carreiras{podeEditar ? "" : " · somente leitura"}.</p>
        </div>
        {podeEditar && <div className="js-actions"><button type="button" className="js-btn" onClick={() => { setAviso(""); setForm({ ...VAZIA }); }}>Nova ação</button></div>}
      </div>
      <div className="js-stack">
        {form && podeEditar && <FormAcao inicial={form} unidades={unidades} onCancelar={() => setForm(null)} onSalva={(t) => { setForm(null); setAviso(`Ação "${t}" salva.`); recarregar(); }} />}
        {aviso && <p className="js-success" role="status">{aviso}</p>}
        <div className="js-card js-table-wrap">
          <table className="js-table">
            <thead>
              <tr>
                <th scope="col">Ação</th><th scope="col">Dimensão</th><th scope="col">Unidade</th><th scope="col">Responsável</th>
                <th scope="col">Prazo</th><th scope="col">Status</th><th scope="col">Carreiras</th>
                {podeEditar && <th scope="col"><span className="js-sr">Ações</span></th>}
              </tr>
            </thead>
            <tbody>
              {acoes.map((a) => (
                <tr key={a.id}>
                  <td className="js-table__strong">{a.titulo}</td>
                  <td>{a.dimensaoId ? NOME_DIMENSAO[a.dimensaoId] : <span className="js-muted">Geral</span>}</td>
                  <td>{a.unidadeId ? unidades.find((u) => u.id === a.unidadeId)?.nome : <span className="js-muted">Todas</span>}</td>
                  <td>{a.responsavel}</td>
                  <td className="js-nowrap">{a.prazo ? dataBr(a.prazo) : <span className="js-muted">Sem prazo</span>}</td>
                  <td><span className={TAG_ACAO[a.status]}>{STATUS_ACAO[a.status]}</span></td>
                  <td>{a.publicada ? <span className="js-tag js-tag--ok">Publicada</span> : <span className="js-muted">Não</span>}</td>
                  {podeEditar && (
                    <td className="is-num">
                      <MenuLinha rotulo={`Ações para ${a.titulo}`} itens={[
                        { texto: "Editar", acao: () => { setAviso(""); setForm({ ...a }); window.scrollTo({ top: 0 }); } },
                        { texto: a.publicada ? "Tirar da página de Carreiras" : "Publicar na página de Carreiras", acao: () => alternarPublicacao(a) },
                      ]} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {acoes.length === 0 && <p className="js-empty">Nenhuma ação cadastrada.</p>}
        </div>
      </div>
    </>
  );
}

function FormAcao({ inicial, unidades, onCancelar, onSalva }: { inicial: AcaoInput & { id?: string }; unidades: Unidade[]; onCancelar: () => void; onSalva: (titulo: string) => void }) {
  const [f, setF] = useState(inicial);
  const [erro, setErro] = useState("");
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await getRepo().salvarAcao(f);
    if (r.ok) onSalva(r.valor.titulo);
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">{f.id ? "Editar ação" : "Nova ação"}</h2></div>
      <div className="js-card__body js-form">
        <Campo label="Título" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} required />
        <div className="js-grid2">
          <CampoSelect label="Dimensão relacionada" opcional value={f.dimensaoId ?? ""} onChange={(e) => set("dimensaoId", e.target.value || null)} opcoes={DIMENSOES.map((d) => ({ id: d.id, nome: d.nome }))} vazio="Geral" />
          <CampoSelect label="Unidade" opcional value={f.unidadeId ?? ""} onChange={(e) => set("unidadeId", e.target.value || null)} opcoes={unidades} vazio="Todas" />
          <Campo label="Responsável" value={f.responsavel} onChange={(e) => set("responsavel", e.target.value)} />
          <Campo label="Prazo" opcional type="date" value={f.prazo ?? ""} onChange={(e) => set("prazo", e.target.value || null)} />
          <CampoSelect label="Status" value={f.status} onChange={(e) => set("status", e.target.value as StatusAcao)} opcoes={(Object.keys(STATUS_ACAO) as StatusAcao[]).map((s) => ({ id: s, nome: STATUS_ACAO[s] }))} />
        </div>
        <label className="js-radios"><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><input type="checkbox" checked={f.publicada} onChange={(e) => set("publicada", e.target.checked)} />Publicar na página de Carreiras</span></label>
        <Erro>{erro}</Erro>
        <div className="js-actions">
          <button type="submit" className="js-btn">Salvar</button>
          <button type="button" className="js-btn js-btn--secondary" onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </form>
  );
}
