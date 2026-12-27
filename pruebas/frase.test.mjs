// Frases inventadas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, palabraClave } from '../lib/frase.js';

const h = (...l) => l.map(([descripcion, categoria, beneficiario = 'Yo']) => ({ descripcion, categoria, beneficiario }));
const ctx = (mas = {}) => ({
  esp: 'miguel', yo: 'miguel', hoy: new Date(2026, 11, 26),
  cuentas: {
    miguel: { gasto: ['Alimentación', 'Transporte', 'Auto', 'Servicios (luz/agua/internet)', 'Salud', 'Educación', 'Ropa', 'Salidas', 'Regalos', 'Otros'], ingreso: ['Sueldo', 'Reembolso', 'Otro', 'Préstamo recibido'], personas: ['Yo', 'Ana', 'Casa', 'Mamá'], recordadas: {}, historial: h(['Copias', 'Educación', 'Ana'], ['Copias', 'Educación', 'Ana'], ['Copias', 'Educación', 'Ana'], ['Copias', 'Educación', 'Ana'], ['Yango', 'Transporte'], ['Casa a oficina', 'Transporte']) },
    metalcorplex: { gasto: ['Sueldo Trabajador', 'Compra de Materiales', 'Víveres Hogar', 'Servicios Básicos Casa', 'Servicios Básicos Taller', 'Préstamo a Miguel', 'Otro', 'Alimentacion ', 'Auto', 'Prestamo'], ingreso: ['Servicio de Taller', 'Otro'], personas: ['Papá', 'Luis', 'Miguel'], recordadas: {}, historial: [] },
  },
  ...mas,
});
const conDeudas = () => {
  const c = ctx();
  c.cuentas.miguel.gasto.push('Pago de deuda');
  c.cuentas.metalcorplex.ingreso.push('Préstamo recibido', 'Cambio de dólares', 'Cobro de deudas');
  c.cuentas.metalcorplex.personas.push('Banco Unión', 'QR Crédito');
  return c;
};
for (const [frase, esp, tipo, monto, categoria, persona] of [
  ['pagué deuda a mamá 200', undefined, undefined, 200, 'Pago de deuda', 'Mamá'],
  ['pago de deuda mamá 200', undefined, undefined, 200, 'Pago de deuda', 'Mamá'],
  ['cuota préstamo 300', undefined, undefined, 300, 'Pago de deuda', undefined],
  ['cuota banco unión 900 taller', 'metalcorplex', undefined, 900, 'Prestamo', 'Banco Unión'],
  ['pagué deuda a banco unión 900 taller', 'metalcorplex', undefined, 900, 'Prestamo', 'Banco Unión'],
  ['qr crédito 500 taller', 'metalcorplex', undefined, 500, 'Prestamo', 'QR Crédito'],
  ['cobré deuda 500 taller', 'metalcorplex', 'ingreso', 500, 'Cobro de deudas', undefined],
  ['me pagaron lo que me debían 500 taller', 'metalcorplex', 'ingreso', 500, 'Cobro de deudas', undefined],
  ['me prestaron 1000 taller', 'metalcorplex', 'ingreso', 1000, 'Préstamo recibido', undefined],
  ['cambio de dólares 700 taller', 'metalcorplex', 'ingreso', 700, 'Cambio de dólares', undefined],
  ['cambié 100 dólares 700 bs taller', 'metalcorplex', 'ingreso', 700, 'Cambio de dólares', undefined],
]) test(`deudas y dólares: ${frase}`, () => {
  const r = interpretar(frase, conDeudas());
  assert.deepEqual([r.esp, r.tipo, r.monto, r.categoria, r.persona], [esp, tipo, monto, categoria, persona]);
});

