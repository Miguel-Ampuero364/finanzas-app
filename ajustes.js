// Ajustes: conexión con las hojas, lo que falta subir, exportar y diagnóstico.
import { el, poner, descargar } from './dom.js';
import { ESPACIOS, NOMBRES, ajustes, alCambiar, api, cola, cuenta, filasVisibles, guardarJson, leerJson, quitarDeCola, sincronizar, textoCola, textoError, yaEnHoja } from './datos.js';
import { crearApi } from './lib/api.js';
import { aCsv, nombreArchivo } from './lib/exportar.js';
import { ordenarPorFecha, unirMovimientos } from './lib/summary.js';
import { informeDiagnostico } from './lib/diagnostico.js';
import { recogerDiagnostico } from './diagnostico.js';

const MARCA = 'finanzas-conexion:';
let pintarCola = () => {};
alCambiar(() => pintarCola());

export function pintarAjustes(raiz, { errores, estado, esp }) {
  const boton = (texto, accion) => el('button', { type: 'button', class: 'enlace', onclick: accion }, texto);

  const pendientes = el('section');
  pintarCola = () => {
    if (!pendientes.isConnected) return;
    const filas = ESPACIOS.flatMap((e) => cola(e).lista().map((x) => ({ ...x, esp: e })));
    const fallos = ESPACIOS.filter((e) => cuenta(e).error);
    poner(pendientes,
      ...fallos.map((e) => el('p', { class: 'nota mal' }, `${NOMBRES[e]}: ${textoError(cuenta(e).error)}`)),
      filas.length > 0 && el('h2', {}, 'Por subir a tu hoja'),
      ...filas.map((x) => el('div', { class: 'movimiento' },
        el('span', { class: 'que' }, textoCola(x), el('small', { class: x.rechazo ? 'mal' : '' }, `${NOMBRES[x.esp]}. ${x.rechazo ? yaEnHoja(x.esp, x) ? 'Ya está en tu hoja: puedes quitarlo de aquí.' : `${textoError(x.rechazo)}${x.rechazo === 'categoria' ? ' Quítalo y anótalo de nuevo.' : ''}` : 'Espera conexión'}`)),
        boton('Quitar', () => quitarDeCola(x.esp, x.id)))));
  };

  const conexion = (e) => {
    const a = ajustes(e);
    const url = el('input', { type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', value: a.url, autocomplete: 'off' });
    const token = el('input', { type: 'password', value: a.token, autocomplete: 'off' });
    const salida = el('p', { class: 'mensaje', role: 'status' });
    return el('section', {}, el('h2', {}, `Cuenta ${NOMBRES[e].toLowerCase()}`),
      el('label', { class: 'campo' }, 'Dirección de la conexión', url), el('label', { class: 'campo' }, 'Clave', token),
      boton('Guardar y probar', async () => {
        const nuevo = { url: url.value.trim(), token: token.value.trim() };
        guardarJson(`ajustes:${e}`, nuevo);
        salida.textContent = 'Probando…';
        try {
          const r = await crearApi(nuevo).configuracion();
          salida.textContent = r.ok ? 'Conexión correcta.' : textoError(r.error);
        } catch { salida.textContent = 'No se pudo conectar. Revisa la dirección y tu señal.'; }
        sincronizar(e);
      }), salida);
  };

  // Para pasar la conexión de una instalación a otra: al borrar el ícono del iPhone se borra lo guardado.
  const pegado = el('input', { type: 'text', placeholder: 'Pega aquí lo que copiaste', 'aria-label': 'Conexión copiada', autocomplete: 'off' });
  const avisoPase = el('p', { class: 'mensaje', role: 'status' });
  const pase = el('section', {}, el('h2', {}, 'Pasar la conexión'),
    el('p', { class: 'nota' }, 'Úsalo antes de borrar la app y volver a instalarla. Incluye tus claves: no lo mandes a nadie.'),
    boton('Copiar conexión', async () => {
      const porSubir = ESPACIOS.reduce((t, e) => t + cola(e).lista().length, 0);
      const texto = MARCA + JSON.stringify(Object.fromEntries(ESPACIOS.map((e) => [e, ajustes(e)])));
      try {
        await navigator.clipboard.writeText(texto);
        avisoPase.textContent = porSubir ? `Copiado. Espera: tienes ${porSubir} por subir y se perderían al borrar la app.` : 'Copiado. Guárdalo en Notas hasta terminar y luego bórralo.';
      } catch {
        pegado.value = texto;
        pegado.select();
        avisoPase.textContent = 'Cópialo desde el campo de abajo.';
      }
    }), pegado,
    boton('Usar lo pegado', () => {
      if (!pegado.value.trim()) {
        avisoPase.textContent = ESPACIOS.some((e) => api(e)) ? 'El campo está vacío. No hace falta pegar nada: esta app ya tiene su conexión.' : 'El campo está vacío. Pega primero la conexión que copiaste.';
        return;
      }
      try {
        const datos = JSON.parse(pegado.value.trim().replace(MARCA, ''));
        const validas = ESPACIOS.filter((e) => typeof datos[e]?.url === 'string' && typeof datos[e]?.token === 'string' && datos[e].url.startsWith('https://script.google.com/'));
        if (!validas.length) throw new Error('vacío');
        for (const e of validas) guardarJson(`ajustes:${e}`, { url: datos[e].url, token: datos[e].token });
        pintarAjustes(raiz, { errores, estado, esp });
        validas.forEach((e) => sincronizar(e));
      } catch { avisoPase.textContent = 'Eso no es una conexión copiada desde esta app.'; }
    }), avisoPase);

  const informe = el('pre', { hidden: true, tabindex: '0' });
  const avisoInforme = el('p', { class: 'mensaje', role: 'status' });
  const otros = el('section', {}, el('h2', {}, 'Datos y ayuda'),
    ...ESPACIOS.map((e) => boton(`Exportar movimientos: ${NOMBRES[e].toLowerCase()}`, () => descargar(nombreArchivo(NOMBRES[e].toLowerCase(), 'todo'), aCsv(ordenarPorFecha(unirMovimientos(filasVisibles(e))))))),
    boton('Diagnóstico del teléfono', async () => {
      avisoInforme.textContent = 'Revisando…';
      const espacios = ESPACIOS.map((e) => {
        const filas = leerJson(`cache:${e}:filas`, { gastos: [], ingresos: [] });
        return { nombre: NOMBRES[e], api: api(e), pendientes: cola(e).pendientes().length, rechazadas: cola(e).lista().filter((x) => x.rechazo).length, gastos: filas.gastos.length, ingresos: filas.ingresos.length };
      });
      informe.textContent = informeDiagnostico(await recogerDiagnostico({ espacios, estadoTexto: estado(), errores }));
      informe.hidden = false;
      try { await navigator.clipboard.writeText(informe.textContent); avisoInforme.textContent = 'Copiado. No incluye claves ni datos de tus hojas.'; } catch { avisoInforme.textContent = 'Mantén pulsado el texto para copiarlo.'; }
    }), avisoInforme, informe);

  const orden = esp() === 'miguel' ? ESPACIOS : [...ESPACIOS].reverse();
  poner(raiz, el('div', { class: 'ajustes' }, pendientes, ...orden.map(conexion), pase, otros));
  pintarCola();
}
