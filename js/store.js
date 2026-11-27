// Almacenamiento local (LocalStorage) y respaldo en archivo JSON.
// Los datos de cada persona quedan solo en su celular.

const CLAVE = 'control-tarjeta-nu:datos';
const APP = 'control-tarjeta-nu';
export const VERSION_DATOS = 1;

export const CATEGORIAS = [
  { id: 'comida', nombre: 'Comida' },
  { id: 'transporte', nombre: 'Transporte' },
  { id: 'hogar', nombre: 'Hogar' },
  { id: 'gustos', nombre: 'Gustos' },
  { id: 'otros', nombre: 'Otros' },
];

export function nuevoId(prefijo = 'm') {
  return prefijo + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function datosNuevos() {
  return {
    version: VERSION_DATOS,
    tarjetaActiva: null,
    tarjetas: [],
    movimientos: [],
    // Ejemplos editables, sin datos personales
    atajos: [
      { id: nuevoId('a'), nombre: 'Pasaje', monto: 3200, categoria: 'transporte' },
      { id: nuevoId('a'), nombre: 'Café', monto: 5000, categoria: 'comida' },
      { id: nuevoId('a'), nombre: 'Almuerzo', monto: 18000, categoria: 'comida' },
    ],
    recordatorios: [
      { id: nuevoId('r'), texto: 'Paga desde una cuenta exenta del 4x1000.', activo: true },
      { id: nuevoId('r'), texto: 'No pagues con el saldo de la Cajita: baja tu cupo.', activo: true },
      { id: nuevoId('r'), texto: 'En la app de Nu puedes cambiar las cuotas hasta 24 horas antes del corte.', activo: true },
    ],
    ui: { asistenteCompleto: false, ultimoRespaldo: null },
  };
}

// Ajusta datos viejos a la forma actual (para futuras versiones).
function migrar(d) {
  const base = datosNuevos();
  const r = { ...base, ...d, ui: { ...base.ui, ...(d.ui || {}) } };
  for (const k of ['tarjetas', 'movimientos', 'atajos', 'recordatorios'])
    if (!Array.isArray(r[k])) r[k] = base[k];
  r.version = VERSION_DATOS;
  return r;
}

// Carga los datos. Devuelve { datos, danado }.
// danado = true si había datos guardados que no se pudieron leer: se guarda una
// copia aparte (para no perderlos) y la app debe avisarle a la persona.
export function cargarConEstado() {
  let txt = null;
  try { txt = localStorage.getItem(CLAVE); } catch { return { datos: datosNuevos(), danado: false }; }
  if (!txt) return { datos: datosNuevos(), danado: false };
  try {
    const obj = JSON.parse(txt);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('forma');
    return { datos: migrar(obj), danado: false };
  } catch {
    guardarCopiaDanada(txt);
    return { datos: datosNuevos(), danado: true };
  }
}
export function cargar() {
  return cargarConEstado().datos;
}

// Guarda una copia del texto dañado (una sola vez por contenido).
function guardarCopiaDanada(txt) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CLAVE + ':danado-') && localStorage.getItem(k) === txt) return;
    }
    localStorage.setItem(CLAVE + ':danado-' + Date.now(), txt);
  } catch { /* sin espacio */ }
}

export function guardar(datos) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(datos));
    return true;
  } catch {
    return false;
  }
}

// Contenido del archivo de respaldo
export function armarRespaldo(datos) {
  return JSON.stringify({ app: APP, versionDatos: VERSION_DATOS, exportado: new Date().toISOString(), datos }, null, 2);
}

// ---------- Validación de respaldos ----------
const TIPOS = ['nacional', 'internacional', 'avance', 'pago'];
const esNumero = v => typeof v === 'number' && Number.isFinite(v);
const esEntre = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const esTextoId = v => typeof v === 'string' && v.length > 0 && v.length <= 64;

