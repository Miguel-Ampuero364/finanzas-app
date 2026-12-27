// Pantalla Anotar: monto, categoría y guardar.
import { el, poner } from './dom.js';
import { icono } from './iconos.js';
import { ESPACIOS, NOMBRES, cuenta, filasVisibles, api, anotar, leerJson, guardarJson } from './datos.js';
import { pulsar, valorDe, verMonto } from './lib/teclado.js';
import { formatMonto, parseMonto } from './lib/money.js';
import { hoyIso, isoAFecha, nombreMes } from './lib/dates.js';
import { nombreCorto, ordenarCategorias, partirCategoria, principales } from './lib/summary.js';
import { CATEGORIA_PRESTAMO_TALLER, esPagoDeDeuda, leerDeudas } from './lib/deudas.js';
import { fijosParaMostrar } from './lib/fijos.js';
import { frecuentes, nombresPersonas } from './lib/frecuentes.js';
import { interpretar, palabraClave } from './lib/frase.js';
import { alDia } from './lib/renombradas.js';
import { canonizar, normalizar } from './lib/suggest.js';

const METODOS = ['QR', 'Efectivo', 'Tarjeta', 'Transferencia'];
const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'x'];
const POR_HOJA = 8;

export function iniciarAnotar(raiz, { alCerrar, alGuardar }) {
  // Lo elegido a mano (mano) manda sobre lo que se entendió de la frase (F), y eso sobre lo normal.
  let base = 'miguel';
  let frase = '';
  let mano = {};
  let F = {};
  let hoja = 0;
  let todas = false; // Muestra las principales aunque la elegida tenga subcategorías.
  let sugiriendo = false;
  const memoria = () => leerJson('palabras', {});

  const partes = {
    arriba: el('div', { class: 'arriba' }), monto: el('div', { class: 'monto-grande', 'aria-live': 'polite' }),
    desc: el('input', { type: 'text', class: 'desc', maxlength: 200, placeholder: 'Escribe o dicta: 45 gasolina taller', 'aria-label': 'Escribe o dicta el gasto, por ejemplo 45 gasolina taller', autocomplete: 'off', enterkeyhint: 'done' }),
    cats: el('div', { class: 'cats' }), opciones: el('div', { class: 'opciones' }),
    teclas: el('div', { class: 'teclas' }, ...TECLAS.map((k) => el('button', { type: 'button', 'aria-label': k === 'x' ? 'Borrar' : k === ',' ? 'Coma' : k, onclick: () => { mano.monto = pulsar(montoTexto(), k); leer(); } }, k === 'x' ? icono('borrar') : k))),
    guardar: el('button', { type: 'button', class: 'principal', onclick: () => guardar() }),
  };
  poner(raiz, partes.arriba, el('div', { class: 'centro' }, partes.monto, partes.desc), partes.cats, partes.opciones, partes.teclas, partes.guardar);

  const esp = () => mano.esp ?? F.esp ?? base;
  const tipo = () => mano.tipo ?? F.tipo ?? 'gasto';
  const montoTexto = () => mano.monto ?? (F.monto ? String(F.monto).replace('.', ',') : '');
  // Principal abierta a mano, a la espera de que se elija su subcategoría.
  const dentro = () => (mano.cat ? null : principales(categorias()).find((p) => p.nombre === mano.dentro) ?? null);
  const cat = () => mano.cat ?? (dentro() && !dentro().cats.includes(F.categoria) ? null : F.categoria) ?? null;
  const fecha = () => mano.fecha ?? F.fecha ?? hoyIso();
  const metodo = () => mano.metodo ?? F.metodo ?? 'QR';
  const pago = () => tipo() === 'gasto' && esp() === 'miguel' && Boolean(categoriaDelTaller()) && (mano.pago ?? F.pago ?? false);
  const descripcion = () => F.descripcion ?? '';

  const categoriasDe = (e, t) => {
    const { config, filas } = cuenta(e);
    return t === 'gasto' ? ordenarCategorias(config?.categoriasGasto ?? [], filas.gastos) : ordenarCategorias(config?.categoriasIngreso ?? [], filas.ingresos);
  };
  const categorias = () => categoriasDe(esp(), tipo());
  const personasDe = (e) => {
    const { config, filas } = cuenta(e);
    return nombresPersonas(config?.beneficiarios, config?.beneficiarios?.length ? [] : filas.gastos);
  };
  const pagaDeuda = () => tipo() === 'gasto' && esPagoDeDeuda(esp(), { categoria: cat() });
  const acreedores = () => [...new Set(leerDeudas(cuenta(esp()).deudas).filter((d) => !d.aFavor).map((d) => d.quien))];
  // Al pagar una deuda, primero las personas a las que se les debe.
  const personasPosibles = () => {
    const lista = personasDe(esp());
    if (!pagaDeuda()) return lista;
    const primero = acreedores();
    return [...(persona() ? [] : ['']), ...primero, ...lista.filter((x) => !canonizar(x, primero))];
  };
  // En el taller, la persona de la última vez que se usó esa categoría; en la personal, la primera de la lista.
  function persona() {
    const lista = personasDe(esp());
    if (mano.persona ?? F.persona) return mano.persona ?? F.persona;
    // Un pago a la persona equivocada baja otra deuda: si hay más de una posible, se pregunta.
    if (pagaDeuda()) return acreedores().length === 1 ? acreedores()[0] : '';
    const ultima = esp() === 'metalcorplex' && cat() ? [...cuenta(esp()).filas.gastos].reverse().find((f) => f.categoria === cat()) : null;
    return canonizar(ultima?.beneficiario ?? '', lista) ?? lista[0] ?? '';
  }
  const categoriaDelTaller = () => (api('metalcorplex') ? canonizar(CATEGORIA_PRESTAMO_TALLER, cuenta('metalcorplex').config?.categoriasGasto ?? []) : null);

  // Vuelve a entender la frase completa y redibuja.
  function leer() {
    const recordadas = memoria();
    const cuentas = Object.fromEntries(ESPACIOS.map((e) => [e, {
      gasto: categoriasDe(e, 'gasto'), ingreso: categoriasDe(e, 'ingreso'), personas: personasDe(e), historial: cuenta(e).filas.gastos, recordadas: Object.fromEntries(Object.entries(recordadas[e] ?? {}).map(([k, c]) => { const t = k.split(':')[0]; return [k, alDia(e, t, c, categoriasDe(e, t)) ?? c]; })),
    }]));
    F = interpretar(frase, { esp: mano.esp ?? base, tipo: mano.tipo, cuentas, yo: 'miguel', montoFijo: 'monto' in mano, espFijo: 'esp' in mano, tipoFijo: 'tipo' in mano });
    if (!mano.cat) { todas = false; irAHojaDe(cat()); }
    pintar();
  }

  function sugerencias() {
    if (F.monto) return [];
    const t = normalizar(frase);
    const filas = filasVisibles(esp());
    const vistos = new Set();
    return [
      ...fijosParaMostrar(cuenta(esp()).fijos, filas).filter((f) => !f.hecho).map((f) => ({ ...f, descripcion: f.concepto })),
      ...frecuentes(filas.gastos, 40).map((f) => ({ ...f, tipo: 'gasto', monto: parseMonto(f.monto) })),
    ].filter((s) => {
      const clave = normalizar(s.descripcion);
      if (s.tipo !== tipo() || !(s.monto > 0) || vistos.has(clave) || !clave.includes(t)) return false;
      vistos.add(clave);
      return true;
    }).slice(0, 4);
  }
  function usar(s) {
    frase = s.descripcion;
    Object.assign(mano, { cat: alDia(esp(), tipo(), s.categoria, categorias()) ?? undefined, dentro: undefined });
    if (!montoTexto()) mano.monto = String(s.monto).replace('.', ',');
    if (s.beneficiario) mano.persona = canonizar(s.beneficiario, personasDe(esp())) ?? undefined;
    if (METODOS.includes(s.metodo)) mano.metodo = s.metodo;
    sugiriendo = false;
    partes.desc.value = frase;
    partes.desc.blur();
    todas = false;
    irAHojaDe(mano.cat);
    leer();
  }
  function irAHojaDe(c) {
    const i = hojas(principales(categorias())).findIndex((h) => h.some((p) => p.cats.includes(c)));
    if (i >= 0) hoja = i;
  }
  function elegir(c) {
    Object.assign(mano, { cat: c, dentro: undefined });
    todas = false;
    pintar();
  }
  // Tocar una principal con subcategorías las muestra y pide elegir: no se marca ninguna sin que se note.
  function tocar(p) {
    if (p.cats.length === 1) { elegir(p.cats[0]); return; }
    if (!p.cats.includes(cat())) Object.assign(mano, { cat: undefined, dentro: p.nombre });
    todas = false;
    pintar();
  }
  const hojas = (lista) => (lista.length <= POR_HOJA + 1 ? [lista] : Array.from({ length: Math.ceil(lista.length / POR_HOJA) }, (_, i) => lista.slice(i * POR_HOJA, (i + 1) * POR_HOJA)));

  partes.desc.addEventListener('focus', () => { sugiriendo = true; pintar(); });
  partes.desc.addEventListener('blur', () => {
    if (!sugiriendo) return;
    sugiriendo = false;
    // Se espera un momento: si se redibuja ya, el botón que acabas de tocar desaparece antes de contar el toque.
    if (partes.cats.classList.contains('sugerencias')) setTimeout(() => { if (!sugiriendo) pintar(); }, 250);
  });
  partes.desc.addEventListener('keydown', (e) => { if (e.key === 'Enter') partes.desc.blur(); });
  partes.desc.addEventListener('input', () => { frase = partes.desc.value; leer(); });

  const lengueta = (texto, cual) => el('button', { type: 'button', class: 'pestana', 'aria-pressed': String(tipo() === cual), onclick: () => { Object.assign(mano, { tipo: cual, cat: undefined, pago: false }); hoja = 0; leer(); } }, texto);
  const selector = (rotulo, nombre, valor, lista, alElegir) => el('label', { class: 'opcion' }, el('small', { 'aria-hidden': 'true' }, rotulo), el('span', { 'aria-hidden': 'true' }, valor || 'Elegir'),
    el('select', { 'aria-label': nombre, onchange: (e) => alElegir(e.target.value) }, ...lista.map((v) => el('option', { value: v, selected: v === valor }, v))));

  function textoFecha() {
    const ayer = new Date();
    ayer.setDate(ayer.getDate() - 1);
    const f = fecha();
    if (f === hoyIso()) return 'Hoy';
    if (f === hoyIso(ayer)) return 'Ayer';
    return `${Number(f.slice(8))} ${nombreMes(f.slice(0, 7)).slice(0, 3)}`;
  }

  function pintar() {
    raiz.dataset.cuenta = esp();
    const otra = esp() === 'miguel' ? 'metalcorplex' : 'miguel';
    poner(partes.arriba,
      el('button', { type: 'button', class: 'cuadro', 'aria-label': 'Cerrar sin guardar', onclick: alCerrar }, icono('cerrar')),
      el('div', { class: 'tipos' }, lengueta('Gasto', 'gasto'), lengueta('Ingreso', 'ingreso')),
      el('button', { type: 'button', class: 'cual', 'aria-label': `Cuenta: ${NOMBRES[esp()]}. Tocar para cambiar`, onclick: () => { Object.assign(mano, { esp: otra, cat: undefined, persona: undefined, pago: false }); hoja = 0; leer(); } }, NOMBRES[esp()]));
    poner(partes.monto, el('small', {}, 'Bs '), verMonto(montoTexto()));
    partes.monto.classList.toggle('vacia', !montoTexto());

    const lista = categorias();
    const paginas = hojas(principales(lista));
    const sug = sugiriendo ? sugerencias() : [];
    partes.cats.classList.toggle('sugerencias', sug.length > 0);
    if (sug.length) {
      // pointerdown evita que el campo pierda el foco antes de contar el toque.
      poner(partes.cats, ...sug.map((s) => el('button', { type: 'button', class: 'sugerencia', onpointerdown: (e) => e.preventDefault(), onclick: () => usar(s) }, el('span', {}, s.descripcion), el('span', {}, formatMonto(s.monto)))));
    } else {
      const boton = (texto, marcada, alTocar) => el('button', { type: 'button', class: 'cat', 'aria-pressed': String(marcada), onclick: alTocar }, texto);
      const abierta = !todas && paginas.flat().find((p) => p.cats.length > 1 && (cat() ? p.cats.includes(cat()) : p.nombre === dentro()?.nombre));
      if (abierta) poner(partes.cats,
        el('p', { class: 'de-que' }, cat() ? abierta.nombre : `${abierta.nombre}: ¿cuál?`),
        ...abierta.cats.map((c) => boton(partirCategoria(c).sub || abierta.nombre, cat() === c, () => elegir(c))),
        el('button', { type: 'button', class: 'cat otras', onclick: () => { todas = true; pintar(); } }, 'Otra categoría'));
      else poner(partes.cats,
        lista.length > 0 && el('p', { class: 'de-que' }, tipo() === 'gasto' ? '¿En qué fue?' : '¿De dónde vino?'),
        ...paginas[Math.min(hoja, paginas.length - 1)].map((p) => boton(p.nombre, p.cats.includes(cat()), () => tocar(p))),
        paginas.length > 1 && el('button', { type: 'button', class: 'cat otras', onclick: () => { hoja = (hoja + 1) % paginas.length; pintar(); } }, hoja === paginas.length - 1 ? 'Volver' : 'Más'),
        !lista.length && el('p', { class: 'nota' }, api(esp()) ? 'Las categorías aparecen cuando termine de conectar con tu hoja.' : 'Conecta esta cuenta en Ajustes para ver sus categorías.'));
    }

    const gasto = tipo() === 'gasto';
    poner(partes.opciones,
      el('label', { class: 'opcion' }, el('small', { 'aria-hidden': 'true' }, 'Día'), el('span', { 'aria-hidden': 'true' }, textoFecha()), el('input', { type: 'date', 'aria-label': 'Fecha', value: fecha(), onclick: (e) => { try { e.target.showPicker(); } catch { /* el teléfono lo abre solo */ } }, onchange: (e) => { mano.fecha = e.target.value || hoyIso(); pintar(); } })),
      gasto && selector('Para', 'Para quién', persona(), personasPosibles(), (v) => { mano.persona = v; pintar(); }),
      gasto && selector('Con', 'Forma de pago', metodo(), METODOS, (v) => { mano.metodo = v; pintar(); }),
      gasto && esp() === 'miguel' && categoriaDelTaller() && el('button', { type: 'button', class: 'pago', 'aria-pressed': String(pago()), onclick: () => { mano.pago = !pago(); pintar(); } }, el('span', {}, 'Pagó el taller')));

    const faltaPersona = pagaDeuda() && !persona();
    const listo = valorDe(montoTexto()) > 0 && cat() && !faltaPersona;
    partes.guardar.disabled = !listo;
    partes.guardar.textContent = listo ? 'Guardar' : valorDe(montoTexto()) > 0 ? (cat() ? 'Elige a quién le pagas' : dentro() ? `Elige cuál de ${dentro().nombre}` : 'Elige una categoría') : 'Escribe el monto';
  }

  function guardar() {
    const monto = valorDe(montoTexto());
    if (!(monto > 0) || !cat() || (pagaDeuda() && !persona())) return;
    const gasto = tipo() === 'gasto';
    const doble = pago();
    const texto = descripcion();
    const entrada = { tipo: tipo(), fecha: isoAFecha(fecha()), categoria: cat(), beneficiario: gasto ? persona() : '', descripcion: texto, monto, metodo: gasto ? metodo() : '' };
    const lista = [{ esp: esp(), entrada }];
    // Lo que pagó el taller va también a su hoja, como préstamo a Miguel.
    if (doble) {
      const delTaller = cuenta('metalcorplex').config?.beneficiarios ?? [];
      lista.push({ esp: 'metalcorplex', entrada: { ...entrada, categoria: categoriaDelTaller(), beneficiario: canonizar('Miguel', delTaller) ?? '', descripcion: texto || nombreCorto(cat()) } });
    }
    // Si la categoría se eligió a mano y no era la propuesta, esa palabra se recuerda.
    const clave = mano.cat && mano.cat !== F.categoria ? palabraClave(texto, tipo()) : null;
    if (clave) {
      const m = memoria();
      guardarJson('palabras', { ...m, [esp()]: { ...m[esp()], [clave]: mano.cat } });
    }
    alGuardar(anotar(lista), `Guardado: Bs ${formatMonto(monto)}${texto ? `, ${texto},` : ''} en ${nombreCorto(cat())}${doble ? ', en las dos cuentas' : ''}`);
  }

  return {
    // Si las categorías llegan de la hoja con esta pantalla abierta, se muestran.
    alLlegarDatos() { if (!raiz.hidden && !partes.cats.querySelector('.cat, .sugerencia')) leer(); },
    abrir(cual) {
      base = cual;
      frase = '';
      mano = {};
      F = {};
      hoja = 0;
      todas = false;
      partes.desc.value = '';
      pintar();
      raiz.querySelector('.cuadro').focus({ preventScroll: true });
    },
  };
}
