// Motor de facturas: recorre los cortes en orden, arma cada factura con las
// cuotas de las compras activas y aplica los pagos según la regla del perfil.
// No toca la interfaz ni el almacenamiento: recibe datos y devuelve resultados.

import { corteDeCompra, corteSiguiente, fechaLimite, ciclosDeHoy, diasEntre } from './ciclos.js';
import {
  tasaDiaria, interesPrimerCorte, interesMesSiguiente, interesPorTramos, abonoCapital,
} from './intereses.js';
import { perfilDe } from '../perfiles/nu.js';

const esCompra = m => m.tipo !== 'pago';
const esDiferida = m => (m.cuotas || 1) >= 2;
const suma = (lista, f) => lista.reduce((t, x) => t + f(x), 0);

function estadoInicial(compras, tarjeta, perfil) {
  const st = {};
  for (const c of compras) {
    st[c.id] = {
      mov: c,
      primerCorte: corteDeCompra(c.fecha, tarjeta.diaCorte, perfil),
      td: tasaDiaria(c.tasaEA ?? tarjeta.tasaEA, perfil.baseDiasAnio),
      capital: c.monto,   // capital al inicio del periodo actual
      // Pagos que bajan el capital dentro del periodo actual, desde su fecha:
      //  tipo 'cuota' = pago adelantado del capital de la cuota del ciclo abierto
      //  tipo 'extra' = abono a capital por encima de la cuota
      abonos: [],         // { fecha, monto, tipo, pago }
      cuotasFacturadas: 0,
      ultimoCorte: null,
      cuotas: [],
    };
  }
  return st;
}

const extras = s => suma(s.abonos.filter(a => a.tipo === 'extra'), a => a.monto);
// Capital con el que se calcula la cuota programada (monto / cuotas)
const capitalProgramado = s => s.capital - extras(s);
// Capital realmente pendiente hoy (lo que genera interés)
const capitalReal = s => s.capital - suma(s.abonos, a => a.monto);

// Periodo de interés de la cuota en curso: inicio y número de días.
function periodo(s, corte, perfil) {
  return s.cuotasFacturadas === 0
    ? { inicio: s.mov.fecha, dias: diasEntre(s.mov.fecha, corte) }
    : { inicio: s.ultimoCorte, dias: perfil.diasMesSiguiente };
}

// Interés del periodo, partido por tramos si hubo pagos que bajaron el capital.
function interesDelPeriodo(s, corte, perfil) {
  const { inicio, dias } = periodo(s, corte, perfil);
  if (!s.abonos.length) {
    return s.cuotasFacturadas === 0
      ? interesPrimerCorte(s.capital, dias, s.td)
      : interesMesSiguiente(s.capital, s.td, dias);
  }
  const abonos = s.abonos.map(a => ({ dia: diasEntre(inicio, a.fecha), monto: a.monto }));
  return interesPorTramos(s.capital, abonos, dias, s.td);
}

// Cuota de una compra en el corte `corte` (sin modificar el estado).
function cuotaDe(s, corte, todos, tarjeta, perfil) {
  const c = s.mov;
  const n = Math.max(1, c.cuotas || 1);
  const prog = capitalProgramado(s);
  if (s.primerCorte > corte || prog <= 0 || s.cuotasFacturadas >= n) return null;
  const i = s.cuotasFacturadas;
  const interes = perfil.cobraInteres(c) ? interesDelPeriodo(s, corte, perfil) : 0;
  const capital = abonoCapital(c.monto, n, prog, i === n - 1);
  let cargos = 0;
  if (i === 0) {
    cargos += perfil.cargoAvance(c, todos, tarjeta.tarifas);
    if (perfil.comisionIntlEnPrimeraCuota) cargos += perfil.comisionInternacional(c, tarjeta.tarifas);
  }
  return { id: c.id, cuota: i + 1, de: n, capital, interes, cargos, total: capital + interes + cargos };
}

