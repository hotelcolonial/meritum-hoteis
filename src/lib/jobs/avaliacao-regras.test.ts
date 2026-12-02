import { describe, expect, it } from "vitest";
import { contarRespondentes, MIN_RESPOSTAS, nivelRisco, notasPorDimensao, pontuar, resultadoDoRecorte, type RespostaCalculo } from "./avaliacao-regras";
import { PERGUNTAS } from "./questionario";

/** Um respondente que marca o mesmo valor em todas as perguntas */
const respondente = (valor: number): RespostaCalculo[] => PERGUNTAS.map((p) => ({ perguntaId: p.id, valor }));
const varios = (n: number, valor: number) => Array.from({ length: n }, () => respondente(valor)).flat();

describe("pontuar", () => {
  it("leva a escala de 1 a 5 para 0 a 100", () => {
    expect(pontuar(1)).toBe(0);
    expect(pontuar(3)).toBe(50);
    expect(pontuar(5)).toBe(100);
  });

  it("inverte as perguntas negativas", () => {
    expect(pontuar(1, true)).toBe(100);
    expect(pontuar(5, true)).toBe(0);
    expect(pontuar(4, true)).toBe(25);
  });
});

describe("nivelRisco", () => {
  it("usa os cortes 70 e 50", () => {
    expect(nivelRisco(70)).toBe("baixo");
    expect(nivelRisco(69)).toBe("moderado");
    expect(nivelRisco(50)).toBe("moderado");
    expect(nivelRisco(49)).toBe("alto");
  });
});

describe("notasPorDimensao", () => {
  it("calcula a média já com as negativas invertidas", () => {
    // Carga: "termino no horário" = 5 (100), "ritmo intenso" (negativa) = 5 (0), "horas extras" (negativa) = 1 (100)
    const respostas: RespostaCalculo[] = [
      { perguntaId: "carga_1", valor: 5 },
      { perguntaId: "carga_2", valor: 5 },
      { perguntaId: "carga_3", valor: 1 },
    ];
    const [carga] = notasPorDimensao(respostas);
    expect(carga.id).toBe("carga");
    expect(carga.nota).toBe(67);
    expect(carga.risco).toBe("moderado");
  });

  it("marcar 'Sempre' em tudo não dá 100 nas dimensões com pergunta negativa", () => {
    const notas = Object.fromEntries(notasPorDimensao(respondente(5)).map((d) => [d.id, d.nota]));
    expect(notas.autonomia).toBe(100);
    expect(notas.equilibrio).toBe(50);
    expect(notas.carga).toBe(33);
  });
});

describe("anonimato (mínimo de 5 respostas)", () => {
  it("conta um respondente por questionário enviado", () => {
    expect(contarRespondentes(varios(3, 4))).toBe(3);
  });

  it("esconde o recorte com menos de 5 respondentes, sem nenhum número", () => {
    const r = resultadoDoRecorte(varios(MIN_RESPOSTAS - 1, 4));
    expect(r).toEqual({ oculto: true });
    expect(JSON.stringify(r)).not.toMatch(/\d/);
  });

  it("mostra o recorte com 5 respondentes", () => {
    const r = resultadoDoRecorte(varios(MIN_RESPOSTAS, 4));
    expect(r.oculto).toBe(false);
    if (!r.oculto) {
      expect(r.respondentes).toBe(5);
      expect(r.dimensoes.find((d) => d.id === "autonomia")?.nota).toBe(75);
    }
  });

  it("recorte vazio fica oculto", () => {
    expect(resultadoDoRecorte([])).toEqual({ oculto: true });
  });
});

describe("notasDeMedias (modo Supabase: o banco devolve só as médias)", () => {
  it("dá o mesmo resultado que calcular resposta a resposta", async () => {
    const { notasDeMedias, notasPorDimensao } = await import("./avaliacao-regras");
    const { PERGUNTAS } = await import("./questionario");
    const respostas = [1, 2, 3, 4, 5, 2, 4].flatMap((base, i) => PERGUNTAS.map((p, j) => ({ perguntaId: p.id, valor: ((base + i + j) % 5) + 1 })));
    const medias: Record<string, number> = {};
    for (const p of PERGUNTAS) {
      const v = respostas.filter((r) => r.perguntaId === p.id).map((r) => r.valor);
      medias[p.id] = v.reduce((a, b) => a + b, 0) / v.length;
    }
    expect(notasDeMedias(medias)).toEqual(notasPorDimensao(respostas));
  });
});
