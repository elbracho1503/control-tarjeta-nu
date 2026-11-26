// Formatos para mostrar: pesos colombianos, porcentajes y fechas.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// 15000 → "15.000"
export function miles(n) {
  const v = Math.round(Math.abs(Number(n) || 0)).toString();
  return v.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
// 15000 → "$ 15.000"
export function pesos(n) {
  return (n < 0 ? '- ' : '') + '$ ' + miles(n);
}
// "15.000" / "$15000" → 15000
export function leerPesos(txt) {
  const d = String(txt ?? '').replace(/\D/g, '');
  return d ? parseInt(d, 10) : 0;
}
// 0.2899 → "28,99"
export function numPct(dec) {
  const v = Math.round((Number(dec) || 0) * 10000) / 100;
  return v.toString().replace('.', ',');
}
export function porcentaje(dec) {
  return numPct(dec) + ' %';
}
// "28,99" → 0.2899 (null si no es número)
export function leerPorcentaje(txt) {
  const t = String(txt ?? '').trim().replace('%', '').replace(/\s/g, '').replace(',', '.');
  if (t === '' || isNaN(Number(t))) return null;
  return Number(t) / 100;
}
// "2026-03-25" → "25 de marzo"
export function fechaLarga(txt, conAnio = false) {
  if (!txt) return '';
  const [a, m, d] = txt.split('-').map(Number);
  return `${d} de ${MESES[m - 1]}${conAnio ? ' de ' + a : ''}`;
}
// "2026-03-25" → "25 mar"
export function fechaCorta(txt) {
  if (!txt) return '';
  const [, m, d] = txt.split('-').map(Number);
  return `${d} ${MESES_CORTOS[m - 1]}`;
}
// Texto seguro para insertar en HTML
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
