/**
 * Día · puente con la hoja de Google.
 * Hoja con tres pestañas (se crean solas al ejecutar `preparar` una vez):
 *   tareas : id | titulo | fecha | inicio | fin | color | hecha
 *   focus  : id | fecha | inicio | minutos | tarea
 *   ordenes: id | orden | minutos | tarea | estado
 * Illo (o tú) escribe filas en `tareas` y `ordenes`; la app lee y escribe aquí.
 * Antes de implementar: Configuración del proyecto > Propiedades del script > CLAVE = una contraseña larga.
 */
var HOJAS = {
  tareas: ['id', 'titulo', 'fecha', 'inicio', 'fin', 'color', 'hecha'],
  focus: ['id', 'fecha', 'inicio', 'minutos', 'tarea'],
  ordenes: ['id', 'orden', 'minutos', 'tarea', 'estado']
};

function preparar() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach(function (n) {
    var sh = ss.getSheetByName(n) || ss.insertSheet(n);
    sh.getRange(1, 1, 1, HOJAS[n].length).setValues([HOJAS[n]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (n !== 'focus') sh.getRange(2, 1, sh.getMaxRows() - 1, HOJAS[n].length).setNumberFormat('@');
  });
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function clave() { return PropertiesService.getScriptProperties().getProperty('CLAVE'); }
function tz() { return Session.getScriptTimeZone(); }

// Las celdas pueden llegar como Date aunque sean texto; las devolvemos como texto fijo.
function txt(v, patron) {
  if (v instanceof Date) return Utilities.formatDate(v, tz(), patron);
  return String(v == null ? '' : v).trim();
}

function leer(nombre) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!sh || sh.getLastRow() < 2) return [];
  var cab = HOJAS[nombre];
  return sh.getRange(2, 1, sh.getLastRow() - 1, cab.length).getValues().map(function (f, i) {
    var o = { _fila: i + 2 };
    cab.forEach(function (c, j) { o[c] = f[j]; });
    return o;
  });
}

function doGet(e) {
  if (!clave() || e.parameter.token !== clave()) return out({ error: 'clave incorrecta' });
  var sh = SpreadsheetApp.getActive().getSheetByName('tareas');
  var tareas = leer('tareas').filter(function (t) { return txt(t.titulo, 'x') !== ''; }).map(function (t) {
    var id = txt(t.id, 'x');
    if (!id) { id = Utilities.getUuid().slice(0, 8); sh.getRange(t._fila, 1).setValue(id); } // Illo no pone id: se lo damos
    return { id: id, titulo: txt(t.titulo, 'x'), fecha: txt(t.fecha, 'yyyy-MM-dd'), inicio: txt(t.inicio, 'HH:mm'), fin: txt(t.fin, 'HH:mm'), color: txt(t.color, 'x'), hecha: txt(t.hecha, 'x') };
  });
  var focus = leer('focus').filter(function (f) { return txt(f.id, 'x') !== ''; }).map(function (f) {
    return { id: txt(f.id, 'x'), fecha: txt(f.fecha, 'yyyy-MM-dd'), inicio: f.inicio, minutos: f.minutos, tarea: txt(f.tarea, 'x') };
  });
  var ordenes = leer('ordenes').filter(function (o) { return txt(o.estado, 'x').toLowerCase() === 'pendiente' && txt(o.orden, 'x') !== ''; }).map(function (o) {
    var id = txt(o.id, 'x');
    if (!id) { id = Utilities.getUuid().slice(0, 8); SpreadsheetApp.getActive().getSheetByName('ordenes').getRange(o._fila, 1).setValue(id); }
    return { id: id, orden: txt(o.orden, 'x'), minutos: o.minutos, tarea: txt(o.tarea, 'x') };
  });
  return out({ tareas: tareas, focus: focus, ordenes: ordenes });
}

function doPost(e) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var b = JSON.parse(e.postData.contents);
    if (!clave() || b.token !== clave()) return out({ error: 'clave incorrecta' });
    var ss = SpreadsheetApp.getActive();
    (b.ops || []).forEach(function (op) {
      if (op.t === 'task') {
        var sh = ss.getSheetByName('tareas'), t = op.task, fila = [t.id, t.titulo, t.fecha, t.inicio, t.fin, t.color, t.hecha ? 'si' : ''];
        var datos = leer('tareas'), hit = datos.filter(function (r) { return txt(r.id, 'x') === t.id; })[0];
        var f = hit ? hit._fila : Math.max(sh.getLastRow() + 1, 2);
        sh.getRange(f, 1, 1, 7).setNumberFormat('@').setValues([fila]);
      } else if (op.t === 'del') {
        var sh2 = ss.getSheetByName('tareas'), hit2 = leer('tareas').filter(function (r) { return txt(r.id, 'x') === op.id; })[0];
        if (hit2) sh2.deleteRow(hit2._fila);
      } else if (op.t === 'focus') {
        var s = op.s, sf = ss.getSheetByName('focus');
        if (!leer('focus').some(function (r) { return txt(r.id, 'x') === s.id; })) sf.appendRow([s.id, s.date, s.start, s.min, s.title || '']);
      } else if (op.t === 'orden') {
        var so = ss.getSheetByName('ordenes'), hit3 = leer('ordenes').filter(function (r) { return txt(r.id, 'x') === op.id; })[0];
        if (hit3) so.getRange(hit3._fila, 5).setValue('hecha');
      }
    });
    return out({ ok: true });
  } finally { lock.releaseLock(); }
}