// Fecha AAAA-MM-DD que exista en el calendario (rechaza 2026-02-30).
export function esFechaValida(txt) {
  if (typeof txt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(txt)) return false;
  const [a, m, d] = txt.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

// Devuelve la lista de problemas encontrados (vacía si todo está bien).
export function validarDatos(d) {
  const err = [];
  if (!Array.isArray(d.tarjetas) || !Array.isArray(d.movimientos)) return ['faltan las tarjetas o los movimientos'];
  if (!d.tarjetas.length) err.push('no tiene ninguna tarjeta');
  const ids = new Set();
  d.tarjetas.forEach((t, i) => {
    const n = `tarjeta ${i + 1}`;
    if (!t || typeof t !== 'object') { err.push(`${n}: no tiene datos`); return; }
    if (!esTextoId(t.id)) err.push(`${n}: no tiene identificador`);
    else ids.add(t.id);
    if (!esNumero(t.cupo) || t.cupo <= 0) err.push(`${n}: el cupo no es válido`);
    if (!esEntre(t.diaCorte, 1, 31)) err.push(`${n}: el día de corte debe ser del 1 al 31`);
    if (!esEntre(t.diaPago, 1, 31)) err.push(`${n}: el día de pago debe ser del 1 al 31`);
    if (!esNumero(t.tasaEA) || t.tasaEA < 0) err.push(`${n}: la tasa E.A. no es un número válido`);
  });
  d.movimientos.forEach((m, i) => {
    const n = `movimiento ${i + 1}`;
    if (!m || typeof m !== 'object') { err.push(`${n}: no tiene datos`); return; }
    if (!esTextoId(m.id)) err.push(`${n}: no tiene identificador`);
    if (!esNumero(m.monto) || m.monto <= 0) err.push(`${n}: el valor debe ser un número mayor que 0`);
    if (!esFechaValida(m.fecha)) err.push(`${n}: la fecha "${String(m.fecha).slice(0, 20)}" no es válida`);
    if (!TIPOS.includes(m.tipo)) err.push(`${n}: el tipo "${String(m.tipo).slice(0, 20)}" no existe`);
    if (!ids.has(m.tarjetaId)) err.push(`${n}: pertenece a una tarjeta que no está en el respaldo`);
    if (m.tipo !== 'pago' && m.cuotas !== undefined && !esEntre(m.cuotas, 1, 36)) err.push(`${n}: las cuotas deben ser de 1 a 36`);
  });
  return err;
}

// Lee un archivo de respaldo. Devuelve { ok, datos } o { ok: false, error }.
// Si algo no es válido, se rechaza el archivo completo.
export function leerRespaldo(texto) {
  let obj;
  try { obj = JSON.parse(texto); } catch { return { ok: false, error: 'El archivo no se pudo leer. ¿Es un respaldo de esta app?' }; }
  if (!obj || obj.app !== APP || !obj.datos || typeof obj.datos !== 'object')
    return { ok: false, error: 'Este archivo no es un respaldo de esta app.' };
  const problemas = validarDatos(obj.datos);
  if (problemas.length) {
    const lista = problemas.slice(0, 3).join('; ') + (problemas.length > 3 ? ` (y ${problemas.length - 3} más)` : '');
    return { ok: false, error: `El respaldo tiene datos que no son válidos: ${lista}. No se importó nada.` };
  }
  return { ok: true, datos: migrar(obj.datos), exportado: obj.exportado };
}

// Copia de los datos que había antes de la última importación.
const CLAVE_COPIA = CLAVE + ':antes-de-importar';

// Guarda la copia. Devuelve false si no se pudo (y entonces no se debe importar).
export function guardarCopiaAntesDeImportar(datos) {
  try {
    localStorage.setItem(CLAVE_COPIA, JSON.stringify({ guardado: new Date().toISOString(), datos }));
    return true;
  } catch {
    return false;
  }
}
// Devuelve { guardado, datos } o null si no hay copia.
export function leerCopiaAntesDeImportar() {
  try {
    const txt = localStorage.getItem(CLAVE_COPIA);
    if (!txt) return null;
    const obj = JSON.parse(txt);
    return obj && obj.datos ? { guardado: obj.guardado, datos: migrar(obj.datos) } : null;
  } catch {
    return null;
  }
}
export function borrarCopiaAntesDeImportar() {
  try { localStorage.removeItem(CLAVE_COPIA); } catch { /* nada */ }
}

// Pide al navegador que no borre los datos si falta espacio.
// Devuelve 'protegido', 'no-protegido' o 'no-disponible'.
export async function protegerAlmacenamiento() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return 'no-disponible';
    if (await navigator.storage.persisted()) return 'protegido';
    return (await navigator.storage.persist()) ? 'protegido' : 'no-protegido';
  } catch {
    return 'no-disponible';
  }
}
