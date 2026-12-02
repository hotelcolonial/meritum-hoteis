"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { JOBS_ICONS, JobsIcon } from "../JobsIcons";
import { Campo, CampoSelect, CampoTexto, Carregando, Erro } from "./shared";
import { getRepo, type Setor } from "@/lib/jobs";
import {
  NOME_SECAO, PERGUNTA_TEXTO_MAX, mesAno, proximaVersaoAviso,
  type ConfigCanal, type ConfigPrivacidade, type DimensaoEditada, type PainelConfiguracoes, type RegistroConfig, type RegraCargo,
} from "@/lib/jobs/configuracoes";
import { sugerirSetor } from "@/lib/jobs/importacao";
import type { Dimensao } from "@/lib/jobs/questionario";

/** Data e hora do histórico no horário de Brasília (o Supabase devolve em UTC) */
const quando = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

/**
 * Painel interno > Configurações: privacidade (encarregado e prazos de guarda do Aviso de Privacidade), prazos do
 * Canal de Ética e questionário das avaliações. Só o RH edita; a Diretoria só vê. Toda alteração fica no histórico.
 */
export default function AdminConfiguracoes({ podeEditar }: { podeEditar: boolean }) {
  /** Dados e um contador de carga: os formulários remontam (com os valores novos) quando os dados chegam */
  const [estado, setEstado] = useState<{ painel: PainelConfiguracoes | null; carga: number }>({ painel: null, carga: 0 });
  const [aviso, setAviso] = useState("");
  const [pedido, setPedido] = useState(0);
  const recarregar = useCallback(() => setPedido((v) => v + 1), []);

  useEffect(() => {
    let vivo = true;
    getRepo().configuracoes().then((p) => { if (vivo) setEstado((e) => ({ painel: p, carga: e.carga + 1 })); });
    return () => { vivo = false; };
  }, [pedido]);

  const { painel, carga: versao } = estado;
  if (!painel) return <Carregando />;
  const salvo = (msg: string) => { setAviso(msg); recarregar(); window.scrollTo({ top: 0 }); };

  return (
    <>
      <div className="js-pagehead">
        <div>
          <h1 className="js-h1">Configurações</h1>
          <p className="js-sub">Privacidade, Canal de Ética, setor pelo cargo e questionário das avaliações. Toda alteração fica registrada no histórico{podeEditar ? "" : " · somente leitura"}.</p>
        </div>
      </div>
      <div className="js-stack">
        {aviso && <p className="js-success" role="status">{aviso}</p>}
        <Privacidade key={`p${versao}`} painel={painel} podeEditar={podeEditar} onSalvo={salvo} />
        <Canal key={`c${versao}`} painel={painel} podeEditar={podeEditar} onSalvo={salvo} />
        <Cargos key={`s${versao}`} painel={painel} podeEditar={podeEditar} onSalvo={salvo} />
        <Questionario key={`q${versao}`} painel={painel} podeEditar={podeEditar} onSalvo={salvo} />
        <Historico itens={painel.historico} />
      </div>
    </>
  );
}

type Secao = { painel: PainelConfiguracoes; podeEditar: boolean; onSalvo: (msg: string) => void };

