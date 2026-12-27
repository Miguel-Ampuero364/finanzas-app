// Datos de las dos cuentas: lo guardado en el teléfono, la cola por subir y la conversación con el puente.
import { nombreNuevo } from './lib/renombradas.js';
import { crearApi, ErrorDeRed } from './lib/api.js';
import { crearCola, nuevoId, enviarPendientes, recuperarRechazadas } from './lib/queue.js';
import { filaNueva, conAgregado, conEdicion, conBorrado, esperadoDe, mismoMovimiento } from './lib/movimientos.js';
import { formatMonto } from './lib/money.js';
import { esPagoDeDeuda } from './lib/deudas.js';

export const LIMITE_FILAS = 1000;
export const ESPACIOS = ['miguel', 'metalcorplex'];
export const NOMBRES = { miguel: 'Personal', metalcorplex: 'Taller' };
export const ERRORES = {
  clave: 'La clave no es correcta. Revísala en Ajustes.',
  categoria: 'Esa categoría ya no existe en la hoja.',
  fecha: 'La hoja no aceptó la fecha.',
  monto: 'La hoja no aceptó el monto.',
  tipo: 'La hoja no aceptó el tipo.',
  id: 'La hoja no aceptó el identificador.',
  interno: 'La hoja tuvo un problema. Se reintentará.',
  cambio: 'Esa fila cambió en la hoja. Ya se actualizó: vuelve a intentarlo.',
  fila: 'Esa fila ya no existe en la hoja.',
  accion: 'La conexión de esta cuenta es de una versión anterior y no sabe hacer eso.',
  red: 'Sin conexión. Inténtalo cuando tengas señal.',
  existe: 'Ya hay una deuda pendiente con ese nombre. Ponle otro, por ejemplo con un 2 al final.',
  columna: 'A la pestaña de deudas de tu hoja le falta una columna.',
  config: 'Conecta esta cuenta en Ajustes.',
};
export const textoError = (codigo) => ERRORES[codigo] ?? 'La hoja respondió con un error.';

// ---- Almacenamiento local, con respaldo en memoria ----
const memoria = new Map();
export const almacen = {
  getItem(k) {
    if (memoria.has(k)) return memoria.get(k);
    try { return localStorage.getItem(k); } catch { return null; }
  },
  setItem(k, v) {
    try { localStorage.setItem(k, v); memoria.delete(k); } catch { memoria.set(k, v); }
  },
};
export const leerJson = (k, defecto) => {
  try { return JSON.parse(almacen.getItem(k) ?? 'null') ?? defecto; } catch { return defecto; }
};
export const guardarJson = (k, v) => almacen.setItem(k, JSON.stringify(v));

// ---- Estado por cuenta ----
const cuentas = {};
const oyentes = [];
export const alCambiar = (fn) => oyentes.push(fn);
const avisar = () => oyentes.forEach((fn) => fn());

function cargar(esp) {
  const c = (que, defecto) => leerJson(`cache:${esp}:${que}`, defecto);
  cuentas[esp] = {
    ...cuentas[esp],
    config: c('config', null), filas: c('filas', { gastos: [], ingresos: [] }),
    deudas: c('deudas', []), fijos: c('fijos', { gastos: [], ingresos: [] }),
  };
}
for (const esp of ESPACIOS) {
  cuentas[esp] = { cargando: false, error: null };
  cargar(esp);
}
export const cuenta = (esp) => cuentas[esp];
export const cola = (esp) => crearCola(almacen, `cola:${esp}`);
export const ajustes = (esp) => leerJson(`ajustes:${esp}`, { url: '', token: '' });
export function api(esp) {
  const a = ajustes(esp);
  return a.url && a.token ? crearApi({ url: a.url, token: a.token }) : null;
}

// Lo de la hoja más lo que todavía no subió, para que lo anotado se vea al instante.
export function filasVisibles(esp) {
  const { gastos, ingresos } = cuentas[esp].filas;
  const extra = cola(esp).pendientes().map((e) => ({ ...filaNueva(e, null), tipo: e.tipo, pendiente: true }));
  return {
    gastos: [...gastos, ...extra.filter((e) => e.tipo === 'gasto')],
    ingresos: [...ingresos, ...extra.filter((e) => e.tipo === 'ingreso')],
  };
}

