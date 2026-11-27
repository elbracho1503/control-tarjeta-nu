# Control de tarjeta Nu (PWA)

PWA sin backend para controlar tarjetas de crédito Nu Colombia. Los datos de cada persona quedan solo en su celular (LocalStorage).

## Reglas
- Responde siempre en español.
- En las pruebas, el valor esperado se calcula de forma independiente o se escribe a mano; nunca se compara un resultado del motor consigo mismo.
- Usa solo datos ficticios en las pruebas. Nunca subas datos personales, respaldos (`respaldo*.json`) ni claves al repositorio.
- Trabaja en una rama de prueba, no en `main`. No publiques ni despliegues sin aprobación.
- Todo texto que venga del usuario o de un respaldo se muestra escapado con `esc()` o con `textContent`, nunca con `innerHTML` sin escapar.
- Cada vez que cambie un archivo de la app, sube `VERSION` en `sw.js`.

## Estructura
- `js/motor/`: cálculos (ciclos, intereses, facturas). Sin interfaz ni almacenamiento.
- `js/perfiles/nu.js`: reglas propias de Nu (pagos, avances, comisión internacional).
- `js/store.js`: LocalStorage, respaldos y su validación.
- `js/app.js`: interfaz (Inicio, Movimientos, Configuración y asistente).

## Pruebas
- `node tests/motor.test.mjs` (resultado en `tests/resultados.txt`)
- `node tests/respaldo.test.mjs`
- `node tests/pwa.prueba.mjs` (necesita Chrome o Edge)
- Servidor local: `node tools/servidor-local.mjs` → http://localhost:5173