function Privacidade({ painel, podeEditar, onSalvo }: Secao) {
  const c = painel.config;
  const [f, setF] = useState<Record<keyof ConfigPrivacidade, string>>({
    encarregadoNome: c.encarregadoNome, encarregadoEmail: c.encarregadoEmail,
    guardaCadastroAnos: String(c.guardaCadastroAnos), guardaAvaliacoesAnos: String(c.guardaAvaliacoesAnos),
  });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const set = (k: keyof ConfigPrivacidade) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const r = await getRepo().salvarPrivacidade({ ...f, guardaCadastroAnos: Number(f.guardaCadastroAnos), guardaAvaliacoesAnos: Number(f.guardaAvaliacoesAnos) });
    setEnviando(false);
    if (r.ok) onSalvo(`Privacidade salva. O Aviso de Privacidade passou para a versão ${r.valor.avisoVersao}: os colaboradores vão confirmar a leitura no próximo acesso.`);
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">Privacidade</h2><span className="js-tag js-tag--info">Aviso de Privacidade {c.avisoVersao}</span></div>
      <div className="js-card__body js-form">
        <p className="js-text js-muted">
          Aparecem no Aviso de Privacidade (versão {c.avisoVersao}, {mesAno(c.avisoVersaoEm)}).
          {podeEditar && <> Ao salvar uma mudança, o aviso passa para a versão {proximaVersaoAviso(c.avisoVersao)} e cada colaborador confirma a leitura de novo no próximo acesso.</>}
        </p>
        <div className="js-grid2">
          <Campo label="Encarregado de dados" value={f.encarregadoNome} onChange={set("encarregadoNome")} disabled={!podeEditar} maxLength={200} required />
          <Campo label="E-mail do encarregado" type="email" value={f.encarregadoEmail} onChange={set("encarregadoEmail")} disabled={!podeEditar} maxLength={200} required />
          <Campo label="Guarda do cadastro após o desligamento" type="number" inputMode="numeric" min={1} max={50} value={f.guardaCadastroAnos} onChange={set("guardaCadastroAnos")} disabled={!podeEditar} dica="Em anos." required />
          <Campo label="Guarda de avaliações e denúncias" type="number" inputMode="numeric" min={1} max={50} value={f.guardaAvaliacoesAnos} onChange={set("guardaAvaliacoesAnos")} disabled={!podeEditar} dica="Em anos, após a conclusão." required />
        </div>
        <Erro>{erro}</Erro>
        {podeEditar && <div className="js-actions"><button type="submit" className="js-btn" disabled={enviando}>{enviando ? "Salvando..." : "Salvar privacidade"}</button></div>}
      </div>
    </form>
  );
}

function Canal({ painel, podeEditar, onSalvo }: Secao) {
  const c = painel.config;
  const [f, setF] = useState<Record<keyof ConfigCanal, string>>({ prazoRetornoDias: String(c.prazoRetornoDias), prazoConclusaoDias: String(c.prazoConclusaoDias) });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const set = (k: keyof ConfigCanal) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const r = await getRepo().salvarPrazosCanal({ prazoRetornoDias: Number(f.prazoRetornoDias), prazoConclusaoDias: Number(f.prazoConclusaoDias) });
    setEnviando(false);
    if (r.ok) onSalvo("Prazos do Canal de Ética salvos. O indicador \"Atrasada\" já usa os novos valores.");
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">Canal de Ética</h2></div>
      <div className="js-card__body js-form">
        <p className="js-text js-muted">Contados a partir do recebimento. Uma manifestação aparece como &quot;Atrasada&quot; quando passa do prazo sem primeiro retorno ou sem conclusão.</p>
        <div className="js-grid2">
          <Campo label="Prazo do primeiro retorno" type="number" inputMode="numeric" min={1} max={365} value={f.prazoRetornoDias} onChange={set("prazoRetornoDias")} disabled={!podeEditar} dica="Em dias." required />
          <Campo label="Prazo de conclusão" type="number" inputMode="numeric" min={1} max={730} value={f.prazoConclusaoDias} onChange={set("prazoConclusaoDias")} disabled={!podeEditar} dica="Em dias." required />
        </div>
        <Erro>{erro}</Erro>
        {podeEditar && <div className="js-actions"><button type="submit" className="js-btn" disabled={enviando}>{enviando ? "Salvando..." : "Salvar prazos"}</button></div>}
      </div>
    </form>
  );
}

/**
 * Setor pelo cargo: termos por setor (separados por vírgula) e o setor dos cargos sem correspondência. Usada para
 * sugerir o setor na importação de planilhas (o RH ainda revisa linha por linha).
 */
