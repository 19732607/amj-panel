# Plan Director AMJ · Presupuestos

Cada propuesta tiene una referencia independiente de la factura. Se abre desde el cliente de FINANCE. El administrador elige el pagador, el inmueble y, si existe, la orden. El título tiene prioridad sobre partidas y resultado para seleccionar la ilustración. Puede elegirse otra manualmente. El PDF usa la selección guardada y excluye costes y margen.

1. Previsualizar sin reservar número. Guardar borrador asigna referencia.
2. Aprobar cierra la edición. Ver PDF y solicitar borrador en Gmail. La cola privada guarda el PDF revisado y su huella hasta procesarlo. Revisar adjunto y firma y enviar con autorización desde Gmail. Registrar evidencia del envío.
3. Registrar aceptación o rechazo con referencia del cliente. Si se acepta sin orden previa, elegir una existente o indicar la especialidad y cita en el inmueble registrado. La aceptación y el alta se guardan juntas. Si falla el alta no se acepta. El correo por sí solo no autoriza el alta.
4. Al terminar el trabajo, pasar a facturación una sola vez. Comprobar el ingreso pendiente y emitir desde Crear factura. Verificar el número en el presupuesto.
5. Contrastar el cobro en Banco con la factura. La aceptación nunca acredita un cobro.

Para cambios posteriores a la aprobación, duplicar como borrador y revisar la orden. Conservar el original. Probar con node facturas/presupuestos.test.mjs y recorrer en ensayo hasta el ingreso sin emitir. En producción comprobar únicamente la vista previa para evitar registros de prueba.
