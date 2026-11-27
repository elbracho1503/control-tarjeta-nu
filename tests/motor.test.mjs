// Pruebas del motor de cálculo. Solo datos ficticios.
// Ejecutar:  node tests/motor.test.mjs
// Los valores esperados se calculan aquí con la fórmula escrita a mano,
// sin usar las funciones del motor, para que la prueba sea independiente.

import { calcularEstado, simularPagoAnticipado } from '../js/motor/factura.js';
import { corteDeCompra, fechaLimite } from '../js/motor/ciclos.js';
import { perfilNu } from '../js/perfiles/nu.js';

const EA = 0.2899; // tasa ficticia de prueba
const td = ea => Math.pow(1 + ea, 1 / 360) - 1;
const I = (capital, dias, ea = EA) => Math.round(capital * (Math.pow(1 + td(ea), dias) - 1));
const $ = n => '$ ' + Math.round(n).toLocaleString('es-CO');

const tarjeta = (extra = {}) => ({
  id: 't1', perfil: 'nu', nombre: 'Tarjeta de prueba',
  cupo: 2000000, cajita: 2000000, diaCorte: 15, diaPago: 25,
  objetivoUso: 0.30, tasaEA: EA,
  tarifas: { cuotaManejo: 0, costoAvance: 6800, comisionIntl: 0.0045 },
  ...extra,
});
let n = 0;
const mov = (tipo, fecha, monto, cuotas = 1, extra = {}) =>
  ({ id: 'm' + (++n), tarjetaId: 't1', tipo, fecha, monto, cuotas, tasaEA: EA, creado: String(n).padStart(4, '0'), ...extra });

const resultados = [];
function caso(nombre, fn) {
  const filas = [], fallas = [];
  const ver = (dato, obtenido, esperado, fmt = $) => {
    const ok = obtenido === esperado;
    filas.push({ dato, obtenido: fmt(obtenido), esperado: fmt(esperado), ok });
    if (!ok) fallas.push(dato);
  };
  try { fn(ver); } catch (e) { fallas.push('ERROR: ' + e.message); }
  resultados.push({ nombre, filas, fallas });
}
const txt = x => String(x);

// ---------------------------------------------------------------------------
caso('1. Compra nacional a 1 cuota', ver => {
  const t = tarjeta();
  const c = mov('nacional', '2026-03-05', 50000);
  const e = calcularEstado(t, [c], '2026-03-20');
  const r = e.compras[0];
  ver('Corte donde se cobra', r.primerCorte, '2026-03-15', txt);
  ver('Fecha límite', r.limitePrimerPago, '2026-03-25', txt);
  ver('Días de plazo', r.diasPlazo, 20, txt);
  ver('Interés', e.cerrada.lineas[0].interes, 0);
  ver('Factura cerrada', e.cerrada.total, 50000);
  ver('Días para pagar (hoy 20-mar)', e.cerrada.diasParaLimite, 5, txt);
});

caso('2. Compra nacional a 3 cuotas ($ 300.000)', ver => {
  const t = tarjeta();
  const c = mov('nacional', '2026-03-05', 300000, 3);
  const e = calcularEstado(t, [c], '2026-05-20');
  const q = e.compras[0].cuotas;
  ver('Cuota 1: corte (10 días después)', q[0].corte, '2026-03-15', txt);
  ver('Cuota 3: corte', q[2].corte, '2026-05-15', txt);
  ver('Cuota 1 interés (10 días s/ 300.000)', q[0].interes, I(300000, 10));
  ver('Cuota 1 total', q[0].total, 100000 + I(300000, 10));
  ver('Cuota 2 interés (30 días s/ 200.000)', q[1].interes, I(200000, 30));
  ver('Cuota 2 total', q[1].total, 100000 + I(200000, 30));
  ver('Cuota 3 interés (30 días s/ 100.000)', q[2].interes, I(100000, 30));
  ver('Cuota 3 total', q[2].total, 100000 + I(100000, 30));
  ver('Capital pendiente al final', e.compras[0].capitalPendiente, 0);
});