function Cargos({ painel, podeEditar, onSalvo }: Secao) {
  const [setores, setSetores] = useState<Setor[] | null>(null);
  const [termos, setTermos] = useState<Record<string, string>>({});
  const [padrao, setPadrao] = useState(painel.cargos.setorPadraoId);
  const [teste, setTeste] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vivo = true;
    getRepo().listarSetores().then((s) => {
      if (!vivo) return;
      setSetores(s);
      setTermos(Object.fromEntries(s.map((x) => [x.id, painel.cargos.regras.filter((r) => r.setorId === x.id).map((r) => r.termo).join(", ")])));
    });
    return () => { vivo = false; };
  }, [painel.cargos]);

  if (!setores) return <Carregando />;
  const regras = (): RegraCargo[] =>
    setores.flatMap((s) => (termos[s.id] ?? "").split(/[,;\n]/).map((t) => t.trim()).filter(Boolean).map((termo) => ({ termo, setorId: s.id })));
  const sugestao = teste.trim() ? sugerirSetor(teste, { regras: regras(), setorPadraoId: padrao }) : null;

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const r = await getRepo().salvarCargos({ regras: regras(), setorPadraoId: padrao });
    setEnviando(false);
    if (r.ok) onSalvo("Tabela de setor pelo cargo salva. Vale para as próximas importações.");
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">Setor pelo cargo</h2><span className="js-tag">Importação</span></div>
      <div className="js-card__body js-form">
        <p className="js-text js-muted">
          Na importação de planilhas, o setor de cada pessoa é sugerido pelo cargo: se o cargo contém um dos termos (palavras
          inteiras, sem diferenciar maiúsculas e acentos), vai para o setor do termo; com mais de um, vale o mais longo. Os
          demais vão para o setor escolhido abaixo e aparecem destacados na revisão.{podeEditar ? " Separe os termos por vírgula." : ""}
        </p>
        <div className="js-grid2">
          {setores.map((s) => (
            <CampoTexto
              key={s.id} label={s.nome} rows={2} value={termos[s.id] ?? ""} disabled={!podeEditar}
              onChange={(e) => setTermos((t) => ({ ...t, [s.id]: e.target.value }))}
            />
          ))}
          <CampoSelect label="Cargos sem correspondência vão para" value={padrao} onChange={(e) => setPadrao(e.target.value)} opcoes={setores} disabled={!podeEditar} />
          <Campo
            label="Testar um cargo" opcional placeholder="Ex.: Auxiliar de cozinha" value={teste} onChange={(e) => setTeste(e.target.value)}
            dica={sugestao ? `Setor sugerido: ${setores.find((s) => s.id === sugestao.setorId)?.nome ?? ""}${sugestao.regra ? ` (termo "${sugestao.regra.termo}")` : " (sem correspondência)"}` : "Digite um cargo para ver o setor sugerido."}
          />
        </div>
        <Erro>{erro}</Erro>
        {podeEditar && <div className="js-actions"><button type="submit" className="js-btn" disabled={enviando}>{enviando ? "Salvando..." : "Salvar tabela"}</button></div>}
      </div>
    </form>
  );
}

/** Pergunta em edição: novas ainda não têm id; chave só para a lista na tela */
type PerguntaTela = { chave: string; id: string | null; texto: string; negativa: boolean; ativa: boolean };
type DimTela = { id: string; nome: string; perguntas: PerguntaTela[] };

const paraTela = (dims: Dimensao[]): DimTela[] =>
  dims.map((d) => ({ id: d.id, nome: d.nome, perguntas: d.perguntas.map((p) => ({ chave: p.id, id: p.id, texto: p.texto, negativa: !!p.negativa, ativa: p.ativa !== false })) }));

