// Reglas de interés. Cada regla es una función corta para poder compararla
// con la factura real y cambiarla sin tocar lo demás.

// Tasa diaria a partir de la tasa efectiva anual (EA en decimal: 0.2899 = 28,99 %).
export function tasaDiaria(ea, baseDias = 360) {
  return Math.pow(1 + ea, 1 / baseDias) - 1;
}

// Interés de `dias` días sobre `capital` con tasa diaria compuesta.
export function interesPorDias(capital, dias, td) {
  if (capital <= 0 || dias <= 0) return 0;
  return Math.round(capital * (Math.pow(1 + td, dias) - 1));
}

// Primer corte: días exactos entre la compra y el corte.
export function interesPrimerCorte(capital, dias, td) {
  return interesPorDias(capital, dias, td);
}

// Meses siguientes: 30 días sobre el capital pendiente de esa compra.
export function interesMesSiguiente(capitalPendiente, td, diasMes = 30) {
  return interesPorDias(capitalPendiente, diasMes, td);
}

// Interés de un periodo con abonos extra a capital en medio.
// El capital anterior genera interés hasta el día del abono; desde ese día,
// el capital nuevo (ya reducido) genera interés hasta completar `diasTotales`.
// abonos = [{ dia, monto }], dia = días contados desde el inicio del periodo.
// La usan el motor (abonos a capital) y el simulador de pago anticipado.
export function interesPorTramos(capitalInicial, abonos, diasTotales, td) {
  const orden = [...abonos].sort((a, b) => a.dia - b.dia);
  let capital = capitalInicial, desde = 0, total = 0;
  for (const a of orden) {
    const hasta = Math.min(Math.max(a.dia, 0), diasTotales);
    total += interesPorDias(capital, hasta - desde, td);
    capital = Math.max(0, capital - a.monto);
    desde = hasta;
  }
  return total + interesPorDias(capital, diasTotales - desde, td);
}

// Abono a capital = monto / número de cuotas (redondeado a pesos).
// La última cuota se lleva lo que quede para que cuadre exacto.
export function abonoCapital(monto, cuotas, capitalPendiente, esUltima) {
  if (esUltima) return capitalPendiente;
  return Math.min(capitalPendiente, Math.round(monto / cuotas));
}
