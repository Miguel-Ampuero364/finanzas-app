import { normalizar } from './suggest.js';

// Palabras comunes y la categoría a la que apuntan. A la izquierda va el inicio del nombre de la categoría en la hoja;
// si la hoja no la tiene, la palabra no se usa. Lo que cada persona corrige o ya anotó pesa más que esta lista.
const GASTOS = {
  transporte: 'yango uber indrive taxi micro minibus bus trufi moto mototaxi pasaje flota transporte',
  alimentacion: 'almuerzo desayuno cena comida pollo hamburguesa pizza empanada salteña tucumana tamal sandwich milanesa majadito soda coca jugo agua refresco bebida cafe energizante helado pan masita mani queso atun huevo carne arroz fideo fruta verdura zanahoria quinua leche yogurt galleta pipoca torta merienda restaurante',
  viveres: 'viveres mercado supermercado hipermaxi mayonesa',
  auto: 'gasolina diesel llanta gomero mecanico repuesto parqueo peaje vagoneta camioneta motor empaquetadura niple bateria freno',
  compra: 'plancha material electrodo oxigeno candado soldadura tornero perno pintura fierro tubo acero tornillo',
  sueldo: 'sueldo jornal trabajador quincena',
  herramienta: 'herramienta taladro amoladora martillo llave disco',
  servicios: 'luz cre saguapac internet megas tigo viva entel cotas gas',
  suscripciones: 'netflix spotify amazon claude chatgpt streaming disney hbo youtube icloud suscripcion',
  salud: 'farmacia medicamento medicina medico doctor consulta dentista lentes ibuprofeno paracetamol aciclovir remedio pastilla hospital clinica laboratorio',
  educacion: 'impresion fotocopia libro cuaderno maqueta matricula mensualidad universidad colegio pliego curso',
  ropa: 'ropa camisa polera pantalon zapato zapatilla tenis chamarra vestido falda calcetin gorra short',
  gustos: 'chocolate peluqueria barbero gomita brownie capuchino acai queque dulce',
  salidas: 'cine fiesta trago cerveza cigarro discoteca karaoke despedida concierto',
  deporte: 'gym gimnasio futbol cancha proteina',
  regalos: 'regalo cumpleaños cumple detalle',
  vivienda: 'alquiler desodorante shampoo shampo jabon detergente limpieza rasurador maceta',
  prestamo: 'credito prestamo cuota deuda',
  'pago de deuda': 'deuda',
  otro: 'efectivo abogado impuesto seguro encomienda',
};
// En la hoja personal no hay víveres ni materiales: esas palabras caen aquí.
const RESPALDO = { viveres: 'alimentacion', compra: 'otros', herramienta: 'otros' };
const INGRESOS = {
  prestamo: 'presto prestaron prestamo',
  devolucion: 'devolucion',
  reembolso: 'devolvio devolvieron devolucion reembolso',
  sueldo: 'sueldo aguinaldo quincena',
  bono: 'bono',
  regalo: 'regalo regalaron',
  venta: 'venta vendi vendimos',
  servicio: 'trabajo servicio pagaron adelanto',
};

// Singular y plural cuentan como la misma palabra.
export const raiz = (palabra) => normalizar(palabra).replace(/(?<=..)(es|s)$/, '');
const indice = (tabla) => {
  const m = new Map();
  for (const [cat, texto] of Object.entries(tabla)) for (const p of texto.split(' ')) m.set(raiz(p), [...(m.get(raiz(p)) ?? []), cat]);
  return m;
};
const TABLAS = { gasto: indice(GASTOS), ingreso: indice(INGRESOS) };

// palabras: en el orden de la frase; la primera que se reconoce decide.
export function categoriaPorPalabra(palabras, tipo, lista, { taller = false } = {}) {
  const buscar = (inicio) => lista.filter((c) => normalizar(c).startsWith(inicio));
  for (const p of palabras) {
    const r = raiz(p);
    for (const cat of TABLAS[tipo].get(r) ?? []) {
      const hay = buscar(cat).length ? buscar(cat) : RESPALDO[cat] ? buscar(RESPALDO[cat]) : [];
      if (!hay.length) continue;
      // "Servicios Básicos Casa" y "Servicios Básicos Taller": decide si la frase nombra el taller.
      if (cat === 'servicios' && hay.length > 1) return hay.find((c) => normalizar(c).endsWith(taller ? 'taller' : 'casa')) ?? hay[0];
      return hay.find((c) => normalizar(c) === cat) ?? hay[0];
    }
    // La palabra es el nombre de una categoría de la hoja.
    const directa = r.length > 2 && lista.find((c) => raiz(normalizar(c).split(/[ (]/)[0]) === r);
    if (directa) return directa;
  }
  return null;
}
