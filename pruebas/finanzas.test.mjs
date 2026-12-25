// node --test pruebas/*.mjs    (datos inventados)
import test from 'node:test';
import assert from 'node:assert/strict';
import { resumenMes, porDia, nombreCorto, ordenarCategorias, buscarFilas, mesesConDatos } from '../lib/summary.js';
import { leerDeudas, saldoConTaller } from '../lib/deudas.js';
import { pulsar, valorDe, verMonto } from '../lib/teclado.js';
import { parseFecha, fechaAIso } from '../lib/dates.js';
import { formatEntero } from '../lib/money.js';

const g = (fecha, categoria, monto, descripcion = '') => ({ fecha, categoria, monto, descripcion, beneficiario: 'Yo' });

test('los préstamos recibidos no cuentan como ingreso', () => {
  const r = resumenMes({ gastos: [g('02/10/2026', 'Ropa', '1.200,50')], ingresos: [g('01/10/2026', 'Sueldo', '1.000,00'), g('03/10/2026', 'Préstamo recibido', '500,00')] }, {}, '2026-10');
  assert.deepEqual([r.entro, r.salio, r.resto, r.prestado], [1000, 1200.5, -200.5, 500]);
});
test('cada mes cuenta solo lo suyo', () => {
  const r = resumenMes({ gastos: [g('30/09/2026', 'Ropa', '10,00')], ingresos: [] }, {}, '2026-10');
  assert.equal(r.hayGastos, false);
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
