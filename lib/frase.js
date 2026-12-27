// Entiende frases como "45 gasolina taller" o "ayer pollo 32,50 casa". No usa IA ni internet.
import { parseMontoTipeado } from './money.js';
import { canonizar, normalizar } from './suggest.js';
import { categoriaPorPalabra, raiz } from './palabras.js';
import { hoyIso } from './dates.js';

const METODOS = { qr: 'QR', efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', transf: 'Transferencia' };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const VACIAS = new Set('a al con de del el en la las le lo los me mi mis para pero por que se su sus un una uno unos y yo'.split(' '));
const VERBOS = new Set('compra compre compramos pague pago pagamos gaste gasto gastamos'.split(' '));
const NUMEROS = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
  veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100,
  doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900,
};
const esBs = (p) => /^(bs|bolivianos?|pesos?)$/.test(p);
const esDolar = (p) => /^(\$us|\$|usd|dolar|dolares)$/.test(p);

const partir = (texto) => String(texto ?? '').trim().split(/\s+/).filter(Boolean)
  .map((t) => t.replace(/^[¿¡("]+|[.,;:!?)"]+$/g, '')).filter(Boolean)
  // "45bs" y "bs45" son dos palabras pegadas.
  .flatMap((t) => { const m = /^(bs)\.?(\d.*)$/i.exec(t) ?? /^(\d[\d.,]*)(bs|mil)$/i.exec(t); return m ? [m[1], m[2]] : [t]; });

// Todos los números de la frase, en cifras o en palabras: [{ desde, hasta, valor, bs, dolar }].
function numeros(n, usada) {
  const hallados = [];
  for (let i = 0; i < n.length; i++) {
    if (usada[i]) continue;
    let valor = NaN;
    let j = i;
    if (/^\d[\d.,]*$/.test(n[i])) {
      valor = parseMontoTipeado(n[i]);
      j = i + 1;
      if (n[j] === 'mil') { valor *= 1000; j++; }
    } else if (n[i] in NUMEROS || n[i] === 'mil') {
      let parcial = 0;
      let total = 0;
      for (; j < n.length && !usada[j]; j++) {
        if (n[j] === 'mil') { total += (parcial || 1) * 1000; parcial = 0; }
        else if (n[j] in NUMEROS) parcial += NUMEROS[n[j]];
        else if (!(n[j] === 'y' && n[j + 1] in NUMEROS)) break;
      }
      valor = total + parcial;
      // "un taxi" no es un monto; "un boliviano" sí.
      if (valor === 1 && !esBs(n[j] ?? '')) continue;
    }
    if (!(valor > 0)) continue;
    let bs = esBs(n[i - 1] ?? '');
    const desde = bs ? i - 1 : i;
    if (esBs(n[j] ?? '')) { bs = true; j++; }
    // "$us 100" son dólares; en "cambio de dólares 700" el monto ya está en bolivianos.
    const dolar = esDolar(n[j] ?? '') || /^(\$us|\$|usd)$/.test(n[i - 1] ?? '');
    // "45 con 50" son 45,50.
    if (n[j] === 'con' && /^\d\d$/.test(n[j + 1] ?? '') && Number.isInteger(valor)) { valor += Number(n[j + 1]) / 100; j += 2; if (esBs(n[j] ?? '')) { bs = true; j++; } }
    hallados.push({ desde, hasta: j, valor: Math.round(valor * 100) / 100, bs, dolar });
    i = j - 1;
  }
  return hallados;
}

function elegirMonto(lista, largo) {
  const utiles = lista.filter((x) => !x.dolar);
  const conBs = utiles.find((x) => x.bs);
  if (conBs || utiles.length < 2) return conBs ?? utiles[0] ?? null;
  // "2 pollos 45" y "45 pollo 2": el monto suele ir al inicio o al final, y es el mayor de los dos.
  const orillas = utiles.filter((x) => x.desde === 0 || x.hasta === largo);
  return (orillas.length ? orillas : utiles).reduce((a, b) => (b.valor > a.valor ? b : a));
}

function buscarFecha(n, usar, hoy) {
  const menos = (d) => hoyIso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - d));
  const armar = (dia, mes, anio) => {
    const f = new Date(anio ?? hoy.getFullYear(), mes - 1, dia);
    if (f.getMonth() !== mes - 1 || f.getDate() !== dia) return null;
    if (!anio && f > hoy) f.setFullYear(f.getFullYear() - 1); // Sin año, es la última vez que pasó.
    return hoyIso(f);
  };
  for (let i = 0; i < n.length; i++) {
    const previa = n[i - 1] === 'el' ? 1 : 0;
    if (n[i] === 'hoy') { usar(i, i + 1); return menos(0); }
    if (n[i] === 'ayer') { usar(i, i + 1); return menos(1); }
    if (n[i] === 'anteayer' || n[i] === 'antier') { usar(i, i + 1); return menos(2); }
    if (DIAS.includes(n[i]) && previa) {
      usar(i - 1, n[i + 1] === 'pasado' ? i + 2 : i + 1);
      return menos((hoy.getDay() - DIAS.indexOf(n[i]) + 7) % 7 || 7);
    }
    const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(n[i]);
    const f = m ? armar(+m[1], +m[2], m[3] && +m[3])
      : /^\d{1,2}$/.test(n[i]) && n[i + 1] === 'de' && MESES.includes(n[i + 2]) ? armar(+n[i], MESES.indexOf(n[i + 2]) + 1) : null;
    if (f) { usar(i - previa, i + (m ? 1 : 3)); return f; }
  }
  return null;
}

