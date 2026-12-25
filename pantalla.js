// Alto real de la app instalada. En iPhone, con la app debajo de la hora, 100vh mide de más
// (la pantalla más la franja de la hora) y la barra de abajo quedaba cortada.
export function ajustarAlto() {
  const raiz = document.documentElement;
  const sonda = document.createElement('div');
  sonda.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)';
  document.body.append(sonda);
  const franja = parseFloat(getComputedStyle(sonda).paddingTop) || 0;
  sonda.remove();
  const instalada = navigator.standalone === true;
  const vertical = window.matchMedia('(orientation: portrait)').matches;
  // Solo cuando la app ocupa la pantalla entera se usa el alto de la pantalla; si no, el del navegador.
  if (instalada && vertical && franja > 0) raiz.style.setProperty('--alto', `${Math.max(screen.width, screen.height)}px`);
  else raiz.style.removeProperty('--alto');
}
