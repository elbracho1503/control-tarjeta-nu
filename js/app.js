// Interfaz: 3 pantallas (Inicio, Movimientos, Configuración) + asistente inicial.
// Los cálculos vienen del motor (js/motor) y del perfil Nu (js/perfiles/nu.js).

import { calcularEstado, simularPagoAnticipado } from './motor/factura.js';
import { hoyTexto, diasEntre, corteDeCompra, corteDelMes, aFecha, aTexto } from './motor/ciclos.js';
import { perfilDe, perfilNu } from './perfiles/nu.js';
import {
  cargarConEstado, guardar, nuevoId, armarRespaldo, leerRespaldo, protegerAlmacenamiento, CATEGORIAS,
  guardarCopiaAntesDeImportar, leerCopiaAntesDeImportar, borrarCopiaAntesDeImportar,
} from './store.js';
import { pesos, miles, numPct, porcentaje, leerPesos, leerPorcentaje, fechaLarga, fechaCorta, esc } from './formato.js';
import { icono } from './iconos.js';

// ---------------------------------------------------------------- estado
const carga = cargarConEstado();
let datos = carga.datos;
let datosDanados = carga.danado; // se muestra un aviso en vez de arrancar el asistente en silencio
let pantalla = 'inicio';
let asistente = { paso: 0, borrador: null };
let hoja = null;            // hoja abierta (gasto, pago, detalle)
let estadoAlmacen = 'revisando';
let versionApp = '';

const $ = sel => document.querySelector(sel);
const vista = $('#vista');

// Fecha de hoy. Para pruebas se puede forzar con ?hoy=AAAA-MM-DD
const forzada = new URLSearchParams(location.search).get('hoy');
const hoy = () => (/^\d{4}-\d{2}-\d{2}$/.test(forzada || '') ? forzada : hoyTexto());

const tarjeta = () => datos.tarjetas.find(t => t.id === datos.tarjetaActiva) || datos.tarjetas[0];
const nombreCat = id => (CATEGORIAS.find(c => c.id === id) || { nombre: 'Otros' }).nombre;
const ESTIMADO = '<span class="etq-estimado">Estimado</span>';

function guardarTodo() {
  if (!guardar(datos)) aviso('No se pudo guardar. Puede que el celular no tenga espacio.');
}

// ---------------------------------------------------------------- campos de configuración
const CAMPOS = [
  { clave: 'nombre', etiqueta: 'Nombre de la tarjeta', tipo: 'texto', paso: 0,
    ayuda: 'Un nombre para reconocerla. Por ejemplo: "Nu de Ana".' },
  { clave: 'cupo', etiqueta: 'Cupo total', tipo: 'pesos', paso: 0,
    ayuda: 'Lo máximo que te deja gastar la tarjeta. Lo ves en tu app de Nu.' },
  { clave: 'cajita', etiqueta: 'Dinero en la Cajita de Respaldo', tipo: 'pesos', paso: 1,
    ayuda: 'El dinero que guardaste en Nu para respaldar tu tarjeta. Si lo sacas, tu cupo baja.' },
  { clave: 'diaCorte', etiqueta: 'Día de corte', tipo: 'dia', paso: 2,
    ayuda: 'El día del mes en que Nu suma tus compras y arma la factura. Lo que compres desde ese día entra en la factura siguiente.' },
  { clave: 'diaPago', etiqueta: 'Día límite de pago', tipo: 'dia', paso: 2,
    ayuda: 'El último día para pagar la factura. Si pagas completo antes, las compras a 1 cuota no tienen intereses.' },
  { clave: 'tasaEA', etiqueta: 'Tasa E.A. vigente', tipo: 'pct', paso: 3,
    ayuda: 'Es el interés por año que cobra Nu cuando difieres a 2 o más cuotas o sacas un avance.',
    nota: 'Revísala cada mes en tu app de Nu. Las compras ya registradas conservan la tasa de su día.' },
  { clave: 'objetivoUso', etiqueta: 'Uso máximo del cupo al corte', tipo: 'pct', paso: 3,
    ayuda: 'Qué parte del cupo quieres tener usada el día del corte. Lo sugerido es 30 % o menos.' },
  { clave: 'tarifas.cuotaManejo', etiqueta: 'Cuota de manejo', tipo: 'pesos', paso: 4,
    ayuda: 'Lo que cobra la tarjeta cada mes por tenerla.' },
  { clave: 'tarifas.costoAvance', etiqueta: 'Costo por avance', tipo: 'pesos', paso: 4,
    ayuda: 'El primer avance de cada mes es gratis. Desde el segundo se cobra este valor.' },
  { clave: 'tarifas.comisionIntl', etiqueta: 'Comisión de compras internacionales', tipo: 'pct', paso: 4,
    ayuda: 'Porcentaje que se cobra en compras en otra moneda o en páginas del exterior.' },
];
const PASOS = [
  { titulo: 'Tu tarjeta', intro: 'Vamos a configurar tu tarjeta en 5 pasos. Tus datos quedan solo en este celular.' },
  { titulo: 'Cajita de Respaldo', intro: 'En el plan Abre Caminos, tu cupo está respaldado por el dinero que guardas en la Cajita.' },
  { titulo: 'Fechas de tu factura', intro: 'Las encuentras en tu app de Nu, en la sección de la tarjeta.' },
  { titulo: 'Intereses y meta', intro: 'Esto sirve para calcular cuánto pagarías por las compras a cuotas.' },
  { titulo: 'Tarifas', intro: 'Ya vienen los valores sugeridos. Cámbialos solo si tu app de Nu dice otra cosa.' },
];

const leer = (obj, clave) => clave.split('.').reduce((o, k) => (o ? o[k] : undefined), obj);
function escribir(obj, clave, valor) {
  const ks = clave.split('.');
  let o = obj;
  for (const k of ks.slice(0, -1)) o = o[k] = o[k] || {};
  o[ks[ks.length - 1]] = valor;
}

