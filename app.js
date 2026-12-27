import { el, poner } from './dom.js';
import { icono } from './iconos.js';
import {
  ESPACIOS, almacen, alCambiar, cuenta, cola, api, filasVisibles, sincronizar,
  anotar, deshacer, corregir, borrar, marcarPagada, crearDeuda, borrarDeuda, textoError, NOMBRES, LIMITE_FILAS,
} from './datos.js';
import { ajustarAlto } from './pantalla.js';
import { dona } from './dona.js';
import { partes, porciento, OTRAS } from './lib/partes.js';
import { iniciarAnotar } from './anotar.js';
import { pintarAjustes } from './ajustes.js';
import { nombrePeriodo, nombreMesAnio } from './lib/periodo.js';
import { formatMonto, formatEntero, parseMonto, parseMontoTipeado } from './lib/money.js';
import { claveMes, claveMesDe, parseFecha, hoyIso, isoAFecha, fechaAIso } from './lib/dates.js';
import { resumenMes, mesesConDatos, ultimoMesConGastos, unirMovimientos, buscarFilas, porDia, montoDe, nombreCorto, partirCategoria, esGasto as cuentaComoGasto } from './lib/summary.js';
import { leerDeudas, saldoConTaller, esPagoDeDeuda, CATEGORIA_PAGO, CATEGORIA_PRESTAMO_TALLER, CATEGORIA_PRESTAMO_RECIBIDO, repartirCuotas } from './lib/deudas.js';
import { nombresPersonas } from './lib/frecuentes.js';
import { canonizar, normalizar } from './lib/suggest.js';
import { nuevoId } from './lib/queue.js';

const POR_PAGINA = 60;
const METODOS = ['QR', 'Efectivo', 'Tarjeta', 'Transferencia'];
const $ = (id) => document.getElementById(id);
const bs = (n) => `Bs ${formatEntero(Math.abs(n))}`;

// Los últimos errores se guardan para el informe de diagnóstico.
const errores = [];
const anotarError = (m) => { errores.push(String(m ?? 'error').slice(0, 140)); if (errores.length > 5) errores.shift(); };
window.addEventListener('error', (e) => anotarError(e.message));
window.addEventListener('unhandledrejection', (e) => anotarError(e.reason?.message ?? e.reason));

// La dirección con ?espacio=metalcorplex abre directo en esa cuenta.
function espacioInicial() {
  const pedido = new URLSearchParams(location.search).get('espacio') ?? almacen.getItem('espacio');
  return ESPACIOS.includes(pedido) ? pedido : 'miguel';
}
const S = { esp: espacioInicial(), vista: 'inicio', meses: [claveMesDe(new Date())], todas: false, parte: null, por: 'categoria', busca: '', visibles: POR_PAGINA };
let ultimaSync = 0;

const esPersonal = () => S.esp === 'miguel';
// S.meses en null son todos los meses, también los que se anoten después.
const mesesElegidos = () => S.meses ?? mesesConDatos(filasVisibles(S.esp));
const enPeriodo = () => (S.meses ? nombrePeriodo(S.meses) : 'en todos los meses');
const elegirMeses = (meses) => { S.meses = meses; S.todas = false; S.parte = null; };
// El presupuesto es de un mes: con varios no se compara.
const resumen = () => { const meses = mesesElegidos(); return resumenMes(filasVisibles(S.esp), meses.length === 1 ? cuenta(S.esp).config?.presupuestos : {}, meses); };

