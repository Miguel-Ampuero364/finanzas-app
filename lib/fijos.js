import { parseFecha } from './dates.js';
import { normalizar } from './suggest.js';

// Qué pago del mes es: el puente dice «Sueldo (día 15)» y el registro automático de la hoja, «Sueldo (pago día 15)».
const cualPago = (n) => (/\bdia 15\b/.test(n) ? 'dia 15' : /\bfin de mes\b/.test(n) ? 'fin de mes' : null);
function mismoFijo(descripcion, concepto) {
  const [a, b] = [normalizar(descripcion), normalizar(concepto)];
  const base = (n) => n.split('(')[0].trim();
  return a === b || (cualPago(b) !== null && cualPago(a) === cualPago(b) && base(a) === base(b));
}

// Los gastos e ingresos fijos de la hoja, con una marca de cuáles ya están registrados este mes.
// Primero los que faltan (por día del mes) y al final los que ya están hechos.
export function fijosParaMostrar(fijos, filas, hoy = new Date()) {
  const anio = hoy.getFullYear();
  const mes = hoy.getMonth() + 1;
  const hechoEn = (lista, concepto) => (lista ?? []).some((f) => {
    const p = parseFecha(f.fecha);
    return p && p.anio === anio && p.mes === mes && mismoFijo(f.descripcion, concepto);
  });
  // Un ingreso fijo se anota solo el día que toca: antes de ese día, anotarlo a mano lo dejaría dos veces.
  const ultimo = new Date(anio, mes, 0).getDate();
  const llego = (f, tipo) => tipo === 'gasto' || Math.min(f.dia ?? 0, ultimo) <= hoy.getDate();
  const armar = (lista, tipo, delTipo) => (lista ?? []).filter((f) => llego(f, tipo)).map((f, i) => ({
    tipo, concepto: f.concepto, categoria: f.categoria ?? '', beneficiario: f.beneficiario ?? '', monto: f.monto, dia: f.dia ?? 0,
    hecho: hechoEn(delTipo, f.concepto), orden: i,
  }));
  const todos = [
    ...armar(fijos?.gastos, 'gasto', filas?.gastos),
    ...armar(fijos?.ingresos, 'ingreso', filas?.ingresos),
  ];
  return todos
    .sort((a, b) => Number(a.hecho) - Number(b.hecho) || a.dia - b.dia || a.orden - b.orden)
    .map(({ orden, ...f }) => f);
}
