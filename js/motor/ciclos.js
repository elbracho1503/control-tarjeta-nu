// Fechas y ciclos de facturación. Fechas como texto 'AAAA-MM-DD', cálculo en UTC
// para que la zona horaria del celular no mueva los días.

export function aFecha(txt) {
  const [a, m, d] = txt.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}
export function aTexto(f) {
  return f.toISOString().slice(0, 10);
}
export function hoyTexto(ahora = new Date()) {
  const a = ahora.getFullYear(), m = ahora.getMonth() + 1, d = ahora.getDate();
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export function ultimoDiaMes(anio, mes0) {
  return new Date(Date.UTC(anio, mes0 + 1, 0)).getUTCDate();
}
// Día del mes con tope al último día (ej. día 31 en febrero → 28 o 29).
export function fechaConDia(anio, mes0, dia) {
  const a = anio + Math.floor(mes0 / 12);
  const m = ((mes0 % 12) + 12) % 12;
  return new Date(Date.UTC(a, m, Math.min(dia, ultimoDiaMes(a, m))));
}
export function diasEntre(desde, hasta) {
  return Math.round((aFecha(hasta) - aFecha(desde)) / 86400000);
}

// Fecha de corte del mes de `fechaTxt`, desplazada `salto` meses.
export function corteDelMes(fechaTxt, diaCorte, salto = 0) {
  const f = aFecha(fechaTxt);
  return aTexto(fechaConDia(f.getUTCFullYear(), f.getUTCMonth() + salto, diaCorte));
}

// ¿En qué corte se factura una compra hecha en `fechaTxt`?
export function corteDeCompra(fechaTxt, diaCorte, perfil) {
  const corteMes = corteDelMes(fechaTxt, diaCorte);
  if (fechaTxt < corteMes) return corteMes;
  if (fechaTxt === corteMes && !perfil.compraDiaCorteVaAlSiguiente) return corteMes;
  return corteDelMes(fechaTxt, diaCorte, 1);
}

// Corte número n (0 = el primero) contando desde `primerCorte`.
export function corteSiguiente(corteTxt, diaCorte, n = 1) {
  return corteDelMes(corteTxt, diaCorte, n);
}

// Fecha límite de pago de un corte: el primer `diaPago` después del corte.
export function fechaLimite(corteTxt, diaCorte, diaPago) {
  const f = aFecha(corteTxt);
  const salto = diaPago > diaCorte ? 0 : 1;
  return aTexto(fechaConDia(f.getUTCFullYear(), f.getUTCMonth() + salto, diaPago));
}

// Corte del ciclo que está abierto hoy (al que iría una compra de hoy)
// y el corte anterior (la factura cerrada).
export function ciclosDeHoy(hoyTxt, diaCorte, perfil) {
  const abierto = corteDeCompra(hoyTxt, diaCorte, perfil);
  const cerrado = corteSiguiente(abierto, diaCorte, -1);
  return { abierto, cerrado };
}