function armarFactura(corte, estado, todos, tarjeta, perfil, filtro = () => true) {
  const lineas = [];
  for (const s of Object.values(estado)) {
    if (!filtro(s.mov)) continue;
    const l = cuotaDe(s, corte, todos, tarjeta, perfil);
    if (l) lineas.push(l);
  }
  lineas.sort((a, b) => estado[a.id].mov.fecha.localeCompare(estado[b.id].mov.fecha));
  const manejo = lineas.length ? (tarjeta.tarifas.cuotaManejo || 0) : 0;
  return {
    corte,
    limite: fechaLimite(corte, tarjeta.diaCorte, tarjeta.diaPago),
    lineas, cuotaManejo: manejo,
    total: suma(lineas, l => l.total) + manejo,
    interes: suma(lineas, l => l.interes),
    capital: suma(lineas, l => l.capital),
    cargos: suma(lineas, l => l.cargos) + manejo,
  };
}

function cerrarFactura(f, estado) {
  const porId = Object.fromEntries(f.lineas.map(l => [l.id, l]));
  for (const s of Object.values(estado)) {
    // Los abonos 'cuota' eran el pago adelantado de esta cuota: ya están en l.capital.
    s.capital = capitalProgramado(s);
    s.abonos = [];
    const l = porId[s.mov.id];
    if (!l) continue;
    s.capital -= l.capital;
    s.cuotasFacturadas += 1;
    s.ultimoCorte = f.corte;
    s.cuotas.push({ ...l, corte: f.corte, limite: f.limite });
  }
}

// Cuánto capital de cada línea queda cubierto con `monto` pagado al ciclo abierto.
// Orden: cuota de manejo, luego cada compra de la más antigua a la más nueva
// (primero intereses y cargos, después capital).
function capitalCubierto(vista, monto) {
  let r = Math.max(0, monto - vista.cuotaManejo);
  const cap = {};
  for (const l of vista.lineas) {
    r -= Math.min(r, l.interes + l.cargos);
    const c = Math.min(r, l.capital);
    r -= c;
    cap[l.id] = c;
  }
  return cap;
}

// Capital de compras diferidas que se puede abonar por encima de su cuota del
// ciclo abierto (sin contar los abonos extra del pago que se está calculando).
function diferidasDisponibles(estado, vista, hastaFecha, pagoId) {
  const previsto = Object.fromEntries(vista.lineas.map(l => [l.id, l.capital]));
  return Object.values(estado)
    .filter(s => esDiferida(s.mov) && s.mov.fecha <= hastaFecha)
    .map(s => {
      const otrosExtras = suma(s.abonos.filter(a => a.tipo === 'extra' && a.pago !== pagoId), a => a.monto);
      return { id: s.mov.id, fecha: s.mov.fecha, capital: s.capital - otrosExtras - (previsto[s.mov.id] || 0) };
    });
}

// Reparte un pago. Como bajar el capital baja el interés del ciclo abierto, y ese
// dinero liberado sigue la misma regla (va a capital), se repite hasta que cuadra.
function repartirPago(p, corte, estado, todos, tarjeta, perfil, facturas, credito) {
  const hasta = m => m.fecha <= p.fecha;
  const quitar = () => { for (const s of Object.values(estado)) s.abonos = s.abonos.filter(a => a.pago !== p.id); };
  const poner = abonos => { for (const a of abonos) estado[a.id].abonos.push({ fecha: p.fecha, monto: a.monto, tipo: a.tipo, pago: p.id }); };
  let tentativos = [], r = null, clave = '';
  for (let k = 0; k < 25; k++) {
    quitar();
    poner(tentativos);
    const vista = armarFactura(corte, estado, todos, tarjeta, perfil, hasta);
    r = perfil.aplicarPago(p.monto, {
      pendienteCerrada: suma(facturas, f => f.pendiente),
      pendienteAbierto: Math.max(0, vista.total - credito),
      diferidas: diferidasDisponibles(estado, vista, p.fecha, p.id),
    });
    const antes = capitalCubierto(vista, credito);
    const despues = capitalCubierto(vista, credito + r.aAbierto);
    const nuevos = [];
    for (const l of vista.lineas) {
      if (!esDiferida(estado[l.id].mov)) continue;
      const c = (despues[l.id] || 0) - (antes[l.id] || 0);
      if (c > 0) nuevos.push({ id: l.id, monto: c, tipo: 'cuota' });
    }
    for (const a of r.aCapital) nuevos.push({ id: a.id, monto: a.monto, tipo: 'extra' });
    const nuevaClave = JSON.stringify(nuevos);
    tentativos = nuevos;
    if (nuevaClave === clave) break;
    clave = nuevaClave;
  }
  quitar();
  poner(tentativos);
  r.aCapitalCuotas = tentativos.filter(a => a.tipo === 'cuota').map(({ id, monto }) => ({ id, monto }));
  return r;
}