function campoHtml(c, valor) {
  let v = valor ?? '';
  if (c.tipo === 'pesos') v = valor || valor === 0 ? miles(valor) : '';
  if (c.tipo === 'pct') v = valor != null ? numPct(valor) : '';
  const modo = c.tipo === 'texto' ? 'text' : c.tipo === 'pct' ? 'decimal' : 'numeric';
  return `<label class="campo">
    <span class="campo-etq">${c.etiqueta}</span>
    <span class="campo-entrada">${c.tipo === 'pesos' ? '<span class="pre">$</span>' : ''}
      <input data-campo="${c.clave}" data-tipo="${c.tipo}" inputmode="${modo}" value="${esc(v)}" autocomplete="off"${c.tipo === 'dia' ? ' maxlength="2"' : ''}>
      ${c.tipo === 'pct' ? '<span class="suf">%</span>' : ''}</span>
    <span class="ayuda">${c.ayuda}</span>
    ${c.nota ? `<span class="nota">${c.nota}</span>` : ''}
  </label>`;
}

function leerCampos(contenedor, destino) {
  for (const inp of contenedor.querySelectorAll('[data-campo]')) {
    const t = inp.dataset.tipo;
    let v = inp.value;
    if (t === 'pesos') v = leerPesos(v);
    else if (t === 'dia') v = parseInt(v, 10) || 0;
    else if (t === 'pct') v = leerPorcentaje(v);
    else v = v.trim();
    escribir(destino, inp.dataset.campo, v);
  }
}

function validar(t, pasos) {
  const en = c => pasos.includes(c.paso);
  const err = [];
  if (en(CAMPOS[0]) && !t.nombre) err.push('Escribe un nombre para la tarjeta.');
  if (en(CAMPOS[1]) && !(t.cupo > 0)) err.push('Escribe el cupo total.');
  if (pasos.includes(2)) {
    if (!(t.diaCorte >= 1 && t.diaCorte <= 31)) err.push('El día de corte debe ser un número del 1 al 31.');
    if (!(t.diaPago >= 1 && t.diaPago <= 31)) err.push('El día límite de pago debe ser un número del 1 al 31.');
    if (t.diaCorte && t.diaCorte === t.diaPago) err.push('El día de corte y el día de pago no pueden ser iguales.');
  }
  if (pasos.includes(3)) {
    if (t.tasaEA == null || t.tasaEA <= 0 || t.tasaEA > 2) err.push('Escribe la tasa E.A. (por ejemplo 28,99).');
    if (t.objetivoUso == null || t.objetivoUso <= 0 || t.objetivoUso > 1) err.push('El uso máximo debe estar entre 1 y 100 %.');
  }
  if (pasos.includes(4) && (t.tarifas.comisionIntl == null || t.tarifas.comisionIntl < 0))
    err.push('Revisa la comisión internacional.');
  return err;
}

function tarjetaVacia() {
  return {
    id: nuevoId('t'), perfil: perfilNu.id, nombre: 'Mi tarjeta Nu',
    cupo: null, cajita: null, diaCorte: null, diaPago: null,
    objetivoUso: perfilNu.usoObjetivoSugerido, tasaEA: null,
    tarifas: { ...perfilNu.tarifasSugeridas },
  };
}

// ---------------------------------------------------------------- render principal
function render() {
  const nav = $('#nav');
  const t = tarjeta();
  // Solo para el diseño: permite estilos propios por pantalla (franja azul en Inicio)
  document.body.dataset.pantalla = (!datos.ui.asistenteCompleto || !t) ? 'asistente' : pantalla;
  if (!datos.ui.asistenteCompleto || !t) {
    nav.hidden = true;
    $('#titulo').textContent = 'Configuración inicial';
    vista.innerHTML = vistaAsistente();
    return;
  }
  nav.hidden = false;
  $('#titulo').textContent = t.nombre;
  for (const b of nav.querySelectorAll('[data-ir]'))
    b.setAttribute('aria-current', b.dataset.ir === pantalla ? 'page' : 'false');
  vista.innerHTML = pantalla === 'movimientos' ? vistaMovimientos()
    : pantalla === 'config' ? vistaConfig() : vistaInicio();
}

