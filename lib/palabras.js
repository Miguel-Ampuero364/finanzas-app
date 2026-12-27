import { normalizar } from './suggest.js';

const SERVICIOS = 'servicios de la casa o del taller';

// Palabras comunes y la categoría a la que apuntan: el inicio de su nombre en la hoja, en orden de preferencia
// (personal, taller y nombres antiguos). Si la hoja no tiene ninguna, la palabra no se usa.
// Lo que cada persona corrige o ya anotó pesa más que esta lista.
const GASTOS = [
  [['transporte: taxi', 'familia: transporte', 'transporte'], 'yango uber indrive taxi moto mototaxi'],
  [['transporte: micro', 'familia: transporte', 'transporte'], 'micro minibus bus trufi pasaje flota transporte'],
  [['alimentacion: comida', 'familia: comida', 'alimentacion'], 'almuerzo desayuno cena comida pollo hamburguesa pizza empanada salteña tucumana tamal sandwich milanesa majadito merienda restaurante'],
  [['alimentacion: antojos', 'familia: comida', 'alimentacion'], 'soda coca jugo agua refresco bebida cafe energizante helado masita mani galleta pipoca torta'],
  [['alimentacion: antojos', 'familia: comida', 'gustos', 'alimentacion'], 'chocolate gomita brownie capuchino acai queque dulce'],
  [['alimentacion: mercado', 'familia: viveres', 'alimentacion'], 'pan queso atun huevo carne arroz fideo fruta verdura zanahoria quinua leche yogurt'],
  [['alimentacion: mercado', 'familia: viveres', 'viveres', 'alimentacion'], 'viveres mercado supermercado hipermaxi mayonesa'],
  [['transporte: gasolina', 'bienes: auto', 'auto'], 'gasolina diesel'],
  [['transporte: mantenimiento', 'bienes: auto', 'auto'], 'llanta gomero mecanico repuesto parqueo peaje vagoneta camioneta motor empaquetadura niple bateria freno'],
  [['vivienda: arreglos', 'taller: materiales', 'compra', 'otros'], 'pintura perno tornillo'],
  [['taller: materiales', 'compra', 'otros'], 'plancha material electrodo oxigeno candado soldadura tornero fierro tubo acero'],
  [['taller: sueldos', 'sueldo'], 'sueldo jornal trabajador quincena'],
  [['taller: herramientas', 'herramienta', 'otros'], 'herramienta taladro amoladora martillo llave disco'],
  [[SERVICIOS, 'servicios'], 'luz cre saguapac internet megas tigo viva entel cotas gas'],
  [['suscripciones'], 'netflix spotify amazon claude chatgpt streaming disney hbo youtube icloud suscripcion'],
  [['salud', 'familia: salud'], 'farmacia medicamento medicina medico doctor consulta dentista lentes ibuprofeno paracetamol aciclovir remedio pastilla hospital clinica laboratorio'],
  [['educacion'], 'impresion fotocopia libro cuaderno maqueta matricula mensualidad universidad colegio pliego curso'],
  [['ropa'], 'ropa camisa polera pantalon zapato zapatilla tenis chamarra vestido falda calcetin gorra short'],
  [['cuidado personal', 'gustos'], 'peluqueria barbero ceja maquillaje'],
  [['cuidado personal', 'vivienda'], 'desodorante shampoo shampo champu rasurador'],
  [['salidas y gustos: salidas', 'salidas'], 'cine fiesta trago cerveza cigarro discoteca karaoke despedida concierto'],
  [['deporte'], 'gym gimnasio futbol cancha proteina'],
  [['regalos'], 'regalo cumpleaños cumple detalle'],
  [['vivienda: limpieza', 'vivienda'], 'jabon detergente limpieza'],
  [['vivienda: equipamiento', 'vivienda'], 'maceta'],
  [['vivienda'], 'alquiler'],
  [['prestamo', 'pago de deuda'], 'credito prestamo cuota deuda'],
  [['familia: efectivo', 'otro'], 'efectivo'],
  [['bienes: compras', 'otro'], 'abogado impuesto'],
  [['otro', 'familia: otros'], 'seguro encomienda'],
];
const INGRESOS = Object.entries({
  prestamo: 'presto prestaron prestamo',
  devolucion: 'devolucion',
  reembolso: 'devolvio devolvieron devolucion reembolso',
  sueldo: 'sueldo aguinaldo quincena',
  bono: 'bono',
  regalo: 'regalo regalaron',
  venta: 'venta vendi vendimos',
  servicio: 'trabajo servicio pagaron adelanto',
}).map(([inicio, palabras]) => [[inicio], palabras]);

// Singular y plural cuentan como la misma palabra.
export const raiz = (palabra) => normalizar(palabra).replace(/(?<=..)(es|s)$/, '');
const indice = (tabla) => {
  const m = new Map();
  for (const [destinos, texto] of tabla) for (const p of texto.split(' ')) m.set(raiz(p), [...(m.get(raiz(p)) ?? []), destinos]);
  return m;
};
const TABLAS = { gasto: indice(GASTOS), ingreso: indice(INGRESOS) };

// palabras: en el orden de la frase; la primera que se reconoce decide.
export function categoriaPorPalabra(palabras, tipo, lista, { taller = false } = {}) {
  // En el taller hay dos servicios: decide si la frase nombra el taller.
  const deServicios = taller ? ['taller: servicios', 'servicios basicos taller'] : ['familia: servicios', 'servicios basicos casa'];
  const buscar = (inicios) => {
    for (const inicio of inicios) {
      const hay = lista.filter((c) => normalizar(c).startsWith(inicio));
      if (hay.length) return hay.find((c) => normalizar(c) === inicio) ?? hay[0];
    }
    return null;
  };
  for (const p of palabras) {
    const r = raiz(p);
    for (const destinos of TABLAS[tipo].get(r) ?? []) {
      const hay = buscar(destinos.flatMap((d) => (d === SERVICIOS ? deServicios : [d])));
      if (hay) return hay;
    }
    // La palabra es el nombre de una categoría de la hoja.
    const directa = r.length > 2 && (lista.find((c) => raiz(normalizar(c).split(/[ (:]/)[0]) === r) ?? lista.find((c) => raiz(normalizar(c).split(': ')[1] ?? '') === r));
    if (directa) return directa;
  }
  return null;
}