// Estado completo de una tarjeta en la fecha `hoy`.
export function calcularEstado(tarjeta, movimientos, hoy) {
  const perfil = perfilDe(tarjeta);
  const todos = movimientos.filter(m => m.tarjetaId === tarjeta.id);
  const compras = todos.filter(esCompra);
  const pagos = todos.filter(m => m.tipo === 'pago')
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.creado || '').localeCompare(String(b.creado || '')));
  const estado = estadoInicial(compras, tarjeta, perfil);
  const { abierto, cerrado } = ciclosDeHoy(hoy, tarjeta.diaCorte, perfil);
  const cicloPago = p => corteDeCompra(p.fecha, tarjeta.diaCorte, perfil);

  let inicio = abierto;
  for (const s of Object.values(estado)) if (s.primerCorte < inicio) inicio = s.primerCorte;
  for (const p of pagos) { const c = cicloPago(p); if (c < inicio) inicio = c; }

  const facturas = [];      // facturas cerradas, de la más antigua a la más reciente
  const aplicaciones = [];  // cómo se repartió cada pago
  let credito = 0;          // dinero abonado al ciclo abierto (o saldo a favor)

  for (let corte = inicio; corte <= abierto; corte = corteSiguiente(corte, tarjeta.diaCorte)) {
    // 1) Pagos hechos durante este ciclo
    for (const p of pagos.filter(p => cicloPago(p) === corte && p.fecha <= hoy)) {
      const r = repartirPago(p, corte, estado, todos, tarjeta, perfil, facturas, credito);
      let x = r.aCerrada;
      for (const f of facturas) {
        const y = Math.min(x, f.pendiente);
        f.pendiente -= y; f.pagado += y; x -= y;
      }
      credito += r.aAbierto + r.sobrante;
      aplicaciones.push({ id: p.id, fecha: p.fecha, monto: p.monto, ...r });
    }
    if (corte === abierto) break;
    // 2) Se cierra la factura de este corte
    const f = armarFactura(corte, estado, todos, tarjeta, perfil);
    cerrarFactura(f, estado);
    const pagadoAntes = Math.min(credito, f.total);
    credito -= pagadoAntes;
    f.pagado = pagadoAntes;
    f.pendiente = f.total - pagadoAntes;
    facturas.push(f);
  }

  const fCerrada = facturas.find(f => f.corte === cerrado) || {
    ...armarFactura(cerrado, {}, todos, tarjeta, perfil), pagado: 0, pendiente: 0,
  };
  const pendientesAnteriores = suma(facturas.filter(f => f.corte < cerrado), f => f.pendiente);
  const fAbierta = armarFactura(abierto, estado, todos, tarjeta, perfil);
  const abonadoAbierto = Math.min(credito, fAbierta.total);
  const saldoAFavor = credito - abonadoAbierto;

  const capitalProg = suma(Object.values(estado), capitalProgramado);
  const abonoAbierto = suma(fAbierta.lineas, l => l.capital);
  const pendienteCerradas = fCerrada.pendiente + pendientesAnteriores;
  const pendienteAbierto = fAbierta.total - abonadoAbierto;

  // Deuda total al próximo corte = lo que falte de facturas cerradas
  // + lo que falte del ciclo abierto + capital diferido que sigue después.
  const deudaAlCorte = Math.max(0, pendienteCerradas + pendienteAbierto + (capitalProg - abonoAbierto) - saldoAFavor);
  const cupoUsado = Math.max(0, pendienteCerradas + capitalProg - credito);
  const objetivoMonto = Math.round(tarjeta.cupo * tarjeta.objetivoUso);

  const resumenCompras = Object.values(estado).map(s => {
    const limite = fechaLimite(s.primerCorte, tarjeta.diaCorte, tarjeta.diaPago);
    return {
      id: s.mov.id,
      primerCorte: s.primerCorte,
      limitePrimerPago: limite,
      diasPlazo: diasEntre(s.mov.fecha, limite),
      cuotasFacturadas: s.cuotasFacturadas,
      capitalPendiente: capitalReal(s),
      // Para el simulador: inicio del periodo de interés y pagos en curso
      inicioPeriodo: s.cuotasFacturadas === 0 ? s.mov.fecha : s.ultimoCorte,
      capitalInicioPeriodo: s.capital,
      abonosPeriodo: s.abonos.map(a => ({ fecha: a.fecha, monto: a.monto, tipo: a.tipo })),
      cuotas: s.cuotas,
    };
  });

  return {
    hoy,
    cerrada: {
      corte: fCerrada.corte, limite: fCerrada.limite, total: fCerrada.total,
      pagado: fCerrada.pagado, pendiente: fCerrada.pendiente,
      pendientesAnteriores,
      pagada: pendienteCerradas <= 0,
      diasParaLimite: diasEntre(hoy, fCerrada.limite),
      lineas: fCerrada.lineas,
    },
    abierto: {
      corte: fAbierta.corte, limite: fAbierta.limite, total: fAbierta.total,
      abonado: abonadoAbierto, pendiente: pendienteAbierto,
      diasParaCorte: diasEntre(hoy, fAbierta.corte),
      lineas: fAbierta.lineas,
    },
    saldoAFavor,
    cupoUsado,
    cupoDisponible: Math.max(0, tarjeta.cupo - cupoUsado),
    deudaAlCorte,
    alerta: {
      objetivoMonto,
      supera: deudaAlCorte > objetivoMonto,
      abonar: Math.max(0, deudaAlCorte - objetivoMonto),
      usoAlCorte: tarjeta.cupo ? deudaAlCorte / tarjeta.cupo : 0,
    },
    facturas,
    pagos: aplicaciones,
    compras: resumenCompras,
  };
}