// Una palabra que nombra a la persona: "para Ana", o el nombre al final ("almuerzo casa").
function buscarPersona(n, usada, personas, { yo, transporte, deuda }) {
  // Nombres de varias palabras, como "Banco Unión", en cualquier parte de la frase.
  for (const persona of personas) {
    const partes = normalizar(persona).split(' ');
    const i = partes.length > 1 ? n.findIndex((_, k) => partes.every((p, d) => n[k + d] === p && !usada[k + d])) : -1;
    if (i >= 0) return { persona, desde: /^(a|al|para)$/.test(n[i - 1] ?? '') ? i - 1 : i, hasta: i + partes.length };
  }
  const libre = n.map((_, i) => i).filter((i) => !usada[i]);
  const quien = (i) => {
    if (yo && (n[i] === 'yo' || n[i] === yo || (n[i] === 'mi' && n[i - 1] === 'para'))) return canonizar('Yo', personas);
    return n[i].length > 2 ? canonizar(n[i], personas) : null;
  };
  for (const i of libre) {
    const antes = n[i - 1];
    const p = quien(i);
    if (p && (antes === 'para' || (deuda && /^(a|con)$/.test(antes ?? '')) || (/^(el|la|mi)$/.test(antes ?? '') && n[i - 2] === 'para')) && n[i + 1] !== 'de') return { persona: p, desde: /^(para|a|con)$/.test(antes) ? i - 1 : i - 2, hasta: i + 1 };
  }
  const fin = libre.at(-1);
  if (fin === undefined || (VACIAS.has(n[fin - 1]) && !usada[fin - 1])) return null;
  const p = quien(fin);
  // "yango casa": es a dónde fue, no para quién.
  return p && !(transporte && normalizar(p) === 'casa') ? { persona: p, desde: fin, hasta: fin + 1 } : null;
}

const INGRESO = /(^| )(me (pagaron|pago|dieron|dio|devolvieron|devolvio|prestaron|presto|transfirieron|depositaron|regalaron)|recibi|recibimos|cobramos|gane|ganamos|vendi|vendimos|ingreso|ingresaron)( |$)/;
const DEUDA = /(^| )(deudas?|(cuota|pago|pague|abono|abone)( del?)?( mi)? prestamo|me debian?)( |$)/;
const CAMBIO_DOLAR = /(^| )(cambio|cambie|cambiamos) (de |los |mis )?(\d+ )?(dolar|dolares|\$us|usd)( |$)/;
const PAGO_TALLER = /(^| )((lo |la )?pago el taller|(con|de) (la )?(plata|dinero) del taller|pagado por el taller)( |$)/;

