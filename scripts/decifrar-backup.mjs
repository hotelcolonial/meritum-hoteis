#!/usr/bin/env node
/**
 * Decifra um backup do meritum-backups (.dump.age) com a chave PRIVADA do age, sem precisar do executável do age
 * (usa a biblioteca oficial age-encryption, em JavaScript):
 *
 *   npm run jobs:decifrar-backup -- <arquivo.dump.age> <arquivo-da-chave-privada.txt> <saida.dump>
 *
 * A saída é o dump SEM cifra: use só para restaurar e apague logo depois. Nunca imprime a chave.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Decrypter } from "age-encryption";

const [entrada, arquivoChave, saida] = process.argv.slice(2);
if (!entrada || !arquivoChave || !saida) {
  console.error("Uso: npm run jobs:decifrar-backup -- <backup.dump.age> <chave-privada.txt> <saida.dump>");
  process.exit(1);
}
if (existsSync(saida)) {
  console.error("O arquivo de saída já existe. Escolha outro nome.");
  process.exit(1);
}
const chave = readFileSync(arquivoChave, "utf8").split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith("AGE-SECRET-KEY-1"));
if (!chave) {
  console.error("Não achei a chave privada (linha AGE-SECRET-KEY-1...) no arquivo informado.");
  process.exit(1);
}
const d = new Decrypter();
d.addIdentity(chave);
let dump;
try {
  dump = await d.decrypt(readFileSync(entrada));
} catch {
  console.error("Não foi possível decifrar: chave errada ou arquivo corrompido.");
  process.exit(1);
}
const magico = Buffer.from(dump.subarray(0, 5)).toString("latin1");
if (magico !== "PGDMP") {
  console.error("Decifrou, mas o conteúdo não é um dump do pg_dump (formato custom).");
  process.exit(1);
}
writeFileSync(saida, dump, { flag: "wx", mode: 0o600 });
console.log(`Decifrado: ${saida} (${dump.length} bytes, dump do pg_dump formato custom, versão do arquivo ${dump[5]}.${dump[6]}.${dump[7]}).`);
console.log("Lembrete: este arquivo NÃO está cifrado. Apague depois de restaurar.");