caso('3. Avances (interés desde el día 1; 2º del mes con costo)', ver => {
  const t = tarjeta();
  const a1 = mov('avance', '2026-03-05', 200000);
  const a2 = mov('avance', '2026-03-08', 100000);
  const e = calcularEstado(t, [a1, a2], '2026-03-20');
  const [l1, l2] = e.cerrada.lineas;
  ver('Avance 1 interés (10 días)', l1.interes, I(200000, 10));
  ver('Avance 1 costo (1º del mes gratis)', l1.cargos, 0);
  ver('Avance 2 interés (7 días)', l2.interes, I(100000, 7));
  ver('Avance 2 costo', l2.cargos, 6800);
  ver('Factura cerrada', e.cerrada.total, 300000 + I(200000, 10) + I(100000, 7) + 6800);
});

caso('4. Compra el mismo día del corte (15-mar)', ver => {
  const t = tarjeta();
  const c = mov('nacional', '2026-03-15', 80000);
  const e = calcularEstado(t, [c], '2026-03-15');
  const r = e.compras[0];
  ver('Corte donde se cobra (siguiente)', r.primerCorte, '2026-04-15', txt);
  ver('Fecha límite', r.limitePrimerPago, '2026-04-25', txt);
  ver('Días de plazo', r.diasPlazo, 41, txt);
  ver('Va en el ciclo abierto', e.abierto.total, 80000);
  ver('Factura cerrada (vacía)', e.cerrada.total, 0);
});

caso('5. Compra el día después del corte (16-mar)', ver => {
  const t = tarjeta();
  const c = mov('nacional', '2026-03-16', 80000);
  const e = calcularEstado(t, [c], '2026-03-16');
  const r = e.compras[0];
  ver('Corte donde se cobra', r.primerCorte, '2026-04-15', txt);
  ver('Días de plazo', r.diasPlazo, 40, txt);
  ver('Va en el ciclo abierto', e.abierto.total, 80000);
});

caso('6. Compra internacional a 1 cuota ($ 100.000)', ver => {
  const t = tarjeta();
  const c = mov('internacional', '2026-03-05', 100000);
  const e = calcularEstado(t, [c], '2026-03-20');
  const l = e.cerrada.lineas[0];
  ver('Interés', l.interes, 0);
  ver('Comisión 0,45 % en 1ª cuota', l.cargos, 450);
  ver('Factura cerrada', e.cerrada.total, 100450);
});

caso('7. Pago parcial de la factura', ver => {
  const t = tarjeta();
  const c = mov('nacional', '2026-03-05', 50000);
  const p = mov('pago', '2026-03-18', 20000);
  const e = calcularEstado(t, [c, p], '2026-03-20');
  ver('Factura cerrada', e.cerrada.total, 50000);
  ver('Pagado', e.cerrada.pagado, 20000);
  ver('Faltan', e.cerrada.pendiente, 30000);
  ver('Estado', e.cerrada.pagada ? 'Pagada' : 'Faltan', 'Faltan', txt);
  ver('Pago aplicado a factura cerrada', e.pagos[0].aCerrada, 20000);
});