/*
 * ctx: { esp, cuentas: { [esp]: { gasto: [], ingreso: [], personas: [], historial: [], recordadas: {} } }, yo, tipo, hoy, montoFijo, espFijo, tipoFijo }
 * Devuelve solo lo que reconoció: { esp, tipo, monto, categoria, persona, metodo, fecha, pago, descripcion }.
 */
export function interpretar(texto, ctx) {
  const crudas = partir(String(texto ?? '').replace(/^\s*\+/, ''));
  const n = crudas.map(normalizar);
  const usada = n.map(() => false);
  const usar = (a, b) => { for (let i = a; i < b; i++) usada[i] = true; };
  const r = {};
  if (!n.length) return r;
  const plana = n.join(' ');
  const usarTexto = (trozo) => { const i = plana.slice(0, plana.indexOf(trozo)).split(' ').length - 1; usar(i, i + trozo.split(' ').length); };

  const pago = PAGO_TALLER.exec(plana);
  if (pago && ctx.cuentas.metalcorplex) { r.pago = true; r.esp = 'miguel'; usarTexto(pago[2]); }

  const fecha = buscarFecha(n, usar, ctx.hoy ?? new Date());
  if (fecha) r.fecha = fecha;

  const taller = n.findIndex((p, i) => !usada[i] && (p === 'taller' || p === 'metalcorplex'));
  if (taller >= 0) {
    r.esp = 'metalcorplex';
    let a = taller;
    while (a > 0 && /^(el|del|para|en|de)$/.test(n[a - 1])) a--;
    usar(a, taller + 1);
  } else if (!r.esp && (n.at(-1) === 'personal' || n[0] === 'personal') && n.length > 1) {
    r.esp = 'miguel';
    usar(n[0] === 'personal' ? 0 : n.length - 1, n[0] === 'personal' ? 1 : n.length);
  }
  // Si la cuenta se eligió a mano, la frase no la cambia.
  if (ctx.espFijo) { delete r.esp; if (ctx.esp !== 'miguel') delete r.pago; }
  const esp = r.esp ?? ctx.esp;
  const cuenta = ctx.cuentas[esp];

  if (!ctx.montoFijo) {
    const m = elegirMonto(numeros(n, usada), n.length);
    if (m && m.valor <= 9999999) { r.monto = m.valor; usar(m.desde, m.hasta); }
  }

  n.forEach((p, i) => {
    if (r.metodo || usada[i] || !(p in METODOS) || (p === 'qr' && n[i + 1] === 'credito')) return;
    r.metodo = METODOS[p];
    if (p === 'efectivo' && /(^| )me pid/.test(plana)) return; // "me pidió efectivo" es el motivo, no solo el método.
    usar(/^(con|en|por)$/.test(n[i - 1] ?? '') ? i - 1 : i, i + 1);
  });

  const significativas = () => n.filter((p, i) => !usada[i] && !VACIAS.has(p) && !VERBOS.has(p));
  const sueldoPropio = esp === 'miguel' && /(^| )(sueldo|aguinaldo|bono)( |$)/.test(plana);
  // "cobre" sin tilde también es el metal: solo cuenta "cobré".
  const cobre = crudas.some((p) => /^cobré$/i.test(p.normalize('NFC')));
  if (/^\s*\+/.test(texto) || INGRESO.test(plana) || sueldoPropio || cobre) r.tipo = 'ingreso';
  // Cambiar dólares es una entrada, si la hoja tiene esa categoría.
  const cambio = CAMBIO_DOLAR.test(plana) && cuenta.ingreso.find((c) => normalizar(c).startsWith('cambio de dolar'));
  if (cambio) r.tipo = 'ingreso';
  if (ctx.tipoFijo) delete r.tipo;
  const tipo = r.tipo ?? ctx.tipo ?? 'gasto';
  const lista = cuenta[tipo];
  const deuda = DEUDA.test(plana);
  const especial = (tipo === 'ingreso' && cambio) || (deuda && lista.find((c) => (tipo === 'ingreso' ? /^cobro de deuda/ : esp === 'miguel' ? /^pago de deuda/ : /^prestamo$/).test(normalizar(c))));

  const palabras = significativas();
  const recordada = palabras.map((p) => cuenta.recordadas?.[`${tipo}:${raiz(p)}`]).find(Boolean);
  const transporte = normalizar(categoriaPorPalabra(palabras, tipo, lista) ?? '').includes('transporte');
  if (tipo === 'gasto') {
    const q = buscarPersona(n, usada, cuenta.personas, { yo: esp === 'miguel' ? ctx.yo : null, transporte, deuda });
    // Si la persona es lo único que queda ("para la casa"), también sirve de descripción.
    if (q) { r.persona = q.persona; if (n.some((p, i) => !usada[i] && (i < q.desde || i >= q.hasta) && !VACIAS.has(p) && !VERBOS.has(p))) usar(q.desde, q.hasta); }
  }

  // Descripción: lo que queda, sin el verbo ni las palabras sueltas de las orillas.
  let resto = crudas.map((_, i) => i).filter((i) => !usada[i]);
  if (tipo === 'gasto' && VERBOS.has(n[resto[0]]) && resto.length > 1) resto.shift();
  while (resto.length && VACIAS.has(n[resto[0]]) && n[resto[0]] !== 'me') resto.shift();
  while (resto.length && VACIAS.has(n[resto.at(-1)])) resto.pop();
  if (!resto.length && r.metodo === 'Efectivo') resto = [n.indexOf('efectivo')];
  const descripcion = resto.map((i) => crudas[i]).join(' ');
  r.descripcion = descripcion.charAt(0).toUpperCase() + descripcion.slice(1);

  const iguales = cuenta.historial.filter((f) => r.descripcion && tipo === 'gasto' && normalizar(f.descripcion) === normalizar(r.descripcion));
  const miguel = tipo === 'gasto' && esp === 'metalcorplex' && /^(prestamo|preste)$/.test(palabras[0] ?? '') && n.includes('miguel') && lista.find((c) => normalizar(c) === 'prestamo a miguel');
  const prestado = tipo === 'gasto' && esp === 'miguel' && /^(prestamo|preste)$/.test(palabras[0] ?? '') && lista.find((c) => /^otros?$/.test(normalizar(c)));
  const finales = significativas();
  const cat = miguel || prestado || canonizar(recordada ?? '', lista) || especial || canonizar(iguales.at(-1)?.categoria ?? '', lista)
    || categoriaPorPalabra(finales.length ? finales : [normalizar(r.descripcion)], tipo, lista, { taller: taller >= 0 })
    || (tipo === 'ingreso' && categoriaPorPalabra(palabras, tipo, lista))
    || (tipo === 'gasto' && porParecido(finales.filter((p) => !canonizar(p, cuenta.personas)), cuenta.historial, lista));
  if (cat) r.categoria = cat;

  // Si lo mismo fue siempre para la misma persona, se propone. Con menos de cuatro veces puede ser casualidad.
  const ultimas = iguales.slice(-4).map((f) => canonizar(f.beneficiario, cuenta.personas));
  if (!r.persona && ultimas.length > 3 && ultimas[0] && ultimas.every((p) => p === ultimas[0])) r.persona = ultimas[0];
  return r;
}

// La categoría más usada entre los gastos que comparten alguna palabra.
function porParecido(palabras, historial, lista) {
  const buscadas = new Set(palabras.filter((p) => p.length > 2).map(raiz));
  if (!buscadas.size) return null;
  const votos = new Map();
  for (const f of historial) {
    if (!normalizar(f.descripcion).split(' ').some((p) => buscadas.has(raiz(p)))) continue;
    const c = canonizar(f.categoria, lista);
    if (c) votos.set(c, (votos.get(c) ?? 0) + 1);
  }
  return [...votos].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// La palabra que se recuerda cuando se corrige la categoría a mano.
export function palabraClave(descripcion, tipo) {
  const p = normalizar(descripcion).split(' ').find((x) => x.length > 2 && !VACIAS.has(x) && !VERBOS.has(x) && !/^\d/.test(x));
  return p ? `${tipo}:${raiz(p)}` : null;
}
