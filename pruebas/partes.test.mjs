// Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { partes, porciento, OTRAS, GRIS } from '../lib/partes.js';

const lista = (...pares) => pares.map(([clave, total]) => ({ clave, nombre: clave, total }));

test('la dona muestra las cinco mayores y junta el resto en gris', () => {
  const p = partes(lista(['a', 40], ['b', 20], ['c', 15], ['d', 10], ['e', 8], ['f', 5], ['g', 2]));
  assert.equal(p.length, 6);
  assert.deepEqual([p[5].clave, p[5].total, p[5].color, p[5].resto.length], [OTRAS, 7, GRIS, 2]);
  assert.equal(new Set(p.map((x) => x.color)).size, 6);
  assert.ok(Math.abs(p.reduce((t, x) => t + x.parte, 0) - 1) < 1e-9);
});

test('una sexta sola conserva su nombre, y sin gastos no hay partes', () => {
  assert.equal(partes(lista(['a', 6], ['b', 5], ['c', 4], ['d', 3], ['e', 2], ['f', 1]))[5].clave, 'f');
  assert.deepEqual(partes([]), []);
});

test('el color no cambia cuando cambia el orden', () => {
  const color = (l) => Object.fromEntries(partes(l).map((x) => [x.clave, x.color]));
  assert.deepEqual(color(lista(['transporte', 9], ['ropa', 5], ['salud', 2])), color(lista(['salud', 9], ['transporte', 5], ['ropa', 2])));
  assert.equal(color(lista(['ropa', 9], ['alimentacion', 1])).alimentacion, color(lista(['alimentacion', 9])).alimentacion);
});

test('porcentajes', () => {
  assert.deepEqual([0.004, 0.005, 0.36, 1].map(porciento), ['<1%', '1%', '36%', '100%']);
});
