# FINANCE en AMJ-Pruebas

El ensayo del 15 de diciembre de 2026 usa el panel beta en un servidor de bucle local con la ruta /beta/?entorno=ensayo&seccion=banco y la configuración de pruebas local validada por el panel. Las claves de Igdrasil permanecen en el servidor. La vista pública local es una captura agregada. El expediente se consulta con la sesión AMJ de administración.

## Datos y acciones

- La ficha de orden abre FINANCE. Desde el detalle se vuelve a la orden, se prepara un extra o se consulta la liquidación. Facturar y anotar cobro abren los formularios existentes. Cada escritura se valida en su función original.
- Los cobros registrados reducen el pendiente de cada concepto. Una conciliación verifica un apunte existente y se puede reabrir. Una nota explica una incidencia sin liquidarla. Los importes se expresan en céntimos. La hora de corte es la de Madrid.
- Se exige coincidencia única de referencia normalizada, fecha, moneda e importe con signo. Un grupo sustituye a sus componentes. Las reservas de tarjeta de prueba se presentan aparte hasta disponer de una liquidación bancaria. Las autorizaciones no suman efectivo.
- El mes filtra las órdenes por fin y la tesorería por fecha del apunte. La cartera contempla todos los períodos. Se muestran vencidos, próximos 30 días y cobros sin fecha de vencimiento. El margen directo usa bases de ingreso y coste sin IVA, incluido el material de liquidación una sola vez. Las cuotas se mantienen por cliente y los gastos generales se exponen aparte.
- El resumen de caja es el de apuntes registrados. No presupone un saldo de apertura ni estima el día de pago de liquidaciones sin vencimiento.

## Verificación

Las migraciones 01 a 06 ya se aplicaron en el proyecto de ensayo. Requieren las tablas y funciones previas de AMJ y el conector de Igdrasil Sandbox. La migración 03 retira el acceso del panel al simulador inicial de dos documentos. Las pruebas SQL usan los datos de ensayo del 15 de diciembre y revierten los cambios. No deben ejecutarse en producción.

Los casos pendientes de validación son la sesión de administrador en el navegador, la emisión y rectificación fiscal completas, el contraste de los documentos ausentes y la liquidación neta del proveedor de tarjeta. El resultado por orden no equivale al beneficio neto de AMJ. La activación en producción queda fuera del ensayo.