// Simulador de pago anticipado: capital realmente pendiente de una compra
// + intereses por tramos desde el inicio de su periodo hasta `fechaPago`.
// Usa la misma función de interés por tramos que el motor.
export function simularPagoAnticipado(tarjeta, movimientos, compraId, fechaPago) {
  const perfil = perfilDe(tarjeta);
  const mov = movimientos.find(m => m.id === compraId);
  if (!mov) return null;
  const est = calcularEstado(tarjeta, movimientos, fechaPago);
  const c = est.compras.find(x => x.id === compraId);
  const desde = c.inicioPeriodo;
  const dias = Math.max(0, diasEntre(desde, fechaPago));
  const td = tasaDiaria(mov.tasaEA ?? tarjeta.tasaEA, perfil.baseDiasAnio);
  const abonos = c.abonosPeriodo.map(a => ({ dia: diasEntre(desde, a.fecha), monto: a.monto }));
  const intereses = perfil.cobraInteres(mov) ? interesPorTramos(c.capitalInicioPeriodo, abonos, dias, td) : 0;
  return {
    compraId, fechaPago, desde, dias,
    capitalPendiente: c.capitalPendiente,
    intereses,
    total: c.capitalPendiente + intereses,
    aviso: 'Primero debe estar pagado el pago mínimo de la factura vigente.',
    estimado: true,
  };
}
