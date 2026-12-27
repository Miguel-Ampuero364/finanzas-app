// Prueba puente/deudas-nuevas.gs contra hojas simuladas. Las funciones de apoyo son copia de las que ya tiene Código.gs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leerDeudas } from '../lib/deudas.js';

const APOYO = `
var ORIGEN = 'App'; var MAX_IDS = 400;
var CONFIGS = {
  miguel: { debts: [{ tab: 'Deudas y Préstamos', estadoCol: 'Estado', pagado: 'Pagado' }] },
  metalcorplex: { debts: [{ tab: 'Por Cobrar', estadoCol: 'Estado', pagado: 'Cobrado' }, { tab: 'Deudas de Papá', estadoCol: null, pagado: null }] },
};
function cfg_() { return CONFIGS[SPACE]; }
function doPost() { return 'el viejo'; }
function claveValida_(token) { var real = PropertiesService.getScriptProperties().getProperty('TOKEN'); return !!real && real.length >= 20 && token === real; }
function manejar_(req) { return req.action === 'debts' ? { ok: true, debts: getDebts_() } : { ok: false, error: 'accion' }; }
function ss_() { return SpreadsheetApp.getActive(); }
function sheet_(nombre) { var hoja = ss_().getSheetByName(nombre); if (!hoja) throw new Error('Falta la pestaña ' + nombre); return hoja; }
function leerTabla_(tab) { var datos = sheet_(tab).getDataRange().getDisplayValues(); return { enc: datos[0] || [], filas: datos.slice(1) }; }
function headerIndex_(enc, nombres) {
  for (var i = 0; i < enc.length; i++) { var h = String(enc[i]).trim().normalize('NFC'); for (var j = 0; j < nombres.length; j++) if (h === nombres[j].normalize('NFC')) return i; }
  return -1;
}
function vacio_(v) { return String(v === undefined || v === null ? '' : v).trim() === ''; }
function limpiar_(valor, max) { return String(valor === undefined || valor === null ? '' : valor).replace(/^[=+\\-@\\s]+/, '').trim().slice(0, max); }
function fechaValida_(s) {
  var m = /^(\\d{2})\\/(\\d{2})\\/(\\d{4})$/.exec(s); if (!m) return false;
  var f = new Date(Date.UTC(+m[3], m[2] - 1, +m[1])); return f.getUTCFullYear() === +m[3] && f.getUTCMonth() === m[2] - 1 && f.getUTCDate() === +m[1];
}
function esFecha_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function getDebts_() {
  return cfg_().debts.map(function (d) {
    var t = leerTabla_(d.tab); var filas = [];
    t.filas.forEach(function (f, i) {
      var valores = {}; var hay = false;
      t.enc.forEach(function (h, j) { if (vacio_(h)) return; if (String(f[j]).trim() !== '') hay = true; valores[h.trim()] = f[j]; });
      if (hay) filas.push({ fila: i + 2, valores: valores });
    });
    return { tab: d.tab, editable: !!d.estadoCol, estadoCol: d.estadoCol, pagado: d.pagado, filas: filas };
  });
}
`;

