import { canonizar, normalizar } from './suggest.js';

// Nombres de antes de diciembre de 2026 y el que los reemplaza. Sirve para lo que quedó guardado en el teléfono.
const NUEVOS = {
  miguel: {
    alimentacion: 'Alimentación: Comida fuera', transporte: 'Transporte: Taxi', 'transporte: micro y taxi': 'Transporte: Taxi', auto: 'Transporte: Mantenimiento', vivienda: 'Vivienda: Equipamiento',
    'servicios (luz/agua/internet)': 'Servicios', gustos: 'Salidas y gustos: Compras por gusto', salidas: 'Salidas y gustos: Salidas',
  },
  metalcorplex: {
    'sueldo trabajador': 'Taller: Sueldos', 'compra de materiales': 'Taller: Materiales', herramientas: 'Taller: Herramientas', 'servicios basicos taller': 'Taller: Servicios',
    'viveres hogar': 'Familia: Víveres', alimentacion: 'Familia: Comida', 'servicios basicos casa': 'Familia: Servicios casa', salud: 'Familia: Salud', transporte: 'Familia: Transporte',
    'plata a mama': 'Familia: Efectivo', otro: 'Familia: Otros', auto: 'Bienes: Auto',
  },
};
export const nombreNuevo = (esp, tipo, categoria) => (tipo === 'gasto' ? NUEVOS[esp]?.[normalizar(categoria)] ?? null : null);

// La categoría como está hoy en la lista de la hoja, con su nombre anterior o el nuevo.
export const alDia = (esp, tipo, categoria, lista) => canonizar(categoria ?? '', lista) ?? canonizar(nombreNuevo(esp, tipo, categoria) ?? '', lista);
