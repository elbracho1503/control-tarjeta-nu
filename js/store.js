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

export function cargar() {
  let txt = null;
  try { txt = localStorage.getItem(CLAVE); } catch { return datosNuevos(); }
  if (!txt) return datosNuevos();
  try {
    return migrar(JSON.parse(txt));
  } catch {
    // Datos dañados: se guarda una copia aparte para no perderlos
    try { localStorage.setItem(CLAVE + ':danado-' + Date.now(), txt); } catch { /* sin espacio */ }
    return datosNuevos();
  }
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

// Lee un archivo de respaldo. Devuelve { ok, datos } o { ok: false, error }.
export function leerRespaldo(texto) {
  let obj;
  try { obj = JSON.parse(texto); } catch { return { ok: false, error: 'El archivo no se pudo leer. ¿Es un respaldo de esta app?' }; }
  if (!obj || obj.app !== APP || !obj.datos || !Array.isArray(obj.datos.tarjetas) || !Array.isArray(obj.datos.movimientos))
    return { ok: false, error: 'Este archivo no es un respaldo de esta app.' };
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
