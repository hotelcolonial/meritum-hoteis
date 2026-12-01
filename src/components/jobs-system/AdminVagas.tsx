"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Campo, CampoSelect, CampoTexto, Carregando, Erro, MenuLinha, dataBr } from "./shared";
import {
  CONTRATOS, EMAIL_CANDIDATURA, STATUS_VAGA, getRepo,
  type Contrato, type Setor, type StatusVaga, type Unidade, type Vaga, type VagaInput,
} from "@/lib/jobs";
import { localePath } from "@/i18n/config";
import { useLocale } from "@/i18n/LocaleProvider";
import { rotaVaga } from "@/lib/site";

const TAG_VAGA: Record<StatusVaga, string> = { rascunho: "js-tag", publicada: "js-tag js-tag--ok", encerrada: "js-tag js-tag--info" };
type Form = VagaInput & { id?: string };
const VAZIA: Form = { titulo: "", unidadeId: "", setorId: "", contrato: "CLT", jornada: "", descricao: "", requisitos: [], beneficios: [], email: EMAIL_CANDIDATURA };

/** Vagas: o RH cria, edita, publica, despublica e encerra (não apaga); a Diretoria só vê */
export default function AdminVagas({ podeEditar }: { podeEditar: boolean }) {
  const locale = useLocale();
  const [vagas, setVagas] = useState<Vaga[] | null>(null);
  const [unidades, setUnidades] = useState<Unidade[]>([]);
  const [setores, setSetores] = useState<Setor[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const [versao, setVersao] = useState(0);
  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    const repo = getRepo();
    Promise.all([repo.listarVagas(), repo.listarUnidades(), repo.listarSetores()]).then(([v, u, s]) => {
      if (vivo) { setVagas(v); setUnidades(u); setSetores(s); }
    });
    return () => { vivo = false; };
  }, [versao]);

  if (!vagas) return <Carregando />;
  const nome = <T extends { id: string; nome: string }>(l: T[], id: string) => l.find((x) => x.id === id)?.nome ?? "";

  const mudar = async (acao: "publicar" | "despublicar" | "encerrar", v: Vaga) => {
    setAviso("");
    setErro("");
    const repo = getRepo();
    const r = acao === "publicar" ? await repo.publicarVaga(v.id) : acao === "despublicar" ? await repo.despublicarVaga(v.id) : await repo.encerrarVaga(v.id);
    const texto = { publicar: "publicada na página de Carreiras", despublicar: "voltou para rascunho", encerrar: "encerrada" }[acao];
    if (r.ok) { setAviso(`Vaga "${v.titulo}" ${texto}.`); recarregar(); }
    else setErro(r.erro);
  };

  // Página pública da vaga: <a> comum (as páginas do sistema não carregam scripts de terceiros; a da vaga pode)
  const verPagina = (v: Vaga) => window.location.assign(localePath(locale, rotaVaga(v.slug)));

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Vagas</h1>
          <p className="js-sub">{vagas.filter((v) => v.status === "publicada").length} publicadas na página de Carreiras{podeEditar ? "" : " · somente leitura"}</p>
        </div>
        {podeEditar && <div className="js-actions"><button type="button" className="js-btn" onClick={() => { setAviso(""); setErro(""); setForm({ ...VAZIA }); }}>Nova vaga</button></div>}
      </div>
      <div className="js-stack">
        {form && podeEditar && (
          <FormVaga inicial={form} unidades={unidades} setores={setores} onCancelar={() => setForm(null)} onSalva={(t, nova) => { setForm(null); setAviso(nova ? `Vaga "${t}" criada como rascunho. Publique quando quiser que ela apareça na página de Carreiras.` : `Vaga "${t}" atualizada.`); recarregar(); }} />
        )}
        {aviso && <p className="js-success" role="status">{aviso}</p>}
        <Erro>{erro}</Erro>
        <div className="js-card js-table-wrap">
          <table className="js-table">
            <thead>
              <tr>
                <th scope="col">Vaga</th><th scope="col">Unidade</th><th scope="col">Setor</th><th scope="col">Contrato</th>
                <th scope="col">Situação</th><th scope="col">Publicada em</th><th scope="col"><span className="js-sr">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {vagas.map((v) => {
                const itens = [
                  ...(podeEditar && v.status !== "encerrada" ? [{ texto: "Editar", acao: () => { setAviso(""); setErro(""); setForm({ ...v }); window.scrollTo({ top: 0 }); } }] : []),
                  ...(podeEditar && v.status === "rascunho" ? [{ texto: "Publicar", acao: () => mudar("publicar", v) }] : []),
                  ...(podeEditar && v.status === "publicada" ? [{ texto: "Despublicar", acao: () => mudar("despublicar", v) }] : []),
                  ...(podeEditar && v.status !== "encerrada" ? [{ texto: "Encerrar", acao: () => mudar("encerrar", v) }] : []),
                  ...(v.status !== "rascunho" ? [{ texto: "Ver página da vaga", acao: () => verPagina(v) }] : []),
                ];
                return (
                  <tr key={v.id} className={v.status === "encerrada" ? "is-off" : ""}>
                    <td className="js-table__strong">{v.titulo}</td>
                    <td>{nome(unidades, v.unidadeId)}</td>
                    <td>{nome(setores, v.setorId)}</td>
                    <td>{v.contrato}</td>
                    <td><span className={TAG_VAGA[v.status]}>{STATUS_VAGA[v.status]}</span></td>
                    <td className="js-nowrap">{v.publicadaEm ? dataBr(v.publicadaEm) : <span className="js-muted">Não publicada</span>}</td>
                    <td className="is-num">{itens.length > 0 && <MenuLinha rotulo={`Ações para ${v.titulo}`} itens={itens} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {vagas.length === 0 && <p className="js-empty">Nenhuma vaga cadastrada.</p>}
        </div>
        <p className="js-hint">Vagas não são apagadas: encerre a vaga para tirá-la da página de Carreiras. A página dela passa a avisar que foi encerrada.</p>
      </div>
    </>
  );
}

/** Uma linha por item (requisitos e benefícios) */
const paraLista = (texto: string) => texto.split("\n").map((l) => l.trim()).filter(Boolean);

function FormVaga({ inicial, unidades, setores, onCancelar, onSalva }: { inicial: Form; unidades: Unidade[]; setores: Setor[]; onCancelar: () => void; onSalva: (titulo: string, nova: boolean) => void }) {
  const [f, setF] = useState(inicial);
  const [requisitos, setRequisitos] = useState(inicial.requisitos.join("\n"));
  const [beneficios, setBeneficios] = useState(inicial.beneficios.join("\n"));
  const [erro, setErro] = useState("");
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await getRepo().salvarVaga({ ...f, requisitos: paraLista(requisitos), beneficios: paraLista(beneficios) });
    if (r.ok) onSalva(r.valor.titulo, !f.id);
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">{f.id ? "Editar vaga" : "Nova vaga"}</h2></div>
      <div className="js-card__body js-form">
        <Campo label="Título" placeholder="Ex.: Recepcionista" value={f.titulo} onChange={(e) => set("titulo", e.target.value)} required />
        <div className="js-grid2">
          <CampoSelect label="Unidade" value={f.unidadeId} onChange={(e) => set("unidadeId", e.target.value)} opcoes={unidades} vazio="Selecione" required />
          <CampoSelect label="Setor" value={f.setorId} onChange={(e) => set("setorId", e.target.value)} opcoes={setores} vazio="Selecione" required />
          <CampoSelect label="Tipo de contrato" value={f.contrato} onChange={(e) => set("contrato", e.target.value as Contrato)} opcoes={CONTRATOS.map((c) => ({ id: c, nome: c }))} />
          <Campo label="Jornada ou escala" placeholder="Ex.: Escala 6x1, das 14h às 22h" value={f.jornada} onChange={(e) => set("jornada", e.target.value)} />
        </div>
        <CampoTexto label="Descrição" rows={4} value={f.descricao} onChange={(e) => set("descricao", e.target.value)} required />
        <div className="js-grid2">
          <CampoTexto label="Requisitos" rows={4} value={requisitos} onChange={(e) => setRequisitos(e.target.value)} dica="Um por linha." />
          <CampoTexto label="Benefícios" rows={4} value={beneficios} onChange={(e) => setBeneficios(e.target.value)} dica="Um por linha." />
        </div>
        <Campo label="E-mail de candidatura" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} dica="O botão Candidatar-se abre um e-mail para este endereço, com o nome da vaga no assunto." />
        <Erro>{erro}</Erro>
        <div className="js-actions">
          <button type="submit" className="js-btn">Salvar</button>
          <button type="button" className="js-btn js-btn--secondary" onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </form>
  );
}
