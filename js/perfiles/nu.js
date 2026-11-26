// Perfil Nu Colombia (plan Abre Caminos con Cajita de Respaldo).
// Todo lo que es propio de Nu vive aquí. Para otro banco (Fase 2) se crea
// otro archivo con la misma forma y el motor no cambia.

export const perfilNu = {
  id: 'nu',
  nombre: 'Nu Colombia',

  // Ajustes de reglas (verificables contra la factura real)
  compraDiaCorteVaAlSiguiente: true, // compra hecha el mismo día del corte → siguiente factura
  comisionIntlEnPrimeraCuota: true,  // comisión internacional completa en la primera cuota
  baseDiasAnio: 360,                 // tasa diaria = (1+EA)^(1/360) - 1
  diasMesSiguiente: 30,              // meses después del primer corte: 30 días
  avancesGratisPorMes: 1,            // el primer avance de cada mes calendario no tiene costo

  tarifasSugeridas: {
    cuotaManejo: 0,
    costoAvance: 6800,
    comisionIntl: 0.0045, // 0,45 %
  },
  usoObjetivoSugerido: 0.30,

  // ¿Esta compra genera interés?
  // 1 cuota nacional o internacional: no (si se paga completa a tiempo).
  // Avances: siempre, desde el día 1. 2 o más cuotas: sí.
  cobraInteres(mov) {
    if (mov.tipo === 'avance') return true;
    return (mov.cuotas || 1) >= 2;
  },

  // Comisión de compra internacional (se cobra en la primera cuota).
  comisionInternacional(mov, tarifas) {
    if (mov.tipo !== 'internacional') return 0;
    return Math.round(mov.monto * (tarifas.comisionIntl || 0));
  },

  // Costo del avance: gratis el primero de cada mes calendario, los demás pagan.
  // `todos` = movimientos de la misma tarjeta.
  cargoAvance(mov, todos, tarifas) {
    if (mov.tipo !== 'avance') return 0;
    const mes = mov.fecha.slice(0, 7);
    const delMes = todos
      .filter(m => m.tipo === 'avance' && m.fecha.slice(0, 7) === mes)
      .sort((a, b) => (a.fecha + (a.creado || '')).localeCompare(b.fecha + (b.creado || '')) || String(a.id).localeCompare(String(b.id)));
    const posicion = delMes.findIndex(m => m.id === mov.id);
    return posicion >= this.avancesGratisPorMes ? (tarifas.costoAvance || 0) : 0;
  },

  // Regla de pagos:
  // 1) primero a la factura cerrada,
  // 2) lo que sobre, a las cuotas del ciclo abierto,
  // 3) lo que sobre, a capital pendiente de compras diferidas (la más antigua primero).
  // Recibe montos disponibles y devuelve cómo se reparte el pago. No modifica nada.
  aplicarPago(monto, { pendienteCerrada, pendienteAbierto, diferidas }) {
    let resto = Math.max(0, Math.round(monto));
    const aCerrada = Math.min(resto, Math.max(0, pendienteCerrada));
    resto -= aCerrada;
    const aAbierto = Math.min(resto, Math.max(0, pendienteAbierto));
    resto -= aAbierto;
    const aCapital = [];
    const ordenadas = [...diferidas].sort((a, b) =>
      a.fecha.localeCompare(b.fecha) || String(a.id).localeCompare(String(b.id)));
    for (const d of ordenadas) {
      if (resto <= 0) break;
      const x = Math.min(resto, Math.max(0, d.capital));
      if (x > 0) { aCapital.push({ id: d.id, monto: x }); resto -= x; }
    }
    return { aCerrada, aAbierto, aCapital, sobrante: resto };
  },
};

export const perfiles = { nu: perfilNu };
export function perfilDe(tarjeta) {
  return perfiles[tarjeta.perfil] || perfilNu;
}
