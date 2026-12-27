const dos = (n) => String(n).padStart(2, '0');
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function parseFecha(texto) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(texto ?? '').trim());
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const anio = Number(m[3]);
  // Un año como 0206 es un error al escribir: se trata como fecha ilegible para que se pueda corregir.
  if (anio < 2000) return null;
  const f = new Date(anio, mes - 1, dia);
  if (f.getFullYear() !== anio || f.getMonth() !== mes - 1 || f.getDate() !== dia) return null;
  return { dia, mes, anio };
}

export function claveMes(fechaTexto) {
  const f = parseFecha(fechaTexto);
  return f ? `${f.anio}-${dos(f.mes)}` : null;
}

export function claveMesDe(date) {
  return `${date.getFullYear()}-${dos(date.getMonth() + 1)}`;
}

export const nombreMes = (clave) => MESES[Number(clave.split('-')[1]) - 1];

export function hoyIso(date = new Date()) {
  return `${claveMesDe(date)}-${dos(date.getDate())}`;
}
// La misma fecha, tantos meses después. El 31 pasa al último día si el mes es más corto.
export function sumarMeses(texto, meses) {
  const p = parseFecha(texto);
  if (!p) return null;
  const ultimo = new Date(p.anio, p.mes + meses, 0);
  return isoAFecha(hoyIso(new Date(ultimo.getFullYear(), ultimo.getMonth(), Math.min(p.dia, ultimo.getDate()))));
}
export const isoAFecha = (iso) => iso.split('-').reverse().join('/');
export function fechaAIso(texto) {
  const p = parseFecha(texto);
  return p ? `${p.anio}-${dos(p.mes)}-${dos(p.dia)}` : '';
}
