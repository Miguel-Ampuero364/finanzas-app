// Pantalla Anotar: monto, categoría y guardar.
import { el, poner } from './dom.js';
import { icono } from './iconos.js';
import { cuenta, filasVisibles, api, anotar, NOMBRES } from './datos.js';
import { pulsar, valorDe, verMonto } from './lib/teclado.js';
import { formatMonto, parseMonto } from './lib/money.js';
import { hoyIso, isoAFecha, nombreMes } from './lib/dates.js';
import { nombreCorto, ordenarCategorias } from './lib/summary.js';
import { CATEGORIA_PRESTAMO_TALLER } from './lib/deudas.js';
import { fijosParaMostrar } from './lib/fijos.js';
import { frecuentes, nombresPersonas } from './lib/frecuentes.js';
import { canonizar, normalizar, sugerir } from './lib/suggest.js';

const METODOS = ['QR', 'Efectivo', 'Tarjeta', 'Transferencia'];
const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'x'];
const POR_HOJA = 8;

export function iniciarAnotar(raiz, { alCerrar, alGuardar }) {
  let esp = 'miguel';
  let A = {};
  const limpio = () => ({ tipo: 'gasto', monto: '', cat: null, desc: '', fecha: hoyIso(), persona: null, metodo: 'QR', pago: false, hoja: 0, catAMano: false, sugiriendo: false });
  const partes = {
    arriba: el('div', { class: 'arriba' }), monto: el('div', { class: 'monto-grande', 'aria-live': 'polite' }),
    desc: el('input', { type: 'text', class: 'desc', maxlength: 200, placeholder: '¿En qué? (opcional)', 'aria-label': 'Descripción opcional', autocomplete: 'off', enterkeyhint: 'done' }),
    cats: el('div', { class: 'cats' }), opciones: el('div', { class: 'opciones' }),
    teclas: el('div', { class: 'teclas' }, ...TECLAS.map((k) => el('button', { type: 'button', 'aria-label': k === 'x' ? 'Borrar' : k === ',' ? 'Coma' : k, onclick: () => { A.monto = pulsar(A.monto, k); pintar(); } }, k === 'x' ? icono('borrar') : k))),
    guardar: el('button', { type: 'button', class: 'principal', onclick: () => guardar() }),
  };
  poner(raiz, partes.arriba, el('div', { class: 'centro' }, partes.monto, partes.desc), partes.cats, partes.opciones, partes.teclas, partes.guardar);

  const categorias = () => {
    const c = cuenta(esp).config;
    const filas = cuenta(esp).filas;
    return A.tipo === 'gasto' ? ordenarCategorias(c?.categoriasGasto ?? [], filas.gastos) : ordenarCategorias(c?.categoriasIngreso ?? [], filas.ingresos);
  };
  const personas = () => nombresPersonas(cuenta(esp).config?.beneficiarios, cuenta(esp).config?.beneficiarios?.length ? [] : cuenta(esp).filas.gastos);
  // En el taller, la persona de la última vez que se usó esa categoría; en la personal, la primera de la lista.
  function personaActual() {
    const lista = personas();
    if (A.persona !== null) return A.persona;
    const ultima = esp === 'metalcorplex' && A.cat ? [...cuenta(esp).filas.gastos].reverse().find((f) => f.categoria === A.cat) : null;
    return canonizar(ultima?.beneficiario ?? '', lista) ?? lista[0] ?? '';
  }
  const categoriaDelTaller = () => (api('metalcorplex') ? canonizar(CATEGORIA_PRESTAMO_TALLER, cuenta('metalcorplex').config?.categoriasGasto ?? []) : null);

  function sugerencias() {
    const t = normalizar(A.desc);
    const filas = filasVisibles(esp);
    const vistos = new Set();
    return [
      ...fijosParaMostrar(cuenta(esp).fijos, filas).filter((f) => !f.hecho).map((f) => ({ ...f, descripcion: f.concepto })),
      ...frecuentes(filas.gastos, 40).map((f) => ({ ...f, tipo: 'gasto', monto: parseMonto(f.monto) })),
    ].filter((s) => {
      const clave = normalizar(s.descripcion);
      if (s.tipo !== A.tipo || !(s.monto > 0) || vistos.has(clave) || !clave.includes(t)) return false;
      vistos.add(clave);
      return true;
    }).slice(0, 4);
  }
  function usar(s) {
    const lista = categorias();
    A.desc = s.descripcion;
    A.cat = canonizar(s.categoria, lista) ?? A.cat;
    A.catAMano = true;
    if (!A.monto) A.monto = String(s.monto).replace('.', ',');
    if (s.beneficiario) A.persona = canonizar(s.beneficiario, personas()) ?? A.persona;
    if (METODOS.includes(s.metodo)) A.metodo = s.metodo;
    mostrarCategoria();
    A.sugiriendo = false;
    partes.desc.value = A.desc;
    partes.desc.blur();
    pintar();
  }
  const hojas = (lista) => (lista.length <= POR_HOJA + 1 ? [lista] : Array.from({ length: Math.ceil(lista.length / POR_HOJA) }, (_, i) => lista.slice(i * POR_HOJA, (i + 1) * POR_HOJA)));
  // Pasa a la hoja donde está la categoría elegida, para que siempre se vea marcada.
  function mostrarCategoria() {
    const i = hojas(categorias()).findIndex((h) => h.includes(A.cat));
    if (i >= 0) A.hoja = i;
  }

  partes.desc.addEventListener('focus', () => { A.sugiriendo = true; pintar(); });
  partes.desc.addEventListener('blur', () => {
    if (!A.sugiriendo) return;
    A.sugiriendo = false;
    // Se espera un momento: si se redibuja ya, el botón que acabas de tocar desaparece antes de contar el toque.
    if (partes.cats.classList.contains('sugerencias')) setTimeout(() => { if (!A.sugiriendo) pintar(); }, 250);
  });
  partes.desc.addEventListener('keydown', (e) => { if (e.key === 'Enter') partes.desc.blur(); });
  partes.desc.addEventListener('input', () => {
    A.desc = partes.desc.value;
    if (!A.catAMano && A.tipo === 'gasto') {
      const s = sugerir(A.desc, cuenta(esp).filas.gastos);
      A.cat = s ? canonizar(s.categoria, categorias()) : null;
      mostrarCategoria();
    }
    pintar();
  });

  const lengueta = (texto, tipo) => el('button', { type: 'button', class: 'pestana', 'aria-pressed': String(A.tipo === tipo), onclick: () => { Object.assign(A, { tipo, cat: null, catAMano: false, hoja: 0, pago: false }); pintar(); } }, texto);
  const selector = (nombre, valor, lista, alElegir) => el('label', { class: 'opcion' }, el('span', { 'aria-hidden': 'true' }, valor || 'Para'),
    el('select', { 'aria-label': nombre, onchange: (e) => alElegir(e.target.value) }, ...lista.map((v) => el('option', { value: v, selected: v === valor }, v))));

  function textoFecha() {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    if (A.fecha === hoyIso()) return 'Hoy';
    if (A.fecha === hoyIso(ayer)) return 'Ayer';
    return `${Number(A.fecha.slice(8))} ${nombreMes(A.fecha.slice(0, 7)).slice(0, 3)}`;
  }

  function pintar() {
    raiz.dataset.cuenta = esp;
    const otra = esp === 'miguel' ? 'metalcorplex' : 'miguel';
    poner(partes.arriba,
      el('button', { type: 'button', class: 'cuadro', 'aria-label': 'Cerrar sin guardar', onclick: alCerrar }, icono('cerrar')),
      el('div', { class: 'tipos' }, lengueta('Gasto', 'gasto'), lengueta('Ingreso', 'ingreso')),
      el('button', { type: 'button', class: 'cual', 'aria-label': `Cuenta: ${NOMBRES[esp]}. Tocar para cambiar`, onclick: () => { esp = otra; Object.assign(A, { cat: null, catAMano: false, persona: null, pago: false, hoja: 0 }); pintar(); } }, NOMBRES[esp]));
    poner(partes.monto, el('small', {}, 'Bs '), verMonto(A.monto));
    partes.monto.classList.toggle('vacia', !A.monto);

    const lista = categorias();
    const paginas = hojas(lista);
    const sug = A.sugiriendo ? sugerencias() : [];
    partes.cats.classList.toggle('sugerencias', sug.length > 0);
    if (sug.length) {
      // pointerdown evita que el campo pierda el foco antes de contar el toque.
      poner(partes.cats, ...sug.map((s) => el('button', { type: 'button', class: 'sugerencia', onpointerdown: (e) => e.preventDefault(), onclick: () => usar(s) }, el('span', {}, s.descripcion), el('span', {}, formatMonto(s.monto)))));
    } else {
      poner(partes.cats,
        ...paginas[Math.min(A.hoja, paginas.length - 1)].map((c) => el('button', { type: 'button', class: 'cat', 'aria-pressed': String(A.cat === c), onclick: () => { A.cat = c; A.catAMano = true; pintar(); } }, nombreCorto(c))),
        paginas.length > 1 && el('button', { type: 'button', class: 'cat otras', onclick: () => { A.hoja = (A.hoja + 1) % paginas.length; pintar(); } }, A.hoja === paginas.length - 1 ? 'Volver' : 'Más'),
        !lista.length && el('p', { class: 'nota' }, api(esp) ? 'Las categorías aparecen cuando termine de conectar con tu hoja.' : 'Conecta esta cuenta en Ajustes para ver sus categorías.'));
    }

    const gasto = A.tipo === 'gasto';
    poner(partes.opciones,
      el('label', { class: 'opcion' }, el('span', { 'aria-hidden': 'true' }, textoFecha()), el('input', { type: 'date', 'aria-label': 'Fecha', value: A.fecha, onclick: (e) => { try { e.target.showPicker(); } catch { /* el teléfono lo abre solo */ } }, onchange: (e) => { A.fecha = e.target.value || hoyIso(); pintar(); } })),
      gasto && selector('Para quién', personaActual(), personas(), (v) => { A.persona = v; pintar(); }),
      gasto && selector('Forma de pago', A.metodo, METODOS, (v) => { A.metodo = v; pintar(); }),
      gasto && esp === 'miguel' && categoriaDelTaller() && el('button', { type: 'button', class: 'pago', 'aria-pressed': String(A.pago), onclick: () => { A.pago = !A.pago; pintar(); } }, el('span', {}, 'Pagó el taller')));

    const listo = valorDe(A.monto) > 0 && A.cat;
    partes.guardar.disabled = !listo;
    partes.guardar.textContent = listo ? 'Guardar' : valorDe(A.monto) > 0 ? 'Elige una categoría' : 'Escribe el monto';
  }

  function guardar() {
    const monto = valorDe(A.monto);
    if (!(monto > 0) || !A.cat) return;
    const gasto = A.tipo === 'gasto';
    const entrada = { tipo: A.tipo, fecha: isoAFecha(A.fecha), categoria: A.cat, beneficiario: gasto ? personaActual() : '', descripcion: A.desc.trim(), monto, metodo: gasto ? A.metodo : '' };
    const lista = [{ esp, entrada }];
    // Lo que pagó el taller va también a su hoja, como préstamo a Miguel.
    if (A.pago) {
      const delTaller = cuenta('metalcorplex').config?.beneficiarios ?? [];
      lista.push({ esp: 'metalcorplex', entrada: { ...entrada, categoria: categoriaDelTaller(), beneficiario: canonizar('Miguel', delTaller) ?? '', descripcion: entrada.descripcion || nombreCorto(A.cat) } });
    }
    alGuardar(anotar(lista), `Guardado: Bs ${formatMonto(monto)} en ${nombreCorto(A.cat)}${A.pago ? ', en las dos cuentas' : ''}`);
  }

  return {
    // Si las categorías llegan de la hoja con esta pantalla abierta, se muestran.
    alLlegarDatos() { if (!raiz.hidden && !partes.cats.querySelector('.cat, .sugerencia')) pintar(); },
    abrir(cual) {
      esp = cual;
      A = limpio();
      partes.desc.value = '';
      pintar();
      raiz.querySelector('.cuadro').focus({ preventScroll: true });
    },
  };
}
