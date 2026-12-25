export function parseMonto(valor) {
  if (typeof valor === 'number') return valor;
  const t = String(valor ?? '').trim().replace(/\./g, '').replace(',', '.');
  if (t === '') return NaN;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export function parseMontoTipeado(texto) {
  const t = String(texto ?? '').trim();
  if (t === '') return NaN;
  if (t.includes(',')) return parseMonto(t);
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return parseMonto(t);
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

// Sin centavos, para leer de un vistazo: 4619.82 -> "4.620".
export function formatEntero(n) {
  return formatMonto(Math.round(n)).replace(/,00$/, '');
}

export function formatMonto(n) {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return '—';
  const [entero, decimales] = Math.abs(n).toFixed(2).split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-' : '') + conMiles + ',' + decimales;
}