caso('8. Pago mayor que la factura', ver => {
  const t = tarjeta();
  const dif = mov('nacional', '2026-03-01', 300000, 3);
  const c1 = mov('nacional', '2026-03-05', 50000);
  const c2 = mov('nacional', '2026-03-17', 40000);
  const p = mov('pago', '2026-03-18', 350000);

  // Detalle de la factura cerrada (corte 15-mar)
  const sinPago = calcularEstado(t, [dif, c1, c2], '2026-03-20');
  const [lc1, lc2] = sinPago.cerrada.lineas;
  ver('Cerrada · diferida 1-mar, cuota 1/3: capital', lc1.capital, 100000);
  ver('Cerrada · diferida 1-mar, cuota 1/3: interés 14 días', lc1.interes, I(300000, 14));
  ver('Cerrada · compra 5-mar, 1/1', lc2.total, 50000);
  const cerrada = 50000 + 100000 + I(300000, 14);
  ver('Cerrada · TOTAL', sinPago.cerrada.total, cerrada);
  // Detalle del ciclo abierto antes del pago (corte 15-abr)
  const [la1, la2] = sinPago.abierto.lineas;
  ver('Abierto · diferida 1-mar, cuota 2/3: capital', la1.capital, 100000);
  ver('Abierto · diferida 1-mar, cuota 2/3: interés 30 días', la1.interes, I(200000, 30));
  ver('Abierto · compra 17-mar, 1/1', la2.total, 40000);
  ver('Abierto · TOTAL antes del pago', sinPago.abierto.total, 40000 + 100000 + I(200000, 30));

  // REGLA: lo que pasa de la factura cerrada baja el capital de la diferida
  // DESDE EL 18-MAR, también la parte que paga la cuota 2/3 (100.000).
  // Interés de la cuota 2/3 = 3 días sobre 200.000 + 27 días sobre el capital real K.
  // Al bajar el interés queda dinero libre, que también va a capital (misma regla),
  // así que se repite el cálculo hasta que cuadra (cálculo independiente):
  const R = 350000 - cerrada;
  let extra = 0;
  for (let k = 0; k < 50; k++) {
    const K = 200000 - 100000 - extra;
    extra = Math.min(100000, R - (40000 + 100000 + I(200000, 3) + I(K, 27)));
  }
  const K = 100000 - extra;
  const interesCuota2 = I(200000, 3) + I(K, 27);
  const e = calcularEstado(t, [dif, c1, c2, p], '2026-03-20');
  const ap = e.pagos[0];
  const lin2 = e.abierto.lineas.find(l => l.id === dif.id);
  ver('Pago 350.000 · 1) a factura cerrada', ap.aCerrada, cerrada);
  ver('Pago 350.000 · 2) a cuotas ciclo abierto', ap.aAbierto, 40000 + 100000 + interesCuota2);
  ver('   de eso, capital cuota 2/3 (baja desde 18-mar)', ap.aCapitalCuotas[0]?.monto, 100000);
  ver('Pago 350.000 · 3) a capital extra diferida', ap.aCapital[0]?.monto, extra);
  ver('Pago 350.000 · suma del reparto', ap.aCerrada + ap.aAbierto + ap.aCapital[0].monto, 350000);
  ver('Capital real pendiente desde 18-mar (K)', e.compras.find(z => z.id === dif.id).capitalPendiente, K);
  ver('Interés cuota 2/3: 3 d s/ 200.000 + 27 d s/ K', lin2.interes, interesCuota2);
  ver('Estado factura cerrada', e.cerrada.pagada ? 'Pagada' : 'Faltan', 'Pagada', txt);
  ver('Ciclo abierto por pagar', e.abierto.pendiente, 0);
  ver('Saldo a favor', e.saldoAFavor, 0);

  // Pago que supera toda la deuda: capital queda en 0 desde el 18-mar
  const p2 = mov('pago', '2026-03-18', 400000);
  const e2 = calcularEstado(t, [dif, c1, c2, p2], '2026-03-20');
  ver('Pago 400.000 · a capital extra (máx. disponible)', e2.pagos[0].aCapital[0]?.monto, 100000);
  ver('Pago 400.000 · capital real pendiente', e2.compras.find(z => z.id === dif.id).capitalPendiente, 0);
  ver('Pago 400.000 · saldo a favor', e2.saldoAFavor, 400000 - cerrada - (140000 + I(200000, 3)) - 100000);
  // Después del corte del 15-abr, queda el capital K para la cuota 3/3
  const e3 = calcularEstado(t, [dif, c1, c2, p], '2026-04-20');
  ver('Capital tras corte 15-abr', e3.compras.find(z => z.id === dif.id).capitalPendiente, K);
});

