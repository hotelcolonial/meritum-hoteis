"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Campo, Carregando, Erro } from "./shared";
import { getRepo, type Colaborador, type ColaboradorInput, type Lider, type Setor, type Unidade } from "@/lib/jobs";
import { formatarCpf, mascaraCpf, soDigitos } from "@/lib/jobs/cpf";
import { montarPrevia, modeloCsv, type Previa } from "@/lib/jobs/csv";

type Listas = { unidades: Unidade[]; setores: Setor[]; lideres: Lider[] };
type Form = Omit<ColaboradorInput, "ativo"> & { id?: string; ativo: boolean };

const VAZIO: Form = { nome: "", cpf: "", unidadeId: "", setorId: "", cargo: "", liderId: null, ativo: true, dataAdmissao: null };

/** Colaboradores: o RH cadastra, edita, desativa e importa; a Diretoria só consulta. */
export default function AdminColaboradores({ podeEditar }: { podeEditar: boolean }) {
  const repo = getRepo();
  const [listas, setListas] = useState<Listas | null>(null);
  const [todos, setTodos] = useState<Colaborador[]>([]);
  const [busca, setBusca] = useState("");
  const [unidadeId, setUnidadeId] = useState("");
  const [setorId, setSetorId] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [aviso, setAviso] = useState("");

  // Cada alteração aumenta a versão e o efeito busca a lista de novo
  const [versao, setVersao] = useState(0);
  const carregar = useCallback(() => setVersao((v) => v + 1), []);
  useEffect(() => {
    let vivo = true;
    const r = getRepo();
    Promise.all([r.listarUnidades(), r.listarSetores(), r.listarLideres(), r.listarColaboradores()]).then(([unidades, setores, lideres, colaboradores]) => {
      if (!vivo) return;
      setListas({ unidades, setores, lideres });
      setTodos(colaboradores);
    });
    return () => { vivo = false; };
  }, [versao]);

  // Busca e filtros na tela (a lista inteira já veio do repositório)
  const lista = useMemo(() => {
    const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const b = norm(busca.trim());
    const bCpf = soDigitos(busca);
    return todos
      .filter((c) => !unidadeId || c.unidadeId === unidadeId)
      .filter((c) => !setorId || c.setorId === setorId)
      .filter((c) => !b || norm(c.nome).includes(b) || norm(c.cargo).includes(b) || (bCpf.length >= 3 && c.cpf.includes(bCpf)));
  }, [todos, busca, unidadeId, setorId]);

  if (!listas) return <Carregando />;
  const nomeDe = <T extends { id: string; nome: string }>(arr: T[], id: string | null) => arr.find((x) => x.id === id)?.nome ?? "";

  const alternarAtivo = async (c: Colaborador) => {
    const r = await repo.definirAtivo(c.id, !c.ativo);
    setAviso(r.ok ? `Cadastro de ${c.nome} ${c.ativo ? "desativado" : "reativado"}.` : r.erro);
    carregar();
  };

  return (
    <>
      <div className="js-headrow">
        <div>
          <h1 className="js-title">Colaboradores</h1>
          <p className="js-lead">{todos.filter((c) => c.ativo).length} ativos de {todos.length} cadastrados{podeEditar ? "" : " · somente leitura"}.</p>
        </div>
        {podeEditar && (
          <div className="js-actions">
            <button type="button" className="jb-btn jb-btn--gold jb-btn--sm mn-focus" onClick={() => { setAviso(""); setForm({ ...VAZIO }); }}>Adicionar colaborador</button>
          </div>
        )}
      </div>

      {form && podeEditar && (
        <FormColaborador
          inicial={form}
          listas={listas}
          onCancelar={() => setForm(null)}
          onSalvo={(nome, novo) => { setForm(null); setAviso(`Cadastro de ${nome} ${novo ? "criado" : "atualizado"}.`); carregar(); }}
        />
      )}

      {podeEditar && <Importar listas={listas} cpfs={todos.map((c) => c.cpf)} onImportado={(msg) => { setAviso(msg); carregar(); }} />}

      {aviso && <p className="js-ok" role="status">{aviso}</p>}

      <div className="js-filters">
        <Campo label="Buscar" type="search" placeholder="Nome, cargo ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Select label="Unidade" value={unidadeId} onChange={setUnidadeId} opcoes={listas.unidades} todas="Todas" />
        <Select label="Setor" value={setorId} onChange={setSetorId} opcoes={listas.setores} todas="Todos" />
      </div>

      <div className="js-tablewrap">
        <table className="js-table">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">CPF</th>
              <th scope="col">Unidade</th>
              <th scope="col">Setor</th>
              <th scope="col">Cargo</th>
              <th scope="col">Líder</th>
              <th scope="col">Situação</th>
              {podeEditar && <th scope="col"><span className="js-sr">Ações</span></th>}
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className={c.ativo ? "" : "is-off"}>
                <td className="js-table__name">{c.nome}</td>
                <td className="js-nowrap">{formatarCpf(c.cpf)}</td>
                <td>{nomeDe(listas.unidades, c.unidadeId)}</td>
                <td>{nomeDe(listas.setores, c.setorId)}</td>
                <td>{c.cargo}</td>
                <td>{nomeDe(listas.lideres, c.liderId)}</td>
                <td>
                  <span className={"js-tag" + (c.ativo ? (c.senhaDefinida ? " js-tag--ok" : " js-tag--warn") : "")}>
                    {!c.ativo ? "Inativo" : c.senhaDefinida ? "Ativo" : "Primeiro acesso pendente"}
                  </span>
                </td>
                {podeEditar && (
                  <td className="js-nowrap">
                    <button type="button" className="js-link mn-focus" onClick={() => { setAviso(""); setForm({ ...c }); window.scrollTo({ top: 0 }); }}>Editar</button>
                    <button type="button" className="js-link mn-focus" onClick={() => alternarAtivo(c)}>{c.ativo ? "Desativar" : "Reativar"}</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {lista.length === 0 && <p className="js-text js-pad">Nenhum colaborador encontrado.</p>}
      </div>
    </>
  );
}

function Select({ label, value, onChange, opcoes, todas, obrigatorio }: { label: string; value: string; onChange: (v: string) => void; opcoes: { id: string; nome: string }[]; todas?: string; obrigatorio?: boolean }) {
  return (
    <label className="js-field">
      <span className="js-field__label">{label}</span>
      <select className="js-input" value={value} onChange={(e) => onChange(e.target.value)} required={obrigatorio}>
        <option value="">{todas ?? "Selecione"}</option>
        {opcoes.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
      </select>
    </label>
  );
}

function FormColaborador({ inicial, listas, onCancelar, onSalvo }: { inicial: Form; listas: Listas; onCancelar: () => void; onSalvo: (nome: string, novo: boolean) => void }) {
  const [f, setF] = useState<Form>({ ...inicial, cpf: formatarCpf(inicial.cpf) });
  const [erro, setErro] = useState("");
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await getRepo().salvarColaborador({ ...f, cpf: soDigitos(f.cpf) });
    if (r.ok) onSalvo(r.valor.nome, !f.id);
    else setErro(r.erro);
  };

  return (
    <form className="js-card js-panel" onSubmit={salvar} noValidate>
      <h2 className="js-subtitle">{f.id ? "Editar colaborador" : "Novo colaborador"}</h2>
      <div className="js-formgrid">
        <Campo label="Nome completo" value={f.nome} onChange={(e) => set("nome", e.target.value)} required />
        <Campo label="CPF" inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={(e) => set("cpf", mascaraCpf(e.target.value))} required />
        <Select label="Unidade" value={f.unidadeId} onChange={(v) => set("unidadeId", v)} opcoes={listas.unidades} obrigatorio />
        <Select label="Setor" value={f.setorId} onChange={(v) => set("setorId", v)} opcoes={listas.setores} obrigatorio />
        <Campo label="Cargo" value={f.cargo} onChange={(e) => set("cargo", e.target.value)} required />
        <Select label="Líder" value={f.liderId ?? ""} onChange={(v) => set("liderId", v || null)} opcoes={listas.lideres} todas="Sem líder" />
        <Campo label="Data de admissão" type="date" value={f.dataAdmissao ?? ""} onChange={(e) => set("dataAdmissao", e.target.value || null)} dica="Conferida no primeiro acesso." />
      </div>
      <Erro>{erro}</Erro>
      <div className="js-actions">
        <button type="submit" className="jb-btn jb-btn--gold jb-btn--sm mn-focus">Salvar</button>
        <button type="button" className="jb-btn jb-btn--navy jb-btn--sm mn-focus" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

/** Importar planilha: lê o arquivo, mostra a prévia com os erros por linha e só grava depois da confirmação */
function Importar({ listas, cpfs, onImportado }: { listas: Listas; cpfs: string[]; onImportado: (msg: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [arquivo, setArquivo] = useState("");
  const [relatorio, setRelatorio] = useState<{ importados: number; erros: { numero: number; nome: string; erros: string[] }[] } | null>(null);

  const ler = async (file: File | undefined) => {
    if (!file) return;
    setRelatorio(null);
    setArquivo(file.name);
    setPrevia(montarPrevia(await file.text(), { ...listas, cpfsExistentes: cpfs }));
    if (input.current) input.current.value = "";
  };

  const validas = previa?.linhas.filter((l) => l.dados) ?? [];
  const comErro = previa?.linhas.filter((l) => !l.dados) ?? [];

  const confirmar = async () => {
    const r = await getRepo().importarColaboradores(validas.map((l) => l.dados!));
    // Erros que só o repositório pegou (por exemplo, CPF cadastrado por outra pessoa no meio do caminho)
    const tardios = r.erros.map((e) => ({ numero: validas[e.linha - 1].numero, nome: validas[e.linha - 1].nome, erros: [e.erro] }));
    const erros = [...comErro.map((l) => ({ numero: l.numero, nome: l.nome, erros: l.erros })), ...tardios].sort((a, b) => a.numero - b.numero);
    setRelatorio({ importados: r.importados, erros });
    setPrevia(null);
    onImportado(`${r.importados} ${r.importados === 1 ? "colaborador importado" : "colaboradores importados"}${erros.length ? `, ${erros.length} ${erros.length === 1 ? "linha com erro" : "linhas com erro"}` : ""}.`);
  };

  const baixarModelo = () => {
    const url = URL.createObjectURL(new Blob([modeloCsv()], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-colaboradores.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="js-card js-panel js-import">
      <div className="js-headrow">
        <div>
          <h2 className="js-subtitle">Importar planilha</h2>
          <p className="js-text">CSV com as colunas nome, cpf, unidade, setor, cargo, lider e, opcional, admissao (dd/mm/aaaa). Você vê a prévia antes de confirmar.</p>
        </div>
        <div className="js-actions">
          <button type="button" className="jb-btn jb-btn--navy jb-btn--sm mn-focus" onClick={baixarModelo}>Baixar modelo CSV</button>
          <label className="jb-btn jb-btn--navy jb-btn--sm js-file mn-focus">
            Escolher arquivo
            <input ref={input} type="file" accept=".csv,text/csv" className="js-sr" onChange={(e) => ler(e.target.files?.[0])} />
          </label>
        </div>
      </div>

      {previa && (
        <div className="js-preview">
          {previa.erroGeral ? (
            <Erro>{previa.erroGeral}</Erro>
          ) : (
            <>
              <p className="js-text"><strong>{arquivo}</strong>: {validas.length} {validas.length === 1 ? "linha pronta" : "linhas prontas"} para importar, {comErro.length} com erro (não serão importadas).</p>
              <div className="js-tablewrap">
                <table className="js-table">
                  <thead><tr><th scope="col">Linha</th><th scope="col">Nome</th><th scope="col">CPF</th><th scope="col">Situação</th></tr></thead>
                  <tbody>
                    {previa.linhas.map((l) => (
                      <tr key={l.numero}>
                        <td>{l.numero}</td>
                        <td>{l.nome}</td>
                        <td className="js-nowrap">{l.cpf.length === 11 ? formatarCpf(l.cpf) : l.cpf}</td>
                        <td>{l.dados ? <span className="js-tag js-tag--ok">Pronta</span> : <span className="js-tag js-tag--err">{l.erros.join("; ")}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="js-actions">
            {!previa.erroGeral && validas.length > 0 && (
              <button type="button" className="jb-btn jb-btn--gold jb-btn--sm mn-focus" onClick={confirmar}>
                Importar {validas.length} {validas.length === 1 ? "colaborador" : "colaboradores"}
              </button>
            )}
            <button type="button" className="jb-btn jb-btn--navy jb-btn--sm mn-focus" onClick={() => setPrevia(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {relatorio && relatorio.erros.length > 0 && (
        <div className="js-report">
          <p className="js-text"><strong>Linhas com erro</strong> (corrija na planilha e importe só essas de novo):</p>
          <ul>
            {relatorio.erros.map((e) => <li key={e.numero}>Linha {e.numero}{e.nome ? ` (${e.nome})` : ""}: {e.erros.join("; ")}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