const dos = (n) => String(n).padStart(2, '0');
const numero = (n) => n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');
class Hoja {
  constructor(enc, filas, alto) { this.c = [enc, ...filas]; this.alto = alto; this.formatos = 0; while (this.c.length < alto) this.c.push([]); }
  getMaxRows() { return this.c.length; }
  insertRowAfter() { this.c.push([]); }
  getLastColumn() { return Math.max(...this.c.map((f) => f.length)); }
  deleteRow(n) { this.c.splice(n - 1, 1); }
  // Las fórmulas simuladas: «=copia:3» vale lo de la columna 3 si la fila tiene datos en la primera.
  ver(v, f) {
    if (typeof v === 'string' && v.startsWith('=')) { const [, j] = v.split(':'); return f[0] ? this.ver(f[j], f) : ''; }
    if (v instanceof Date) return `${dos(v.getUTCDate())}/${dos(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
    return typeof v === 'number' ? (v > 1 && Number.isInteger(v) && f.indexOf(v) >= this.entera ? String(v) : numero(v)) : v ?? '';
  }
  getDataRange() {
    const ancho = this.getLastColumn(); this.entera = this.c[0].indexOf('Cuotas') < 0 ? Infinity : this.c[0].indexOf('Cuotas');
    return { getDisplayValues: () => this.c.map((f) => Array.from({ length: ancho }, (_, j) => this.ver(f[j], f))) };
  }
  getRange(r, col, _alto, ancho = 1) {
    const h = this;
    return {
      getFormulas: () => [Array.from({ length: ancho }, (_, j) => { const v = h.c[r - 1][col - 1 + j]; return typeof v === 'string' && v.startsWith('=') ? v : ''; })],
      getFormula() { return this.getFormulas()[0][0]; },
      setValue(v) { assert.ok(!this.getFormula(), 'no se pisa una fórmula'); h.c[r - 1][col - 1] = v; },
      copyTo(otra, tipo) { if (!tipo) otra.poner(h.c[r - 1][col - 1]); },
      poner(v) { h.c[r - 1][col - 1] = v; },
      setNumberFormat() {}, setHorizontalAlignment() { h.formatos += 1; },
    };
  }
}

const TOKEN = 'clave-inventada-para-probar';
const dia = (d, m, a) => new Date(Date.UTC(a, m - 1, d));
function puente(space, hojas) {
  const props = new Map([['TOKEN', TOKEN]]);
  const candado = { waitLock() {}, releaseLock() { candado.sueltos += 1; }, sueltos: 0 };
  const servicios = {
    SPACE: space,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    LockService: { getScriptLock: () => candado },
    SpreadsheetApp: { CopyPasteType: { PASTE_FORMAT: 'formato' }, getActive: () => ({ getSpreadsheetTimeZone: () => 'America/La_Paz', getSheetByName: (n) => hojas[n] }) },
    Utilities: { parseDate: (s) => dia(...s.split('/').map(Number)), formatDate: (f) => `${dos(f.getUTCDate())}/${dos(f.getUTCMonth() + 1)}/${f.getUTCFullYear()}` },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) },
  };
  const codigo = APOYO + readFileSync(new URL('../puente/deudas-nuevas.gs', import.meta.url), 'utf8');
  const doPost = new Function(...Object.keys(servicios), `${codigo}\nreturn doPost;`)(...Object.values(servicios));
  const pedir = (action, extra = {}, token = TOKEN) => JSON.parse(doPost({ postData: { contents: JSON.stringify({ token, action, ...extra }) } }));
  return { pedir, candado };
}
const personal = (alto = 8) => {
  const enc = ['Fecha', 'Persona', 'Tipo', 'Concepto', 'Monto (Bs)', 'Estado', 'Fecha límite (opcional)', 'Pagado (Bs)', 'Saldo Pendiente (Bs)'];
  const h = new Hoja(enc, [[dia(1, 9, 2026), 'Ana', 'Yo debo', 'Viaje', 100, 'Pendiente', '', '', '=copia:4']], alto);
  for (let i = 2; i < alto; i += 1) h.c[i] = ['', '', '', '', '', '', '', '', '=copia:4'];
  return { 'Deudas y Préstamos': h };
};
const taller = () => ({
  'Por Cobrar': new Hoja(['Cliente', 'Concepto', 'Monto (Bs)', 'Fecha', 'Estado'], [['Uno', 'Mesa', 50, dia(1, 9, 2026), 'Pendiente']], 5),
  'Deudas de Papá': new Hoja(['Acreedor', 'Tipo', 'Monto Original (Bs)', 'Saldo Pendiente (Bs)', 'Cuota / Condición', 'Próximo Vencimiento', 'Notas', 'Saldo confirmado (Bs)', 'Confirmado el', 'Pagado desde entonces (Bs)'],
    [['Banco Uno', 'Crédito Bancario', 900, '=copia:7', '', '', '', 800, dia(1, 9, 2026), '']], 2),
});
const deuda = { id: 'abcdef12', sentido: 'debo', quien: 'Óptica', concepto: 'Lentes', monto: 100, fecha: '01/12/2026', limite: '31/01/2027', cuotas: 3, tipo: 'Préstamo Personal' };

test('puente personal: crea la deuda en la primera fila libre, con sus cuotas, y la app la lee', () => {
  const hojas = personal();
  const { pedir, candado } = puente('miguel', hojas);
  assert.deepEqual(pedir('addDebt', { debt: deuda }), { ok: true, fila: 3 });
  const { debts } = pedir('debts');
  assert.deepEqual(debts[0].filas[1].valores, {
    Fecha: '01/12/2026', Persona: 'Óptica', Tipo: 'Yo debo', Concepto: 'Lentes', 'Monto (Bs)': '100,00', Estado: 'Pendiente', 'Fecha límite (opcional)': '',
    'Pagado (Bs)': '', 'Saldo Pendiente (Bs)': '100,00', Cuotas: '3', 'Primera cuota': '31/01/2027',
  });
  const optica = leerDeudas(debts).find((d) => d.quien === 'Óptica');
  assert.deepEqual([optica.cuotas, optica.siguiente], [3, { numero: 1, monto: 33.33, fecha: '31/01/2027', falta: 33.33 }]);
  assert.equal(candado.sueltos, 1);
});
test('puente personal: el mismo identificador no crea la deuda dos veces', () => {
  const { pedir } = puente('miguel', personal());
  pedir('addDebt', { debt: deuda });
  assert.deepEqual(pedir('addDebt', { debt: deuda }), { ok: true, duplicado: true });
  assert.equal(pedir('debts').debts[0].filas.length, 2);
});
test('puente personal: sin filas libres agrega una y le copia las fórmulas; me deben no lleva cuotas', () => {
  const hojas = personal(2);
  const { pedir } = puente('miguel', hojas);
  assert.equal(pedir('addDebt', { debt: { ...deuda, sentido: 'deben', cuotas: 0, limite: '' } }).fila, 3);
  assert.equal(hojas['Deudas y Préstamos'].c[2][8], '=copia:4');
  assert.equal(hojas['Deudas y Préstamos'].c[2][2], 'Me deben');
  assert.equal(hojas['Deudas y Préstamos'].c[0].length, 9);
});
test('puente taller: lo que debe va a Deudas de Papá, confirmado el día anterior; no repite acreedor con saldo', () => {
  const hojas = taller();
  const { pedir } = puente('metalcorplex', hojas);
  assert.equal(pedir('addDebt', { debt: { ...deuda, cuotas: 0, limite: '' } }).fila, 3);
  const v = pedir('debts').debts[1].filas[1].valores;
  assert.deepEqual([v.Acreedor, v['Saldo Pendiente (Bs)'], v['Saldo confirmado (Bs)'], v['Confirmado el'], v.Notas], ['Óptica', '100,00', '100,00', '30/11/2026', 'Lentes']);
  assert.equal(pedir('addDebt', { debt: { ...deuda, id: 'otro1234', quien: ' banco uno' } }).error, 'existe');
  assert.equal(hojas['Deudas de Papá'].c.length, 3);
});
test('puente taller: lo que le deben va a Por Cobrar', () => {
  const { pedir } = puente('metalcorplex', taller());
  pedir('addDebt', { debt: { ...deuda, sentido: 'deben', cuotas: 0, limite: '' } });
  assert.deepEqual(pedir('debts').debts[0].filas[1].valores, { Cliente: 'Óptica', Concepto: 'Lentes', 'Monto (Bs)': '100,00', Fecha: '01/12/2026', Estado: 'Pendiente' });
});
test('puente: rechaza datos malos sin escribir, pide la clave y deja pasar lo de antes', () => {
  const hojas = personal();
  const { pedir } = puente('miguel', hojas);
  const antes = JSON.stringify(hojas['Deudas y Préstamos'].c);
  for (const [cambio, error] of [[{ monto: 0 }, 'monto'], [{ monto: '5' }, 'monto'], [{ quien: ' = ' }, 'quien'], [{ fecha: '31/02/2026' }, 'fecha'], [{ cuotas: 1.5 }, 'cuotas'], [{ limite: '' }, 'cuotas'], [{ sentido: 'x' }, 'tipo'], [{ id: '' }, 'id']]) {
    assert.equal(pedir('addDebt', { debt: { ...deuda, ...cambio } }).error, error);
  }
  assert.equal(pedir('addDebt', { debt: deuda }, 'otra').error, 'clave');
  assert.equal(pedir('inventada').error, 'accion');
  assert.equal(JSON.stringify(hojas['Deudas y Préstamos'].c), antes);
});
test('puente: borra solo la fila que se vio', () => {
  const { pedir } = puente('miguel', personal());
  pedir('addDebt', { debt: deuda });
  const f = pedir('debts').debts[0].filas[1];
  const tab = 'Deudas y Préstamos';
  assert.equal(pedir('deleteDebt', { tab, fila: 2, esperado: f.valores }).error, 'cambio');
  assert.equal(pedir('deleteDebt', { tab, fila: f.fila, esperado: {} }).error, 'cambio');
  assert.equal(pedir('deleteDebt', { tab: 'Gastos', fila: 2, esperado: f.valores }).error, 'tab');
  assert.equal(pedir('deleteDebt', { tab, fila: f.fila, esperado: f.valores }).ok, true);
  assert.deepEqual(pedir('debts').debts[0].filas.map((x) => x.valores.Persona), ['Ana']);
});
