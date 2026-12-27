import { normalizar } from './suggest.js';

export const MAXIMO = 5;
export const OTRAS = '*otras';
export const GRIS = '#b3bcc9';
// Cinco colores probados para distinguirse uno junto al otro, también con daltonismo. El rojo no está: es solo para lo que pasó del presupuesto.
const COLORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
// Las categorías de siempre conservan su color de un mes a otro.
const FIJOS = new Map([
  ['alimentacion', 0], ['transporte', 1], ['vivienda', 2], ['salidas y gustos', 3], ['servicios', 4],
  ['taller', 0], ['familia', 1], ['bienes', 2],
]);

// Las demás toman los colores libres por orden alfabético, para que no cambien solo porque cambió el monto.
function colores(claves) {
  const usados = new Map();
  for (const c of claves) {
    const i = FIJOS.get(normalizar(c));
    if (i !== undefined && ![...usados.values()].includes(i)) usados.set(c, i);
  }
  const libres = COLORES.map((_, i) => i).filter((i) => ![...usados.values()].includes(i));
  for (const c of claves.filter((k) => !usados.has(k)).sort()) usados.set(c, libres.shift());
  return new Map([...usados].map(([c, i]) => [c, COLORES[i]]));
}

// Las partes de la dona: las cinco mayores y el resto junto en gris. La lista llega de mayor a menor.
export function partes(lista) {
  const total = lista.reduce((t, x) => t + x.total, 0);
  const grandes = lista.slice(0, MAXIMO);
  const resto = lista.slice(MAXIMO);
  const color = colores(grandes.map((x) => x.clave));
  const salida = grandes.map((x) => ({ ...x, color: color.get(x.clave), parte: x.total / total }));
  if (resto.length === 1) salida.push({ ...resto[0], color: GRIS, parte: resto[0].total / total });
  if (resto.length > 1) {
    const suma = Math.round(resto.reduce((t, x) => t + x.total, 0) * 100) / 100;
    salida.push({ clave: OTRAS, nombre: 'Otras', total: suma, color: GRIS, parte: suma / total, resto: resto.map((x) => ({ ...x, color: GRIS, parte: x.total / total })) });
  }
  return salida;
}

export const porciento = (parte) => (parte < 0.005 ? '<1%' : `${Math.round(parte * 100)}%`);