// ---------------------------------------------------------------- asistente
function vistaAsistente() {
  if (!asistente.borrador) asistente.borrador = tarjetaVacia();
  const p = asistente.paso;
  const campos = CAMPOS.filter(c => c.paso === p).map(c => campoHtml(c, leer(asistente.borrador, c.clave))).join('');
  const avisoDanado = datosDanados ? `<div class="alerta-abono" role="alert">
      <p><strong>Hubo un problema con tus datos. Se guardó una copia. Importa tu último respaldo.</strong></p>
      <button class="btn pri" data-accion="importar">Importar respaldo</button>
      <p class="sub">Si no tienes respaldo, puedes configurar la tarjeta de nuevo aquí abajo.</p>
    </div>` : '';
  return `${avisoDanado}<div class="asistente" id="form-asistente">
    <p class="paso-n">Paso ${p + 1} de ${PASOS.length}</p>
    <div class="barra-pasos"><span style="width:${((p + 1) / PASOS.length) * 100}%"></span></div>
    <h1>${PASOS[p].titulo}</h1>
    <p class="intro">${PASOS[p].intro}</p>
    ${campos}
    <div class="error" id="error-form" role="alert"></div>
    <div class="botones">
      ${p > 0 ? '<button class="btn sec" data-accion="asis-atras">Atrás</button>' : ''}
      <button class="btn pri" data-accion="asis-siguiente">${p === PASOS.length - 1 ? 'Terminar' : 'Siguiente'}</button>
    </div>
    ${p === 0 ? `<div class="aparte">
      <p>¿Cambiaste de celular y tienes un respaldo?</p>
      <button class="btn sec" data-accion="importar">Importar respaldo</button></div>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- inicio
function textoDias(n, cosa) {
  if (n > 1) return `faltan ${n} días`;
  if (n === 1) return 'falta 1 día';
  if (n === 0) return `${cosa} hoy`;
  return `venció hace ${-n} ${-n === 1 ? 'día' : 'días'}`;
}

function diasSinRespaldo() {
  if (!datos.movimientos.length) return 0;
  // Si nunca se ha exportado, se cuenta desde el primer movimiento registrado
  const desde = datos.ui.ultimoRespaldo
    || datos.movimientos.map(m => m.creado || m.fecha).sort()[0];
  return diasEntre(desde.slice(0, 10), hoy());
}

function vistaInicio() {
  const t = tarjeta();
  const e = calcularEstado(t, datos.movimientos, hoy());
  const c = e.cerrada;
  const faltan = c.pendiente + c.pendientesAnteriores;
  const urgente = !c.pagada && c.diasParaLimite <= 3;

  let estadoCerrada;
  if (c.total === 0 && c.pendientesAnteriores === 0) estadoCerrada = '<p class="sub">No hay nada por pagar de este corte.</p>';
  else if (c.pagada) estadoCerrada = '<p class="estado ok">Pagada</p>';
  else estadoCerrada = `<p class="estado alerta">Faltan ${pesos(faltan)}</p>
      <p class="sub ${urgente ? 'txt-alerta' : ''}">Paga antes del ${fechaLarga(c.limite)} · ${textoDias(c.diasParaLimite, 'vence')}</p>`;

  const sinResp = diasSinRespaldo();
  const avisoRespaldo = sinResp > 15 ? `<div class="aviso">
      <p>${datos.ui.ultimoRespaldo ? `Han pasado ${sinResp} días sin guardar un respaldo.` : `Llevas ${sinResp} días sin guardar un respaldo.`}
      Si borras los datos del navegador o cambias de celular sin respaldo, pierdes la información.</p>
      <button class="btn sec chico" data-accion="exportar">Exportar respaldo</button></div>` : '';

  const al = e.alerta;
  const alerta = al.supera ? `<div class="alerta-abono" role="alert">
      <p><strong>Abona <span class="monto-alerta">${pesos(al.abonar)}</span> antes del ${fechaLarga(e.abierto.corte)}</strong>
      para cerrar el corte en ${porcentaje(t.objetivoUso)} de tu cupo.</p>
      ${faltan > 0 ? `<p class="sub">Incluye los ${pesos(faltan)} que faltan de la factura del ${fechaLarga(c.corte)}.</p>` : ''}
      <p class="sub">Hoy tu deuda al corte sería ${pesos(e.deudaAlCorte)} (${Math.round(al.usoAlCorte * 100)} % del cupo). ${ESTIMADO}</p>
    </div>` : '';

  const usado = Math.min(1, t.cupo ? e.cupoUsado / t.cupo : 0);
  const atajos = datos.atajos.map(a => `<button class="atajo" data-accion="atajo" data-id="${esc(a.id)}">
      <span>${esc(a.nombre)}</span><strong>${pesos(a.monto)}</strong></button>`).join('');

  const recs = datos.recordatorios.filter(r => r.activo && r.texto.trim());
  const recordatorios = recs.length ? `<details class="recordatorios">
      <summary>Recordatorios (${recs.length})</summary>
      <ul>${recs.map(r => `<li>${esc(r.texto)}</li>`).join('')}</ul>
    </details>` : '';

  return `<section class="tarjeta factura">
    <div class="cab"><h2>Factura del ${fechaLarga(c.corte)}</h2>${ESTIMADO}</div>
    <p class="cifra">${pesos(c.total + c.pendientesAnteriores)}</p>
    ${estadoCerrada}
    ${c.total || c.pendientesAnteriores ? `<button class="btn ${c.pagada ? 'borde' : 'acento'}" data-accion="nuevo-pago">Registrar pago</button>` : ''}
  </section>

  ${alerta}
  ${avisoRespaldo}

  <section class="tarjeta">
    <div class="cab"><h2>Próximo corte: ${fechaLarga(e.abierto.corte)}</h2>${ESTIMADO}</div>
    <p class="cifra">${pesos(e.abierto.total)}</p>
    <p class="sub">Acumulado para la próxima factura · ${e.abierto.diasParaCorte === 1 ? 'falta 1 día' : `faltan ${e.abierto.diasParaCorte} días`}</p>
    ${e.abierto.abonado ? `<p class="sub">Ya abonaste ${pesos(e.abierto.abonado)}</p>` : ''}
    ${e.saldoAFavor ? `<p class="estado ok">Saldo a favor: ${pesos(e.saldoAFavor)}</p>` : ''}
  </section>

  <section class="tarjeta">
    <div class="cab"><h2>Cupo disponible</h2>${ESTIMADO}</div>
    <p class="cifra">${pesos(e.cupoDisponible)}</p>
    <div class="barra" role="img" aria-label="Usado ${Math.round(usado * 100)} % del cupo"><span style="width:${usado * 100}%"></span></div>
    <p class="sub">de ${pesos(t.cupo)} · usado ${pesos(e.cupoUsado)}</p>
    <p class="sub">Cajita de Respaldo: <strong>${pesos(t.cajita || 0)}</strong></p>
  </section>

  <section class="registrar">
    <button class="btn pri grande" data-accion="nuevo-gasto">${icono('mas')} Nuevo gasto</button>
    ${atajos ? `<p class="titulo-seccion">Gastos rápidos · 1 toque</p><div class="atajos">${atajos}</div>` : ''}
  </section>

  ${recordatorios}`;
}

// ---------------------------------------------------------------- movimientos
function vistaMovimientos() {
  const t = tarjeta();
  const perfil = perfilDe(t);
  const e = calcularEstado(t, datos.movimientos, hoy());
  const movs = datos.movimientos.filter(m => m.tarjetaId === t.id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.creado).localeCompare(String(a.creado)));

  const grupos = new Map();
  for (const m of movs) {
    const corte = corteDeCompra(m.fecha, t.diaCorte, perfil);
    if (!grupos.has(corte)) grupos.set(corte, []);
    grupos.get(corte).push(m);
  }

  const etiquetaCorte = corte => corte === e.abierto.corte ? 'abierto'
    : corte > e.abierto.corte ? 'futuro' : 'cerrado';

  const lista = [...grupos.entries()].map(([corte, ms]) => `
    <h3 class="grupo">Corte del ${fechaLarga(corte, true)} <span class="sub">· ${etiquetaCorte(corte)}</span></h3>
    <ul class="lista">${ms.map(m => itemMovimiento(m)).join('')}</ul>`).join('');

  return `<div class="acciones-fila">
      <button class="btn pri" data-accion="nuevo-gasto">${icono('mas')} Nuevo gasto</button>
      <button class="btn sec" data-accion="nuevo-pago">Registrar pago</button>
    </div>
    ${lista || '<p class="vacio">Todavía no hay movimientos. Toca "Nuevo gasto" para registrar el primero.</p>'}`;
}

