import { el, poner } from './dom.js';
import { icono } from './iconos.js';
import {
  ESPACIOS, almacen, alCambiar, cuenta, cola, api, filasVisibles, sincronizar,
  anotar, deshacer, corregir, borrar, marcarPagada, textoError, NOMBRES,
} from './datos.js';
import { ajustarAlto } from './pantalla.js';
import { iniciarAnotar } from './anotar.js';
import { pintarAjustes } from './ajustes.js';
import { formatMonto, formatEntero, parseMonto, parseMontoTipeado } from './lib/money.js';
import { claveMes, claveMesDe, parseFecha, nombreMes, hoyIso, isoAFecha, fechaAIso } from './lib/dates.js';
import { resumenMes, mesesConDatos, ultimoMesConGastos, unirMovimientos, buscarFilas, porDia, montoDe, nombreCorto, partirCategoria } from './lib/summary.js';
import { leerDeudas, saldoConTaller, esPagoDeDeuda, CATEGORIA_PAGO, CATEGORIA_PRESTAMO_TALLER } from './lib/deudas.js';
import { nombresPersonas } from './lib/frecuentes.js';
import { canonizar, normalizar } from './lib/suggest.js';

const CORTA = 6;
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
const S = { esp: espacioInicial(), vista: 'inicio', mes: claveMesDe(new Date()), todas: false, busca: '', visibles: POR_PAGINA };
let ultimaSync = 0;

