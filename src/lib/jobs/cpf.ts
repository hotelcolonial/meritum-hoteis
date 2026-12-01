/** Utilidades de CPF (validação pelos dígitos verificadores, máscara 000.000.000-00). */

export const soDigitos = (s: string) => s.replace(/\D/g, "");

/** Dígitos verificadores dos 9 primeiros números */
export function digitosVerificadores(base9: string): string {
  const d = base9.split("").map(Number);
  const calc = (nums: number[]) => {
    const soma = nums.reduce((acc, n, i) => acc + n * (nums.length + 1 - i), 0);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = calc(d);
  const d2 = calc([...d, d1]);
  return `${d1}${d2}`;
}

export function cpfValido(cpf: string): boolean {
  const c = soDigitos(cpf);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  return digitosVerificadores(c.slice(0, 9)) === c.slice(9);
}

/** Máscara enquanto a pessoa digita */
export function mascaraCpf(valor: string): string {
  const c = soDigitos(valor).slice(0, 11);
  return c
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

export const formatarCpf = (cpf: string) => mascaraCpf(cpf);