function itemMovimiento(m) {
  const esPago = m.tipo === 'pago';
  const titulo = esPago ? 'Pago a la tarjeta' : (m.descripcion || nombreCat(m.categoria));
  const detalles = [fechaCorta(m.fecha)];
  if (!esPago) {
    if ((m.cuotas || 1) > 1) detalles.push(`${Number(m.cuotas) || 1} cuotas`);
    if (m.tipo === 'internacional') detalles.push('Internacional');
    if (m.tipo === 'avance') detalles.push('Avance');
  }
  return `<li><button class="mov" data-accion="detalle" data-id="${esc(m.id)}">
    <span class="mov-ico ${esPago ? 'es-pago' : ''}">${icono(esPago ? 'pago' : m.categoria)}</span>
    <span class="mov-txt"><span class="mov-tit">${esc(titulo)}</span><span class="sub">${detalles.join(' · ')}</span></span>
    <span class="mov-monto ${esPago ? 'txt-ok' : ''}">${esPago ? '- ' : ''}${pesos(m.monto)}</span>
  </button></li>`;
}

// ---------------------------------------------------------------- configuración
function vistaConfig() {
  const t = tarjeta();
  const ult = datos.ui.ultimoRespaldo;
  const copiaImport = leerCopiaAntesDeImportar();
  const almacen = {
    'protegido': '<span class="estado ok">Protegido</span> El navegador no borrará estos datos para liberar espacio.',
    'no-protegido': '<span class="estado alerta">No protegido</span> El navegador podría borrar los datos si el celular se queda sin espacio. Instalar la app en la pantalla de inicio ayuda. Guarda respaldos seguido.',
    'no-disponible': '<span class="estado alerta">No disponible</span> Este navegador no permite proteger los datos. Guarda respaldos seguido.',
    'revisando': 'Revisando…',
  }[estadoAlmacen];

  return `<section class="tarjeta" id="form-tarjeta">
    <h2>Tu tarjeta</h2>
    ${CAMPOS.map(c => campoHtml(c, leer(t, c.clave))).join('')}
    <div class="error" id="error-form" role="alert"></div>
    <button class="btn pri" data-accion="guardar-tarjeta">Guardar cambios</button>
  </section>

  <section class="tarjeta">
    <h2>Gastos rápidos</h2>
    <p class="sub">Botones de 1 toque en Inicio. Se guardan con la fecha de hoy y a 1 cuota.</p>
    ${datos.atajos.map(a => `<div class="fila-edit" data-atajo="${esc(a.id)}">
      <input data-atajo-campo="nombre" value="${esc(a.nombre)}" aria-label="Nombre" placeholder="Nombre">
      <span class="campo-entrada mini"><span class="pre">$</span><input data-atajo-campo="monto" inputmode="numeric" value="${miles(a.monto)}" aria-label="Valor"></span>
      <select data-atajo-campo="categoria" aria-label="Categoría">${CATEGORIAS.map(c => `<option value="${c.id}"${c.id === a.categoria ? ' selected' : ''}>${c.nombre}</option>`).join('')}</select>
      <button class="btn-txt peligro" data-accion="borrar-atajo" data-id="${esc(a.id)}">Quitar</button>
    </div>`).join('')}
    <button class="btn sec" data-accion="agregar-atajo">Agregar botón</button>
  </section>

  <section class="tarjeta">
    <h2>Recordatorios</h2>
    <p class="sub">Aparecen plegados al final de Inicio. Puedes cambiarlos o apagarlos.</p>
    ${datos.recordatorios.map(r => `<div class="fila-rec" data-rec="${esc(r.id)}">
      <textarea data-rec-campo="texto" rows="2" aria-label="Texto del recordatorio">${esc(r.texto)}</textarea>
      <div class="fila-rec-pie">
        <label class="interruptor"><input type="checkbox" data-rec-campo="activo"${r.activo ? ' checked' : ''}> Mostrar</label>
        <button class="btn-txt peligro" data-accion="borrar-rec" data-id="${esc(r.id)}">Quitar</button>
      </div>
    </div>`).join('')}
    <button class="btn sec" data-accion="agregar-rec">Agregar recordatorio</button>
  </section>

  <section class="tarjeta">
    <h2>Respaldo</h2>
    <p class="importante">Si borras los datos del navegador o cambias de celular sin respaldo, pierdes la información.</p>
    <p class="sub">Último respaldo: ${ult ? fechaLarga(ult.slice(0, 10), true) : 'nunca'}</p>
    <div class="acciones-fila">
      <button class="btn pri" data-accion="exportar">Exportar respaldo</button>
      <button class="btn sec" data-accion="importar">Importar respaldo</button>
    </div>
    <p class="sub">El archivo queda en tus descargas. Guárdalo en un lugar seguro: tiene tus datos de la tarjeta.</p>
    ${copiaImport ? `<div class="aparte-chico">
      <p class="sub">Antes de la última importación (${fechaLarga(copiaImport.guardado.slice(0, 10), true)}) se guardó una copia de tus datos.</p>
      <button class="btn sec" data-accion="deshacer-importacion">Deshacer última importación</button>
    </div>` : ''}
  </section>

  <section class="tarjeta">
    <h2>Almacenamiento</h2>
    <p class="sub">${almacen}</p>
  </section>

  <p class="pie">Los valores son estimados. Compáralos con tu factura de Nu.${versionApp ? ` · Versión ${esc(versionApp)}` : ''}</p>`;
}

// ---------------------------------------------------------------- hojas (pantallas encima)
function abrirHoja(h) {
  hoja = h;
  renderHoja();
  $('#hoja').hidden = false;
  document.body.classList.add('con-hoja');
}
function cerrarHoja() {
  hoja = null;
  $('#hoja').hidden = true;
  $('#hoja').innerHTML = '';
  document.body.classList.remove('con-hoja');
}
function renderHoja() {
  if (!hoja) return;
  const cont = $('#hoja');
  const scroll = cont.querySelector('.hoja-cuerpo')?.scrollTop || 0;
  cont.innerHTML = `<div class="hoja-caja" role="dialog" aria-modal="true">${
    hoja.tipo === 'detalle' ? hojaDetalle() : hojaRegistro()}</div>`;
  const cuerpo = cont.querySelector('.hoja-cuerpo');
  if (cuerpo) cuerpo.scrollTop = scroll;
}

