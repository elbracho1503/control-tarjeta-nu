# Estado — Control de tarjeta Nu

## Qué hace

PWA instalable, sin servidor ni cuentas, para controlar tarjetas de crédito **Nu Colombia**. Los datos quedan solo en el celular de cada persona (LocalStorage) y funciona sin internet.

Incluye un asistente inicial, registro de gastos en máximo 3 toques (nacional, internacional, avance; 1 a 36 cuotas), pagos, edición y borrado con confirmación, factura cerrada, ciclo abierto, cupo y Cajita, alerta de uso, recordatorios, simulador de pago anticipado y respaldo (exportar, importar con validación y deshacer). Todos los valores se muestran como **"Estimado"**.

## Versión

**1.0.3** (`VERSION` en `sw.js`). Súbela cada vez que cambie un archivo de la app.

## Reglas del motor (decididas)

1. Interés compuesto, base 360: tasa diaria = (1 + E.A.)^(1/360) − 1; interés = capital × ((1 + tasa diaria)^días − 1).
2. Primer corte: días exactos desde la compra. Meses siguientes: 30 días.
3. Cada compra guarda la tasa vigente cuando se registró.
4. La compra hecha el día del corte va al ciclo siguiente.
5. Compras a 1 cuota sin interés. Avances con interés desde el día 1; el primero del mes sin costo, los demás con la tarifa configurada.
6. La comisión internacional se cobra completa en la 1ª cuota.
7. Pagos: primero la factura cerrada; lo que sobra va a las cuotas del ciclo abierto y luego a capital de compras diferidas (la más antigua primero), y baja el capital desde la fecha del pago (interés por tramos, igual que el simulador).
8. La alerta compara la deuda total al próximo corte contra cupo × % objetivo.

## Pruebas

```
npm test                       # motor (15 casos) + respaldos
node tests/pwa.prueba.mjs      # PWA en Chrome/Edge sin ventana
node tools/servidor-local.mjs  # http://localhost:5173
```

## Pendientes

- Verificar el interés contra una factura real de Nu.
- Probar en un celular Android real.
- Fase 2: registro por voz y otros bancos.