function Questionario({ painel, podeEditar, onSalvo }: Secao) {
  const q = painel.questionario;
  const bloqueado = painel.cicloAberto !== null;
  const editavel = podeEditar && !bloqueado;
  const original = JSON.stringify(paraTela(q.dimensoes));
  const [dims, setDims] = useState<DimTela[]>(() => paraTela(q.dimensoes));
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const alterado = JSON.stringify(dims) !== original;

  const mudar = (di: number, chave: string, m: Partial<PerguntaTela>) =>
    setDims((ds) => ds.map((d, i) => (i !== di ? d : { ...d, perguntas: d.perguntas.map((p) => (p.chave === chave ? { ...p, ...m } : p)) })));
  const adicionar = (di: number) =>
    setDims((ds) => ds.map((d, i) => (i !== di ? d : { ...d, perguntas: [...d.perguntas, { chave: `nova-${Date.now()}`, id: null, texto: "", negativa: false, ativa: true }] })));
  const removerNova = (di: number, chave: string) =>
    setDims((ds) => ds.map((d, i) => (i !== di ? d : { ...d, perguntas: d.perguntas.filter((p) => p.chave !== chave) })));

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const edicao: DimensaoEditada[] = dims.map((d) => ({ id: d.id, perguntas: d.perguntas.map(({ id, texto, negativa, ativa }) => ({ id, texto, negativa, ativa })) }));
    const r = await getRepo().salvarQuestionario(edicao);
    setEnviando(false);
    if (r.ok) onSalvo(`Questionário salvo como versão ${r.valor.versao}. Vale para os próximos ciclos; os anteriores continuam com a versão deles.`);
    else setErro(r.erro);
  };

  return (
    <form className="js-card" onSubmit={salvar} noValidate>
      <div className="js-card__head"><h2 className="js-h2">Questionário</h2><span className="js-tag">Versão {q.versao}</span></div>
      <div className="js-card__body js-form">
        {bloqueado ? (
          <p className="js-info js-info--strong">
            <JobsIcon size={18}>{JOBS_ICONS.lock}</JobsIcon>
            <span>O ciclo &quot;{painel.cicloAberto}&quot; está aberto. O questionário só pode ser alterado depois que ele for encerrado.</span>
          </p>
        ) : (
          <p className="js-text js-muted">
            Cada alteração cria uma nova versão, usada a partir do próximo ciclo aberto; os ciclos anteriores continuam com a versão deles,
            e a comparação entre ciclos continua correta. Perguntas não são excluídas, só desativadas. Negativa: concordar é ruim
            (por exemplo, &quot;Faço horas extras com frequência&quot;), e o cálculo é invertido.
          </p>
        )}
        {dims.map((d, di) => (
          <fieldset key={d.id} className="js-qdim">
            <legend className="js-qdim__nome">{d.nome}</legend>
            <ol className="js-qlista">
              {d.perguntas.map((p) => (
                <li key={p.chave} className={"js-qitem" + (p.ativa ? "" : " is-off")}>
                  <div className="js-qitem__topo">
                    <span className="js-qitem__id">{p.id ?? "Nova"}</span>
                    {!p.ativa && <span className="js-tag">Desativada</span>}
                    {p.negativa && <span className="js-tag js-tag--warn">Negativa</span>}
                  </div>
                  {editavel ? (
                    <>
                      <textarea
                        className="js-input js-qitem__texto" rows={2} maxLength={PERGUNTA_TEXTO_MAX} value={p.texto} aria-label={`Texto da pergunta ${p.id ?? "nova"} (${d.nome})`}
                        onChange={(e) => mudar(di, p.chave, { texto: e.target.value })} disabled={!p.ativa}
                      />
                      <div className="js-qitem__acoes">
                        <label className="js-qitem__check">
                          <input type="checkbox" checked={p.negativa} onChange={(e) => mudar(di, p.chave, { negativa: e.target.checked })} disabled={!p.ativa} />
                          Negativa
                        </label>
                        {p.id ? (
                          <button type="button" className="js-link" onClick={() => mudar(di, p.chave, { ativa: !p.ativa })}>{p.ativa ? "Desativar" : "Reativar"}</button>
                        ) : (
                          <button type="button" className="js-link" onClick={() => removerNova(di, p.chave)}>Remover</button>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="js-qitem__ler">{p.texto}</p>
                  )}
                </li>
              ))}
            </ol>
            {editavel && <button type="button" className="js-btn js-btn--secondary js-btn--sm" onClick={() => adicionar(di)}>Adicionar pergunta</button>}
          </fieldset>
        ))}
        <Erro>{erro}</Erro>
        {editavel && (
          <div className="js-actions">
            <button type="submit" className="js-btn" disabled={enviando || !alterado}>{enviando ? "Salvando..." : `Salvar como versão ${q.versao + 1}`}</button>
            {alterado && <button type="button" className="js-btn js-btn--secondary" onClick={() => { setDims(paraTela(q.dimensoes)); setErro(""); }}>Descartar alterações</button>}
          </div>
        )}
      </div>
    </form>
  );
}

function Historico({ itens }: { itens: RegistroConfig[] }) {
  return (
    <section className="js-card" aria-labelledby="js-hist-titulo">
      <div className="js-card__head"><h2 id="js-hist-titulo" className="js-h2">Histórico de alterações</h2></div>
      {itens.length === 0 ? (
        <p className="js-empty">Nenhuma alteração registrada.</p>
      ) : (
        <div className="js-table-wrap">
          <table className="js-table">
            <thead><tr><th scope="col">Quando</th><th scope="col">Quem</th><th scope="col">Seção</th><th scope="col">O que mudou</th></tr></thead>
            <tbody>
              {itens.map((h) => (
                <tr key={h.id}>
                  <td className="js-nowrap">{quando(h.em)}</td>
                  <td>{h.usuarioNome}</td>
                  <td>{NOME_SECAO[h.secao]}</td>
                  <td>
                    <ul className="js-mudancas">
                      {h.mudancas.map((m, i) => (
                        <li key={i}>
                          <strong>{m.campo}</strong>:{" "}
                          {m.de === null ? m.para : <>{m.de} <span aria-hidden="true">→</span><span className="sr-only"> para </span> {m.para}</>}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