caso('13. Abono a capital a mitad de ciclo (coincide con el simulador)', ver => {
  const t = tarjeta();
  const dif = mov('nacional', '2026-03-05', 300000, 3);
  const p = mov('pago', '2026-03-25', 260000);
  const e = calcularEstado(t, [dif, p], '2026-03-26');
  // Cálculo independiente: cerrada 102.129; el resto paga la cuota 2/3
  // (capital 100.000 baja desde el 25-mar) y lo demás va a capital extra.
  const R = 260000 - (100000 + I(300000, 10));
  let extra = 0;
  for (let k = 0; k < 50; k++) extra = Math.min(100000, R - (100000 + I(200000, 10) + I(100000 - extra, 20)));
  const K = 100000 - extra;
  const linea = e.abierto.lineas[0];
  ver('Pago a capital extra', e.pagos[0].aCapital[0]?.monto, extra);
  ver('Capital real pendiente desde 25-mar', e.compras[0].capitalPendiente, K);
  ver('Interés cuota 2 SIN pago (30 días s/ 200.000)', I(200000, 30), 4288);
  ver('Interés cuota 2 CON pago el 25-mar', linea.interes, I(200000, 10) + I(K, 20));
  ver('¿El interés bajó?', linea.interes < I(200000, 30) ? 'sí' : 'no', 'sí', txt);
  // Simulador: misma función por tramos, con el capital real
  const s0 = simularPagoAnticipado(t, [dif], dif.id, '2026-03-25');
  ver('Simulador 25-mar sin pago: intereses', s0.intereses, I(200000, 10));
  const s1 = simularPagoAnticipado(t, [dif, p], dif.id, '2026-04-05');
  ver('Simulador 5-abr con pago: capital real', s1.capitalPendiente, K);
  ver('Simulador 5-abr con pago: intereses', s1.intereses, I(200000, 10) + I(K, 11));
  const s2 = simularPagoAnticipado(t, [dif, p], dif.id, '2026-04-14');
  ver('Simulador 14-abr (día 30) = interés de la cuota', s2.intereses, linea.interes);
});

caso('14. Pago 18-mar de $ 350.000: interés y simulador sobre capital real', ver => {
  const t = tarjeta();
  const dif = mov('nacional', '2026-03-01', 300000, 3);
  const c1 = mov('nacional', '2026-03-05', 50000);
  const c2 = mov('nacional', '2026-03-17', 40000);
  const p = mov('pago', '2026-03-18', 350000);
  const movs = [dif, c1, c2, p];
  const e = calcularEstado(t, movs, '2026-03-20');
  const R = 350000 - (50000 + 100000 + I(300000, 14));
  let extra = 0;
  for (let k = 0; k < 50; k++) extra = Math.min(100000, R - (140000 + I(200000, 3) + I(100000 - extra, 27)));
  const K = 100000 - extra;
  ver('Capital real pendiente desde 18-mar', e.compras.find(z => z.id === dif.id).capitalPendiente, K);
  const lin = e.abierto.lineas.find(l => l.id === dif.id);
  ver('Interés del ciclo: 3 d s/ 200.000 + 27 d s/ capital real', lin.interes, I(200000, 3) + I(K, 27));
  const s = simularPagoAnticipado(t, movs, dif.id, '2026-03-25');
  ver('Simulador 25-mar: capital = capital real', s.capitalPendiente, K);
  ver('Simulador 25-mar: interés 3 d s/ 200.000 + 7 d s/ real', s.intereses, I(200000, 3) + I(K, 7));
  ver('Simulador 25-mar: total', s.total, K + I(200000, 3) + I(K, 7));
  const sCorte = simularPagoAnticipado(t, movs, dif.id, '2026-04-14');
  ver('Simulador 14-abr (día 30) = interés de la cuota', sCorte.intereses, lin.interes);
});

caso('15. Mismo pago de $ 350.000 pero el 20-mar (lo que se vio en pantalla)', ver => {
  const t = tarjeta();
  const dif = mov('nacional', '2026-03-01', 300000, 3);
  const c1 = mov('nacional', '2026-03-05', 50000);
  const c2 = mov('nacional', '2026-03-17', 40000);
  const p = mov('pago', '2026-03-20', 350000);
  const movs = [dif, c1, c2, p];
  // Cálculo independiente: 5 días sobre 200.000 (15→20 mar) y 25 días sobre el capital real
  const R = 350000 - (50000 + 100000 + I(300000, 14));
  let extra = 0;
  for (let k = 0; k < 50; k++) extra = Math.min(100000, R - (140000 + I(200000, 5) + I(100000 - extra, 25)));
  const K = 100000 - extra;
  const e = calcularEstado(t, movs, '2026-03-20');
  ver('Interés 5 días sobre 200.000', I(200000, 5), 708);
  ver('Interés cuota 2/3: 5 d s/ 200.000 + 25 d s/ real', e.abierto.lineas.find(l => l.id === dif.id).interes, I(200000, 5) + I(K, 25));
  ver('A capital extra', e.pagos[0].aCapital[0]?.monto, extra);
  ver('Capital real pendiente desde 20-mar', e.compras.find(z => z.id === dif.id).capitalPendiente, K);
  const s = simularPagoAnticipado(t, movs, dif.id, '2026-03-20');
  ver('Simulador 20-mar: capital', s.capitalPendiente, K);
  ver('Simulador 20-mar: intereses (5 días s/ 200.000)', s.intereses, 708);
  ver('Simulador 20-mar: total', s.total, K + 708);
});

