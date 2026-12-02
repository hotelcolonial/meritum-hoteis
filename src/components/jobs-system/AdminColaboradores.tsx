"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { Campo, CampoSelect, Carregando, Erro, MenuLinha, baixarArquivo, dataBr } from "./shared";
import { getRepo, type Colaborador, type ColaboradorInput, type Lider, type LiderInput, type Setor, type Unidade } from "@/lib/jobs";
import { formatarCpf, mascaraCpf, soDigitos } from "@/lib/jobs/cpf";
import { codigosCsv, codigosPdf, formatarCodigo, type CodigoAtivacao } from "@/lib/jobs/ativacao";
import type { ConfigCargos } from "@/lib/jobs/configuracoes";
import { hoje } from "@/lib/jobs/denuncia-regras";
import { lerPlanilha, modeloCsv, montarRevisao, paraColaborador, type LinhaRevisao } from "@/lib/jobs/importacao";
import { ROUTES } from "@/lib/site";

type Listas = { unidades: Unidade[]; setores: Setor[]; lideres: Lider[] };
type Form = Omit<ColaboradorInput, "ativo" | "cpf"> & { id?: string; ativo: boolean; cpf: string };

const VAZIO: Form = { nome: "", cpf: "", unidadeId: "", setorId: "", cargo: "", liderId: null, ativo: true, dataAdmissao: null };
const SEM_LIDER = "sem";

/** Situação na lista: ativo, aguardando ativação (com a validade do código), código vencido, sem código ou inativo */
function situacao(c: Colaborador): { texto: string; classe: string } {
  if (!c.ativo) return { texto: "Inativo", classe: "" };
  if (c.senhaDefinida) return { texto: "Ativo", classe: " js-tag--ok" };
  if (!c.codigoExpiraEm) return { texto: "Sem código de ativação", classe: " js-tag--warn" };
  if (c.codigoExpiraEm < hoje()) return { texto: "Código vencido", classe: " js-tag--err" };
  return { texto: `Aguardando ativação (código até ${dataBr(c.codigoExpiraEm).slice(0, 5)})`, classe: " js-tag--warn" };
}