function ayer() {
  const f = aFecha(hoy()); f.setUTCDate(f.getUTCDate() - 1); return aTexto(f);
}

// Hoja de nuevo gasto / pago (también para editar)
function hojaRegistro() {
  const h = hoja;
  const esPago = h.tipo === 'pago';
  const monto = leerPesos(h.montoTxt);
  const listo = monto > 0 && (esPago || h.categoria);
  const fechaSel = h.fecha === hoy() ? 'hoy' : h.fecha === ayer() ? 'ayer' : 'otra';
  const t = tarjeta();

  let sugerencias = '';
  if (esPago && !h.id) {
    const e = calcularEstado(t, datos.movimientos, hoy());
    const falta = e.cerrada.pendiente + e.cerrada.pendientesAnteriores;
    const opciones = [];
    if (falta > 0) opciones.push(['Factura', falta]);
    if (e.alerta.supera) opciones.push([`Cerrar en ${porcentaje(t.objetivoUso)}`, e.alerta.abonar]);
    if (opciones.length) sugerencias = `<div class="sugerencias">${opciones.map(([n, v]) =>
      `<button class="chip" data-accion="poner-monto" data-monto="${v}">${n}: ${pesos(v)}</button>`).join('')}</div>`;
  }

  const tipos = [['nacional', 'Nacional'], ['internacional', 'Internacional'], ['avance', 'Avance']];
  const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'borrar'];

  return `<div class="hoja-cab">
      <button class="btn-txt" data-accion="cerrar-hoja">Cancelar</button>
      <h2>${h.id ? (esPago ? 'Editar pago' : 'Editar gasto') : (esPago ? 'Registrar pago' : 'Nuevo gasto')}</h2>
      <span class="hueco"></span>
    </div>
    <div class="hoja-cuerpo">
      <p class="monto-grande ${monto ? '' : 'sin-valor'}" aria-live="polite">${pesos(monto)}</p>
      ${sugerencias}
      ${esPago ? '' : `<div class="cats" role="group" aria-label="Categoría">${CATEGORIAS.map(c => `
        <button class="cat" data-accion="cat" data-id="${c.id}" aria-pressed="${h.categoria === c.id}">
          ${icono(c.id)}<span>${c.nombre}</span></button>`).join('')}</div>`}
      <div class="opciones">
        <div class="selectores ${esPago ? 'uno' : ''}">
          <label><span class="op-etq">Fecha</span>
            <select data-hoja="selFecha">
              <option value="hoy"${fechaSel === 'hoy' && !h.verFecha ? ' selected' : ''}>Hoy</option>
              <option value="ayer"${fechaSel === 'ayer' && !h.verFecha ? ' selected' : ''}>Ayer</option>
              <option value="otra"${fechaSel === 'otra' || h.verFecha ? ' selected' : ''}>${fechaSel === 'otra' ? fechaCorta(h.fecha) : 'Otra fecha'}</option>
            </select></label>
          ${esPago ? '' : `
          <label><span class="op-etq">Cuotas</span>
            <select data-hoja="cuotas">${Array.from({ length: 36 }, (_, i) => i + 1).map(n =>
              `<option value="${n}"${n === h.cuotas ? ' selected' : ''}>${n === 1 ? '1 cuota' : n + ' cuotas'}</option>`).join('')}</select></label>
          <label><span class="op-etq">Tipo</span>
            <select data-hoja="tipoMov">${tipos.map(([v, n]) =>
              `<option value="${v}"${h.tipoMov === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`}
        </div>
        ${fechaSel === 'otra' || h.verFecha ? `<input type="date" class="fecha-input" data-hoja="fecha" value="${esc(h.fecha)}" max="2100-12-31" aria-label="Fecha">` : ''}
        ${esPago ? '' : `<input class="desc" data-hoja="descripcion" placeholder="Descripción (opcional)" value="${esc(h.descripcion)}" maxlength="60">`}
      </div>
      <div class="teclado">${teclas.map(k => `<button data-accion="tecla" data-k="${k}" aria-label="${k === 'borrar' ? 'Borrar un número' : k}">${k === 'borrar' ? '←' : k}</button>`).join('')}</div>
      ${h.id ? `<button class="btn-txt peligro centro" data-accion="borrar-mov" data-id="${esc(h.id)}">${esPago ? 'Borrar este pago' : 'Borrar este gasto'}</button>` : ''}
    </div>
    <div class="hoja-pie">
      <button class="btn pri grande" data-accion="${esPago ? 'guardar-pago' : 'guardar-gasto'}" ${listo ? '' : 'disabled'}>
        ${listo ? 'Guardar' : (monto ? 'Elige una categoría' : 'Escribe el valor')}</button>
    </div>`;
}

function hojaDetalle() {
  const t = tarjeta();
  const perfil = perfilDe(t);
  const m = datos.movimientos.find(x => x.id === hoja.id);
  if (!m) return '';
  const cab = `<div class="hoja-cab">
      <button class="btn-txt" data-accion="cerrar-hoja">Cerrar</button>
      <h2>${m.tipo === 'pago' ? 'Pago' : 'Gasto'}</h2>
      <button class="btn-txt" data-accion="editar" data-id="${esc(m.id)}">Editar</button>
    </div>`;

  if (m.tipo === 'pago') {
    const e = calcularEstado(t, datos.movimientos, m.fecha > hoy() ? m.fecha : hoy());
    const ap = e.pagos.find(p => p.id === m.id);
    const reparto = ap ? `<ul class="reparto">
        ${ap.aCerrada ? `<li><span>A la factura cerrada</span><strong>${pesos(ap.aCerrada)}</strong></li>` : ''}
        ${ap.aAbierto ? `<li><span>A la próxima factura</span><strong>${pesos(ap.aAbierto)}</strong></li>` : ''}
        ${ap.aCapital.map(a => {
          const c = datos.movimientos.find(x => x.id === a.id);
          return `<li><span>A capital: ${esc(c?.descripcion || nombreCat(c?.categoria))} (${fechaCorta(c?.fecha)})</span><strong>${pesos(a.monto)}</strong></li>`;
        }).join('')}
        ${ap.sobrante ? `<li><span>Saldo a favor</span><strong>${pesos(ap.sobrante)}</strong></li>` : ''}
      </ul>` : '<p class="sub">Este pago tiene fecha futura.</p>';
    return `${cab}<div class="hoja-cuerpo">
      <p class="monto-grande txt-ok">${pesos(m.monto)}</p>
      <p class="centro sub">${fechaLarga(m.fecha, true)}</p>
      <h3 class="titulo-seccion">Cómo se aplicó ${ESTIMADO}</h3>
      ${reparto}
    </div>`;
  }

  const fin = corteDelMes(m.fecha, t.diaCorte, (m.cuotas || 1) + 2);
  const plan = calcularEstado(t, datos.movimientos, fin).compras.find(c => c.id === m.id);
  const actual = calcularEstado(t, datos.movimientos, hoy());
  const cerrado = actual.cerrada.corte;
  const conInteres = perfil.cobraInteres(m);
  const pendienteHoy = actual.compras.find(c => c.id === m.id)?.capitalPendiente || 0;

  const filas = plan.cuotas.map(q => `<tr class="${q.corte <= cerrado ? 'cobrada' : ''}">
      <td>${q.cuota}/${q.de}</td><td>${fechaCorta(q.limite)}</td>
      <td>${pesos(q.capital)}</td><td>${pesos(q.interes + q.cargos)}</td><td><strong>${pesos(q.total)}</strong></td></tr>`).join('');

  const sim = hoja.sim;
  const simulador = conInteres && pendienteHoy > 0 ? `<section class="simulador">
      <h3 class="titulo-seccion">¿Cuánto para pagarla toda?</h3>
      <p class="sub">Elige el día en que pagarías.</p>
      <div class="sim-fila">
        <input type="date" data-hoja="simFecha" value="${hoja.simFecha || hoy()}" class="fecha-input">
        <button class="btn sec" data-accion="simular">Calcular</button>
      </div>
      ${sim ? `<ul class="reparto">
        <li><span>Capital pendiente</span><strong>${pesos(sim.capitalPendiente)}</strong></li>
        <li><span>Intereses hasta el ${fechaLarga(sim.fechaPago)} (${sim.dias} días)</span><strong>${pesos(sim.intereses)}</strong></li>
        <li class="total"><span>Total para saldarla ${ESTIMADO}</span><strong>${pesos(sim.total)}</strong></li>
      </ul>
      <p class="aviso-chico">${esc(sim.aviso)}</p>` : ''}
    </section>` : '';

  return `${cab}<div class="hoja-cuerpo">
    <p class="monto-grande">${pesos(m.monto)}</p>
    <p class="centro sub">${esc(m.descripcion || nombreCat(m.categoria))} · ${fechaLarga(m.fecha, true)}</p>
    <ul class="reparto">
      <li><span>Tipo</span><strong>${{ nacional: 'Compra nacional', internacional: 'Compra internacional', avance: 'Avance' }[m.tipo]}</strong></li>
      <li><span>Cuotas</span><strong>${Number(m.cuotas) || 1}</strong></li>
      <li><span>Se cobra en el corte del</span><strong>${fechaLarga(plan.primerCorte)}</strong></li>
      <li><span>Paga antes del</span><strong>${fechaLarga(plan.limitePrimerPago)}</strong></li>
      <li><span>Días de plazo</span><strong>${plan.diasPlazo}</strong></li>
      ${conInteres ? `<li><span>Tasa E.A. de ese día</span><strong>${porcentaje(m.tasaEA ?? t.tasaEA)}</strong></li>` : ''}
    </ul>
    <h3 class="titulo-seccion">Cuotas ${ESTIMADO}</h3>
    <div class="tabla-envoltura"><table class="tabla">
      <thead><tr><th>Cuota</th><th>Pagar antes</th><th>Capital</th><th>Interés y cargos</th><th>Total</th></tr></thead>
      <tbody>${filas}</tbody></table></div>
    ${!conInteres ? '<p class="sub">Sin intereses si pagas la factura completa antes de la fecha límite.</p>' : ''}
    ${simulador}
  </div>`;
}

// ---------------------------------------------------------------- avisos
let temporizador = null;
function aviso(texto, deshacer) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(texto)}</span>${deshacer ? '<button class="btn-txt claro" data-accion="deshacer">Deshacer</button>' : ''}`;
  el.hidden = false;
  avisoDeshacer = deshacer || null;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { el.hidden = true; avisoDeshacer = null; }, deshacer ? 6000 : 3500);
}
let avisoDeshacer = null;

