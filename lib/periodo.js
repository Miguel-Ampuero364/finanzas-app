import { nombreMes } from './dates.js';

const seguido = (a, b) => {
  const [anio, mes] = a.split('-').map(Number);
  return b === (mes === 12 ? `${anio + 1}-01` : `${anio}-${String(mes + 1).padStart(2, '0')}`);
};

export const nombreMesAnio = (mes, hoy = new Date()) => nombreMes(mes) + (mes.slice(0, 4) === String(hoy.getFullYear()) ? '' : ` de ${mes.slice(0, 4)}`);

// Los meses elegidos, dichos en corto: «en octubre», «en octubre y diciembre», «de septiembre a diciembre» o «en 4 meses».
export function nombrePeriodo(meses, hoy = new Date()) {
  const m = [...meses].sort();
  if (m.length === 1) return `en ${nombreMesAnio(m[0], hoy)}`;
  if (m.length === 2) return `en ${nombreMesAnio(m[0], hoy)} y ${nombreMesAnio(m[1], hoy)}`;
  if (m.every((x, i) => i === 0 || seguido(m[i - 1], x))) return `de ${nombreMesAnio(m[0], hoy)} a ${nombreMesAnio(m.at(-1), hoy)}`;
  return `en ${m.length} meses`;
}