// Una operación a la vez por cuenta: así una anotación nunca se manda dos veces en paralelo.
const turnos = {};
function enTurno(esp, fn) {
  const turno = (turnos[esp] ?? Promise.resolve()).then(fn, fn);
  turnos[esp] = turno.catch(() => {});
  return turno;
}

// Fila en la que quedó cada anotación de esta sesión, para poder deshacerla.
const enviadas = new Map();
const guardarFilas = (esp, filas) => { guardarJson(`cache:${esp}:filas`, filas); cargar(esp); };

// Una anotación de la cola que ya figura en la hoja, aunque con otra categoría: se guardó, pero la respuesta no llegó al teléfono.
export const yaEnHoja = (esp, e) => cuentas[esp].filas[e.tipo === 'gasto' ? 'gastos' : 'ingresos'].some((f) => mismoMovimiento({ ...f, categoria: e.categoria }, e));

async function subir(esp, puente) {
  let releer = false;
  const renombrar = (entrada) => nombreNuevo(esp, entrada.tipo, entrada.categoria);
  recuperarRechazadas(cola(esp), renombrar, (e) => yaEnHoja(esp, e));
  const envio = await enviarPendientes(cola(esp), puente, (entrada, r) => {
    // Un pago baja el saldo de la deuda en la hoja: hay que volver a leerlo.
    if (!r.fila || esPagoDeDeuda(esp, entrada)) releer = true;
    if (!r.fila) return;
    enviadas.set(entrada.id, { esp, tipo: entrada.tipo, fila: r.fila });
    guardarFilas(esp, conAgregado(cuentas[esp].filas, entrada.tipo, filaNueva(entrada, r.fila)));
  }, renombrar);
  cuentas[esp].error = envio.error === 'puente' ? 'interno' : envio.error;
  return releer;
}

async function releerTodo(esp, puente) {
  try {
    // Los fijos son un extra: si el puente es viejo o falla, el resto sigue igual.
    const [cfg, filas, deudas, fijos] = await Promise.all([puente.configuracion(), puente.filas(LIMITE_FILAS), puente.deudas(), puente.fijos().catch(() => null)]);
    if (!cfg.ok) { cuentas[esp].error = cfg.error; return; }
    guardarJson(`cache:${esp}:config`, cfg.config);
    if (filas.ok) guardarJson(`cache:${esp}:filas`, filas.rows);
    if (deudas.ok) guardarJson(`cache:${esp}:deudas`, deudas.debts);
    if (fijos?.ok) guardarJson(`cache:${esp}:fijos`, fijos.fijos);
    if (!filas.ok) cuentas[esp].error ??= filas.error;
    cargar(esp);
  } catch (e) {
    cuentas[esp].error = e instanceof ErrorDeRed ? 'red' : 'interno';
  }
}

function conCarga(esp, fn) {
  return enTurno(esp, async () => {
    const puente = api(esp);
    if (!puente) { cuentas[esp].error = null; avisar(); return; }
    cuentas[esp].cargando = true;
    avisar();
    try { await fn(puente); } finally {
      cuentas[esp].cargando = false;
      avisar();
    }
  });
}

export const sincronizar = (esp) => conCarga(esp, async (puente) => {
  await subir(esp, puente);
  await releerTodo(esp, puente);
});

// Tras anotar solo se sube lo nuevo; no hace falta releer toda la hoja.
const subirNuevas = (esp) => conCarga(esp, async (puente) => {
  if (await subir(esp, puente)) await releerTodo(esp, puente);
});

// lista: [{ esp, entrada }]. Primero se guarda todo en el teléfono y después se sube.
export function anotar(lista) {
  const refs = lista.map(({ esp, entrada }) => {
    const id = nuevoId();
    cola(esp).agregar({ id, ...entrada });
    return { esp, id, entrada };
  });
  for (const { esp } of refs) subirNuevas(esp);
  avisar();
  return refs;
}

