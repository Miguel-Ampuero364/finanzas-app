import { parseMonto } from './money.js';
import { claveMes, claveMesDe, parseFecha, nombreMes } from './dates.js';
import { normalizar } from './suggest.js';

const redondear = (n) => Math.round(n * 100) / 100;
export const montoDe = (fila) => {
  const m = parseMonto(fila.monto);
  return Number.isNaN(m) ? 0 : m;
};
const sumar = (filas) => redondear(filas.reduce((t, f) => t + montoDe(f), 0));

// Nombres cortos para la pantalla. A la hoja siempre se manda la categoría original.
const CORTOS = {
  'sueldo trabajador': 'Sueldos', 'compra de materiales': 'Materiales', 'viveres hogar': 'Víveres',
  'servicios basicos casa': 'Servicios casa', 'servicios basicos taller': 'Servicios taller',
  alimentacion: 'Alimentación', prestamo: 'Pago de préstamos', 'prestamo recibido': 'Préstamo', 'cambio de dolares': 'Dólares', 'cobro de deudas': 'Cobro de deuda',
  'venta de maquinaria': 'Venta', 'servicio de taller': 'Trabajo',
};
export function nombreCorto(categoria) {
  const limpio = String(categoria ?? '').replace(/\s*\(.*\)\s*$/, '').trim();
  return CORTOS[normalizar(limpio)] ?? (limpio || 'Sin categoría');
}

// Plata que entra o sale sin que ganes ni gastes. Las hojas usan la misma regla: columnas «¿Cuenta como…?» de Clasificación.
const NO_ES_INGRESO = new Map([
  ['prestamo recibido', 'préstamos'], ['prestamo', 'préstamos'], ['cambio de dolares', 'cambio de dólares'],
  ['cobro de deudas', 'deudas cobradas'], ['devolucion de miguel', 'devoluciones de Miguel'],
]);
const NO_ES_GASTO = new Map([
  ['pago de deuda', 'pagos de deudas'], ['prestamo', 'pagos de préstamos'], ['prestamo a miguel', 'préstamos a Miguel'],
  ['devolucion de miguel', 'devoluciones de Miguel'],
]);
const apartar = (filas, regla) => {
  const motivos = new Map();
  for (const f of filas) {
    const motivo = regla.get(normalizar(f.categoria));
    if (motivo) motivos.set(motivo, redondear((motivos.get(motivo) ?? 0) + montoDe(f)));
  }
  const partes = [...motivos].map(([nombre, total]) => ({ nombre, total })).filter((p) => p.total !== 0).sort((a, b) => b.total - a.total);
  return { total: redondear(partes.reduce((t, p) => t + p.total, 0)), partes };
};
const quedan = (filas, regla) => filas.filter((f) => !regla.has(normalizar(f.categoria)));

export function porCategoria(gastos, presupuestos = {}) {
  const topes = new Map(Object.entries(presupuestos).map(([n, v]) => [normalizar(n), parseMonto(v)]));
  const grupos = new Map();
  for (const f of gastos) {
    const clave = normalizar(f.categoria);
    const g = grupos.get(clave) ?? { clave, nombre: nombreCorto(f.categoria), total: 0, filas: [] };
    g.total += montoDe(f);
    g.filas.push(f);
    grupos.set(clave, g);
  }
  return [...grupos.values()]
    .filter((g) => g.total > 0)
    .map((g) => {
      const tope = topes.get(g.clave) > 0 ? topes.get(g.clave) : null;
      const total = redondear(g.total);
      return { ...g, total, tope, exceso: tope === null ? 0 : redondear(Math.max(0, total - tope)) };
    })
    .sort((a, b) => b.total - a.total);
}

export function resumenMes(filas, presupuestos, mes) {
  const delMes = (lista) => lista.filter((f) => claveMes(f.fecha) === mes);
  const salidas = delMes(filas.gastos);
  const entradas = delMes(filas.ingresos);
  const gastos = quedan(salidas, NO_ES_GASTO);
  const entro = sumar(quedan(entradas, NO_ES_INGRESO));
  const salio = sumar(gastos);
  return {
    entro, salio, resto: redondear(entro - salio),
    sinSerIngreso: apartar(entradas, NO_ES_INGRESO),
    sinSerGasto: apartar(salidas, NO_ES_GASTO),
    categorias: porCategoria(gastos, presupuestos),
    hayGastos: gastos.length > 0,
  };
}

export function mesesConDatos(filas, hoy = new Date()) {
  const meses = [...filas.gastos, ...filas.ingresos].map((f) => claveMes(f.fecha)).filter(Boolean);
  return [...new Set([claveMesDe(hoy), ...meses])].sort().reverse();
}

export function ultimoMesConGastos(filas) {
  return filas.gastos.map((f) => claveMes(f.fecha)).filter(Boolean).sort().pop() ?? null;
}

export function unirMovimientos({ gastos, ingresos }) {
  return [
    ...gastos.map((f) => ({ ...f, tipo: 'gasto' })),
    ...ingresos.map((f) => ({ ...f, tipo: 'ingreso' })),
  ];
}

export function buscarFilas(filas, texto) {
  const t = normalizar(texto);
  if (!t) return filas;
  return filas.filter((f) => normalizar(`${f.descripcion ?? ''} ${f.categoria ?? ''} ${nombreCorto(f.categoria)} ${f.beneficiario ?? ''}`).includes(t));
}

// Del más nuevo al más viejo. Las fechas ilegibles van primero, para poder corregirlas.
export function porDia(filas, hoy = new Date()) {
  const grupos = new Map();
  filas.forEach((f, i) => {
    const p = parseFecha(f.fecha);
    const orden = p ? p.anio * 10000 + p.mes * 100 + p.dia : Infinity;
    if (!grupos.has(orden)) {
      const anio = p && p.anio !== hoy.getFullYear() ? ` de ${p.anio}` : '';
      grupos.set(orden, { orden, titulo: p ? `${p.dia} de ${nombreMes(`${p.anio}-${p.mes}`)}${anio}` : 'Fecha por corregir', filas: [] });
    }
    grupos.get(orden).filas.push({ f, i });
  });
  return [...grupos.values()]
    .sort((a, b) => (a.orden === b.orden ? 0 : b.orden > a.orden ? 1 : -1))
    .map((g) => ({ titulo: g.titulo, filas: g.filas.sort((a, b) => b.i - a.i).map((x) => x.f) }));
}

// Las categorías que más usas van primero; las demás quedan en el orden de la hoja.
export function ordenarCategorias(lista, filas) {
  const usos = new Map();
  for (const f of filas) usos.set(normalizar(f.categoria), (usos.get(normalizar(f.categoria)) ?? 0) + 1);
  const veces = (c) => usos.get(normalizar(c)) ?? 0;
  return lista.filter((c) => String(c).trim()).map((c, i) => ({ c, i })).sort((a, b) => veces(b.c) - veces(a.c) || a.i - b.i).map((x) => x.c);
}

export const ordenarPorFecha = (filas) => porDia(filas).flatMap((d) => d.filas);
