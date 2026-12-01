/**
 * Dados fictícios do modo demo. Nomes e CPFs inventados (CPFs com dígitos verificadores válidos, só
 * para passar na validação). Usado apenas por demo-repo.ts e pelas dicas da tela de login no modo demo.
 */
import { digitosVerificadores } from "./cpf";
import type { Colaborador, Lider, Setor, Unidade, UsuarioInterno } from "./types";

export const DEMO_SENHA = "demo1234";

export const UNIDADES: Unidade[] = [
  { id: "un_colonial", nome: "Hotel Colonial Iguaçu" },
  { id: "un_pousada", nome: "Pousada Cataratas" },
];

export const SETORES: Setor[] = [
  { id: "st_recepcao", nome: "Recepção" },
  { id: "st_governanca", nome: "Governança" },
  { id: "st_aeb", nome: "Alimentos e Bebidas" },
  { id: "st_manutencao", nome: "Manutenção" },
  { id: "st_adm", nome: "Administrativo" },
];

export const LIDERES: Lider[] = [
  { id: "ld_1", nome: "Marta Oliveira Campos", unidadeId: "un_colonial", setorId: "st_recepcao", cargo: "Supervisora de Recepção" },
  { id: "ld_2", nome: "Jorge Batista Lima", unidadeId: "un_colonial", setorId: "st_governanca", cargo: "Governante" },
  { id: "ld_3", nome: "Renata Souza Prado", unidadeId: "un_colonial", setorId: "st_aeb", cargo: "Maître" },
  { id: "ld_4", nome: "Paulo Henrique Dias", unidadeId: "un_colonial", setorId: "st_manutencao", cargo: "Chefe de Manutenção" },
  { id: "ld_5", nome: "Cláudia Ferreira Nunes", unidadeId: "un_pousada", setorId: "st_recepcao", cargo: "Gerente da Pousada" },
  { id: "ld_6", nome: "Ricardo Alves Moreira", unidadeId: "un_colonial", setorId: "st_adm", cargo: "Coordenador Administrativo" },
];

/** 5 colaboradores por líder, na unidade e no setor do líder */
const NOMES: [string, string][] = [
  ["Ana Paula Ribeiro", "Recepcionista"], ["Bruno Carvalho Silva", "Recepcionista"], ["Camila Duarte Rocha", "Recepcionista"],
  ["Diego Martins Costa", "Mensageiro"], ["Eduarda Lopes Pinto", "Recepcionista"],
  ["Fernanda Gomes Araújo", "Camareira"], ["Gabriel Teixeira Melo", "Auxiliar de Governança"], ["Helena Barros Cunha", "Camareira"],
  ["Igor Mendes Farias", "Auxiliar de Lavanderia"], ["Juliana Freitas Moura", "Camareira"],
  ["Kevin Almeida Santos", "Garçom"], ["Larissa Monteiro Reis", "Cozinheira"], ["Marcos Vieira Tavares", "Auxiliar de Cozinha"],
  ["Natália Correia Brito", "Garçonete"], ["Otávio Rezende Pires", "Barman"],
  ["Patrícia Cardoso Leal", "Auxiliar de Manutenção"], ["Rafael Nogueira Sales", "Eletricista"], ["Sabrina Castro Lemos", "Jardineira"],
  ["Thiago Moraes Franco", "Auxiliar de Manutenção"], ["Úrsula Pacheco Viana", "Piscineira"],
  ["Vanessa Ramos Queiroz", "Recepcionista"], ["Wagner Cavalcanti Luz", "Recepcionista"], ["Yasmin Fonseca Matos", "Camareira"],
  ["Alan Siqueira Prates", "Auxiliar de Manutenção"], ["Beatriz Coelho Antunes", "Copeira"],
  ["César Bastos Rangel", "Assistente Administrativo"], ["Daniela Peixoto Amaral", "Assistente de RH"], ["Elias Torres Guimarães", "Comprador"],
  ["Flávia Andrade Serpa", "Assistente Financeira"], ["Gustavo Neves Barreto", "Auxiliar de Almoxarifado"],
];

/** Sem senha ainda (primeiro acesso pendente) */
const SEM_SENHA = new Set([4, 15, 27]);

/** CPF fictício determinístico com dígitos verificadores válidos */
function cpfFicticio(i: number): string {
  const base = String(310_200_400 + i * 7_919).padStart(9, "0").slice(0, 9);
  return base + digitosVerificadores(base);
}

function admissao(i: number): string {
  const ano = 2018 + (i % 7);
  const mes = String(1 + ((i * 5) % 12)).padStart(2, "0");
  const dia = String(1 + ((i * 11) % 27)).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export const COLABORADORES: Colaborador[] = NOMES.map(([nome, cargo], i) => {
  const lider = LIDERES[Math.floor(i / 5)];
  return {
    id: `cb_${String(i + 1).padStart(2, "0")}`,
    nome,
    cpf: cpfFicticio(i),
    unidadeId: lider.unidadeId,
    setorId: lider.setorId,
    cargo,
    liderId: lider.id,
    ativo: true,
    senhaDefinida: !SEM_SENHA.has(i),
    dataAdmissao: admissao(i),
  };
});

export const INTERNOS: UsuarioInterno[] = [
  { id: "in_rh", nome: "Equipe de RH", email: "rh@demo.com", papel: "rh" },
  { id: "in_dir", nome: "Diretoria", email: "diretoria@demo.com", papel: "diretoria" },
];

/** Dicas mostradas nas telas de login do modo demo */
export const DEMO_ACESSOS = {
  cpf: COLABORADORES[0].cpf,
  cpfPrimeiroAcesso: COLABORADORES[4].cpf,
  admissaoPrimeiroAcesso: COLABORADORES[4].dataAdmissao as string,
  rh: "rh@demo.com",
  diretoria: "diretoria@demo.com",
  senha: DEMO_SENHA,
};
