import { parseMonto } from './money.js';
import { normalizar } from './suggest.js';
import { montoDe } from './summary.js';
import { sumarMeses } from './dates.js';

export const CATEGORIA_PRESTAMO_TALLER = 'Préstamo a Miguel';
const CATEGORIA_DEVOLUCION = 'Devolución de Miguel';
// Un pago de deuda se anota como gasto con esta categoría y, en «Para», la persona a la que se le paga.
export const CATEGORIA_PAGO = { miguel: 'Pago de deuda', metalcorplex: 'Prestamo' };
export const CATEGORIA_PRESTAMO_RECIBIDO = 'Préstamo recibido';
export const esPagoDeDeuda = (esp, fila) => normalizar(fila?.categoria) === normalizar(CATEGORIA_PAGO[esp]);

function pagosPorPersona(pagos) {
  const total = new Map();
  for (const p of pagos) total.set(normalizar(p.beneficiario), (total.get(normalizar(p.beneficiario)) ?? 0) + montoDe(p));
  return total;
}

const redondear = (n) => Math.round(n * 100) / 100;
const campo = (valores, ...nombres) => {
  for (const n of nombres) {
    const k = Object.keys(valores).find((x) => normalizar(x).startsWith(normalizar(n)));
    if (k !== undefined) return String(valores[k] ?? '').trim();
  }
  return '';
};

// Cuotas mensuales iguales; la última lleva los centavos que sobran al dividir.
export function repartirCuotas(total, n, primera) {
  const valor = Math.floor((total / n) * 100 + 1e-6) / 100;
  return Array.from({ length: n }, (_, i) => ({ numero: i + 1, monto: i < n - 1 ? valor : redondear(total - valor * (n - 1)), fecha: sumarMeses(primera, i) }));
}

// Qué cuotas ya cubren los pagos y cuánto falta para la siguiente. null: la deuda no va en cuotas.
function cuotasDe(v, saldo) {
  const n = Number(campo(v, 'Cuotas'));
  const total = parseMonto(campo(v, 'Monto'));
  if (!Number.isInteger(n) || n < 2 || !(total > 0)) return null;
  let pagado = redondear(total - saldo);
  const lista = repartirCuotas(total, n, campo(v, 'Primera cuota')).map((c) => {
    const falta = redondear(Math.max(0, c.monto - Math.max(0, pagado)));
    pagado = redondear(pagado - c.monto);
    return { ...c, falta };
  });
  return { total: n, lista, siguiente: lista.find((c) => c.falta > 0) ?? null };
}

// Cada pestaña de deudas tiene sus columnas; aquí todas quedan como { quien, detalle, monto, aFavor }.
// Si la hoja trae «Saldo Pendiente», ya descontó los pagos que subieron y solo faltan los que esperan en el teléfono.
// Si no lo trae, se descuentan aquí todos, empezando por la deuda más vieja.
export function leerDeudas(tablas, pagos = []) {
  const grupos = new Map();
  const porSubir = pagosPorPersona(pagos.filter((p) => p.pendiente));
  const todos = pagosPorPersona(pagos);
  for (const t of tablas ?? []) {
    for (const f of t.filas ?? []) {
      const v = f.valores;
      const pagada = Boolean(t.pagado) && normalizar(v[t.estadoCol]) === normalizar(t.pagado);
      const saldo = campo(v, 'Saldo Pendiente');
      const debido = parseMonto(saldo || campo(v, 'Monto'));
      if (pagada || !(debido > 0)) continue;
      const cliente = campo(v, 'Cliente');
      const quien = cliente || campo(v, 'Acreedor', 'Persona') || 'Sin nombre';
      const tipo = campo(v, 'Tipo');
      const aFavor = Boolean(cliente) || /me debe/.test(normalizar(tipo));
      const bolsa = saldo ? porSubir : todos;
      const pago = aFavor ? 0 : Math.min(debido, bolsa.get(normalizar(quien)) ?? 0);
      if (pago) bolsa.set(normalizar(quien), bolsa.get(normalizar(quien)) - pago);
      const monto = Math.round((debido - pago) * 100) / 100;
      if (!(monto > 0)) continue;
      const clave = `${t.tab}|${normalizar(quien)}|${aFavor}`;
      const g = grupos.get(clave) ?? { quien, aFavor, monto: 0, partes: [] };
      g.monto = Math.round((g.monto + monto) * 100) / 100;
      g.partes.push({ tabla: t, fila: f, monto, pagado: redondear(parseMonto(campo(v, 'Monto')) - monto), cuotas: aFavor ? null : cuotasDe(v, monto), detalle: campo(v, 'Concepto') || tipo });
      grupos.set(clave, g);
    }
  }
  return [...grupos.values()].map((g) => ({
    ...g, detalle: g.partes.length > 1 ? `${g.partes.length} anotaciones` : g.partes[0].detalle,
    // Los pagos bajan primero la deuda más vieja: su cuota es la que toca.
    siguiente: g.partes[0].cuotas?.siguiente ?? null, cuotas: g.partes[0].cuotas?.total ?? 0,
  }));
}

// Lo que el taller pagó por Miguel menos lo que ya devolvió. Positivo: Miguel debe. null: sin datos del taller.
export function saldoConTaller(filasTaller) {
  const de = (lista, cat) => (lista ?? []).filter((f) => normalizar(f.categoria) === normalizar(cat));
  const pagado = de(filasTaller?.gastos, CATEGORIA_PRESTAMO_TALLER);
  const devuelto = de(filasTaller?.ingresos, CATEGORIA_DEVOLUCION);
  if (!pagado.length && !devuelto.length) return null;
  const total = (l) => l.reduce((t, f) => t + montoDe(f), 0);
  return Math.round((total(pagado) - total(devuelto)) * 100) / 100;
}
