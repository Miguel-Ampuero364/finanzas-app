// node --test pruebas/*.mjs    (datos inventados)
import test from 'node:test';
import assert from 'node:assert/strict';
import { resumenMes, porDia, nombreCorto, ordenarCategorias, principales, buscarFilas, mesesConDatos } from '../lib/summary.js';
import { alDia, nombreNuevo } from '../lib/renombradas.js';
import { crearCola, enviarPendientes, recuperarRechazadas } from '../lib/queue.js';
import { leerDeudas, repartirCuotas, saldoConTaller } from '../lib/deudas.js';
import { pulsar, valorDe, verMonto } from '../lib/teclado.js';
import { parseFecha, fechaAIso, sumarMeses } from '../lib/dates.js';
import { formatEntero } from '../lib/money.js';
import { fijosParaMostrar } from '../lib/fijos.js';
import { nombrePeriodo } from '../lib/periodo.js';
import { filaNueva, mismoMovimiento } from '../lib/movimientos.js';

const g = (fecha, categoria, monto, descripcion = '') => ({ fecha, categoria, monto, descripcion, beneficiario: 'Yo' });

test('los préstamos recibidos no cuentan como ingreso', () => {
  const r = resumenMes({ gastos: [g('02/10/2026', 'Ropa', '1.200,50')], ingresos: [g('01/10/2026', 'Sueldo', '1.000,00'), g('03/10/2026', 'Préstamo recibido', '500,00')] }, {}, '2026-10');
  assert.deepEqual([r.entro, r.salio, r.resto, r.sinSerIngreso.total], [1000, 1200.5, -200.5, 500]);
});
test('dólares, cobros y devoluciones no son ingreso; pagar deudas o prestar no es gasto', () => {
  const r = resumenMes({
    gastos: [g('02/10/2026', 'Auto', '100,00'), g('02/10/2026', 'Prestamo', '40,00'), g('02/10/2026', 'Préstamo a Miguel', '30,00'), g('02/10/2026', 'Pago de deuda', '20,00')],
    ingresos: [g('01/10/2026', 'Venta de Maquinaria', '500,00'), g('01/10/2026', 'Cambio de dólares', '900,00'), g('01/10/2026', 'Cobro de deudas', '80,00'), g('01/10/2026', 'Devolución de Miguel', '7,00')],
  }, {}, '2026-10');
  assert.deepEqual([r.entro, r.salio, r.sinSerIngreso.total, r.sinSerGasto.total], [500, 100, 987, 90]);
  assert.deepEqual(r.categorias.map((c) => c.nombre), ['Auto']);
  assert.deepEqual(r.sinSerIngreso.partes[0], { nombre: 'cambio de dólares', total: 900 });
});
test('cada mes cuenta solo lo suyo', () => {
  const r = resumenMes({ gastos: [g('30/09/2026', 'Ropa', '10,00')], ingresos: [] }, {}, '2026-10');
  assert.equal(r.hayGastos, false);
});
test('varios meses suman lo mismo que cada uno por separado, sin préstamos ni pagos de deuda', () => {
  const filas = {
    gastos: [g('30/09/2026', 'Ropa', '10,10'), g('02/10/2026', 'Ropa', '20,20'), g('03/10/2026', 'Pago de deuda', '300,00'), g('01/12/2026', 'Auto', '5,00'), g('17/10/0206', 'Auto', '99,00')],
    ingresos: [g('01/09/2026', 'Sueldo', '100,00'), g('01/10/2026', 'Préstamo recibido', '500,00'), g('01/12/2026', 'Cambio de dólares', '70,00')],
  };
  const meses = ['2026-09', '2026-10', '2026-12'];
  const r = resumenMes(filas, {}, meses);
  assert.deepEqual([r.entro, r.salio, r.resto, r.sinSerIngreso.total, r.sinSerGasto.total], [100, 35.3, 64.7, 570, 300]);
  const sueltos = meses.map((m) => resumenMes(filas, {}, m));
  assert.equal(Math.round(sueltos.reduce((t, x) => t + x.salio, 0) * 100) / 100, r.salio);
  assert.deepEqual(resumenMes(filas, {}, ['2026-09', '2026-12']).categorias.map((c) => [c.nombre, c.total]), [['Ropa', 10.1], ['Auto', 5]]);
});
test('el nombre de los meses elegidos', () => {
  const n = (...m) => nombrePeriodo(m, new Date(2026, 11, 27));
  assert.equal(n('2026-12'), 'en diciembre');
  assert.equal(n('2026-12', '2026-10'), 'en octubre y diciembre');
  assert.equal(n('2027-01', '2026-11', '2026-12'), 'de noviembre a enero de 2027');
  assert.equal(n('2026-09', '2026-10', '2026-12'), 'en 3 meses');
});
test('el exceso es lo que pasa del presupuesto; presupuesto 0 es sin presupuesto', () => {
  const r = resumenMes({ gastos: [g('02/10/2026', 'Ropa ', '150,00'), g('02/10/2026', 'Auto', '80,00')], ingresos: [] }, { Ropa: '100,00', Auto: '0,00' }, '2026-10');
  assert.deepEqual(r.categorias.map((c) => [c.nombre, c.tope, c.exceso]), [['Ropa', 100, 50], ['Auto', null, 0]]);
});
test('una fecha con año 0206 es ilegible y sale primero para corregirla', () => {
  assert.equal(parseFecha('17/10/0206'), null);
  assert.equal(fechaAIso('17/10/0206'), '');
  const dias = porDia([g('31/10/2026', 'Auto', '1,00'), g('17/10/0206', 'Auto', '1,00'), g('02/01/2025', 'Auto', '1,00')], new Date(2026, 9, 31));
  assert.deepEqual(dias.map((d) => d.titulo), ['Fecha por corregir', '31 de octubre', '2 de enero de 2025']);
});
test('nombres cortos', () => {
  assert.equal(nombreCorto('Servicios (luz/agua/internet)'), 'Servicios');
  assert.equal(nombreCorto('Alimentacion '), 'Alimentación');
  assert.equal(nombreCorto('Gustos'), 'Gustos');
});
test('las categorías más usadas van primero y las vacías no salen', () => {
  assert.deepEqual(ordenarCategorias(['Auto', '', 'Ropa', 'Salud'], [g('', 'Salud', '1')]), ['Salud', 'Auto', 'Ropa']);
});
test('buscar sin acentos, también por persona', () => {
  assert.equal(buscarFilas([g('', 'Alimentación', '1', 'Almuerzo')], 'alimentacion').length, 1);
  assert.equal(buscarFilas([g('', 'Ropa', '1', 'Camisa')], 'yo').length, 1);
});
test('el mes actual siempre se puede elegir', () => {
  assert.deepEqual(mesesConDatos({ gastos: [g('01/10/2026', 'Ropa', '1')], ingresos: [] }, new Date(2026, 11, 25)), ['2026-12', '2026-10']);
});
test('deudas: junta por persona, separa a favor y salta las pagadas y las de saldo 0', () => {
  const persona = (Persona, Tipo, m, Estado) => ({ fila: 2, valores: { Persona, Tipo, Concepto: 'x', 'Monto (Bs)': m, Estado } });
  const d = leerDeudas([
    { tab: 'A', estadoCol: 'Estado', pagado: 'Pagado', filas: [persona('Ana', 'Yo debo', '1.000,00', 'Pendiente'), persona('ana', 'Yo debo', '500,00', 'Pendiente'), persona('Ana', 'Yo debo', '9,00', 'Pagado'), persona('Luis', 'Me deben', '20,00', 'Pendiente')] },
    { tab: 'B', filas: [{ fila: 2, valores: { Acreedor: 'Banco', Tipo: 'Crédito', 'Monto Original (Bs)': '50,00', 'Saldo Pendiente (Bs)': '0,00' } }] },
    { tab: 'C', estadoCol: 'Estado', pagado: 'Cobrado', filas: [{ fila: 2, valores: { Cliente: 'Eva', Concepto: 'venta', 'Monto (Bs)': '70,00', Estado: 'Pendiente' } }] },
  ]);
  assert.deepEqual(d.map((x) => [x.quien, x.monto, x.aFavor]), [['Ana', 1500, false], ['Luis', 20, true], ['Eva', 70, true]]);
});
const deuda = (Persona, m, Saldo) => ({ fila: 2, valores: { Persona, Tipo: 'Yo debo', 'Monto (Bs)': m, Estado: 'Pendiente', ...(Saldo === undefined ? {} : { 'Saldo Pendiente (Bs)': Saldo }) } });
const pago = (beneficiario, monto, pendiente) => ({ ...g('05/10/2026', 'Pago de deuda', monto), beneficiario, pendiente });
test('sin saldo en la hoja, los pagos bajan primero la deuda más vieja', () => {
  const [d] = leerDeudas([{ tab: 'A', filas: [deuda('Ana', '1.000,00'), deuda('Ana', '1.000,00'), deuda('Ana', '500,00')] }], [pago('ana', '1.200,00'), pago('Luis', '50,00')]);
  assert.deepEqual([d.monto, d.partes.map((p) => p.monto)], [1300, [800, 500]]);
});
test('con saldo en la hoja solo se descuentan los pagos por subir', () => {
  const d = leerDeudas([{ tab: 'A', filas: [deuda('Ana', '1.000,00', '0,00'), deuda('Ana', '1.000,00', '800,00')] }], [pago('Ana', '1.200,00'), pago('Ana', '300,00', true)]);
  assert.deepEqual(d.map((x) => x.monto), [500]);
});
test('una deuda pagada por completo desaparece y lo que me deben no baja con mis pagos', () => {
  const aFavor = { fila: 3, valores: { Persona: 'Ana', Tipo: 'Me deben', 'Monto (Bs)': '70,00' } };
  const d = leerDeudas([{ tab: 'A', filas: [deuda('Ana', '100,00'), aFavor] }], [pago('Ana', '100,00')]);
  assert.deepEqual(d.map((x) => [x.monto, x.aFavor]), [[70, true]]);
});
test('saldo con el taller', () => {
  assert.equal(saldoConTaller({ gastos: [], ingresos: [] }), null);
  assert.equal(saldoConTaller({ gastos: [g('', 'Préstamo a Miguel', '100,00')], ingresos: [g('', 'Devolución de Miguel', '110,00')] }), -10);
});
test('teclado', () => {
  const escribir = (t) => [...t].reduce(pulsar, '');
  assert.equal(escribir('32,55'), '32,55');
  assert.equal(escribir('32,559'), '32,55');
  assert.equal(escribir(',5'), '0,5');
  assert.equal(escribir('05'), '5');
  assert.equal(escribir('12x'), '1');
  assert.equal(valorDe('1234,5'), 1234.5);
  assert.equal(verMonto('1234,'), '1.234,');
  assert.equal(formatEntero(4619.82), '4.620');
});
test('las subcategorías se juntan en su principal, también el presupuesto', () => {
  const r = resumenMes({ gastos: [g('02/10/2026', 'Alimentación: Mercado', '40,00'), g('02/10/2026', 'Alimentación: Comida fuera', '90,00'), g('02/10/2026', 'Ropa', '10,00')], ingresos: [] },
    { 'Alimentación: Mercado': '100,00', 'Alimentación: Comida fuera': '' }, '2026-10');
  const [a, b] = r.categorias;
  assert.deepEqual([a.nombre, a.total, a.tope, a.exceso, a.subs], ['Alimentación', 130, 100, 30, [{ nombre: 'Comida fuera', total: 90 }, { nombre: 'Mercado', total: 40 }]]);
  assert.deepEqual([b.nombre, b.subs, r.salio], ['Ropa', [], 140]);
  assert.equal(nombreCorto('Alimentación: Mercado'), 'Mercado');
});
test('las principales se muestran una vez', () => {
  assert.deepEqual(principales(['Transporte: Gasolina', 'Ropa', 'Transporte: Micro']), [
    { nombre: 'Transporte', cats: ['Transporte: Gasolina', 'Transporte: Micro'] }, { nombre: 'Ropa', cats: ['Ropa'] }]);
});
test('un nombre anterior pasa al nuevo solo si la hoja ya no lo tiene', () => {
  assert.equal(alDia('miguel', 'gasto', 'Auto', ['Transporte: Mantenimiento']), 'Transporte: Mantenimiento');
  assert.equal(alDia('miguel', 'gasto', 'Auto', ['Auto']), 'Auto');
  assert.equal(alDia('metalcorplex', 'ingreso', 'Otro', ['Venta']), null);
});
test('lo que esperaba sin conexión sube con el nombre nuevo', async () => {
  const m = new Map();
  const c = crearCola({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }, 'x');
  c.agregar({ id: '1', tipo: 'gasto', categoria: 'Auto' });
  c.agregar({ id: '2', tipo: 'gasto', categoria: 'Inventada' });
  const subidas = [];
  await enviarPendientes(c, { agregar: async (e) => (e.categoria.includes(':') ? { ok: true } : { error: 'categoria' }) }, (e) => subidas.push(e.categoria), (e) => nombreNuevo('miguel', e.tipo, e.categoria));
  assert.deepEqual([subidas, c.lista().map((e) => [e.id, e.rechazo])], [['Transporte: Mantenimiento'], [['2', 'categoria']]]);
});