function confirmar(titulo, texto, boton, peligro = false) {
  return new Promise(resolver => {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-caja" role="alertdialog" aria-modal="true" aria-labelledby="modal-tit">
      <h2 id="modal-tit">${esc(titulo)}</h2><p>${esc(texto)}</p>
      <div class="botones"><button class="btn sec" data-r="no">Cancelar</button>
      <button class="btn ${peligro ? 'peligro' : 'pri'}" data-r="si">${esc(boton)}</button></div></div>`;
    m.hidden = false;
    m.onclick = ev => {
      const b = ev.target.closest('[data-r]');
      if (!b && ev.target !== m) return;
      m.hidden = true; m.onclick = null;
      resolver(b?.dataset.r === 'si');
    };
  });
}

// ---------------------------------------------------------------- respaldo
function exportar() {
  const texto = armarRespaldo(datos);
  const blob = new Blob([texto], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `respaldo-tarjeta-${hoyTexto()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  datos.ui.ultimoRespaldo = new Date().toISOString();
  guardarTodo();
  render();
  aviso('Respaldo exportado. Revisa tus descargas.');
}

function importar() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    const r = leerRespaldo(await f.text());
    if (!r.ok) { aviso(r.error); return; }
    const n = r.datos.movimientos.length;
    const ok = await confirmar('¿Reemplazar los datos?',
      `El respaldo tiene ${n} movimiento${n === 1 ? '' : 's'}${r.exportado ? ' y es del ' + fechaLarga(r.exportado.slice(0, 10), true) : ''}. Los datos que hay ahora en este celular se reemplazan. Antes se guarda una copia, por si necesitas deshacerlo desde Configuración.`,
      'Reemplazar', true);
    if (!ok) return;
    // Copia automática de lo que hay ahora, para poder deshacer
    if (!guardarCopiaAntesDeImportar(datos)) {
      aviso('No se pudo guardar una copia de tus datos actuales. No se importó nada.');
      return;
    }
    datos = r.datos;
    datosDanados = false;
    datos.ui.asistenteCompleto = datos.tarjetas.length > 0;
    datos.ui.ultimoRespaldo = r.exportado || datos.ui.ultimoRespaldo;
    guardarTodo();
    pantalla = 'inicio';
    render();
    aviso('Respaldo importado. Si te equivocaste, en Configuración puedes deshacerlo.');
  };
  inp.click();
}

async function deshacerImportacion() {
  const copia = leerCopiaAntesDeImportar();
  if (!copia) { aviso('No hay ninguna importación para deshacer.'); render(); return; }
  const n = copia.datos.movimientos.length;
  const ok = await confirmar('¿Deshacer la última importación?',
    `Vuelven los datos que tenías antes de importar (${n} movimiento${n === 1 ? '' : 's'}). Los datos importados se reemplazan.`,
    'Deshacer importación', true);
  if (!ok) return;
  datos = copia.datos;
  guardarTodo();
  borrarCopiaAntesDeImportar();
  pantalla = 'config';
  render();
  aviso('Se recuperaron los datos de antes de importar.');
}

// ---------------------------------------------------------------- acciones
function guardarMovimiento(mov) {
  const i = datos.movimientos.findIndex(m => m.id === mov.id);
  if (i >= 0) datos.movimientos[i] = mov; else datos.movimientos.push(mov);
  guardarTodo();
}

const acciones = {
  ir: el => { pantalla = el.dataset.ir; render(); window.scrollTo(0, 0); },

  'asis-siguiente': () => {
    const b = asistente.borrador;
    leerCampos($('#form-asistente'), b);
    const err = validar(b, [asistente.paso]);
    if (err.length) { $('#error-form').textContent = err.join(' '); return; }
    if (asistente.paso < PASOS.length - 1) { asistente.paso++; render(); window.scrollTo(0, 0); return; }
    datos.tarjetas = [b];
    datos.tarjetaActiva = b.id;
    datos.ui.asistenteCompleto = true;
    datosDanados = false;
    guardarTodo();
    asistente = { paso: 0, borrador: null };
    pantalla = 'inicio';
    render();
    aviso('Listo. Ya puedes registrar tus gastos.');
  },
  'asis-atras': () => {
    leerCampos($('#form-asistente'), asistente.borrador);
    asistente.paso = Math.max(0, asistente.paso - 1);
    render();
  },

  'guardar-tarjeta': () => {
    const t = tarjeta();
    const copia = JSON.parse(JSON.stringify(t));
    leerCampos($('#form-tarjeta'), copia);
    const err = validar(copia, [0, 1, 2, 3, 4]);
    if (err.length) { $('#error-form').textContent = err.join(' '); return; }
    const cambioTasa = copia.tasaEA !== t.tasaEA;
    Object.assign(t, copia);
    guardarTodo();
    render();
    aviso(cambioTasa ? 'Guardado. Las compras anteriores conservan su tasa.' : 'Cambios guardados.');
  },

  'nuevo-gasto': () => abrirHoja({ tipo: 'gasto', montoTxt: '', categoria: null, fecha: hoy(), cuotas: 1, tipoMov: 'nacional', descripcion: '' }),
  'nuevo-pago': () => abrirHoja({ tipo: 'pago', montoTxt: '', fecha: hoy() }),
  'cerrar-hoja': cerrarHoja,

  tecla: el => {
    const k = el.dataset.k;
    if (k === 'borrar') hoja.montoTxt = hoja.montoTxt.slice(0, -1);
    else if ((hoja.montoTxt + k).replace(/^0+/, '').length <= 10) hoja.montoTxt = (hoja.montoTxt + k).replace(/^0+/, '');
    renderHoja();
  },
  'poner-monto': el => { hoja.montoTxt = el.dataset.monto; renderHoja(); },
  cat: el => { hoja.categoria = el.dataset.id; renderHoja(); },

  'guardar-gasto': () => {
    const t = tarjeta();
    const previo = hoja.id ? datos.movimientos.find(m => m.id === hoja.id) : null;
    const mov = {
      id: hoja.id || nuevoId('m'),
      tarjetaId: t.id,
      tipo: hoja.tipoMov,
      fecha: hoja.fecha || hoy(),
      monto: leerPesos(hoja.montoTxt),
      cuotas: hoja.cuotas || 1,
      categoria: hoja.categoria,
      descripcion: (hoja.descripcion || '').trim(),
      tasaEA: previo ? previo.tasaEA : t.tasaEA, // la tasa del día en que se registró
      creado: previo ? previo.creado : new Date().toISOString(),
    };
    guardarMovimiento(mov);
    cerrarHoja();
    render();
    aviso(previo ? 'Gasto actualizado.' : `Guardado: ${pesos(mov.monto)}`);
  },
  'guardar-pago': () => {
    const t = tarjeta();
    const previo = hoja.id ? datos.movimientos.find(m => m.id === hoja.id) : null;
    const mov = {
      id: hoja.id || nuevoId('p'), tarjetaId: t.id, tipo: 'pago',
      fecha: hoja.fecha || hoy(), monto: leerPesos(hoja.montoTxt),
      creado: previo ? previo.creado : new Date().toISOString(),
    };
    guardarMovimiento(mov);
    cerrarHoja();
    render();
    aviso(previo ? 'Pago actualizado.' : `Pago registrado: ${pesos(mov.monto)}`);
  },

  atajo: el => {
    const t = tarjeta();
    const a = datos.atajos.find(x => x.id === el.dataset.id);
    if (!a) return;
    const mov = {
      id: nuevoId('m'), tarjetaId: t.id, tipo: 'nacional', fecha: hoy(), monto: a.monto, cuotas: 1,
      categoria: a.categoria, descripcion: a.nombre, tasaEA: t.tasaEA, creado: new Date().toISOString(),
    };
    guardarMovimiento(mov);
    render();
    aviso(`Guardado: ${a.nombre} ${pesos(a.monto)}`, () => {
      datos.movimientos = datos.movimientos.filter(m => m.id !== mov.id);
      guardarTodo(); render(); aviso('Se deshizo.');
    });
  },
  deshacer: () => { const f = avisoDeshacer; $('#toast').hidden = true; avisoDeshacer = null; f && f(); },

  detalle: el => abrirHoja({ tipo: 'detalle', id: el.dataset.id }),
  editar: el => {
    const m = datos.movimientos.find(x => x.id === el.dataset.id);
    if (!m) return;
    if (m.tipo === 'pago') abrirHoja({ tipo: 'pago', id: m.id, montoTxt: String(m.monto), fecha: m.fecha });
    else abrirHoja({
      tipo: 'gasto', id: m.id, montoTxt: String(m.monto), categoria: m.categoria, fecha: m.fecha,
      cuotas: m.cuotas || 1, tipoMov: m.tipo, descripcion: m.descripcion || '',
    });
  },
  'borrar-mov': async el => {
    const m = datos.movimientos.find(x => x.id === el.dataset.id);
    if (!m) return;
    const ok = await confirmar(m.tipo === 'pago' ? '¿Borrar este pago?' : '¿Borrar este gasto?',
      `${pesos(m.monto)} del ${fechaLarga(m.fecha, true)}. No se puede recuperar.`, 'Borrar', true);
    if (!ok) return;
    datos.movimientos = datos.movimientos.filter(x => x.id !== m.id);
    guardarTodo();
    cerrarHoja();
    render();
    aviso('Movimiento borrado.');
  },
  simular: () => {
    const f = hoja.simFecha || hoy();
    hoja.sim = simularPagoAnticipado(tarjeta(), datos.movimientos, hoja.id, f);
    renderHoja();
  },

  'agregar-atajo': () => {
    datos.atajos.push({ id: nuevoId('a'), nombre: 'Nuevo', monto: 0, categoria: 'otros' });
    guardarTodo(); render();
  },
  'borrar-atajo': el => {
    datos.atajos = datos.atajos.filter(a => a.id !== el.dataset.id);
    guardarTodo(); render();
  },
  'agregar-rec': () => {
    datos.recordatorios.push({ id: nuevoId('r'), texto: '', activo: true });
    guardarTodo(); render();
  },
  'borrar-rec': el => {
    datos.recordatorios = datos.recordatorios.filter(r => r.id !== el.dataset.id);
    guardarTodo(); render();
  },

  exportar,
  importar,
  'deshacer-importacion': deshacerImportacion,
  actualizar: () => {
    pidioActualizar = true;
    const w = registro?.waiting;
    if (w) w.postMessage('ACTUALIZAR'); else location.reload();
  },
};

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-accion]');
  if (!el || el.disabled) return;
  const f = acciones[el.dataset.accion];
  if (f) { ev.preventDefault(); f(el, ev); }
});

