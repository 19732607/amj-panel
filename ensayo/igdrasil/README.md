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

## Cierre de pruebas del 15 de diciembre

Las migraciones 07 a 10 se aplicaron en AMJ-Pruebas. El panel mantiene una única entrada de administración para órdenes, cobros, gastos, pagos, remesas y diferencias. La consulta de liquidaciones toma el pendiente de amj_admin_payouts. Cada orden enlaza la relación de justificantes, las fechas de factura del técnico y sus rectificaciones. Un vínculo manual con un extra exige el mismo cliente, una orden terminada y un motivo. La desvinculación mantiene el historial.

La sección de cierre muestra la base de las cuotas, el IVA y los requisitos de emisión pendientes. Las simulaciones de rectificación, anulación y restauración mantienen las facturas originales. No generan documentos fiscales ni devuelven dinero. El saldo corregido queda separado del pendiente registrado.

La función amj-finance-tarjeta-qa solo admite peticiones con autorización de un uso, comprueba el proyecto y usa una clave de prueba. Consulta las remesas de los últimos 90 días a petición del usuario. La consulta directa devolvió 403 en payouts. No se programan reintentos automáticos. En Tarjetas puede importarse el informe CSV detallado en euros con automatic_payout_id, automatic_payout_effective_at o su variante UTC, payment_intent_id, balance_transaction_id, currency, gross, fee, net y reporting_category. Las remesas manuales o con importes sin verificar quedan fuera del cruce automático. La fecha del informe puede diferir del abono bancario.

Ejecutar pruebas-cierre.sql exclusivamente en el entorno de ensayo con las muestras originales. Las pruebas revierten los datos de negocio, incluido el contador anual. Se comprobó el cambio de ejercicio, los importes de HELPBCN, las remesas con comisión, la misma importación repetida, una discrepancia de un céntimo, la rectificación, anulación, restauración y el enlace reversible de extras. No ejecutar el conjunto sobre datos fiscales reales.

Quedan sin certificar la sesión interactiva de un administrador de AMJ-Pruebas, la lectura automática de Stripe con permisos válidos, el alta fiscal completa y la emisión mediante un sistema de facturación validado. La prueba de HELPBCN empleó datos identificativos ficticios y se revirtió. La producción y las cuentas bancarias reales permanecieron fuera del ensayo.


## Validación autenticada de FINANCE · 15 de diciembre, 23:04 (Madrid)

El ensayo de servidor utilizó una cuenta técnica ficticia ya habilitada en AMJ-Pruebas. Se comprobó el inicio de sesión, la denegación del acceso anónimo al detalle, la lectura de órdenes, materiales, ingresos, liquidaciones, gastos, contrato y documentos, la consulta del expediente de la misma orden y el cierre de la sesión. No se cambiaron contraseñas ni se crearon administradores. Se desactivó el ejecutor temporal y se retiró la autorización de un solo uso. Esta comprobación cubre las llamadas del panel con sesión, no una navegación interactiva completa con un usuario real.

La primera prueba detectó FALTA_EMISOR. La migración 11 permite generar una vista previa identificada como ensayo cuando faltan datos fiscales en AMJ-Pruebas. Conserva los importes de los registros y no asigna número ni permite emitir desde esa revisión. El PDF de la cuota de diciembre de HELPBCN para el 5 de enero de 2027 dio 2.390,00 € de base, 501,90 € de IVA y 2.891,90 € en total. Se rechazó una revisión antigua. La prueba no acredita cumplimiento SIF ni emisión fiscal.

La lectura de Igdrasil solicitada con la sesión de ensayo terminó con cuatro movimientos, cero altas y cero cambios. Saldo ficticio de 84,00 €. El resumen local de solo lectura contiene el resultado agregado de esa comprobación. Siguen pendientes los permisos de lectura de remesas Stripe de prueba (403), datos fiscales y documentación de origen para los apuntes que carecen de vínculo. Conservar la separación de entornos.
