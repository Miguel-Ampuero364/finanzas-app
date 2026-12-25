// El monto se arma como texto, con coma decimal: '32,5'.
export function pulsar(monto, tecla) {
  if (tecla === 'x') return monto.slice(0, -1);
  if (tecla === ',') return monto.includes(',') ? monto : (monto || '0') + ',';
  if (/,\d\d$/.test(monto) || (!monto.includes(',') && monto.length >= 7)) return monto;
  return monto === '0' ? tecla : monto + tecla;
}
export const valorDe = (monto) => parseFloat(monto.replace(',', '.')) || 0;
export function verMonto(monto) {
  if (!monto) return '0';
  const [entero, decimales] = monto.split(',');
  return entero.replace(/\B(?=(\d{3})+$)/g, '.') + (decimales === undefined ? '' : ',' + decimales);
}