caso('9. Cambio de tasa: la compra anterior conserva la suya', ver => {
  const t = tarjeta({ tasaEA: 0.32 });
  const vieja = mov('nacional', '2026-03-05', 300000, 2, { tasaEA: 0.2899 });
  const nueva = mov('nacional', '2026-03-05', 300000, 2, { tasaEA: 0.32 });
  const e = calcularEstado(t, [vieja, nueva], '2026-03-20');
  const [l1, l2] = e.cerrada.lineas;
  ver('Compra con 28,99 %: interés', l1.interes, I(300000, 10, 0.2899));
  ver('Compra con 32 %: interés', l2.interes, I(300000, 10, 0.32));
});

caso('10. Fechas: día 31 en febrero y pago antes del corte', ver => {
  ver('Corte día 31 en febrero', corteDeCompra('2026-02-10', 31, perfilNu), '2026-02-28', txt);
  ver('Corte 28, pago 8 → mes siguiente', fechaLimite('2026-03-28', 28, 8), '2026-04-08', txt);
  ver('Corte 15, pago 25 → mismo mes', fechaLimite('2026-03-15', 15, 25), '2026-03-25', txt);
});

caso('11. Alerta de abono (cupo $ 1.000.000, objetivo 30 %)', ver => {
  const t = tarjeta({ cupo: 1000000 });
  const c = mov('nacional', '2026-03-17', 500000);
  const e = calcularEstado(t, [c], '2026-03-20');
  ver('Deuda al corte', e.deudaAlCorte, 500000);
  ver('Abonar antes del corte', e.alerta.abonar, 200000);
  const p = mov('pago', '2026-03-20', 200000);
  const e2 = calcularEstado(t, [c, p], '2026-03-20');
  ver('Tras abonar: deuda al corte', e2.deudaAlCorte, 300000);
  ver('Tras abonar: alerta', e2.alerta.supera ? 'sí' : 'no', 'no', txt);
  ver('Cupo disponible', e2.cupoDisponible, 700000);
});

caso('12. Simulador de pago anticipado', ver => {
  const t = tarjeta();
  const c = mov('nacional', '2026-03-05', 300000, 3);
  const s = simularPagoAnticipado(t, [c], c.id, '2026-04-20');
  ver('Capital pendiente (tras 2 cuotas)', s.capitalPendiente, 100000);
  ver('Días desde el último corte', s.dias, 5, txt);
  ver('Intereses hasta 20-abr', s.intereses, I(100000, 5));
  ver('Total para saldar', s.total, 100000 + I(100000, 5));
});

// ---------------------------------------------------------------------------
let totalFallas = 0;
for (const r of resultados) {
  console.log(`\n${r.fallas.length ? 'FALLA' : 'OK   '}  ${r.nombre}`);
  for (const f of r.filas)
    console.log(`   ${f.ok ? '✓' : '✗'} ${f.dato.padEnd(40)} ${f.obtenido.padStart(14)}   esperado ${f.esperado}`);
  for (const f of r.fallas.filter(x => x.startsWith('ERROR'))) console.log('   ' + f);
  totalFallas += r.fallas.length;
}
console.log(`\n${resultados.length} casos, ${resultados.filter(r => !r.fallas.length).length} correctos, ${totalFallas} fallas.`);
process.exit(totalFallas ? 1 : 0);
