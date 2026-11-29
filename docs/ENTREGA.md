# Entrega — Control de tarjeta Nu (Fase 1)

## Qué hace la app

PWA (app web instalable) para llevar el control de tarjetas de crédito **Nu Colombia** (plan Abre Caminos con Cajita de Respaldo). No tiene servidor ni cuentas: cada persona la instala en su celular y sus datos quedan **solo en ese celular** (LocalStorage). Funciona sin internet.

- **Asistente inicial** (4–5 pasos): nombre, cupo, Cajita, día de corte, día de pago, % objetivo de uso (30 %), tasa E.A. y tarifas (cuota de manejo $0, avance $6.800, comisión internacional 0,45 %).
- **Registrar gastos** en máximo 3 toques, con botones rápidos configurables. Tipos: nacional, internacional y avance. Cuotas de 1 a 36.
- **Editar y borrar** movimientos (con confirmación) y **registrar pagos**.
- **Inicio**: factura cerrada (total, pagado, fecha límite), ciclo abierto, cupo usado/disponible, Cajita, alerta de uso y recordatorios editables.
- **Simulador** de pago anticipado de una compra diferida.
- **Respaldo**: exportar e importar un archivo JSON. Antes de importar se valida el archivo completo y se guarda una copia para poder **deshacer** la importación. Si pasan 15 días sin exportar, aparece un aviso.
- **Datos dañados**: si lo guardado no se puede leer, se guarda una copia y se avisa al usuario que importe su último respaldo.
- Todos los valores se muestran como **"Estimado"**.

## Estado actual

- **Versión:** 1.0.3 (`VERSION` en `sw.js`).
- **Rama:** `fase-1-prueba` (y `main` con el mismo contenido al publicar).

**Probado:**
- Motor de cálculo: 15 casos con valores esperados calculados a mano o de forma independiente (`tests/resultados.txt`).
- Respaldos: validación con 3 archivos inválidos, archivos que no son JSON, fechas imposibles y datos dañados.
- PWA en Chrome sin ventana (headless) a 375 px: service worker, funcionamiento sin internet, aviso de nueva versión, datos conservados al actualizar y borrado de la caché vieja (10 verificaciones).
- Escapado de texto del usuario (prueba con texto malicioso en descripciones e identificadores).

**No probado:**
- Comparación del interés contra una **factura real de Nu**.
- Uso en un **celular real** (instalación en Android, teclado, almacenamiento protegido).

## Estructura de archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Página única de la app. Carga `js/app.js`. |
| `styles.css` | Diseño (azul marino y blanco). Colores en variables al inicio. |
| `manifest.json` | Nombre, íconos y colores para instalar la app. |
| `sw.js` | Service worker: guarda los archivos para funcionar sin internet y avisa de versiones nuevas. |
| `icons/` | Íconos de 192 y 512 px. |
| `js/app.js` | Interfaz: asistente, Inicio, Movimientos, Configuración, hojas de gasto/pago/detalle. |
| `js/store.js` | LocalStorage, respaldos (exportar, importar, validar, deshacer) y datos dañados. |
| `js/formato.js` | Formato de pesos, fechas y escapado de texto (`esc`). |
| `js/iconos.js` | Íconos SVG. |
| `js/motor/ciclos.js` | Fechas: cortes, fecha límite, a qué ciclo va cada compra. |
| `js/motor/intereses.js` | Tasa diaria e interés (por días y por tramos). |
| `js/motor/factura.js` | Estado de la tarjeta: facturas, pagos, cupo, alerta y simulador. |
| `js/perfiles/nu.js` | Reglas propias de Nu (pagos, avances, comisión internacional). |
| `tests/motor.test.mjs` | Pruebas del motor (escribe `tests/resultados.txt`). |
| `tests/respaldo.test.mjs` | Pruebas de respaldos y datos dañados. |
| `tests/pwa.prueba.mjs` | Prueba de la PWA en Chrome/Edge sin ventana. |
| `tools/servidor-local.mjs` | Servidor local en http://localhost:5173. |
| `CLAUDE.md`, `AGENTS.md` | Reglas para los asistentes de código. |

## Reglas del motor (ya decididas)

1. **Interés compuesto, base 360.** Tasa diaria = (1 + E.A.)^(1/360) − 1. Interés = capital × ((1 + tasa diaria)^días − 1).
2. **Primer corte:** interés por los días exactos desde la compra hasta el corte. **Meses siguientes:** 30 días.
3. **Tasa fija por compra:** cada compra guarda la tasa E.A. vigente cuando se registró. Cambiar la tasa en Configuración solo afecta compras nuevas.
4. **Compra el día del corte va al siguiente ciclo.**
5. **Compras a 1 cuota** no cobran interés. Los **avances** cobran interés desde el día 1; el primer avance del mes no tiene costo y los siguientes cuestan la tarifa configurada.
6. **Comisión internacional** (0,45 %) se cobra completa en la **1ª cuota**.
7. **Pagos:** primero se cubre la **factura cerrada**. Lo que sobra va a las cuotas del ciclo abierto y luego a capital de compras diferidas (de la más antigua a la más nueva), y **baja el capital desde la fecha del pago** (el interés se calcula por tramos). El simulador usa el mismo cálculo por tramos.
8. **Alerta sobre la deuda total:** se compara la deuda total al próximo corte (factura cerrada pendiente + ciclo abierto + capital diferido que sigue) contra cupo × % objetivo. Si la supera, se muestra cuánto abonar.

## Cómo correr las pruebas

Requiere Node.js 22 o más reciente.

```
npm test                       # motor + respaldos
node tests/pwa.prueba.mjs      # PWA (necesita Chrome o Edge instalado)
node tools/servidor-local.mjs  # probar a mano en http://localhost:5173
```

Para probar con otra fecha: `http://localhost:5173/?hoy=2026-03-20`.

## Cómo subir VERSION

Cada vez que cambie cualquier archivo de la app:

1. Abrir `sw.js` y cambiar `const VERSION = '1.0.3';` al número siguiente (por ejemplo `'1.0.4'`).
2. Si se agrega un archivo nuevo a la app, añadirlo también a la lista `ARCHIVOS` de `sw.js`.
3. Correr `npm test` y `node tests/pwa.prueba.mjs`.

Al publicar, los celulares ven **"Nueva versión disponible – Actualizar"**. Los datos no se tocan al actualizar.

## Pendientes

- **Verificar el interés contra una factura real de Nu** (con datos que el usuario compare en su propio celular, sin subirlos al repositorio).
- **Probar en un celular real**: instalación en Android, teclado numérico, almacenamiento protegido y aviso de actualización.
- **Fase 2:** registro por voz y otros bancos (nuevo archivo en `js/perfiles/`).