// ---- Pintar ----
function pintar() {
  $('app').dataset.cuenta = S.esp;
  document.querySelector('meta[name="theme-color"]').content = esPersonal() ? '#003d96' : '#b5480f';
  document.querySelectorAll('[data-espacio]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.espacio === S.esp)));
  document.querySelectorAll('[data-vista]').forEach((b) => (b.dataset.vista === S.vista ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  pintarEstado();
  ({ inicio: pintarInicio, movs: pintarMovs, deudas: pintarDeudas, ajustes: () => {} })[S.vista]();
}

function pintarEstado() {
  const c = cuenta(S.esp);
  const lista = cola(S.esp).lista();
  const rechazadas = lista.filter((e) => e.rechazo).length;
  const texto = !api(S.esp) ? 'Sin conectar'
    : rechazadas ? 'Revisar'
    : c.cargando ? 'Actualizando'
    : c.error === 'red' ? 'Sin conexión'
    : c.error ? 'Revisar'
    : lista.length ? `${lista.length} por subir` : '';
  if ($('estado').textContent !== texto) $('estado').textContent = texto;
}

const enLista = (partes) => (partes.length === 1 ? partes[0].nombre : partes.map((p) => `${p.nombre} ${formatEntero(p.total)}`).join(', '));
const titulo = (texto) => el('h1', {}, texto);

function pintarInicio() {
  const filas = filasVisibles(S.esp);
  const hoy = claveMesDe(new Date());
  const r = resumen();
  const meses = mesesElegidos();
  const varios = meses.length > 1;
  const [preposicion, ...cuales] = enPeriodo().split(' ');
  const actual = meses[0] === hoy;
  const titular = !r.hayGastos ? `Sin gastos anotados ${enPeriodo()}`
    : r.resto < 0 ? (esPersonal() ? `Gastaste ${bs(r.resto)} más de lo que ganaste` : `Salieron ${bs(r.resto)} más de lo que entró`)
    : esPersonal() && varios ? `Ganaste ${bs(r.resto)} más de lo que gastaste`
    : esPersonal() ? `Te ${actual ? 'quedan' : 'quedaron'} ${bs(r.resto)}` : `Entraron ${bs(r.resto)} más de lo que salió`;
  poner($('cabecera'), titulo(titular), el('p', { class: 'totales' }, el('span', {}, `Entró ${bs(r.entro)}`), el('span', {}, `Salió ${bs(r.salio)}`)));

  const personas = S.por === 'persona';
  const lista = personas ? r.personas : r.categorias;
  const trozos = partes(lista);
  const elegida = trozos.find((p) => p.clave === S.parte) ?? trozos[0];
  const visibles = trozos.flatMap((p) => (p.clave === OTRAS && S.todas ? [p, ...p.resto] : [p]));
  const pestana = (por, texto) => el('button', { type: 'button', class: 'pestana', 'aria-pressed': String(S.por === por), onclick: () => { S.por = por; S.todas = false; S.parte = null; pintar(); } }, texto);
  const ultimo = ultimoMesConGastos(filas);
  const sinFecha = [...filas.gastos, ...filas.ingresos].filter((f) => !claveMes(f.fecha)).length;
  const nota = (t) => el('p', { class: 'nota' }, t);
  poner($('hoja'),
    el('h2', { class: 'en-que' }, personas ? 'Para quién fue ' : 'En qué se fue ', `${preposicion} `, el('button', { type: 'button', class: 'mes', 'aria-haspopup': 'dialog', onclick: abrirMeses }, cuales.join(' '), icono('bajar', 18))),
    r.hayGastos && el('div', { class: 'tipos por' }, pestana('categoria', 'Por categoría'), pestana('persona', 'Por persona')),
    elegida && dona(trozos, elegida, (p) => { S.parte = p.clave; pintar(); }),
    ...visibles.map((p) => filaParte(p, p === elegida, personas)),
    !r.hayGastos && !api(S.esp) && el('div', { class: 'vacio' }, el('p', {}, `Conecta la hoja de tu cuenta ${NOMBRES[S.esp].toLowerCase()} para ver tus gastos.`), el('button', { type: 'button', class: 'enlace', onclick: () => ir('ajustes') }, 'Conectar')),
    !r.hayGastos && api(S.esp) && el('div', { class: 'vacio' }, el('p', {}, 'Toca + para anotar un gasto.'), ultimo && !meses.includes(ultimo) && el('button', { type: 'button', class: 'enlace', onclick: () => { elegirMeses([ultimo]); pintar(); } }, `Ver ${nombreMesAnio(ultimo)}`)),
    varios && r.hayGastos && !personas && Object.values(cuenta(S.esp).config?.presupuestos ?? {}).some((v) => parseMonto(v) > 0) && nota('El presupuesto es mensual: elige un solo mes para compararlo.'),
    !S.meses && sinFecha > 0 && nota(`${sinFecha === 1 ? 'Un movimiento no se suma: su fecha está' : `${sinFecha} movimientos no se suman: su fecha está`} por corregir. ${sinFecha === 1 ? 'Sale' : 'Salen'} al principio de Movimientos.`),
    varios && (filas.gastos.length >= LIMITE_FILAS || filas.ingresos.length >= LIMITE_FILAS) && nota(`La app lee los últimos ${formatEntero(LIMITE_FILAS)} movimientos: lo más antiguo de tu hoja puede faltar en esta suma.`),
    r.sinSerIngreso.total > 0 && nota(`Aparte entraron ${bs(r.sinSerIngreso.total)} que no son ingreso: ${enLista(r.sinSerIngreso.partes)}.`),
    r.sinSerGasto.total > 0 && nota(`Aparte salieron ${bs(r.sinSerGasto.total)} que no son gasto: ${enLista(r.sinSerGasto.partes)}.`));
}

function filaParte(p, elegida, personas) {
  const otras = p.clave === OTRAS;
  const nombre = otras ? `Otras ${p.resto.length} ${personas ? 'personas' : 'categorías'}` : p.nombre;
  const pasadas = otras ? p.resto.filter((x) => x.exceso).length : 0;
  const alerta = p.exceso ? `${bs(p.exceso)} más que tu presupuesto` : pasadas && !S.todas ? `${pasadas} ${pasadas === 1 ? 'pasó' : 'pasaron'} su presupuesto` : '';
  const muestra = el('i', {});
  muestra.style.background = p.color;
  return el('button', {
    type: 'button', class: elegida ? 'parte elegida' : 'parte', 'aria-expanded': otras ? String(S.todas) : null,
    'aria-label': `${nombre}, ${bs(p.total)}, ${porciento(p.parte)}${alerta ? `, ${alerta}` : ''}.${otras ? '' : ' Ver detalle'}`,
    onclick: () => { if (otras) { S.todas = !S.todas; pintar(); } else if (personas) abrirPersona(p.clave); else abrirCategoria(p.clave); },
  }, muestra, el('span', { class: 'que' }, nombre, otras && icono('bajar', 18), alerta && el('small', { class: 'mal' }, alerta)), el('span', { class: 'monto' }, formatEntero(p.total)), el('small', {}, porciento(p.parte)));
}

function barra(dentro, fuera, total) {
  const parte = (n, clase) => {
    const s = el('span', { class: clase });
    s.style.width = `${(n / total) * 100}%`;
    return s;
  };
  return el('span', { class: 'raya' }, parte(dentro, 'dentro'), parte(fuera, 'fuera'));
}

function filaMovimiento(f, sub) {
  const n = montoDe(f);
  const suma = f.tipo === 'ingreso' ? n >= 0 : n < 0;
  return el('button', { type: 'button', class: 'movimiento', onclick: () => abrirMovimiento(f) },
    el('span', { class: 'que' }, String(f.descripcion ?? '').trim() || nombreCorto(f.categoria), el('small', {}, sub)),
    el('span', { class: suma ? 'monto suma' : 'monto' }, (suma ? '+' : '') + formatMonto(Math.abs(n))));
}

function pintarMovs() {
  poner($('cabecera'), titulo('Movimientos'));
  let caja = $('buscar');
  if (!caja) {
    caja = el('input', { id: 'buscar', type: 'search', placeholder: 'Buscar', 'aria-label': 'Buscar movimientos', autocomplete: 'off', oninput: (e) => { S.busca = e.target.value; S.visibles = POR_PAGINA; pintarLista(); } });
    poner($('hoja'), caja, el('div', { id: 'lista' }));
  }
  if (caja.value !== S.busca) caja.value = S.busca;
  pintarLista();
}

function pintarLista() {
  const encontradas = buscarFilas(unirMovimientos(filasVisibles(S.esp)), S.busca);
  let quedan = S.visibles;
  const nodos = [];
  for (const dia of porDia(encontradas)) {
    if (quedan <= 0) break;
    const filas = dia.filas.slice(0, quedan);
    quedan -= filas.length;
    nodos.push(el('h2', { class: 'dia' }, dia.titulo), ...filas.map((f) => filaMovimiento(f, nombreCorto(f.categoria) + (f.pendiente ? ', por subir' : ''))));
  }
  poner($('lista'), ...nodos,
    !nodos.length && el('p', { class: 'vacio' }, S.busca ? 'Nada coincide. Prueba con otra palabra o una categoría.' : 'Todavía no hay movimientos.'),
    encontradas.length > S.visibles && el('button', { type: 'button', class: 'enlace', onclick: () => { S.visibles += POR_PAGINA; pintarLista(); } }, 'Ver más'));
}

function pintarDeudas() {
  const deudas = leerDeudas(cuenta(S.esp).deudas, filasVisibles(S.esp).gastos.filter((f) => esPagoDeDeuda(S.esp, f)));
  const neto = esPersonal() ? saldoConTaller(filasVisibles('metalcorplex')) : null;
  if (neto) deudas.push({ quien: 'Taller', aFavor: neto < 0, monto: Math.abs(neto), detalle: neto > 0 ? 'Gastos que pagó por ti' : 'Te debe: le devolviste de más', partes: [] });
  const total = deudas.filter((d) => !d.aFavor).reduce((t, d) => t + d.monto, 0);
  poner($('cabecera'), titulo(total > 0 ? `${esPersonal() ? 'Debes' : 'El taller debe'} ${bs(total)}` : 'Sin deudas pendientes'));
  poner($('hoja'),
    api(S.esp) && el('button', { type: 'button', class: 'enlace', onclick: abrirNuevaDeuda }, 'Crear una deuda'),
    ...deudas.map((d) => el(d.partes.length ? 'button' : 'div', { type: d.partes.length ? 'button' : null, class: 'movimiento', onclick: d.partes.length ? () => abrirDeuda(d) : null },
      el('span', { class: 'que' }, d.quien, el('small', {}, d.partes.length && d.aFavor ? `Te debe: ${d.detalle}` : d.detalle), textoCuota(d)),
      el('span', { class: d.aFavor ? 'monto suma' : 'monto' }, (d.aFavor ? '+' : '') + formatMonto(d.monto)))),
    esPersonal() && el('p', { class: 'nota' }, 'Los préstamos van aquí: no cuentan como ingreso, y pagarlos no cuenta como gasto.'));
}

// ---- Panel inferior: detalle, corrección y deudas ----
const panel = $('panel');
function abrirPanel(nombre, ...hijos) {
  poner(panel, el('div', { class: 'panel-cabeza' }, el('h2', { id: 'panel-titulo' }, nombre), el('button', { type: 'button', class: 'cuadro', 'aria-label': 'Cerrar', onclick: () => panel.close() }, icono('cerrar'))), ...hijos);
  panel.setAttribute('aria-labelledby', 'panel-titulo');
  panel.dataset.cuenta = S.esp;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}

// Se marcan uno o varios meses, o todos. Nada cambia hasta tocar el botón.
function abrirMeses() {
  const lista = [...new Set([...mesesConDatos(filasVisibles(S.esp)), ...(S.meses ?? [])])].sort().reverse();
  const marcados = new Set(S.meses ?? lista);
  const aplicar = (meses) => { elegirMeses(meses); panel.close(); pintar(); $('hoja').scrollTop = 0; };
  const casilla = (alCambiar) => el('input', { type: 'checkbox', onchange: (e) => { alCambiar(e.target.checked); marcar(); } });
  const todos = casilla((si) => { marcados.clear(); if (si) lista.forEach((m) => marcados.add(m)); });
  const cajas = lista.map((m) => casilla((si) => { if (si) marcados.add(m); else marcados.delete(m); }));
  const ver = el('button', { type: 'button', class: 'principal', onclick: () => aplicar(marcados.size === lista.length && lista.length > 1 ? null : [...marcados].sort()) });
  function marcar() {
    const n = marcados.size;
    cajas.forEach((c, i) => { c.checked = marcados.has(lista[i]); });
    todos.checked = n === lista.length;
    todos.indeterminate = n > 0 && n < lista.length;
    ver.disabled = n === 0;
    ver.textContent = n === 0 ? 'Marca al menos un mes' : n === 1 ? `Ver ${nombreMesAnio([...marcados][0])}` : n === lista.length ? 'Ver todos los meses' : `Sumar ${n} meses`;
  }
  marcar();
  abrirPanel('Qué meses sumar',
    lista.length > 1 && el('label', { class: 'casilla' }, todos, 'Todos los meses'),
    ...lista.map((m, i) => el('div', { class: 'fila-mes' }, el('label', { class: 'casilla' }, cajas[i], el('span', {}, nombreMesAnio(m))),
      el('button', { type: 'button', class: 'enlace', 'aria-label': `Ver solo ${nombreMesAnio(m)}`, onclick: () => aplicar([m]) }, 'Solo este'))),
    el('div', { class: 'pie-meses' }, ver));
}

function abrirCategoria(clave) {
  const r = resumen();
  const c = r.categorias.find((x) => x.clave === clave);
  if (!c) return;
  abrirPanel(c.nombre,
    el('p', { class: 'resumen-cat' }, el('b', {}, `Bs ${formatMonto(c.total)}`), el('small', {}, `${parteDe(c.total, r.salio)} de lo que salió ${enPeriodo()}`)),
    c.tope !== null && barra(c.total - c.exceso, c.exceso, Math.max(c.total, c.tope)),
    c.tope !== null && el('p', { class: 'nota' }, c.exceso ? `${bs(c.exceso)} más que tu presupuesto de ${formatEntero(c.tope)}` : `Te quedan ${bs(c.tope - c.total)} de ${formatEntero(c.tope)}`),
    c.subs.length > 0 && el('h3', {}, 'Por tipo'),
    ...c.subs.map((s) => el('div', { class: 'categoria' }, el('span', { class: 'linea' }, el('span', {}, s.nombre), el('span', { class: 'monto' }, formatMonto(s.total))), barra(Math.max(0, s.total), 0, c.subs[0].total))),
    el('h3', {}, 'Del más caro al más barato'),
    ...[...c.filas].sort((a, b) => montoDe(b) - montoDe(a)).map((f) => filaMovimiento({ ...f, tipo: 'gasto' }, `${fechaLarga(f.fecha)}${partirCategoria(f.categoria).sub ? `, ${nombreCorto(f.categoria)}` : ''}`)));
}

const parteDe = (n, total) => { const p = Math.round((n / total) * 100); return `${p < 1 ? 'menos de 1' : p}%`; };

function abrirPersona(clave) {
  const r = resumen();
  const p = r.personas.find((x) => x.clave === clave);
  if (!p) return;
  abrirPanel(p.nombre,
    el('p', { class: 'resumen-cat' }, el('b', {}, `Bs ${formatMonto(p.total)}`), el('small', {}, `${parteDe(p.total, r.salio)} de lo que salió ${enPeriodo()}`)),
    el('h3', {}, 'En qué'),
    ...p.categorias.map((c) => el('div', { class: 'categoria' }, el('span', { class: 'linea' }, el('span', {}, c.nombre), el('span', { class: 'monto' }, formatMonto(c.total))), barra(c.total, 0, p.categorias[0].total))),
    el('h3', {}, 'Del más caro al más barato'),
    ...[...p.filas].sort((a, b) => montoDe(b) - montoDe(a)).map((f) => filaMovimiento({ ...f, tipo: 'gasto' }, `${fechaLarga(f.fecha)}, ${nombreCorto(f.categoria)}`)));
}

// Un botón que pide un segundo toque antes de hacer algo que no se puede deshacer.
function botonDoble(texto, confirmar, clase, accion) {
  const b = el('button', { type: 'button', class: clase, onclick: () => {
    if (b.dataset.listo) return accion(b);
    b.dataset.listo = '1';
    b.textContent = confirmar;
  } }, texto);
  return b;
}

const opciones = (lista, actual, nombre = (x) => String(x).trim()) => {
  const todas = lista.includes(actual) ? lista : [...lista, actual];
  return todas.map((v) => el('option', { value: v, selected: v === actual }, nombre(v) || 'Sin asignar'));
};

function abrirMovimiento(f) {
  const esp = S.esp;
  if (f.pendiente) {
    abrirPanel(f.descripcion || nombreCorto(f.categoria), el('p', { class: 'nota' }, 'Todavía no subió a tu hoja. Podrás corregirlo cuando suba, o quitarlo en Ajustes.'));
    return;
  }
  const { config } = cuenta(esp);
  const esGasto = f.tipo === 'gasto';
  const n = parseMonto(f.monto);
  const campo = (nombre, control) => el('label', { class: 'campo' }, nombre, control);
  const monto = el('input', { type: 'text', inputmode: 'decimal', value: Number.isNaN(n) ? '' : String(n).replace('.', ',') });
  const fecha = el('input', { type: 'date', value: fechaAIso(f.fecha) });
  const descripcion = el('input', { type: 'text', maxlength: 200, value: f.descripcion ?? '' });
  const categoria = el('select', {}, ...opciones((esGasto ? config?.categoriasGasto : config?.categoriasIngreso) ?? [], f.categoria, (c) => (partirCategoria(c).sub ? String(c).trim() : nombreCorto(c))));
  const persona = el('select', {}, ...opciones(['', ...nombresPersonas(config?.beneficiarios, [])], String(f.beneficiario ?? '').trim()));
  const metodo = el('select', {}, ...opciones(METODOS, f.metodo || 'QR'));
  const mensaje = el('p', { class: 'mensaje', role: 'status' });
  const terminar = async (tarea, exito) => {
    const botones = panel.querySelectorAll('.acciones button');
    botones.forEach((b) => { b.disabled = true; });
    mensaje.textContent = 'Guardando en tu hoja…';
    const error = await tarea();
    botones.forEach((b) => { b.disabled = false; });
    if (error) { mensaje.textContent = textoError(error); return; }
    panel.close();
    avisarTexto(exito);
  };
  const guardar = (e) => {
    e.preventDefault();
    const valor = Math.round(parseMontoTipeado(monto.value) * 100) / 100;
    if (!(valor > 0) || valor > 10000000) { mensaje.textContent = 'Escribe un monto mayor que 0 y de hasta 10.000.000.'; return; }
    if (!fecha.value) { mensaje.textContent = 'Elige una fecha.'; return; }
    terminar(() => corregir(esp, f, {
      tipo: f.tipo, fecha: isoAFecha(fecha.value), categoria: categoria.value, descripcion: descripcion.value.trim(), monto: valor,
      beneficiario: esGasto ? persona.value : '', metodo: esGasto ? metodo.value : '',
    }), 'Movimiento corregido');
  };
  // Un gasto que pagó el taller está en las dos hojas: corregirlo aquí no cambia el otro.
  const enTaller = esp === 'miguel' && esGasto && filasVisibles('metalcorplex').gastos.some((x) => normalizar(x.categoria) === normalizar(CATEGORIA_PRESTAMO_TALLER) && x.fecha === f.fecha && montoDe(x) === montoDe(f));
  abrirPanel(esGasto ? 'Corregir gasto' : 'Corregir ingreso', el('form', { autocomplete: 'off', onsubmit: guardar },
    el('div', { class: 'par' }, campo('Monto (Bs)', monto), campo('Fecha', fecha)),
    campo('Descripción', descripcion), campo('Categoría', categoria),
    esGasto && el('div', { class: 'par' }, campo('Para', persona), campo('Pago', metodo)),
    enTaller && el('p', { class: 'nota' }, 'Parece que este gasto también está en el taller. Si lo cambias aquí, cámbialo también allá.'),
    mensaje,
    el('div', { class: 'acciones' }, el('button', { type: 'submit', class: 'principal' }, 'Guardar cambios'),
      botonDoble('Borrar', 'Toca otra vez para borrarlo de tu hoja', 'enlace peligro', () => terminar(() => borrar(esp, f), 'Movimiento borrado')))));
}

// Pagar una parte o todo. Queda anotado como movimiento y el saldo baja solo.
function formularioPago(esp, d) {
  const categoria = canonizar(CATEGORIA_PAGO[esp], cuenta(esp).config?.categoriasGasto ?? []);
  if (!categoria) return null;
  const propio = esp === 'miguel';
  const campo = (nombre, control) => el('label', { class: 'campo' }, nombre, control);
  // En el taller la cuota del banco incluye intereses, así que no se propone un monto ni se limita al saldo.
  const monto = el('input', { type: 'text', inputmode: 'decimal', value: d.siguiente ? d.siguiente.falta.toFixed(2).replace('.', ',') : propio ? String(d.monto).replace('.', ',') : '' });
  const fecha = el('input', { type: 'date', value: hoyIso() });
  const metodo = el('select', {}, ...opciones(METODOS, 'QR'));
  const mensaje = el('p', { class: 'mensaje', role: 'status' });
  const guardar = (e) => {
    e.preventDefault();
    const valor = Math.round(parseMontoTipeado(monto.value) * 100) / 100;
    if (!(valor > 0) || valor > 10000000) { mensaje.textContent = 'Escribe un monto mayor que 0.'; return; }
    if (propio && valor > d.monto) { mensaje.textContent = `Debes Bs ${formatMonto(d.monto)}. El pago no puede ser mayor.`; return; }
    if (!fecha.value) { mensaje.textContent = 'Elige una fecha.'; return; }
    const refs = anotar([{ esp, entrada: { tipo: 'gasto', fecha: isoAFecha(fecha.value), categoria, beneficiario: d.quien, descripcion: `Pago a ${d.quien}`, monto: valor, metodo: metodo.value } }]);
    panel.close();
    avisarTexto(`Pago anotado: Bs ${formatMonto(valor)} a ${d.quien}`, () => alDeshacer(refs));
  };
  return el('form', { autocomplete: 'off', onsubmit: guardar },
    el('p', { class: 'resumen-cat' }, el('b', {}, `Bs ${formatMonto(d.monto)}`), el('small', {}, 'saldo pendiente')),
    el('div', { class: 'par' }, campo('Pago (Bs)', monto), campo('Fecha', fecha)), campo('Forma de pago', metodo),
    !propio && el('p', { class: 'nota' }, 'Si la cuota incluye intereses, el saldo real será algo mayor. Corrígelo en la hoja cuando el banco te lo confirme.'),
    mensaje, el('div', { class: 'acciones' }, el('button', { type: 'submit', class: 'principal' }, 'Anotar pago')));
}

const fechaLarga = (texto) => {
  const p = parseFecha(texto);
  return p ? `${p.dia} de ${nombreMesAnio(`${p.anio}-${String(p.mes).padStart(2, '0')}`)}` : '';
};
const yaPaso = (texto) => fechaAIso(texto) < hoyIso();

function textoCuota(d) {
  const c = d.siguiente;
  if (!c) return null;
  const tarde = c.fecha && yaPaso(c.fecha);
  return el('small', { class: tarde ? 'mal' : null }, `Cuota ${c.numero} de ${d.cuotas}: Bs ${formatMonto(c.falta)}${c.fecha ? `, ${tarde ? 'venció' : 'vence'} el ${fechaLarga(c.fecha)}` : ''}`);
}

const listaCuotas = (cuotas) => el('div', {}, el('h3', {}, 'Cuotas'),
  ...cuotas.lista.map((c) => el('div', { class: 'cuota' }, el('span', {}, `${c.numero}. ${fechaLarga(c.fecha) || 'Sin fecha'}`),
    el('span', { class: 'monto' }, formatMonto(c.monto)),
    el('small', { class: c.falta && c.fecha && yaPaso(c.fecha) ? 'mal' : null }, !c.falta ? 'Pagada' : c.falta < c.monto ? `Falta ${formatMonto(c.falta)}` : c.fecha && yaPaso(c.fecha) ? 'Vencida' : 'Pendiente'))));

// Crear una deuda. Según cómo empezó, también anota lo que hace falta para que el saldo y el gasto queden bien.
function abrirNuevaDeuda() {
  const esp = S.esp;
  const propio = esp === 'miguel';
  const { config, deudas, filas } = cuenta(esp);
  const prestamo = canonizar(CATEGORIA_PRESTAMO_RECIBIDO, config?.categoriasIngreso ?? []);
  const opcion = (lista) => lista.map(([v, t]) => el('option', { value: v }, t));
  const campo = (nombre, control) => el('label', { class: 'campo' }, nombre, control);
  const al = { onchange: () => ver(), oninput: () => ver() };
  const sentido = el('select', al, ...opcion(propio ? [['debo', 'Yo le debo'], ['deben', 'Me debe']] : [['debo', 'El taller le debe'], ['deben', 'Le debe al taller']]));
  const quien = el('input', { type: 'text', maxlength: 60, placeholder: 'Persona, tienda o banco' });
  const concepto = el('input', { type: 'text', maxlength: 200, placeholder: 'Por ejemplo, lentes' });
  const monto = el('input', { type: 'text', inputmode: 'decimal', ...al });
  const fecha = el('input', { type: 'date', value: hoyIso() });
  const origen = el('select', al, ...opcion([...(prestamo ? [['compra', 'Compré algo y lo pago después'], ['dinero', propio ? 'Me prestaron dinero' : 'Prestaron dinero al taller']] : []), ['nada', 'Es una deuda de antes']]));
  const categoria = el('select', {}, el('option', { value: '' }, 'Elegir'), ...(config?.categoriasGasto ?? []).filter(cuentaComoGasto).map((c) => el('option', { value: c }, String(c).trim())));
  const persona = el('select', {}, ...nombresPersonas(config?.beneficiarios, config?.beneficiarios?.length ? [] : filas.gastos).map((p) => el('option', { value: p }, p)));
  const cuotas = el('input', { type: 'text', inputmode: 'numeric', maxlength: 3, placeholder: '1', ...al });
  const limite = el('input', { type: 'date', ...al });
  const tipo = el('select', {}, ...opcion([['Préstamo Personal', 'Préstamo personal'], ['Crédito Bancario', 'Crédito bancario']]));
  const rotuloLimite = el('span', {});
  const zonaOrigen = campo('¿Cómo empezó?', origen);
  const zonaCompra = el('div', { class: 'par' }, campo('Categoría', categoria), campo('Para', persona));
  const zonaCuotas = campo('Cuotas', cuotas);
  const zonaTipo = campo('Tipo', tipo);
  const nota = el('p', { class: 'nota' });
  const mensaje = el('p', { class: 'mensaje', role: 'status' });
  const boton = el('button', { type: 'submit', class: 'principal' }, 'Crear deuda');
  const valor = () => Math.round(parseMontoTipeado(monto.value) * 100) / 100;
  const nCuotas = () => (sentido.value === 'debo' && cuotas.value.trim() ? Number(cuotas.value) : 1);

  function ver() {
    mensaje.textContent = '';
    const debo = sentido.value === 'debo';
    zonaOrigen.hidden = !debo;
    zonaCompra.hidden = !debo || origen.value !== 'compra';
    zonaCuotas.hidden = !debo;
    zonaTipo.hidden = propio || !debo;
    limite.parentElement.hidden = !propio && !debo;
    const n = nCuotas();
    rotuloLimite.textContent = n > 1 ? 'Primera cuota' : 'Fecha límite (opcional)';
    const partes = [];
    if (n > 1 && Number.isInteger(n) && n <= 120 && valor() > 0) {
      const lista = repartirCuotas(valor(), n, isoAFecha(limite.value || hoyIso()));
      partes.push(`${n} cuotas mensuales de Bs ${formatMonto(lista[0].monto)}, sin intereses${limite.value ? `. La última, el ${fechaLarga(lista[n - 1].fecha)}` : ''}.`);
    }
    partes.push(!debo ? 'Solo se guarda la deuda. No cambia el saldo.'
      : origen.value === 'compra' ? 'El gasto cuenta entero en el mes de la compra. Al pagarlo, baja el saldo y no se suma otra vez como gasto.'
      : origen.value === 'dinero' ? 'El dinero entra al saldo como préstamo, no como ingreso.'
      : 'Escribe lo que falta pagar. Solo se guarda la deuda: no cambia el saldo ni tus gastos.');
    nota.textContent = partes.join(' ');
  }

  let intento = { datos: '', id: '' };
  async function guardar(e) {
    e.preventDefault();
    const debo = sentido.value === 'debo';
    const n = nCuotas();
    const compra = debo && origen.value === 'compra';
    const nombre = quien.value.trim();
    const falla = !nombre ? 'Escribe con quién es la deuda.'
      : !(valor() > 0) || valor() > 10000000 ? 'Escribe un monto mayor que 0 y de hasta 10.000.000.'
      : !fecha.value ? 'Elige una fecha.'
      : compra && !categoria.value ? 'Elige la categoría de la compra.'
      : !Number.isInteger(n) || n < 1 || n > 120 ? 'Las cuotas van de 1 a 120.'
      : n > 1 && !limite.value ? 'Elige la fecha de la primera cuota.' : '';
    if (falla) { mensaje.textContent = falla; return; }
    // El mismo nombre que ya usa la hoja, para que los pagos se junten bien.
    const conocidos = [...leerDeudas(deudas).map((d) => d.quien), ...nombresPersonas(config?.beneficiarios, [])];
    const deuda = {
      sentido: sentido.value, quien: canonizar(nombre, conocidos) ?? nombre, concepto: concepto.value.trim(), monto: valor(), fecha: isoAFecha(fecha.value),
      limite: limite.value && !limite.parentElement.hidden ? isoAFecha(limite.value) : '', cuotas: n > 1 ? n : 0, tipo: tipo.value,
    };
    const movimientos = [];
    const detalle = deuda.concepto || `Deuda con ${deuda.quien}`;
    if (compra) movimientos.push({ tipo: 'gasto', fecha: deuda.fecha, categoria: categoria.value, beneficiario: persona.value, descripcion: detalle, monto: deuda.monto, metodo: '' });
    if (debo && origen.value !== 'nada') movimientos.push({ tipo: 'ingreso', fecha: deuda.fecha, categoria: prestamo, beneficiario: '', descripcion: compra ? `A crédito, ${deuda.quien}: ${detalle}` : `Préstamo de ${deuda.quien}`, monto: deuda.monto, metodo: '' });
    // Si se cortó la señal y se reintenta lo mismo, el mismo identificador evita que quede dos veces.
    const datos = JSON.stringify(deuda);
    if (intento.datos !== datos) intento = { datos, id: nuevoId() };
    boton.disabled = true;
    mensaje.textContent = 'Guardando en tu hoja…';
    const error = await crearDeuda(esp, { id: intento.id, ...deuda }, movimientos);
    boton.disabled = false;
    if (error) { mensaje.textContent = error === 'accion' ? 'Falta actualizar el puente de esta cuenta en Google para crear deudas desde aquí.' : textoError(error); return; }
    panel.close();
    avisarTexto(`Deuda creada: Bs ${formatMonto(deuda.monto)}, ${deuda.quien}`);
  }

  abrirPanel('Crear una deuda', el('form', { autocomplete: 'off', onsubmit: guardar },
    el('div', { class: 'par' }, campo('¿Quién debe?', sentido), campo('Con quién', quien)),
    el('div', { class: 'par' }, campo('Monto (Bs)', monto), campo('Fecha', fecha)),
    campo('Concepto', concepto), zonaOrigen, zonaCompra, zonaTipo,
    el('div', { class: 'par' }, zonaCuotas, el('label', { class: 'campo' }, rotuloLimite, limite)),
    nota, mensaje, el('div', { class: 'acciones' }, boton)));
  ver();
}

function abrirDeuda(d) {
  const esp = S.esp;
  const mensaje = el('p', { class: 'mensaje', role: 'status' });
  const alCerrarse = d.aFavor ? '' : ' sin anotar un pago';
  abrirPanel(d.quien, !d.aFavor && formularioPago(esp, d), ...d.partes.map(({ tabla, fila, cuotas, pagado }) => el('div', { class: 'deuda' },
    cuotas && listaCuotas(cuotas),
    el('dl', {}, ...Object.entries(fila.valores).filter(([, v]) => String(v ?? '').trim()).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])),
    tabla.editable && el('div', { class: 'acciones' }, botonDoble(`Marcar como ${String(tabla.pagado).toLowerCase()}${alCerrarse}`, 'Toca otra vez para confirmar', 'enlace', async (b) => {
      b.disabled = true;
      const error = await marcarPagada(esp, tabla, fila);
      if (error) { b.disabled = false; mensaje.textContent = textoError(error); return; }
      panel.close();
      avisarTexto('Deuda actualizada');
    })),
    // Con pagos ya hechos no se ofrece borrar: el pago quedaría sin deuda.
    !(pagado > 0) && el('div', { class: 'acciones' }, botonDoble('Borrar esta deuda', 'Toca otra vez para borrarla de tu hoja', 'enlace peligro', async (b) => {
      b.disabled = true;
      const error = await borrarDeuda(esp, tabla, fila);
      if (error) { b.disabled = false; mensaje.textContent = error === 'accion' ? 'Falta actualizar el puente de esta cuenta en Google para borrar deudas desde aquí.' : textoError(error); return; }
      panel.close();
      avisarTexto('Deuda borrada. Si anotó una compra o un préstamo, bórralo en Movimientos.');
    })))), mensaje);
}

// ---- Avisos ----
let reloj = 0;
function avisarTexto(texto, accion = null) {
  clearTimeout(reloj);
  poner($('aviso'), el('span', {}, texto), accion && el('button', { type: 'button', onclick: accion }, 'Deshacer'));
  $('aviso').hidden = false;
  reloj = setTimeout(() => { $('aviso').hidden = true; }, accion ? 10000 : 5000);
}

async function alDeshacer(refs) {
  avisarTexto('Deshaciendo…');
  const fallos = (await Promise.all(refs.map(async (r) => ({ esp: r.esp, error: await deshacer(r) })))).filter((x) => x.error);
  avisarTexto(fallos.length ? `No se pudo quitar de ${fallos.map((x) => NOMBRES[x.esp]).join(' ni ')}. Bórralo en Movimientos.` : 'Anotación deshecha');
}

// ---- Navegación ----
function ir(vista) {
  S.vista = vista;
  S.busca = '';
  S.visibles = POR_PAGINA;
  poner($('hoja'));
  if (vista === 'ajustes') {
    poner($('cabecera'), titulo('Ajustes'));
    pintarAjustes($('hoja'), { errores, estado: () => $('estado').textContent || 'Al día', esp: () => S.esp });
  }
  pintar();
  $('hoja').scrollTop = 0;
}

function cambiarCuenta(esp) {
  S.esp = esp;
  almacen.setItem('espacio', esp);
  S.todas = false; S.parte = null;
  $('aviso').hidden = true;
  ir(S.vista);
}

const anotador = iniciarAnotar($('anotar'), {
  alCerrar: () => mostrarAnotar(false),
  alGuardar: (refs, texto) => {
    mostrarAnotar(false);
    const principal = refs[0];
    S.esp = principal.esp;
    almacen.setItem('espacio', S.esp);
    const mes = claveMes(principal.entrada.fecha);
    if (!mesesElegidos().includes(mes)) elegirMeses([mes]);
    ir('inicio');
    avisarTexto(texto, () => alDeshacer(refs));
  },
});
function mostrarAnotar(si) {
  $('anotar').hidden = !si;
  $('base').inert = si;
  $('aviso').hidden = true;
  if (si) anotador.abrir(S.esp); else $('ir-anotar').focus({ preventScroll: true });
}

function sincronizarTodo() {
  ultimaSync = Date.now();
  sincronizar(S.esp);
  for (const esp of ESPACIOS) if (esp !== S.esp) sincronizar(esp);
}

function iniciar() {
  ajustarAlto();
  window.addEventListener('resize', ajustarAlto);
  for (const b of document.querySelectorAll('[data-vista]')) {
    b.prepend(icono(b.dataset.vista));
    b.addEventListener('click', () => ir(b.dataset.vista));
  }
  document.querySelector('.mas').append(icono('mas'));
  $('ir-ajustes').append(icono('ajustes'), el('span', { class: 'sr' }, 'Ajustes'));
  $('ir-ajustes').addEventListener('click', () => ir('ajustes'));
  $('ir-anotar').addEventListener('click', () => mostrarAnotar(true));
  document.querySelectorAll('[data-espacio]').forEach((b) => b.addEventListener('click', () => cambiarCuenta(b.dataset.espacio)));
  panel.addEventListener('click', (e) => { if (e.target === panel) panel.close(); });

  // Primero lo guardado en el teléfono; la hoja se consulta después.
  pintar();
  alCambiar(() => { pintar(); anotador.alLlegarDatos(); });
  sincronizarTodo();

  window.addEventListener('online', sincronizarTodo);
  let dia = hoyIso();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    // Si la app quedó abierta de un mes para otro, Inicio pasa al mes nuevo.
    if (hoyIso() !== dia) {
      if (S.meses?.length === 1 && S.meses[0] === dia.slice(0, 7)) S.meses = [hoyIso().slice(0, 7)];
      dia = hoyIso();
      pintar();
    }
    if (Date.now() - ultimaSync > 60000) sincronizarTodo();
  });

  if ('serviceWorker' in navigator) {
    const habia = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.register('sw.js').catch(() => {});
    // Versión nueva: se recarga sola, salvo que estés escribiendo algo.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (habia && $('anotar').hidden && !panel.open && S.vista !== 'ajustes') location.reload();
    });
  }
}
iniciar();