/** Colaboradores: o RH cadastra, edita, desativa, importa e gera códigos de ativação; a Diretoria só consulta. */
export default function AdminColaboradores({ podeEditar }: { podeEditar: boolean }) {
  const repo = getRepo();
  const [listas, setListas] = useState<Listas | null>(null);
  const [todos, setTodos] = useState<Colaborador[]>([]);
  const [busca, setBusca] = useState("");
  const [unidadeId, setUnidadeId] = useState("");
  const [setorId, setSetorId] = useState("");
  const [liderId, setLiderId] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [lideresAberto, setLideresAberto] = useState(false);
  /** Redefinir senha (só no Supabase): pede confirmação e mostra a senha temporária uma vez */
  const [redefinir, setRedefinir] = useState<Colaborador | null>(null);
  const [temporaria, setTemporaria] = useState<{ nome: string; senha: string } | null>(null);
  /** Novo código de ativação: pede confirmação (invalida o anterior) e mostra o código uma vez */
  const [novoCodigo, setNovoCodigo] = useState<Colaborador | null>(null);
  const [codigos, setCodigos] = useState<{ itens: CodigoAtivacao[]; unidade: string } | null>(null);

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
      .filter((c) => !liderId || (liderId === SEM_LIDER ? !c.liderId : c.liderId === liderId))
      .filter((c) => !b || norm(c.nome).includes(b) || norm(c.cargo).includes(b) || (bCpf.length >= 3 && !!c.cpf?.includes(bCpf)));
  }, [todos, busca, unidadeId, setorId, liderId]);

  if (!listas) return <Carregando />;
  const nomeDe = <T extends { id: string; nome: string }>(arr: T[], id: string | null) => arr.find((x) => x.id === id)?.nome ?? "";
  const semLider = todos.filter((c) => c.ativo && !c.liderId).length;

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

  const confirmarNovoCodigo = async () => {
    if (!novoCodigo) return;
    const c = novoCodigo;
    setNovoCodigo(null);
    const r = await repo.gerarCodigoAtivacao(c.id);
    if (r.ok) setCodigos({ itens: [r.valor], unidade: nomeDe(listas.unidades, c.unidadeId) });
    else setAviso(r.erro);
    carregar();
  };

  const fecharPaineis = () => { setAviso(""); setForm(null); setImportando(false); setRedefinir(null); setTemporaria(null); setNovoCodigo(null); };

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Colaboradores</h1>
          <p className="js-sub">
            {todos.filter((c) => c.ativo).length} ativos de {todos.length} cadastrados{podeEditar ? "" : " · somente leitura"}
            {semLider > 0 && <> · <button type="button" className="js-link" onClick={() => setLiderId(SEM_LIDER)}>{semLider} sem líder</button></>}
          </p>
        </div>
        {podeEditar && (
          <div className="js-actions">
            <button type="button" className="js-btn js-btn--secondary" onClick={() => setLideresAberto((a) => !a)} aria-expanded={lideresAberto}>Líderes</button>
            <button type="button" className="js-btn js-btn--secondary" onClick={() => { fecharPaineis(); setImportando(true); }}>Importar planilha</button>
            <button type="button" className="js-btn" onClick={() => { fecharPaineis(); setForm({ ...VAZIO }); }}>Adicionar colaborador</button>
          </div>
        )}
      </div>

      <div className="js-stack">
        {codigos && <ListaCodigos itens={codigos.itens} unidade={codigos.unidade} onFechar={() => setCodigos(null)} />}
        {form && podeEditar && (
          <FormColaborador
            inicial={form}
            listas={listas}
            onCancelar={() => setForm(null)}
            onSalvo={(nome, novo) => { setForm(null); setAviso(`Cadastro de ${nome} ${novo ? "criado. Para o primeiro acesso, gere o código de ativação no menu da linha" : "atualizado"}.`); carregar(); }}
          />
        )}
        {importando && podeEditar && (
          <Importar
            listas={listas}
            existentes={todos}
            onFechar={() => setImportando(false)}
            onImportado={(msg, itens, unidade) => { setImportando(false); setAviso(msg); if (itens.length) setCodigos({ itens, unidade }); carregar(); }}
          />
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
        {novoCodigo && (
          <div className="js-card js-card__body js-stack" role="alertdialog" aria-label="Gerar código de ativação">
            <p className="js-text">
              Gerar um código de ativação para <strong>{novoCodigo.nome}</strong>?
              {novoCodigo.codigoExpiraEm ? " O código anterior deixa de valer." : ""} O código vale por 30 dias e só aparece uma vez.
            </p>
            <div className="js-actions">
              <button type="button" className="js-btn" onClick={confirmarNovoCodigo}>Gerar código</button>
              <button type="button" className="js-btn js-btn--secondary" onClick={() => setNovoCodigo(null)}>Cancelar</button>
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
          <div className="js-filters js-filters--4">
            <Campo label="Buscar" type="search" placeholder="Nome, cargo ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <CampoSelect label="Unidade" value={unidadeId} onChange={(e) => setUnidadeId(e.target.value)} opcoes={listas.unidades} vazio="Todas" />
            <CampoSelect label="Setor" value={setorId} onChange={(e) => setSetorId(e.target.value)} opcoes={listas.setores} vazio="Todos" />
            <CampoSelect label="Líder" value={liderId} onChange={(e) => setLiderId(e.target.value)} opcoes={[{ id: SEM_LIDER, nome: "Sem líder" }, ...listas.lideres]} vazio="Todos" />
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
                {lista.map((c) => {
                  const s = situacao(c);
                  return (
                    <tr key={c.id} className={c.ativo ? "" : "is-off"}>
                      <td className="js-table__strong">{c.nome}</td>
                      <td className="js-nowrap">{c.cpf ? formatarCpf(c.cpf) : <span className="js-muted">Não informado</span>}</td>
                      <td>{nomeDe(listas.unidades, c.unidadeId)}</td>
                      <td>{nomeDe(listas.setores, c.setorId)}</td>
                      <td>{c.cargo}</td>
                      <td>{c.liderId ? nomeDe(listas.lideres, c.liderId) : <span className="js-muted">Sem líder</span>}</td>
                      <td><span className={"js-tag" + s.classe}>{s.texto}</span></td>
                      {podeEditar && (
                        <td className="is-num">
                          <MenuLinha
                            rotulo={`Ações para ${c.nome}`}
                            itens={[
                              { texto: "Editar", acao: () => { fecharPaineis(); setForm({ ...c, cpf: c.cpf ?? "" }); window.scrollTo({ top: 0 }); } },
                              ...(c.ativo && !c.senhaDefinida ? [{ texto: c.codigoExpiraEm ? "Gerar novo código de ativação" : "Gerar código de ativação", acao: () => { fecharPaineis(); setNovoCodigo(c); window.scrollTo({ top: 0 }); } }] : []),
                              { texto: c.ativo ? "Desativar" : "Reativar", acao: () => alternarAtivo(c) },
                              ...(repo.redefinirSenhaColaborador && c.ativo && c.senhaDefinida ? [{ texto: "Redefinir senha", acao: () => { fecharPaineis(); setRedefinir(c); window.scrollTo({ top: 0 }); } }] : []),
                            ]}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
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
  const [f, setF] = useState<Form>({ ...inicial, cpf: inicial.cpf ? formatarCpf(inicial.cpf) : "" });
  const [erro, setErro] = useState("");
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await getRepo().salvarColaborador({ ...f, cpf: soDigitos(f.cpf) || null });
    if (r.ok) onSalvo(r.valor.nome, !f.id);
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">{f.id ? "Editar colaborador" : "Novo colaborador"}</h2></div>
      <div className="js-card__body js-form">
        <div className="js-grid2">
          <Campo label="Nome completo" value={f.nome} onChange={(e) => set("nome", e.target.value)} required />
          <Campo label="CPF" opcional inputMode="numeric" placeholder="000.000.000-00" value={f.cpf} onChange={(e) => set("cpf", mascaraCpf(e.target.value))} dica="Se ficar em branco, a pessoa informa no primeiro acesso." />
          <CampoSelect label="Unidade" value={f.unidadeId} onChange={(e) => set("unidadeId", e.target.value)} opcoes={listas.unidades} vazio="Selecione" required />
          <CampoSelect label="Setor" value={f.setorId} onChange={(e) => set("setorId", e.target.value)} opcoes={listas.setores} vazio="Selecione" required />
          <Campo label="Cargo" value={f.cargo} onChange={(e) => set("cargo", e.target.value)} required />
          <CampoSelect label="Líder" opcional value={f.liderId ?? ""} onChange={(e) => set("liderId", e.target.value || null)} opcoes={listas.lideres} vazio="Sem líder" />
          <Campo label="Data de admissão" opcional type="date" value={f.dataAdmissao ?? ""} onChange={(e) => set("dataAdmissao", e.target.value || null)} />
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

/**
 * Importar planilha (CSV ou XLSX com nome, data de admissão e cargo): o RH escolhe a unidade do arquivo, revisa
 * todas as linhas (setor sugerido pelo cargo, editável; cargos sem correspondência destacados) e só então importa.
 */
function Importar({ listas, existentes, onFechar, onImportado }: {
  listas: Listas; existentes: Colaborador[]; onFechar: () => void;
  onImportado: (msg: string, codigos: CodigoAtivacao[], unidade: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [unidadeId, setUnidadeId] = useState("");
  const [cargos, setCargos] = useState<ConfigCargos | null>(null);
  const [arquivo, setArquivo] = useState("");
  const [linhas, setLinhas] = useState<LinhaRevisao[] | null>(null);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [soDestaques, setSoDestaques] = useState(false);
  const [tardios, setTardios] = useState<{ numero: number; nome: string; erro: string }[]>([]);

  useEffect(() => {
    let vivo = true;
    getRepo().configuracoes().then((p) => { if (vivo && p) setCargos(p.cargos); });
    return () => { vivo = false; };
  }, []);

  const ler = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file || !cargos) return;
    setErro("");
    setLinhas(null);
    setTardios([]);
    setArquivo(file.name);
    setLendo(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("grande");
      const planilha = await lerPlanilha(file);
      const r = montarRevisao(planilha, { unidadeId, setores: listas.setores, lideres: listas.lideres, cargos, existentes });
      if (r.erroGeral !== null) setErro(r.erroGeral);
      else setLinhas(r.linhas);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setErro(m === "xls" ? "Arquivo .xls (Excel antigo): abra no Excel e salve como .xlsx ou CSV."
        : m === "grande" ? "Arquivo grande demais (máximo de 10 MB)."
        : "Não consegui ler o arquivo. Use uma planilha .xlsx ou .csv.");
    } finally {
      setLendo(false);
    }
  };

  const mudarSetor = (numero: number, setorId: string) =>
    setLinhas((ls) => ls && ls.map((l) => (l.numero === numero ? { ...l, setorId, semCorrespondencia: false } : l)));

  const prontas = linhas?.filter((l) => !l.erros.length) ?? [];
  const comErro = linhas?.filter((l) => l.erros.length) ?? [];
  const semCorrespondencia = prontas.filter((l) => l.semCorrespondencia);
  const visiveis = (linhas ?? []).filter((l) => !soDestaques || l.erros.length || l.semCorrespondencia || l.avisos.length);
  const nomeUnidade = listas.unidades.find((u) => u.id === unidadeId)?.nome ?? "";

  const confirmar = async () => {
    setEnviando(true);
    const r = await getRepo().importarColaboradores(prontas.map((l) => paraColaborador(l, unidadeId)));
    setEnviando(false);
    // Erros que só o repositório pegou (por exemplo, CPF cadastrado por outra pessoa no meio do caminho)
    const t = r.erros.map((e) => ({ numero: prontas[e.linha - 1]?.numero ?? 0, nome: prontas[e.linha - 1]?.nome ?? "", erro: e.erro }));
    if (!r.importados) { setTardios(t); setErro(t.length ? "Nenhuma linha foi importada." : "Não foi possível importar agora."); return; }
    const naoImportadas = comErro.length + t.length;
    onImportado(
      `${r.importados} ${r.importados === 1 ? "colaborador importado" : "colaboradores importados"} em ${nomeUnidade}` +
        (naoImportadas ? `; ${naoImportadas} ${naoImportadas === 1 ? "linha não importada" : "linhas não importadas"} (${t.map((x) => `linha ${x.numero}: ${x.erro}`).concat(comErro.length ? [`${comErro.length} com erro na revisão`] : []).join("; ")})` : "") + ".",
      r.codigos, nomeUnidade,
    );
  };

  return (
    <div className="js-card js-import">
      <div className="js-card__head">
        <h2 className="js-h2">Importar planilha</h2>
        <button type="button" className="js-btn js-btn--ghost js-btn--sm" onClick={onFechar}>Fechar</button>
      </div>
      <div className="js-card__body js-stack">
        <p className="js-text">
          Planilha <strong>.xlsx</strong> ou <strong>.csv</strong> com as colunas de <strong>nome</strong>, <strong>data de admissão</strong> e <strong>cargo</strong>
          {" "}(CPF, setor e líder são opcionais). O setor é sugerido pelo cargo e você revisa tudo antes de importar.
          Cada pessoa importada recebe um código de ativação para o primeiro acesso.
        </p>
        <div className="js-grid2">
          <CampoSelect
            label="Unidade do arquivo" value={unidadeId} onChange={(e) => { setUnidadeId(e.target.value); setLinhas(null); setErro(""); }}
            opcoes={listas.unidades} vazio="Selecione" dica="Vale para todas as linhas do arquivo." required disabled={!!linhas}
          />
        </div>
        <div className="js-actions">
          <label className={"js-btn js-btn--secondary" + (!unidadeId || !cargos || lendo ? " is-disabled" : "")} aria-disabled={!unidadeId || !cargos || lendo}>
            {lendo ? "Lendo..." : linhas ? "Escolher outro arquivo" : "Escolher arquivo"}
            <input ref={input} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="js-sr" disabled={!unidadeId || !cargos || lendo} onChange={(e) => ler(e.target.files?.[0])} />
          </label>
          <button type="button" className="js-btn js-btn--ghost" onClick={() => baixarArquivo("modelo-colaboradores.csv", modeloCsv(), "text/csv;charset=utf-8")}>Baixar modelo CSV</button>
          {!unidadeId && <span className="js-hint">Escolha a unidade antes do arquivo.</span>}
        </div>
        <Erro>{erro}</Erro>
        {tardios.length > 0 && (
          <ul className="js-list">{tardios.map((t) => <li key={t.numero}>Linha {t.numero}{t.nome ? ` (${t.nome})` : ""}: {t.erro}</li>)}</ul>
        )}

        {linhas && (
          <>
            <p className="js-text">
              <strong>{arquivo}</strong> · {nomeUnidade}: {prontas.length} {prontas.length === 1 ? "linha pronta" : "linhas prontas"} para importar
              {semCorrespondencia.length > 0 && <>, <strong>{semCorrespondencia.length} com cargo sem correspondência</strong> (destacadas: confira o setor)</>}
              {comErro.length > 0 && <>, {comErro.length} com erro (não serão importadas)</>}.
            </p>
            <label className="js-qitem__check">
              <input type="checkbox" checked={soDestaques} onChange={(e) => setSoDestaques(e.target.checked)} />
              Mostrar só as linhas destacadas e com erro
            </label>
            <div className="js-card js-table-wrap">
              <table className="js-table js-table--revisao">
                <thead>
                  <tr><th scope="col">Linha</th><th scope="col">Nome</th><th scope="col">Admissão</th><th scope="col">Cargo</th><th scope="col">Setor</th><th scope="col">Situação</th></tr>
                </thead>
                <tbody>
                  {visiveis.map((l) => (
                    <tr key={l.numero} className={l.erros.length ? "is-erro" : l.semCorrespondencia ? "is-alerta" : ""}>
                      <td>{l.numero}</td>
                      <td className="js-table__strong">{l.nome || <span className="js-muted">(vazio)</span>}</td>
                      <td className="js-nowrap">{l.admissao ? dataBr(l.admissao) : l.admissaoTexto || <span className="js-muted">(vazia)</span>}</td>
                      <td>{l.cargo}</td>
                      <td>
                        <select className="js-input js-input--sm" aria-label={`Setor de ${l.nome || `linha ${l.numero}`}`} value={l.setorId} onChange={(e) => mudarSetor(l.numero, e.target.value)} disabled={l.erros.length > 0}>
                          {listas.setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                        </select>
                      </td>
                      <td>
                        {l.erros.length ? <span className="js-tag js-tag--err">{l.erros.join("; ")}</span>
                          : l.semCorrespondencia ? <span className="js-tag js-tag--warn">Cargo sem correspondência</span>
                          : <span className="js-tag js-tag--ok">Pronta</span>}
                        {l.avisos.map((a) => <span key={a} className="js-hint js-block">{a}</span>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visiveis.length === 0 && <p className="js-empty">Nenhuma linha destacada ou com erro.</p>}
            </div>
            <div className="js-actions">
              {prontas.length > 0 && (
                <button type="button" className="js-btn" onClick={confirmar} disabled={enviando}>
                  {enviando ? "Importando..." : `Confirmar e importar ${prontas.length} ${prontas.length === 1 ? "colaborador" : "colaboradores"}`}
                </button>
              )}
              <button type="button" className="js-btn js-btn--secondary" onClick={() => { setLinhas(null); setErro(""); }}>Cancelar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Códigos de ativação recém-gerados: aparecem UMA vez (no banco, só o hash). O RH baixa o PDF para imprimir e
 * recortar, ou o CSV. Fechar sem baixar pede confirmação.
 */
function ListaCodigos({ itens, unidade, onFechar }: { itens: CodigoAtivacao[]; unidade: string; onFechar: () => void }) {
  const [baixou, setBaixou] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "start" }); ref.current?.focus(); }, []);
  const nomeArquivo = `codigos-ativacao-${(unidade || "colaborador").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${hoje()}`;
  const endereco = `${window.location.host}${ROUTES.jobsColaborador}`;

  const pdf = () => { baixarArquivo(`${nomeArquivo}.pdf`, codigosPdf(itens, { unidade, geradoEm: hoje(), endereco }) as BlobPart, "application/pdf"); setBaixou(true); };
  const csv = () => { baixarArquivo(`${nomeArquivo}.csv`, codigosCsv(itens), "text/csv;charset=utf-8"); setBaixou(true); };

  return (
    <div className="js-card js-codigos" ref={ref} tabIndex={-1} role="region" aria-label="Códigos de ativação">
      <div className="js-card__head">
        <h2 className="js-h2">{itens.length === 1 ? "Código de ativação" : `Códigos de ativação (${itens.length})`}</h2>
      </div>
      <div className="js-card__body js-stack">
        <p className="js-info js-info--strong">
          <JobsIcon size={18}>{JOBS_ICONS.lock}</JobsIcon>
          <span>
            <strong>{itens.length === 1 ? "Este código só aparece agora." : "Esta lista só aparece agora."}</strong> Baixe o PDF para imprimir (ou o CSV) antes de fechar:
            depois, os códigos não podem ser vistos de novo, só gerados outros. Cada código vale uma vez, por 30 dias. Entregue pessoalmente.
          </span>
        </p>
        <div className="js-actions">
          <button type="button" className="js-btn" onClick={pdf}>Baixar PDF para imprimir</button>
          <button type="button" className="js-btn js-btn--secondary" onClick={csv}>Baixar CSV</button>
        </div>
        <div className="js-table-wrap">
          <table className="js-table">
            <thead><tr><th scope="col">Nome</th><th scope="col">Setor</th><th scope="col">Código</th><th scope="col">Válido até</th></tr></thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.colaboradorId}>
                  <td className="js-table__strong">{i.nome}</td>
                  <td>{i.setor}</td>
                  <td className="js-nowrap"><code className="js-codigo">{formatarCodigo(i.codigo)}</code></td>
                  <td className="js-nowrap">{dataBr(i.expiraEm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {confirmando ? (
          <div className="js-stack" role="alertdialog" aria-label="Fechar sem baixar">
            <p className="js-text"><strong>Você ainda não baixou {itens.length === 1 ? "o código" : "a lista"}.</strong> Fechar mesmo assim? {itens.length === 1 ? "Ele não aparece" : "Os códigos não aparecem"} de novo.</p>
            <div className="js-actions">
              <button type="button" className="js-btn js-btn--secondary" onClick={onFechar}>Fechar sem baixar</button>
              <button type="button" className="js-btn" onClick={() => setConfirmando(false)}>Voltar</button>
            </div>
          </div>
        ) : (
          <div className="js-actions">
            <button type="button" className="js-btn js-btn--secondary" onClick={() => (baixou ? onFechar() : setConfirmando(true))}>{baixou ? "Concluir" : "Fechar"}</button>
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