const casos = [
  ['45 gasolina taller', { esp: 'metalcorplex', monto: 45, descripcion: 'Gasolina', categoria: 'Auto' }],
  ['cuarenta y cinco bolivianos de gasolina del taller', { esp: 'metalcorplex', monto: 45, descripcion: 'Gasolina', categoria: 'Auto' }],
  ['yango ana 13,50', { monto: 13.5, persona: 'Ana', descripcion: 'Yango', categoria: 'Transporte' }],
  ['yango casa 8', { monto: 8, descripcion: 'Yango casa', categoria: 'Transporte' }],
  ['almuerzo casa 84', { monto: 84, persona: 'Casa', descripcion: 'Almuerzo', categoria: 'Alimentación' }],
  ['para la casa 55', { monto: 55, persona: 'Casa', descripcion: 'Casa' }],
  ['2 pollos 45', { monto: 45, descripcion: '2 pollos', categoria: 'Alimentación' }],
  ['45bs pan', { monto: 45, descripcion: 'Pan', categoria: 'Alimentación' }],
  ['45 con 50 pan', { monto: 45.5, descripcion: 'Pan', categoria: 'Alimentación' }],
  ['un taxi 15 efectivo', { monto: 15, metodo: 'Efectivo', descripcion: 'Taxi', categoria: 'Transporte' }],
  ['ayer cine 56', { fecha: '2026-12-25', monto: 56, descripcion: 'Cine', categoria: 'Salidas' }],
  ['camisa 120 el lunes', { fecha: '2026-12-21', monto: 120, descripcion: 'Camisa', categoria: 'Ropa' }],
  ['30 de diciembre pan 5', { fecha: '2025-12-30', monto: 5, descripcion: 'Pan', categoria: 'Alimentación' }],
  ['copias 27', { monto: 27, persona: 'Ana', descripcion: 'Copias', categoria: 'Educación' }],
  ['sueldo 1234,56', { tipo: 'ingreso', monto: 1234.56, descripcion: 'Sueldo', categoria: 'Sueldo' }],
  ['sueldo luis 70 taller', { esp: 'metalcorplex', monto: 70, persona: 'Luis', descripcion: 'Sueldo', categoria: 'Sueldo Trabajador' }],
  ['me prestó mamá 500', { tipo: 'ingreso', monto: 500, descripcion: 'Me prestó mamá', categoria: 'Préstamo recibido' }],
  ['cobre 90 taller', { esp: 'metalcorplex', monto: 90, descripcion: 'Cobre' }],
  ['cobré 5000 trabajo taller', { esp: 'metalcorplex', tipo: 'ingreso', monto: 5000, descripcion: 'Cobré trabajo', categoria: 'Servicio de Taller' }],
  ['me pidió efectivo 200 taller', { esp: 'metalcorplex', monto: 200, metodo: 'Efectivo', descripcion: 'Me pidió efectivo', categoria: 'Otro' }],
  ['45 almuerzo pagó el taller', { esp: 'miguel', pago: true, monto: 45, descripcion: 'Almuerzo', categoria: 'Alimentación' }],
  ['100 dólares', { descripcion: '100 dólares' }],
  ['servilleteros 40', { monto: 40, descripcion: 'Servilleteros' }],
  ['', {}],
];
for (const [frase, espera] of casos) test(`frase: ${frase || '(vacía)'}`, () => assert.deepEqual(interpretar(frase, ctx()), espera));

test('con el monto tecleado, los números quedan en la descripción', () => {
  assert.equal(interpretar('2 pollos', ctx({ montoFijo: true })).descripcion, '2 pollos');
});
test('la cuenta elegida a mano manda', () => {
  const r = interpretar('45 gasolina taller', ctx({ espFijo: true }));
  assert.deepEqual([r.esp, r.categoria], [undefined, 'Auto']);
});
test('una corrección recordada pesa más que la lista', () => {
  const c = ctx();
  c.cuentas.miguel.recordadas = { [palabraClave('Servilleteros nuevos', 'gasto')]: 'Regalos', [palabraClave('Soda', 'gasto')]: 'Salidas' };
  assert.equal(interpretar('servilletero 40', c).categoria, 'Regalos');
  assert.equal(interpretar('8 soda', c).categoria, 'Salidas');
});

