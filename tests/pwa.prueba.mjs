// Prueba de la PWA en Chrome sin ventana (modo headless), con datos ficticios.
// Verifica: service worker, funcionamiento sin internet, aviso de nueva versión
// y que los datos se conservan al actualizar.
// Uso: node tests/pwa.prueba.mjs [carpeta-para-capturas]
// No modifica archivos del proyecto: la "nueva versión" se simula en el servidor de prueba.

import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const raiz = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const capturas = process.argv[2] || tmpdir();
// Puertos distintos en cada corrida, para no chocar con un Chrome anterior que aún se esté cerrando
const azar = Math.floor(Math.random() * 500);
const PUERTO = 5200 + azar, CDP = 9400 + azar;
const navegadores = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
let versionForzada = null;
const espera = ms => new Promise(r => setTimeout(r, ms));

function iniciarServidor() {
  return new Promise(ok => {
    const s = createServer(async (req, res) => {
      let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (ruta.endsWith('/')) ruta += 'index.html';
      const archivo = normalize(join(raiz, ruta));
      if (!archivo.startsWith(raiz)) return res.writeHead(403).end();
      try {
        let cuerpo = await readFile(archivo);
        if (versionForzada && ruta === '/sw.js')
          cuerpo = Buffer.from(cuerpo.toString().replace(/const VERSION = '[^']+'/, `const VERSION = '${versionForzada}'`));
        res.writeHead(200, { 'Content-Type': tipos[extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        res.end(cuerpo);
      } catch { res.writeHead(404).end(); }
    });
    s.listen(PUERTO, '127.0.0.1', () => ok(s));
  });
}

const resultados = [];
const anotar = (nombre, ok, detalle = '') => { resultados.push({ nombre, ok, detalle }); console.log(`${ok ? '✓' : '✗'} ${nombre}${detalle ? ' — ' + detalle : ''}`); };

const exe = navegadores.find(existsSync);
if (!exe) { console.log('No se encontró Chrome ni Edge.'); process.exit(1); }
const perfil = await mkdtemp(join(tmpdir(), 'pwa-prueba-'));
const nav = spawn(exe, [`--headless=new`, `--remote-debugging-port=${CDP}`, `--user-data-dir=${perfil}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });

let servidor = await iniciarServidor();
let ws, id = 0;
const pendientes = new Map();
const enviar = (method, params = {}) => new Promise((ok, mal) => {
  const n = ++id; pendientes.set(n, { ok, mal }); ws.send(JSON.stringify({ id: n, method, params }));
});
const evaluar = async expr => {
  const r = await enviar('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'error al evaluar');
  return r.result.value;
};
async function hasta(expr, ms = 10000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { try { if (await evaluar(expr)) return true; } catch { /* recargando */ } await espera(250); }
  return false;
}
async function captura(nombre) {
  const r = await enviar('Page.captureScreenshot', { format: 'png' });
  const ruta = join(capturas, nombre);
  await writeFile(ruta, Buffer.from(r.data, 'base64'));
  return ruta;
}

try {
  let info;
  for (let k = 0; k < 40 && !info; k++) { try { info = await (await fetch(`http://127.0.0.1:${CDP}/json/version`)).json(); } catch { await espera(250); } }
  const pagina = await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })).json();
  ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pendientes.has(m.id)) { const p = pendientes.get(m.id); pendientes.delete(m.id); m.error ? p.mal(new Error(m.error.message)) : p.ok(m.result); }
  });
  await enviar('Page.enable'); await enviar('Runtime.enable');
  await enviar('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });

  const URL_APP = `http://localhost:${PUERTO}/?hoy=2026-03-20`;
  await enviar('Page.navigate', { url: URL_APP });
  await hasta('document.readyState === "complete"');

  // Datos ficticios
  await evaluar(`(() => {
    const t = { id: 't1', perfil: 'nu', nombre: 'Tarjeta de prueba', cupo: 500000, cajita: 500000, diaCorte: 15, diaPago: 25,
      objetivoUso: 0.3, tasaEA: 0.2899, tarifas: { cuotaManejo: 0, costoAvance: 6800, comisionIntl: 0.0045 } };
    const m = (id, fecha, monto, cuotas, d) => ({ id, tarjetaId: 't1', tipo: 'nacional', fecha, monto, cuotas, categoria: 'otros', descripcion: d, tasaEA: 0.2899, creado: fecha + 'T10:00:00Z' });
    localStorage.setItem('control-tarjeta-nu:datos', JSON.stringify({ version: 1, tarjetaActiva: 't1', tarjetas: [t],
      movimientos: [m('a', '2026-03-01', 300000, 3, 'Prueba diferida'), m('b', '2026-03-05', 50000, 1, 'Prueba 1 cuota')],
      atajos: [], recordatorios: [], ui: { asistenteCompleto: true, ultimoRespaldo: '2026-03-19T00:00:00Z' } }));
  })()`);
  // Se espera a que el service worker termine de activarse ANTES de recargar.
  // Si se recarga en medio de la activación, esa carga queda sin control
  // (comportamiento normal del navegador) y la prueba fallaba de forma intermitente.
  await hasta('navigator.serviceWorker.ready.then(r => r.active && r.active.state === "activated")', 15000);
  await enviar('Page.reload');
  await hasta('document.querySelector(".cifra")');

  // 1) Service worker instalado y controlando la página, SIN recargarla sola
  await evaluar('window.__marca = "sin-recargar"');
  const t0 = Date.now();
  const swOk = await hasta('navigator.serviceWorker.controller !== null', 15000);
  const estadoSW = await evaluar(`navigator.serviceWorker.getRegistration().then(r => r
    ? 'instalando=' + (r.installing?.state || '-') + ' esperando=' + (r.waiting?.state || '-') + ' activo=' + (r.active?.state || '-')
    : 'sin registro')`).catch(e => 'error: ' + e.message);
  anotar('Service worker registrado y activo', swOk, `${Date.now() - t0} ms · ${estadoSW}`);
  await espera(1000);
  anotar('La primera instalación no recarga la página (no se pierde lo escrito)',
    await evaluar('window.__marca === "sin-recargar"'));
  const cache = await evaluar('caches.keys().then(k => k.join(", "))');
  const versionInicial = (await readFile(join(raiz, 'sw.js'), 'utf8')).match(/const VERSION = '([^']+)'/)[1];
  anotar('Archivos guardados en caché', cache.includes('control-tarjeta-' + versionInicial), cache);

  // 2) Almacenamiento protegido (persist)
  await evaluar('document.querySelector("[data-ir=config]").click()');
  await hasta('document.body.innerText.includes("Almacenamiento")');
  await espera(500);
  const almacen = await evaluar('[...document.querySelectorAll(".tarjeta")].find(s => s.innerText.startsWith("Almacenamiento")).innerText.replace(/\\s+/g, " ")');
  anotar('Estado de almacenamiento visible en Configuración', /Protegido|No protegido|No disponible/.test(almacen), almacen);
  const version1 = await evaluar('document.querySelector(".pie").innerText');
  anotar('Versión visible en Configuración', version1.includes(versionInicial), version1);

  // 3) Sin internet: se apaga el servidor y se recarga
  await new Promise(r => servidor.close(r));
  servidor.closeAllConnections?.();
  await enviar('Page.navigate', { url: URL_APP });
  const offline = await hasta('document.querySelector(".cifra") !== null', 8000);
  const textoOffline = offline
    ? await evaluar('document.querySelector(".tarjeta").innerText.replace(/\\s+/g, " ")')
    : await evaluar('location.href + " | " + document.body.innerText.slice(0, 200)').catch(e => 'sin respuesta: ' + e.message);
  anotar('Abre sin internet (servidor apagado)', offline, textoOffline);
  await captura('pwa-1-sin-internet.png');

  // 4) Nueva versión: el servidor vuelve con sw.js cambiado
  versionForzada = '1.0.1-prueba';
  servidor = await iniciarServidor();
  const movsAntes = await evaluar('JSON.parse(localStorage.getItem("control-tarjeta-nu:datos")).movimientos.length');
  await evaluar('navigator.serviceWorker.getRegistration().then(r => r.update())');
  const banda = await hasta('!document.getElementById("actualizar").hidden', 15000);
  anotar('Aparece "Nueva versión disponible – Actualizar"', banda);
  const rutaBanda = await captura('pwa-2-nueva-version.png');
  await evaluar('document.querySelector("[data-accion=actualizar]").click()');
  await espera(1500);
  await hasta('document.querySelector(".cifra") !== null', 10000);
  await evaluar('document.querySelector("[data-ir=config]").click()');
  const version2ok = await hasta('document.querySelector(".pie") && document.querySelector(".pie").innerText.includes("1.0.1-prueba")', 10000);
  anotar('Tras "Actualizar" corre la versión nueva', version2ok,
    await evaluar('document.querySelector(".pie")?.innerText || ""'));
  const movsDespues = await evaluar('JSON.parse(localStorage.getItem("control-tarjeta-nu:datos")).movimientos.length');
  anotar('Los datos se conservan al actualizar', movsAntes === movsDespues && movsDespues === 2, `${movsAntes} → ${movsDespues} movimientos`);
  const cache2 = await evaluar('caches.keys().then(k => k.join(", "))');
  anotar('Se borró la caché vieja', !cache2.includes('control-tarjeta-' + versionInicial + ',') && cache2 === 'control-tarjeta-1.0.1-prueba', cache2);
  console.log('\nCapturas en: ' + capturas + '  (' + rutaBanda + ')');
} catch (e) {
  anotar('ERROR en la prueba', false, e.message);
} finally {
  ws?.close();
  nav.kill();
  servidor?.close();
  const malos = resultados.filter(r => !r.ok).length;
  console.log(`\n${resultados.length} verificaciones, ${malos} fallas.`);
  setTimeout(() => process.exit(malos ? 1 : 0), 300);
}
