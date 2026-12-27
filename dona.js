import { el } from './dom.js';
import { porciento } from './lib/partes.js';

const SVG = 'http://www.w3.org/2000/svg';
const LADO = 184;
const RADIO = 78;
const SEPARACION = 3;

function trazo(desde, hasta, atributos) {
  const punto = (a) => `${LADO / 2 + RADIO * Math.sin(a)} ${LADO / 2 - RADIO * Math.cos(a)}`;
  const p = document.createElementNS(SVG, 'path');
  // La vuelta completa se dibuja en dos mitades: un arco no puede terminar donde empieza.
  const medio = (desde + hasta) / 2;
  p.setAttribute('d', `M${punto(desde)}A${RADIO} ${RADIO} 0 0 1 ${punto(medio)}A${RADIO} ${RADIO} 0 0 1 ${punto(hasta)}`);
  for (const [k, v] of Object.entries(atributos)) p.setAttribute(k, v);
  return p;
}

// El dibujo no se lee en voz alta: la lista de abajo dice lo mismo y también se toca.
export function dona(lista, elegida, alElegir) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${LADO} ${LADO}`);
  const margen = lista.length > 1 ? SEPARACION / RADIO / 2 : 0;
  const zonas = [];
  let desde = 0;
  for (const p of lista) {
    const hasta = desde + p.parte * 2 * Math.PI;
    // Una parte muy chica se ve igual, aunque se coma un poco de la separación.
    const m = Math.min(margen, (hasta - desde) / 4);
    svg.append(trazo(desde + m, hasta - m, { fill: 'none', stroke: p.color, 'stroke-width': p === elegida ? 28 : 22 }));
    const zona = trazo(desde, hasta, { fill: 'none', stroke: 'transparent', 'stroke-width': 44, 'pointer-events': 'stroke' });
    zona.addEventListener('click', () => alElegir(p));
    zonas.push(zona);
    desde = hasta;
  }
  svg.append(...zonas);
  return el('div', { class: 'dona', 'aria-hidden': 'true' }, svg, el('div', { class: 'centro-dona' }, el('b', {}, porciento(elegida.parte)), el('span', {}, elegida.nombre)));
}