function quitarFila(esp, tipo, fila) {
  guardarFilas(esp, conBorrado(cuentas[esp].filas, tipo, fila));
  for (const [id, d] of enviadas) {
    if (d.esp !== esp || d.tipo !== tipo) continue;
    if (d.fila === fila) enviadas.delete(id);
    else if (d.fila > fila) d.fila -= 1;
  }
}

const releerSiEsPago = (esp, ...filas) => { if (filas.some((f) => esPagoDeDeuda(esp, f))) sincronizar(esp); };

// Devuelve null si se deshizo, o el código del error.
export function deshacer({ esp, id, entrada }) {
  return enTurno(esp, async () => {
    if (cola(esp).lista().some((e) => e.id === id)) { cola(esp).quitar(id); avisar(); return null; }
    const donde = enviadas.get(id);
    const lista = cuentas[esp].filas[entrada.tipo === 'gasto' ? 'gastos' : 'ingresos'];
    const fila = donde && lista.find((f) => f.fila === donde.fila);
    if (!fila || !mismoMovimiento(fila, entrada)) return 'fila';
    return cambiar(esp, conFila(esp, { ...fila, tipo: entrada.tipo }, (p, esperado) => p.borrar(entrada.tipo, fila.fila, esperado)), () => { quitarFila(esp, entrada.tipo, fila.fila); releerSiEsPago(esp, entrada); });
  });
}

async function cambiar(esp, llamada, aplicar) {
  const puente = api(esp);
  if (!puente) return 'config';
  try {
    const r = await llamada(puente);
    if (r.ok) { aplicar(); avisar(); return null; }
    if (r.error === 'cambio' || r.error === 'fila') sincronizar(esp);
    return r.error ?? 'interno';
  } catch { return 'red'; }
}

// El puente exige el texto tal como se ve en la hoja, y lo guardado en el teléfono puede llevar otro formato.
// Si no coincide, se lee la fila: solo se insiste si es el mismo movimiento.
const conFila = (esp, f, llamada) => async (puente) => {
  const r = await llamada(puente, esperadoDe(f));
  if (r.ok || r.error !== 'cambio') return r;
  const leidas = await puente.filas(LIMITE_FILAS);
  const actual = leidas.ok && leidas.rows[f.tipo === 'gasto' ? 'gastos' : 'ingresos'].find((x) => x.fila === f.fila);
  return actual && mismoMovimiento(actual, f) ? llamada(puente, esperadoDe(actual)) : r;
};

export const corregir = (esp, f, entrada) => enTurno(esp, () => cambiar(
  esp, conFila(esp, f, (p, esperado) => p.actualizar(f.tipo, f.fila, esperado, entrada)),
  () => { guardarFilas(esp, conEdicion(cuentas[esp].filas, f.tipo, f.fila, filaNueva(entrada, f.fila))); releerSiEsPago(esp, f, entrada); },
));
export const borrar = (esp, f) => enTurno(esp, () => cambiar(
  esp, conFila(esp, f, (p, esperado) => p.borrar(f.tipo, f.fila, esperado)), () => { quitarFila(esp, f.tipo, f.fila); releerSiEsPago(esp, f); },
));
export const marcarPagada = (esp, tabla, fila) => enTurno(esp, () => cambiar(
  esp, (p) => p.marcarDeuda(tabla.tab, fila.fila, fila.valores), () => sincronizar(esp),
));
// Primero la deuda en la hoja; solo si se guardó se anotan los movimientos que la acompañan.
export async function crearDeuda(esp, deuda, movimientos) {
  const error = await enTurno(esp, () => cambiar(esp, (p) => p.crearDeuda(deuda), () => {}));
  if (error) return error;
  if (movimientos.length) anotar(movimientos.map((entrada) => ({ esp, entrada })));
  sincronizar(esp);
  return null;
}
export const borrarDeuda = (esp, tabla, fila) => enTurno(esp, () => cambiar(
  esp, (p) => p.borrarDeuda(tabla.tab, fila.fila, fila.valores), () => { sincronizar(esp); },
));
export const quitarDeCola = (esp, id) => { cola(esp).quitar(id); avisar(); };
export const textoCola = (e) => `${e.descripcion || e.categoria.trim()}, Bs ${formatMonto(e.monto)}`;