test('por persona: agrupa sin mirar mayúsculas, no cuenta pagos de deuda y suma lo mismo que las categorías', () => {
  const de = (beneficiario, categoria, monto) => ({ ...g('02/10/2026', categoria, monto), beneficiario });
  const r = resumenMes({ gastos: [de('Yo', 'Ropa', '100,00'), de('yo ', 'Auto', '20,50'), de('Ana', 'Ropa', '30,00'), de('', 'Ropa', '5,00'), de('Ana', 'Pago de deuda', '900,00')], ingresos: [] }, {}, '2026-10');
  assert.deepEqual(r.personas.map((p) => [p.nombre, p.total, p.categorias.length]), [['Yo', 120.5, 2], ['Ana', 30, 1], ['Sin asignar', 5, 1]]);
  assert.equal(r.personas.reduce((a, p) => a + p.total, 0), r.salio);
});
test('sumar meses pasa el 31 al último día y cambia de año', () => {
  assert.deepEqual([sumarMeses('31/01/2027', 1), sumarMeses('31/01/2027', 2), sumarMeses('15/12/2026', 1), sumarMeses('29/02/2028', 12), sumarMeses('', 1)], ['28/02/2027', '31/03/2027', '15/01/2027', '28/02/2029', null]);
});
test('las cuotas suman el total: la última lleva los centavos', () => {
  assert.deepEqual(repartirCuotas(100, 3, '01/01/2027').map((c) => c.monto), [33.33, 33.33, 33.34]);
  assert.deepEqual(repartirCuotas(200.4, 4, '01/01/2027').map((c) => c.monto), [50.1, 50.1, 50.1, 50.1]);
});
test('una deuda en cuotas dice cuál toca, también con un pago a medias', () => {
  const con = (saldo, extra = {}) => leerDeudas([{ tab: 'Deudas y Préstamos', estadoCol: 'Estado', pagado: 'Pagado', filas: [{ fila: 2, valores: { Persona: 'Tienda', Tipo: 'Yo debo', 'Monto (Bs)': '400,00', Estado: 'Pendiente', 'Saldo Pendiente (Bs)': saldo, Cuotas: '4', 'Primera cuota': '31/01/2027', ...extra } }] }])[0];
  assert.equal(con('400,00').siguiente.numero, 1);
  assert.deepEqual(con('250,00').siguiente, { numero: 2, monto: 100, fecha: '28/02/2027', falta: 50 });
  assert.equal(con('400,00', { Cuotas: '' }).siguiente, null);
  assert.equal(con('400,00', { 'Primera cuota': '' }).siguiente.fecha, null);
});