// Cambios en campos (sin volver a dibujar mientras se escribe)
document.addEventListener('input', ev => {
  const el = ev.target;
  if (hoja && el.dataset.hoja && !['fecha', 'selFecha'].includes(el.dataset.hoja)) {
    if (el.dataset.hoja === 'cuotas') hoja.cuotas = parseInt(el.value, 10) || 1;
    else hoja[el.dataset.hoja] = el.value;
  }
});
document.addEventListener('change', ev => {
  const el = ev.target;
  if (hoja && el.dataset.hoja === 'fecha' && el.value) { hoja.fecha = el.value; renderHoja(); return; }
  if (hoja && el.dataset.hoja === 'selFecha') {
    hoja.verFecha = el.value === 'otra';
    if (el.value === 'hoy') hoja.fecha = hoy();
    if (el.value === 'ayer') hoja.fecha = ayer();
    renderHoja();
    if (hoja.verFecha) $('#hoja .fecha-input')?.focus();
    return;
  }
  const fa = el.closest('[data-atajo]');
  if (fa && el.dataset.atajoCampo) {
    const a = datos.atajos.find(x => x.id === fa.dataset.atajo);
    const c = el.dataset.atajoCampo;
    a[c] = c === 'monto' ? leerPesos(el.value) : c === 'nombre' ? el.value.trim() : el.value;
    if (c === 'monto') el.value = miles(a.monto);
    guardarTodo();
    return;
  }
  const fr = el.closest('[data-rec]');
  if (fr && el.dataset.recCampo) {
    const r = datos.recordatorios.find(x => x.id === fr.dataset.rec);
    if (el.dataset.recCampo === 'activo') r.activo = el.checked; else r.texto = el.value.trim();
    guardarTodo();
  }
});
document.addEventListener('focusout', ev => {
  const el = ev.target;
  if (el.dataset?.tipo === 'pesos' && el.value) el.value = miles(leerPesos(el.value));
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && hoja) cerrarHoja();
});

