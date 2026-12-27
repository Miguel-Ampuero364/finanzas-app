// ===== Crear y borrar deudas desde la app =====
// Se pega al final de Código.gs, igual en los dos puentes (personal y taller). No lleva claves.
// Este doPost reemplaza al de arriba: atiende las dos acciones nuevas y pasa el resto a manejar_, como antes.
function doPost(e) {
  var salida;
  try {
    var req = JSON.parse(e.postData.contents);
    if (!claveValida_(req.token)) salida = { ok: false, error: 'clave' };
    else if (req.action === 'addDebt') salida = addDebt_(req.debt);
    else if (req.action === 'deleteDebt') salida = deleteDebt_(req);
    else salida = manejar_(req);
  } catch (err) {
    salida = { ok: false, error: 'interno', detalle: String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(salida)).setMimeType(ContentService.MimeType.JSON);
}

function validarDeuda_(d) {
  if (!d || typeof d !== 'object') return 'entrada';
  if (typeof d.id !== 'string' || !/^[A-Za-z0-9_-]{6,20}$/.test(d.id)) return 'id';
  if (d.sentido !== 'debo' && d.sentido !== 'deben') return 'tipo';
  if (limpiar_(d.quien, 60) === '') return 'quien';
  if (typeof d.monto !== 'number' || !isFinite(d.monto) || d.monto < 0.01 || d.monto > 10000000) return 'monto';
  if (typeof d.fecha !== 'string' || !fechaValida_(d.fecha)) return 'fecha';
  if (d.limite && (typeof d.limite !== 'string' || !fechaValida_(d.limite))) return 'fecha';
  if (d.cuotas && (typeof d.cuotas !== 'number' || d.cuotas % 1 !== 0 || d.cuotas < 2 || d.cuotas > 120 || !d.limite || d.sentido !== 'debo')) return 'cuotas';
  return null;
}

// En qué pestaña va cada deuda y qué se escribe en cada columna.
function filaDeuda_(d) {
  var zona = ss_().getSpreadsheetTimeZone();
  var aFecha = function (s) { return s ? Utilities.parseDate(s, zona, 'dd/MM/yyyy') : ''; };
  var monto = Math.round(d.monto * 100) / 100;
  var quien = limpiar_(d.quien, 60);
  var concepto = limpiar_(d.concepto, 200);
  var limite = d.cuotas ? '' : aFecha(d.limite);
  if (SPACE === 'miguel') {
    return { tab: 'Deudas y Préstamos', valores: {
      'Fecha': aFecha(d.fecha), 'Persona': quien, 'Tipo': d.sentido === 'debo' ? 'Yo debo' : 'Me deben', 'Concepto': concepto,
      'Monto (Bs)': monto, 'Estado': 'Pendiente', 'Fecha límite (opcional)': limite
    } };
  }
  if (d.sentido === 'deben') {
    return { tab: 'Por Cobrar', valores: { 'Cliente': quien, 'Concepto': concepto, 'Monto (Bs)': monto, 'Fecha': aFecha(d.fecha), 'Estado': 'Pendiente' } };
  }
  // La hoja del taller resta los pagos posteriores a «Confirmado el»: con el día anterior, un pago del mismo día también cuenta.
  var p = d.fecha.split('/');
  var antes = new Date(Date.UTC(Number(p[2]), Number(p[1]) - 1, Number(p[0]) - 1));
  var vispera = Utilities.formatDate(antes, 'UTC', 'dd/MM/yyyy');
  return { tab: 'Deudas de Papá', unico: 'Acreedor', valores: {
    'Acreedor': quien, 'Tipo': d.tipo === 'Crédito Bancario' ? d.tipo : 'Préstamo Personal', 'Monto Original (Bs)': monto,
    'Próximo Vencimiento': limite, 'Notas': concepto, 'Saldo confirmado (Bs)': monto, 'Confirmado el': aFecha(vispera)
  } };
}

function addDebt_(d) {
  var error = validarDeuda_(d);
  if (error) return { ok: false, error: error };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var props = PropertiesService.getScriptProperties();
    var ids = JSON.parse(props.getProperty('IDS') || '[]');
    if (ids.indexOf(d.id) >= 0) return { ok: true, duplicado: true };
    var nueva = filaDeuda_(d);
    var hoja = sheet_(nueva.tab);
    var t = leerTabla_(nueva.tab);
    var nombres = Object.keys(nueva.valores);
    if (nombres.some(function (n) { return headerIndex_(t.enc, [n]) < 0; })) return { ok: false, error: 'columna' };
    // En el taller los pagos se reparten por nombre: dos deudas vivas con el mismo nombre se descontarían dos veces.
    if (nueva.unico) {
      var iN = headerIndex_(t.enc, [nueva.unico]);
      var iS = headerIndex_(t.enc, ['Saldo Pendiente (Bs)']);
      var igual = function (v) { return String(v).trim().toLowerCase().normalize('NFC'); };
      var repetida = t.filas.some(function (f) { return igual(f[iN]) === igual(nueva.valores[nueva.unico]) && /[1-9]/.test(String(f[iS])); });
      if (repetida) return { ok: false, error: 'existe' };
    }
    if (d.cuotas) {
      nueva.valores['Cuotas'] = d.cuotas;
      nueva.valores['Primera cuota'] = Utilities.parseDate(d.limite, ss_().getSpreadsheetTimeZone(), 'dd/MM/yyyy');
      ['Cuotas', 'Primera cuota'].forEach(function (n) {
        if (headerIndex_(t.enc, [n]) >= 0) return;
        var col = hoja.getLastColumn() + 1;
        hoja.getRange(1, 1).copyTo(hoja.getRange(1, col), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
        hoja.getRange(1, col).setValue(n);
        while (t.enc.length < col - 1) t.enc.push('');
        t.enc[col - 1] = n;
      });
    }
    // Las fórmulas vacías ya están puestas más abajo, así que getLastRow no sirve: se busca la última fila con datos a la vista.
    var ultima = 0;
    t.filas.forEach(function (f, i) { if (!f.every(vacio_)) ultima = i + 1; });
    var fila = ultima + 2;
    if (fila > hoja.getMaxRows()) hoja.insertRowAfter(hoja.getMaxRows());
    if (fila > 2) {
      var formulas = hoja.getRange(fila - 1, 1, 1, t.enc.length).getFormulas()[0];
      formulas.forEach(function (x, j) {
        var celda = hoja.getRange(fila, j + 1);
        if (x && !celda.getFormula()) hoja.getRange(fila - 1, j + 1).copyTo(celda);
      });
    }
    Object.keys(nueva.valores).forEach(function (n) {
      if (nueva.valores[n] === '') return;
      var celda = hoja.getRange(fila, headerIndex_(t.enc, [n]) + 1);
      celda.setValue(nueva.valores[n]);
      if (esFecha_(nueva.valores[n])) celda.setNumberFormat('dd/mm/yyyy');
    });
    hoja.getRange(fila, 1, 1, t.enc.length).setHorizontalAlignment('center');
    ids.push(d.id);
    props.setProperty('IDS', JSON.stringify(ids.slice(-MAX_IDS)));
    return { ok: true, fila: fila };
  } finally {
    lock.releaseLock();
  }
}

function deleteDebt_(req) {
  if (!cfg_().debts.some(function (x) { return x.tab === req.tab; })) return { ok: false, error: 'tab' };
  if (typeof req.fila !== 'number' || req.fila % 1 !== 0 || req.fila < 2) return { ok: false, error: 'fila' };
  if (!req.esperado || !Object.keys(req.esperado).length) return { ok: false, error: 'cambio' };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var t = leerTabla_(req.tab);
    var datosFila = t.filas[req.fila - 2];
    if (!datosFila || datosFila.every(vacio_)) return { ok: false, error: 'fila' };
    // Solo se borra si la fila sigue siendo la que se vio en la app.
    var distinta = Object.keys(req.esperado).some(function (clave) {
      var j = headerIndex_(t.enc, [clave]);
      return j < 0 || String(datosFila[j]).trim() !== String(req.esperado[clave]).trim();
    });
    if (distinta) return { ok: false, error: 'cambio' };
    sheet_(req.tab).deleteRow(req.fila);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