const FIJOS = { ingresos: [{ concepto: 'Sueldo (día 15)', monto: 100, dia: 15 }, { concepto: 'Sueldo (fin de mes)', monto: 200, dia: 31 }] };
const faltan = (hoy, ...descripciones) => fijosParaMostrar(FIJOS, { ingresos: descripciones.map((d) => g('14/11/2026', 'Sueldo', '100,00', d)) }, hoy).filter((f) => !f.hecho).map((f) => f.concepto);
test('el sueldo que la hoja anotó sola no se vuelve a sugerir', () => {
  const fin = new Date(2026, 10, 30);
  assert.deepEqual(faltan(fin, 'Sueldo (pago día 15)', 'Sueldo (saldo fin de mes)'), []);
  assert.deepEqual(faltan(fin, 'Sueldo (pago día 15)'), ['Sueldo (fin de mes)']);
  assert.deepEqual(faltan(fin, 'Aguinaldo (pago día 15)', 'Sueldo'), ['Sueldo (día 15)', 'Sueldo (fin de mes)']);
});
test('un ingreso fijo no se sugiere antes de su día; un gasto fijo sí', () => {
  assert.deepEqual(faltan(new Date(2026, 10, 14)), []);
  assert.deepEqual(faltan(new Date(2026, 10, 15)), ['Sueldo (día 15)']);
  assert.equal(fijosParaMostrar({ gastos: [{ concepto: 'Alquiler', monto: 5, dia: 28 }] }, {}, new Date(2026, 10, 1)).length, 1);
});
test('un movimiento es el mismo aunque la hoja le dé otro formato, y no si cambió', () => {
  const app = filaNueva({ tipo: 'gasto', fecha: '01/11/2026', categoria: 'Salud', descripcion: 'Jarabe', monto: 1260.5 }, 9);
  const hoja = { ...app, fecha: '1/11/2026', monto: '1260,5' };
  assert.equal(mismoMovimiento(app, hoja), true);
  for (const cambio of [{ monto: '1260' }, { fecha: '2/11/2026' }, { categoria: 'Ropa' }, { descripcion: 'Otro' }]) assert.equal(mismoMovimiento(app, { ...hoja, ...cambio }), false);
});

test('lo rechazado por una categoría renombrada vuelve a subir, salvo que ya esté en la hoja', () => {
  const datos = new Map();
  const c = crearCola({ getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) }, 'c');
  for (const [id, categoria, rechazo] of [['1', 'Auto', 'categoria'], ['2', 'Auto', 'categoria'], ['3', 'Inventada', 'categoria'], ['4', 'Auto', 'monto'], ['5', 'Ropa']]) c.agregar({ id, tipo: 'gasto', categoria, ...(rechazo && { rechazo }) });
  recuperarRechazadas(c, (e) => nombreNuevo('miguel', e.tipo, e.categoria), (e) => e.id === '2');
  assert.deepEqual(c.lista().map((e) => [e.id, e.categoria, e.rechazo]), [['1', 'Transporte: Mantenimiento', undefined], ['2', 'Auto', 'categoria'], ['3', 'Inventada', 'categoria'], ['4', 'Auto', 'monto'], ['5', 'Ropa', undefined]]);
});
