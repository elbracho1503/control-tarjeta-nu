# Instrucciones para agentes (Codex y otros)

PWA sin backend para controlar tarjetas de crédito Nu Colombia. Los datos de cada persona quedan solo en su celular (LocalStorage). Contexto completo en `docs/ENTREGA.md`.

## Reglas

- **Responde siempre en español.**
- **Trabaja en una rama nueva**, nunca directo en `main`. No publiques ni despliegues sin aprobación del dueño.
- **No modifiques `js/motor/` ni `js/perfiles/`** sin pruebas que respalden el cambio. `npm test` debe pasar siempre.
- **Nunca cambies una prueba para que pase.** Si una prueba falla, explica por qué falla y qué harías.
- En las pruebas, el valor esperado se calcula de forma independiente o se escribe a mano; nunca se compara un resultado del motor consigo mismo.
- **Solo datos ficticios** en pruebas y ejemplos. Nada de datos personales en el repositorio: ni respaldos (`respaldo*.json`), ni claves, ni capturas con datos reales.
- **Todo texto del usuario o de un respaldo se muestra escapado** con `esc()` o con `textContent`; nunca con `innerHTML` sin escapar.
- **Sube `VERSION` en `sw.js` en cada cambio** de un archivo de la app. Si agregas un archivo, súmalo a `ARCHIVOS` en `sw.js`.

## Estructura

- `js/motor/`: cálculos (ciclos, intereses, facturas). Sin interfaz ni almacenamiento.
- `js/perfiles/nu.js`: reglas propias de Nu (pagos, avances, comisión internacional).
- `js/store.js`: LocalStorage, respaldos y su validación.
- `js/app.js`: interfaz (Inicio, Movimientos, Configuración y asistente).

## Pruebas

- `npm test` (motor + respaldos; resultado del motor en `tests/resultados.txt`)
- `node tests/pwa.prueba.mjs` (necesita Chrome o Edge)
- Servidor local: `node tools/servidor-local.mjs` → http://localhost:5173
