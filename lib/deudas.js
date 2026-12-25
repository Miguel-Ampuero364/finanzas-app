import { parseMonto } from './money.js';
import { normalizar } from './suggest.js';
import { montoDe } from './summary.js';

export const CATEGORIA_PRESTAMO_TALLER = 'Préstamo a Miguel';
const CATEGORIA_DEVOLUCION = 'Devolución de Miguel';

const campo = (valores, ...nombres) => {
  for (const n of nombres) {
    const k = Object.keys(valores).find((x) => normalizar(x).startsWith(normalizar(n)));
    if (k !== undefined) return String(valores[k] ?? '').trim();
  }
  return '';
};

// Cada pestaña de deudas tiene sus columnas; aquí todas quedan como { quien, detalle, monto, aFavor }.
export function leerDeudas(tablas) {
  const grupos = new Map();
  for (const t of tablas ?? []) {
    for (const f of t.filas ?? []) {
      const v = f.valores;
      const pagada = Boolean(t.pagado) && normalizar(v[t.estadoCol]) === normalizar(t.pagado);
      const monto = parseMonto(campo(v, 'Saldo Pendiente') || campo(v, 'Monto'));
      if (pagada || !(monto > 0)) continue;
      const cliente = campo(v, 'Cliente');
      const quien = cliente || campo(v, 'Acreedor', 'Persona') || 'Sin nombre';
      const tipo = campo(v, 'Tipo');
      const aFavor = Boolean(cliente) || /me debe/.test(normalizar(tipo));
      const clave = `${t.tab}|${normalizar(quien)}|${aFavor}`;
      const g = grupos.get(clave) ?? { quien, aFavor, monto: 0, partes: [] };
      g.monto = Math.round((g.monto + monto) * 100) / 100;
      g.partes.push({ tabla: t, fila: f, monto, detalle: campo(v, 'Concepto') || tipo });
      grupos.set(clave, g);
    }
  }
  return [...grupos.values()].map((g) => ({
    ...g, detalle: g.partes.length > 1 ? `${g.partes.length} anotaciones` : g.partes[0].detalle,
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