// ---------------------------------------------------------------- PWA: actualizaciones y almacenamiento
let registro = null;
let pidioActualizar = false;
function mostrarActualizacion() { $('#actualizar').hidden = false; }

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    registro = reg;
    if (reg.waiting && navigator.serviceWorker.controller) mostrarActualizacion();
    reg.addEventListener('updatefound', () => {
      const nuevo = reg.installing;
      nuevo?.addEventListener('statechange', () => {
        if (nuevo.state === 'installed' && navigator.serviceWorker.controller) mostrarActualizacion();
      });
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
  // Solo se recarga cuando la persona tocó "Actualizar". La primera vez que se
  // instala el service worker no se recarga, para no borrar lo que esté escribiendo.
  let recargando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (recargando || !pidioActualizar) return;
    recargando = true;
    location.reload(); // los datos están en LocalStorage: no se pierden
  });
  navigator.serviceWorker.addEventListener('message', ev => {
    if (ev.data?.tipo === 'version') { versionApp = ev.data.version; if (pantalla === 'config') render(); }
  });
  navigator.serviceWorker.ready.then(reg => reg.active?.postMessage('VERSION')).catch(() => {});
}

protegerAlmacenamiento().then(r => { estadoAlmacen = r; if (pantalla === 'config') render(); });

// Al volver a la app otro día, recalcular
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !hoja) render();
});

render();
