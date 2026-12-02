"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Campo, CampoSelect, Carregando, Erro, MenuLinha, baixarArquivo } from "./shared";
import { getRepo, type Colaborador, type ColaboradorInput, type Lider, type LiderInput, type Setor, type Unidade } from "@/lib/jobs";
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
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [lideresAberto, setLideresAberto] = useState(false);
  /** Redefinir senha (só no Supabase): pede confirmação e mostra a senha temporária uma vez */
  const [redefinir, setRedefinir] = useState<Colaborador | null>(null);
  const [temporaria, setTemporaria] = useState<{ nome: string; senha: string } | null>(null);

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

  const confirmarRedefinir = async () => {
    if (!redefinir || !repo.redefinirSenhaColaborador) return;
    const c = redefinir;
    setRedefinir(null);
    const r = await repo.redefinirSenhaColaborador(c.id);
    if (r.ok) setTemporaria({ nome: c.nome, senha: r.valor.senhaTemporaria });
    else setAviso(r.erro);
    carregar();
  };

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Colaboradores</h1>
          <p className="js-sub">{todos.filter((c) => c.ativo).length} ativos de {todos.length} cadastrados{podeEditar ? "" : " · somente leitura"}</p>
        </div>
        {podeEditar && (
          <div className="js-actions">
            <button type="button" className="js-btn js-btn--secondary" onClick={() => setLideresAberto((a) => !a)} aria-expanded={lideresAberto}>Líderes</button>
            <button type="button" className="js-btn js-btn--secondary" onClick={() => { setAviso(""); setForm(null); setImportando(true); }}>Importar CSV</button>
            <button type="button" className="js-btn" onClick={() => { setAviso(""); setImportando(false); setForm({ ...VAZIO }); }}>Adicionar colaborador</button>
          </div>
        )}
      </div>

      <div className="js-stack">
        {form && podeEditar && (
          <FormColaborador
            inicial={form}
            listas={listas}
            onCancelar={() => setForm(null)}
            onSalvo={(nome, novo) => { setForm(null); setAviso(`Cadastro de ${nome} ${novo ? "criado" : "atualizado"}.`); carregar(); }}
          />
        )}
        {importando && podeEditar && (
          <Importar listas={listas} cpfs={todos.map((c) => c.cpf)} onFechar={() => setImportando(false)} onImportado={(msg) => { setAviso(msg); carregar(); }} />
        )}
        {lideresAberto && podeEditar && (
          <Lideres listas={listas} onFechar={() => setLideresAberto(false)} onSalvo={(msg) => { setAviso(msg); carregar(); }} />
        )}
        {aviso && <p className="js-success" role="status">{aviso}</p>}
        {redefinir && (
          <div className="js-card js-card__body js-stack" role="alertdialog" aria-label="Redefinir senha">
            <p className="js-text">Gerar uma senha temporária para <strong>{redefinir.nome}</strong>? A senha atual deixa de valer e a pessoa troca a senha no próximo acesso.</p>
            <div className="js-actions">
              <button type="button" className="js-btn" onClick={confirmarRedefinir}>Gerar senha temporária</button>
              <button type="button" className="js-btn js-btn--secondary" onClick={() => setRedefinir(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {temporaria && (
          <div className="js-info js-info--strong" role="status">
            <div>
              Senha temporária de <strong>{temporaria.nome}</strong>: <code>{temporaria.senha}</code><br />
              Entregue pessoalmente. Ela só aparece agora e vale até a pessoa criar a nova senha no próximo acesso.{" "}
              <button type="button" className="js-link" onClick={() => setTemporaria(null)}>Fechar</button>
            </div>
          </div>
        )}

        <div className="js-card">
          <div className="js-filters">
            <Campo label="Buscar" type="search" placeholder="Nome, cargo ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <CampoSelect label="Unidade" value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)} opcoes={listas.unidades} vazio="Todas" />
            <CampoSelect label="Setor" value={setorId} onChange={(e) => setSetorId(e.target.value)} opcoes={listas.setores} vazio="Todos" />
          </div>
          <div className="js-table-wrap">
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
                    <td className="js-table__strong">{c.nome}</td>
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
                      <td className="is-num">
                        <MenuLinha
                          rotulo={`Ações para ${c.nome}`}
                          itens={[
                            { texto: "Editar", acao: () => { setAviso(""); setImportando(false); setForm({ ...c }); window.scrollTo({ top: 0 }); } },
                            { texto: c.ativo ? "Desativar" : "Reativar", acao: () => alternarAtivo(c) },
                            ...(repo.redefinirSenhaColaborador && c.ativo ? [{ texto: "Redefinir senha", acao: () => { setAviso(""); setTemporaria(null); setRedefinir(c); } }] : []),
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {lista.length === 0 && <p className="js-empty">Nenhum colaborador encontrado.</p>}
          </div>
        </div>
      </div>
    </>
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
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">{f.id ? "Editar colaborador" : "Novo colaborador"}</h2></div>
      <div className="js-card__body js-form">
        <div className="js-grid2">
          <Campo label="Nome completo" value={f.nome} onChange={(e) => set("nome", e.target.value)} required />
          <Campo label="CPF" inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={(e) => set("cpf", mascaraCpf(e.target.value))} required />
          <CampoSelect label="Unidade" value={f.unidadeId} onChange={(e) => set("unidadeId", e.target.value)} opcoes={listas.unidades} vazio="Selecione" required />
          <CampoSelect label="Setor" value={f.setorId} onChange={(e) => set("setorId", e.target.value)} opcoes={listas.setores} vazio="Selecione" required />
          <Campo label="Cargo" value={f.cargo} onChange={(e) => set("cargo", e.target.value)} required />
          <CampoSelect label="Líder" opcional value={f.liderId ?? ""} onChange={(e) => set("liderId", e.target.value || null)} opcoes={listas.lideres} vazio="Sem líder" />
          <Campo label="Data de admissão" type="date" value={f.dataAdmissao ?? ""} onChange={(e) => set("dataAdmissao", e.target.value || null)} dica="Conferida no primeiro acesso." />
        </div>
        <Erro>{erro}</Erro>
        <div className="js-actions">
          <button type="submit" className="js-btn">Salvar</button>
          <button type="button" className="js-btn js-btn--secondary" onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </form>
  );
}

/** Importar planilha: lê o arquivo, mostra a prévia com os erros por linha e só grava depois da confirmação */
function Importar({ listas, cpfs, onFechar, onImportado }: { listas: Listas; cpfs: string[]; onFechar: () => void; onImportado: (msg: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [arquivo, setArquivo] = useState("");
  const [relatorio, setRelatorio] = useState<{ numero: number; nome: string; erros: string[] }[] | null>(null);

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
    setRelatorio(erros);
    setPrevia(null);
    onImportado(`${r.importados} ${r.importados === 1 ? "colaborador importado" : "colaboradores importados"}${erros.length ? `, ${erros.length} ${erros.length === 1 ? "linha com erro" : "linhas com erro"}` : ""}.`);
  };

  return (
    <div className="js-card js-import">
      <div className="js-card__head">
        <h2 className="js-h2">Importar planilha</h2>
        <button type="button" className="js-btn js-btn--ghost js-btn--sm" onClick={onFechar}>Fechar</button>
      </div>
      <div className="js-card__body js-stack">
        <p className="js-text">CSV com as colunas nome, cpf, unidade, setor, cargo, lider e, opcional, admissao (dd/mm/aaaa). Você vê a prévia antes de confirmar.</p>
        <div className="js-actions">
          <label className="js-btn js-btn--secondary">
            Escolher arquivo
            <input ref={input} type="file" accept=".csv,text/csv" className="js-sr" onChange={(e) => ler(e.target.files?.[0])} />
          </label>
          <button type="button" className="js-btn js-btn--ghost" onClick={() => baixarArquivo("modelo-colaboradores.csv", modeloCsv(), "text/csv;charset=utf-8")}>Baixar modelo CSV</button>
        </div>

        {previa && (
          previa.erroGeral ? <Erro>{previa.erroGeral}</Erro> : (
            <>
              <p className="js-text"><strong>{arquivo}</strong>: {validas.length} {validas.length === 1 ? "linha pronta" : "linhas prontas"} para importar, {comErro.length} com erro (não serão importadas).</p>
              <div className="js-card js-table-wrap">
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
              <div className="js-actions">
                {validas.length > 0 && (
                  <button type="button" className="js-btn" onClick={confirmar}>Importar {validas.length} {validas.length === 1 ? "colaborador" : "colaboradores"}</button>
                )}
                <button type="button" className="js-btn js-btn--secondary" onClick={() => setPrevia(null)}>Cancelar</button>
              </div>
            </>
          )
        )}

        {relatorio && relatorio.length > 0 && (
          <div className="js-info js-info--strong">
            <div>
              <strong>Linhas com erro</strong> (corrija na planilha e importe só essas de novo):
              <ul className="js-list">
                {relatorio.map((e) => <li key={e.numero}>Linha {e.numero}{e.nome ? ` (${e.nome})` : ""}: {e.erros.join("; ")}</li>)}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

type FormLider = LiderInput & { id?: string };
const LIDER_VAZIO: FormLider = { nome: "", unidadeId: "", setorId: "", cargo: "" };

/** Líderes (só RH): cadastro usado no campo Líder dos colaboradores e nos recortes por líder das avaliações */
function Lideres({ listas, onFechar, onSalvo }: { listas: Listas; onFechar: () => void; onSalvo: (msg: string) => void }) {
  const [f, setF] = useState<FormLider>(LIDER_VAZIO);
  const [erro, setErro] = useState("");
  const set = <K extends keyof FormLider>(k: K, v: FormLider[K]) => setF((x) => ({ ...x, [k]: v }));
  const nomeDe = <T extends { id: string; nome: string }>(arr: T[], id: string) => arr.find((x) => x.id === id)?.nome ?? "";

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    const r = await getRepo().salvarLider(f);
    if (!r.ok) { setErro(r.erro); return; }
    onSalvo(`Líder ${r.valor.nome} ${f.id ? "atualizado" : "cadastrado"}.`);
    setF(LIDER_VAZIO);
  };

  return (
    <div className="js-card">
      <div className="js-card__head">
        <h2 className="js-h2">Líderes</h2>
        <button type="button" className="js-btn js-btn--ghost js-btn--sm" onClick={onFechar}>Fechar</button>
      </div>
      <div className="js-card__body js-stack">
        {listas.lideres.length > 0 ? (
          <div className="js-table-wrap">
            <table className="js-table">
              <thead><tr><th scope="col">Nome</th><th scope="col">Unidade</th><th scope="col">Setor</th><th scope="col">Cargo</th><th scope="col"><span className="js-sr">Ações</span></th></tr></thead>
              <tbody>
                {listas.lideres.map((l) => (
                  <tr key={l.id}>
                    <td className="js-table__strong">{l.nome}</td>
                    <td>{nomeDe(listas.unidades, l.unidadeId)}</td>
                    <td>{nomeDe(listas.setores, l.setorId)}</td>
                    <td>{l.cargo}</td>
                    <td className="is-num"><button type="button" className="js-link" onClick={() => { setErro(""); setF({ ...l }); }}>Editar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="js-empty">Nenhum líder cadastrado.</p>}
        <form className="js-form" onSubmit={salvar} noValidate>
          <h3 className="js-h2">{f.id ? "Editar líder" : "Novo líder"}</h3>
          <div className="js-grid2">
            <Campo label="Nome completo" value={f.nome} onChange={(e) => set("nome", e.target.value)} required />
            <Campo label="Cargo" value={f.cargo} onChange={(e) => set("cargo", e.target.value)} />
            <CampoSelect label="Unidade" value={f.unidadeId} onChange={(e) => set("unidadeId", e.target.value)} opcoes={listas.unidades} vazio="Selecione" required />
            <CampoSelect label="Setor" value={f.setorId} onChange={(e) => set("setorId", e.target.value)} opcoes={listas.setores} vazio="Selecione" required />
          </div>
          <Erro>{erro}</Erro>
          <div className="js-actions">
            <button type="submit" className="js-btn">{f.id ? "Salvar" : "Cadastrar líder"}</button>
            {f.id && <button type="button" className="js-btn js-btn--secondary" onClick={() => setF(LIDER_VAZIO)}>Cancelar edição</button>}
          </div>
        </form>
      </div>
    </div>
  );
}