const esPersonal = () => S.esp === 'miguel';
const nombreMesAnio = (mes) => nombreMes(mes) + (mes.slice(0, 4) === String(new Date().getFullYear()) ? '' : ` de ${mes.slice(0, 4)}`);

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
  const r = resumenMes(filas, cuenta(S.esp).config?.presupuestos, S.mes);
  const actual = S.mes === hoy;
  const titular = !r.hayGastos ? `Sin gastos anotados en ${nombreMes(S.mes)}`
    : r.resto < 0 ? (esPersonal() ? `Gastaste ${bs(r.resto)} más de lo que ganaste` : `Salieron ${bs(r.resto)} más de lo que entró`)
    : esPersonal() ? `Te ${actual ? 'quedan' : 'quedaron'} ${bs(r.resto)}` : `Entraron ${bs(r.resto)} más de lo que salió`;
  poner($('cabecera'), titulo(titular), el('p', { class: 'totales' }, el('span', {}, `Entró ${bs(r.entro)}`), el('span', {}, `Salió ${bs(r.salio)}`)));

  const selector = el('select', { 'aria-label': 'Mes', onchange: (e) => { S.mes = e.target.value; S.todas = false; pintar(); $('hoja').scrollTop = 0; } },
    ...[...new Set([...mesesConDatos(filas), S.mes])].sort().reverse().map((m) => el('option', { value: m, selected: m === S.mes }, nombreMesAnio(m))));
  const mayor = r.categorias[0]?.total ?? 1;
  const visibles = S.todas ? r.categorias : r.categorias.slice(0, CORTA);
  const ultimo = ultimoMesConGastos(filas);
  const nota = (t) => el('p', { class: 'nota' }, t);
  poner($('hoja'),
    el('h2', { class: 'en-que' }, 'En qué se fue en ', el('span', { class: 'mes' }, el('span', { 'aria-hidden': 'true' }, nombreMesAnio(S.mes)), icono('bajar', 18), selector)),
    ...visibles.map((c) => el('button', {
      type: 'button', class: 'categoria', onclick: () => abrirCategoria(c.clave),
      'aria-label': `${c.nombre}, ${bs(c.total)}${c.exceso ? `, ${bs(c.exceso)} más que tu presupuesto` : ''}. Ver detalle`,
    }, el('span', { class: 'linea' }, el('span', {}, c.nombre), el('span', { class: 'monto' }, formatEntero(c.total))), barra(c.total - c.exceso, c.exceso, mayor))),
    r.categorias.length > CORTA && el('button', { type: 'button', class: 'enlace', onclick: () => { S.todas = !S.todas; pintar(); } }, S.todas ? 'Ver menos' : `Ver las ${r.categorias.length} categorías`),
    !r.hayGastos && !api(S.esp) && el('div', { class: 'vacio' }, el('p', {}, `Conecta la hoja de tu cuenta ${NOMBRES[S.esp].toLowerCase()} para ver tus gastos.`), el('button', { type: 'button', class: 'enlace', onclick: () => ir('ajustes') }, 'Conectar')),
    !r.hayGastos && api(S.esp) && el('div', { class: 'vacio' }, el('p', {}, 'Toca + para anotar un gasto.'), ultimo && ultimo !== S.mes && el('button', { type: 'button', class: 'enlace', onclick: () => { S.mes = ultimo; pintar(); } }, `Ver ${nombreMesAnio(ultimo)}`)),
    visibles.some((c) => c.exceso) && nota('En rojo, lo que pasó de tu presupuesto.'),
    r.sinSerIngreso.total > 0 && nota(`Aparte entraron ${bs(r.sinSerIngreso.total)} que no son ingreso: ${enLista(r.sinSerIngreso.partes)}.`),
    r.sinSerGasto.total > 0 && nota(`Aparte salieron ${bs(r.sinSerGasto.total)} que no son gasto: ${enLista(r.sinSerGasto.partes)}.`));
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
    ...deudas.map((d) => el(d.partes.length ? 'button' : 'div', { type: d.partes.length ? 'button' : null, class: 'movimiento', onclick: d.partes.length ? () => abrirDeuda(d) : null },
      el('span', { class: 'que' }, d.quien, el('small', {}, d.partes.length && d.aFavor ? `Te debe: ${d.detalle}` : d.detalle)),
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

function abrirCategoria(clave) {
  const r = resumenMes(filasVisibles(S.esp), cuenta(S.esp).config?.presupuestos, S.mes);
  const c = r.categorias.find((x) => x.clave === clave);
  if (!c) return;
  const parte = Math.round((c.total / r.salio) * 100);
  abrirPanel(c.nombre,
    el('p', { class: 'resumen-cat' }, el('b', {}, `Bs ${formatMonto(c.total)}`), el('small', {}, `${parte < 1 ? 'menos de 1' : parte}% de lo que salió en ${nombreMes(S.mes)}`)),
    c.tope !== null && barra(c.total - c.exceso, c.exceso, Math.max(c.total, c.tope)),
    c.tope !== null && el('p', { class: 'nota' }, c.exceso ? `${bs(c.exceso)} más que tu presupuesto de ${formatEntero(c.tope)}` : `Te quedan ${bs(c.tope - c.total)} de ${formatEntero(c.tope)}`),
    c.subs.length > 0 && el('h3', {}, 'Por tipo'),
    ...c.subs.map((s) => el('div', { class: 'categoria' }, el('span', { class: 'linea' }, el('span', {}, s.nombre), el('span', { class: 'monto' }, formatMonto(s.total))), barra(Math.max(0, s.total), 0, c.subs[0].total))),
    el('h3', {}, 'Del más caro al más barato'),
    ...[...c.filas].sort((a, b) => montoDe(b) - montoDe(a)).map((f) => filaMovimiento({ ...f, tipo: 'gasto' }, `${parseFecha(f.fecha).dia} de ${nombreMes(S.mes)}${partirCategoria(f.categoria).sub ? `, ${nombreCorto(f.categoria)}` : ''}`)));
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
  const monto = el('input', { type: 'text', inputmode: 'decimal', value: propio ? String(d.monto).replace('.', ',') : '' });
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

function abrirDeuda(d) {
  const esp = S.esp;
  const mensaje = el('p', { class: 'mensaje', role: 'status' });
  const alCerrarse = d.aFavor ? '' : ' sin anotar un pago';
  abrirPanel(d.quien, !d.aFavor && formularioPago(esp, d), ...d.partes.map(({ tabla, fila }) => el('div', { class: 'deuda' },
    el('dl', {}, ...Object.entries(fila.valores).filter(([, v]) => String(v ?? '').trim()).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])),
    tabla.editable && el('div', { class: 'acciones' }, botonDoble(`Marcar como ${String(tabla.pagado).toLowerCase()}${alCerrarse}`, 'Toca otra vez para confirmar', 'enlace', async (b) => {
      b.disabled = true;
      const error = await marcarPagada(esp, tabla, fila);
      if (error) { b.disabled = false; mensaje.textContent = textoError(error); return; }
      panel.close();
      avisarTexto('Deuda actualizada');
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
  S.todas = false;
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
    S.mes = claveMes(principal.entrada.fecha);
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
      if (S.mes === dia.slice(0, 7)) S.mes = hoyIso().slice(0, 7);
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
