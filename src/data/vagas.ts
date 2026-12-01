/**
 * Vagas abertas mostradas em /jobs (seção "Vagas abertas").
 * Lista vazia: a página mostra o convite para enviar currículo por e-mail.
 *
 * Para publicar uma vaga, acrescente um item, por exemplo:
 * { titulo: "Recepcionista", unidade: "Hotel Colonial Iguaçu", contrato: "CLT", descricao: "Atendimento aos hóspedes no check-in e check-out.", link: "https://..." }
 * O link pode ser externo (abre em nova aba) ou uma página do site ("/jobs/...").
 */
export type Vaga = {
  titulo: string;
  unidade: string;
  contrato: string;
  descricao: string;
  link: string;
};

export const VAGAS: Vaga[] = [];
