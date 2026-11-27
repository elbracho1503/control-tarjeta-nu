// Pruebas de lectura de respaldos y de datos dañados. Solo datos ficticios.
// Ejecutar:  node tests/respaldo.test.mjs

// LocalStorage de mentira para poder probar store.js fuera del navegador
const memoria = new Map();
globalThis.localStorage = {
  getItem: k => (memoria.has(k) ? memoria.get(k) : null),
  setItem: (k, v) => memoria.set(k, String(v)),
  removeItem: k => memoria.delete(k),
  key: i => [...memoria.keys()][i] ?? null,
  get length() { return memoria.size; },
};

const { leerRespaldo, cargarConEstado, armarRespaldo, esFechaValida, validarDatos } = await import('../js/store.js');

const tarjeta = { id: 't1', perfil: 'nu', nombre: 'Tarjeta de prueba', cupo: 1000000, cajita: 1000000,
  diaCorte: 15, diaPago: 25, objetivoUso: 0.3, tasaEA: 0.2899, tarifas: { cuotaManejo: 0, costoAvance: 6800, comisionIntl: 0.0045 } };
const mov = extra => ({ id: 'm1', tarjetaId: 't1', tipo: 'nacional', fecha: '2026-03-05', monto: 50000, cuotas: 1, ...extra });
const archivo = (tarjetas, movimientos) => JSON.stringify({ app: 'control-tarjeta-nu', versionDatos: 1, exportado: '2026-03-20T00:00:00Z',
  datos: { tarjetas, movimientos, atajos: [], recordatorios: [], ui: {} } });

let fallas = 0;
function ver(nombre, obtenido, esperado) {
  const ok = obtenido === esperado;
  if (!ok) fallas++;
  console.log(`${ok ? '✓' : '✗'} ${nombre.padEnd(58)} ${String(obtenido)}${ok ? '' : '   esperado ' + esperado}`);
}

console.log('Respaldos');
const bueno = leerRespaldo(archivo([tarjeta], [mov({}), mov({ id: 'p1', tipo: 'pago', monto: 20000 })]));
ver('Respaldo válido se acepta', bueno.ok, true);
ver('Respaldo exportado por la app se acepta', leerRespaldo(armarRespaldo(bueno.datos)).ok, true);

// Inválido 1: monto negativo y fecha que no existe
const inv1 = leerRespaldo(archivo([tarjeta], [mov({ monto: -5000, fecha: '2026-02-30' })]));
ver('Inválido 1 (monto negativo, fecha 30-feb) se rechaza', inv1.ok, false);
ver('   mensaje menciona el valor', /valor debe ser un número mayor que 0/.test(inv1.error), true);
ver('   mensaje menciona la fecha', /fecha "2026-02-30" no es válida/.test(inv1.error), true);
console.log('   → ' + inv1.error);

// Inválido 2: tipo no permitido y tarjeta inexistente
const inv2 = leerRespaldo(archivo([tarjeta], [mov({ tipo: 'regalo', tarjetaId: 'otra' })]));
ver('Inválido 2 (tipo "regalo", tarjeta que no existe) se rechaza', inv2.ok, false);
ver('   mensaje menciona el tipo', /tipo "regalo" no existe/.test(inv2.error), true);
ver('   mensaje menciona la tarjeta', /tarjeta que no está en el respaldo/.test(inv2.error), true);
console.log('   → ' + inv2.error);

// Inválido 3: tarjeta con día de corte 40, día de pago 0, tasa en texto y cupo en texto
const inv3 = leerRespaldo(archivo([{ ...tarjeta, diaCorte: 40, diaPago: 0, tasaEA: '28,99', cupo: '1000000' }], [mov({})]));
ver('Inválido 3 (tarjeta con datos malos) se rechaza', inv3.ok, false);
ver('   mensaje menciona el día de corte', /día de corte debe ser del 1 al 31/.test(inv3.error), true);
const problemas3 = validarDatos(JSON.parse(archivo([{ ...tarjeta, diaCorte: 40, diaPago: 0, tasaEA: '28,99', cupo: '1000000' }], [mov({})])).datos);
ver('   la lista completa incluye la tasa', problemas3.some(p => /tasa E.A. no es un número válido/.test(p)), true);
ver('   la lista completa tiene los 4 problemas', problemas3.length, 4);
console.log('   → ' + inv3.error);

ver('Archivo que no es JSON se rechaza', leerRespaldo('esto no es json').ok, false);
ver('JSON de otra app se rechaza', leerRespaldo('{"app":"otra","datos":{}}').ok, false);
ver('Fecha 2026-02-28 es válida', esFechaValida('2026-02-28'), true);
ver('Fecha 2026-13-01 no es válida', esFechaValida('2026-13-01'), false);

console.log('\nDatos dañados al cargar');
memoria.clear();
ver('Sin datos: no se marca como dañado', cargarConEstado().danado, false);
memoria.set('control-tarjeta-nu:datos', '{esto está roto');
const r1 = cargarConEstado();
ver('Datos rotos: se marca como dañado', r1.danado, true);
const copias = [...memoria.keys()].filter(k => k.startsWith('control-tarjeta-nu:datos:danado-'));
ver('Se guardó una copia del texto dañado', copias.length, 1);
ver('La copia tiene el texto original', memoria.get(copias[0]), '{esto está roto');
cargarConEstado();
ver('Al cargar otra vez no se duplica la copia', [...memoria.keys()].filter(k => k.includes(':danado-')).length, 1);
memoria.set('control-tarjeta-nu:datos', 'null');
ver('Datos "null": se marca como dañado', cargarConEstado().danado, true);

console.log(`\n${fallas ? fallas + ' fallas' : 'Todo correcto, 0 fallas'}.`);
process.exit(fallas ? 1 : 0);
