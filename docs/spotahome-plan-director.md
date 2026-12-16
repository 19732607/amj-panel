# Spotahome en FINANCE · 16 de diciembre de 2026

El piloto asocia el enlace personal, la reserva, la orden original y el presupuesto mediante identificadores únicos. Gestión excluye estas pruebas de las colas de trabajo. El servidor rechaza la asignación de técnicos.

Desde FINANCE por cliente, abrir Spotahome · Expedientes de prueba. Registrar minutos y coste supuesto de la reparación sin materiales. El propietario revisa el presupuesto desde el mismo enlace personal durante 24 horas. Actualizar el expediente tras la aceptación. Simular la ejecución, generar la proforma y conciliar el cargo en Stripe TEST. Ante una interrupción volver al mismo expediente. El cierre recupera el pago por su identificador y verifica su movimiento antes de mostrar el saldo. No emite factura fiscal ni activa envíos.

AMJ-616 utilizó aceptación administrativa simulada. AMJ-617 verificó la aceptación desde la web pública. Esta última es la única vía habilitada para nuevas pruebas. El margen descuenta el coste supuesto y la comisión de prueba de la base sin IVA.

Seguimiento comercial consulta reservas reales del canal, pagador, inmueble, orden, presupuestos, estado de Gmail, facturas, ingresos, liquidaciones y materiales existentes. Solo lectura. La web actual únicamente genera pruebas. No se ha habilitado la contratación real, importación automática de correo, emisión fiscal ni cobro real para este piloto. Validar pagador, alcance, impuestos y referencias antes de activar la operativa comercial.

## Antecedentes del plan

Coordinación de la propuesta #47 con [Presupuestos](plan-director-presupuestos.md) y los cambios #45, #46 y #48. Base del panel f9d2870. Actualización del 16/12/2026.

## Responsabilidades

FINANCE gestiona el presupuesto, PDF, borrador en Gmail, evidencia de envío, aceptación, orden, ingreso, factura y conciliación. El piloto de Spotahome recibe el aviso de visita, registra las condiciones y comprueba la garantía. No debe operar una segunda cola de correo ni emitir facturas independientes.

## Prueba aislada

La importación manual en Solicitudes web toma el Message-ID del correo original. El archivo .eml y el texto pegado deben producir la misma huella. No se admiten URL de Gmail como identificador. La autorización de Stripe test puede generar una orden marcada como prueba. El alta de esa orden no equivale a aceptar un presupuesto. La consulta comercial excluye las órdenes de prueba. Nunca usar un cliente real para forzar la vinculación. Probar con node solicitudes/spotahome.test.cjs y node facturas/presupuestos.test.mjs.

## Requisitos para la conexión comercial

1. Confirmar al propietario como pagador, el inmueble exacto y el acceso. La dirección del aviso de prueba carece de número. No crear un cliente genérico ni reutilizar inmuebles de otros clientes.
2. Conservar la relación entre el identificador de solicitud, la reserva, la orden, el presupuesto, la evidencia de Gmail y el ingreso. Reutilizar la orden de visita cuando cubra el mismo trabajo. Si existe una orden pero FINANCE no puede verla, detener la aceptación para revisión. No dar de alta otra como sustituto.
3. Para trabajos distintos, documentar el alcance adicional y la aceptación. Conservar el circuito de alta transaccional de FINANCE para trabajos sin orden previa, con servicio, cita e inmueble verificados.
4. Distinguir la retención del cargo definitivo. Registrar la visita una sola vez. Si se descuenta al aceptar la reparación, contrastar lo ya facturado y cobrado antes de calcular el saldo. Comprobar la factura y la conciliación al cierre.
5. Antes del lanzamiento validar en el servidor la unicidad por solicitud y trabajo ante concurrencia, los permisos, la coincidencia del pagador y la recuperación de errores. Esta propuesta no implementa todavía la vinculación comercial ni la importación automática de Gmail.

Cambios vinculados en [servidor](https://github.com/19732607/amj-tecnicos-ios/pull/142) y [web](https://github.com/19732607/amj-web/pull/3). Mantener en revisión hasta verificar el circuito conjunto. No publicar desde esta rama.