const nuevas = () => {
  const c = conDeudas();
  c.cuentas.miguel.historial = [];
  c.cuentas.miguel.gasto = ['Alimentación: Mercado', 'Alimentación: Comida fuera', 'Alimentación: Antojos y bebidas', 'Transporte: Micro', 'Transporte: Taxi', 'Transporte: Gasolina', 'Transporte: Mantenimiento', 'Vivienda: Limpieza', 'Vivienda: Equipamiento', 'Vivienda: Arreglos', 'Salidas y gustos: Salidas', 'Salidas y gustos: Compras por gusto', 'Cuidado personal', 'Servicios', 'Suscripciones', 'Salud', 'Educación', 'Ropa', 'Deporte', 'Regalos', 'Pago de deuda', 'Otros'];
  c.cuentas.metalcorplex.gasto = ['Taller: Sueldos', 'Taller: Materiales', 'Taller: Herramientas', 'Taller: Servicios', 'Familia: Víveres', 'Familia: Comida', 'Familia: Servicios casa', 'Familia: Salud', 'Familia: Transporte', 'Familia: Efectivo', 'Familia: Otros', 'Bienes: Compras y trámites', 'Bienes: Auto', 'Prestamo', 'Préstamo a Miguel', 'Devolución de Miguel'];
  return c;
};
for (const [frase, categoria] of [
  ['almuerzo 20', 'Alimentación: Comida fuera'], ['soda 8', 'Alimentación: Antojos y bebidas'], ['queso 27', 'Alimentación: Mercado'], ['mercado 90', 'Alimentación: Mercado'],
  ['yango casa 8', 'Transporte: Taxi'], ['taxi 16', 'Transporte: Taxi'], ['micro 3', 'Transporte: Micro'], ['efectivo para micro 20', 'Transporte: Micro'], ['efectivo para taxi 20', 'Transporte: Taxi'], ['moto 10', 'Transporte: Taxi'], ['gasolina 50', 'Transporte: Gasolina'], ['gomero 25', 'Transporte: Mantenimiento'], ['pintura 150', 'Vivienda: Arreglos'],
  ['detergente 12', 'Vivienda: Limpieza'], ['barbero 80', 'Cuidado personal'], ['cejas 50', 'Cuidado personal'], ['cine 56', 'Salidas y gustos: Salidas'], ['internet 5', 'Servicios'],
  ['cuota préstamo 300', 'Pago de deuda'], ['alimentación 30', 'Alimentación: Mercado'], ['streaming 50', 'Suscripciones'], ['preste 50 a ana', 'Otros'],
  ['gasolina 50 taller', 'Bienes: Auto'], ['cre 200 taller', 'Taller: Servicios'], ['sueldo luis 70 taller', 'Taller: Sueldos'], ['planchas 900 taller', 'Taller: Materiales'],
  ['víveres 300 taller', 'Familia: Víveres'], ['almuerzo 90 taller', 'Familia: Comida'], ['me pidió efectivo 200 taller', 'Familia: Efectivo'], ['cuota banco unión 900 taller', 'Prestamo'],
  ['préstamo miguel 40 taller', 'Préstamo a Miguel'], ['me prestaron 1000 taller', 'Préstamo recibido'], ['encomienda 30', 'Otros'], ['medicamentos 30 taller', 'Familia: Salud'], ['taxi 20 taller', 'Familia: Transporte'],
]) test(`subcategoría: ${frase}`, () => assert.equal(interpretar(frase, nuevas()).categoria, categoria));
test('dos veces para la misma persona no alcanza para proponerla', () => {
  const c = nuevas();
  c.cuentas.miguel.historial = h(['Taxi', 'Transporte: Taxi', 'Ana'], ['Taxi', 'Transporte: Taxi', 'Ana']);
  assert.equal(interpretar('taxi 16', c).persona, undefined);
  assert.equal(interpretar('taxi 16 ana', c).persona, 'Ana');
});
