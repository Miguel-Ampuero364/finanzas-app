export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function canonizar(valor, lista) {
  const n = normalizar(valor);
  return lista.find((x) => normalizar(x) === n) ?? null;
}
