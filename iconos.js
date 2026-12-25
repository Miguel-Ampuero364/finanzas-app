// Íconos dibujados a mano: un solo trazo, puntas redondas, color heredado.
const SVG = 'http://www.w3.org/2000/svg';
const FORMAS = {
  inicio: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  movs: 'M4 7h16M4 12h16M4 17h10',
  deudas: 'M4 8h15l-4-4M20 16H5l4 4',
  mas: 'M12 5v14M5 12h14',
  cerrar: 'M6 6l12 12M18 6L6 18',
  bajar: 'M7 10l5 5 5-5',
  borrar: 'M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4',
  ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 104 0 2 2 0 10-4 0M7 17a2 2 0 104 0 2 2 0 10-4 0',
};

export function icono(nombre, tam = 22) {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', width: tam, height: tam, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  })) svg.setAttribute(k, v);
  const trazo = document.createElementNS(SVG, 'path');
  trazo.setAttribute('d', FORMAS[nombre]);
  svg.append(trazo);
  return svg;
}
