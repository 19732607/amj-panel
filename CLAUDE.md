# Panel AMJ · Órdenes
Página estática publicada con GitHub Pages (rama main, carpeta raíz). Código fuente de referencia: repo 19732607/amj-tecnicos-ios, `herramientas/panel-web/`. El estado del proyecto está en `ESTADO.md` de amj-tecnicos-ios (rama claude/focused-gates-w26gnc). Solo lectura, con una excepción: no añadir escrituras al servidor sin permiso de Antonio.

Escritura autorizada por Antonio el 26/11/2026 (de momento solo en `beta/`): en «Pagos a técnicos», el botón
«Anotar» llama a `public.amj_record_technician_bank_transfer`, que SOLO anota en el servidor una transferencia
que Antonio ya ha hecho en el banco. No mueve dinero.

Segunda escritura autorizada por Antonio el 26/11/2026 («OK INGRESOS», también solo en `beta/` de momento): la sección
«Ingresos y resultado» anota cuotas fijas e ingresos extra con `amj_admin_ingreso_fijo_guardar`, `amj_admin_ingreso_fijo_mes`,
`amj_admin_ingreso_extra_guardar` y `amj_admin_ingreso_anular`, y lee con `amj_admin_ingresos`. Reglas suyas: extra es todo lo
facturado fuera de una cuota, a cualquier cliente; los materiales no son extras y van aparte; importes sin IVA; nada se borra,
se anula con motivo. Cualquier otra escritura sigue necesitando su permiso.

Tercera escritura autorizada por Antonio el 06/12/2026 («el Panel tiene que tener las mismas funciones que la app; Airtable es
prescindible»), en `gestion/gestion.js` (Panel principal y beta): «Nueva orden» crea la orden con `amj_admin_crear_orden`
(misma creación que las órdenes de Airtable) y «Gestionar órdenes» usa las mismas llamadas que la app de gestión:
`amj_admin_orders`, `amj_admin_technicians`, `amj_order_set_work_class`, `amj_service_admin_assign` y `amj_service_admin_action`.

Autorizado por Antonio el 08/12/2026 («si»): el beta lleva también la revisión de tickets (`amj_admin_review_receipt`) y la
excepción de material (`amj_admin_material_exception`), las mismas llamadas que ya usaba el Panel principal desde el 06/12.

Desde el 08/12/2026 («vale el beta», «si, pasa»): el Panel principal es el beta validado. Las escrituras autorizadas arriba
«solo en beta/» (Anotar, Ingresos/FINANCE, gastos extra) están también en el principal. `panel.js` y `beta/panel.js` deben ser
idénticos (lo comprueba la CI); los cambios nuevos se prueban primero en `beta/` y se copian al principal con su OK.

Autorizado por Antonio el 08/12/2026 («hazlo», alertas con acciones; de momento activas solo en `beta/`, mismo `panel.js`
con `ALBETA`): «Marcar como visto» y «Revisado» llaman a `amj_admin_alerta_decidir` (queda anotado quién y cuándo) y se
leen con `amj_admin_alertas_decididas`. «Llamar/WhatsApp» usa el teléfono que da `amj_admin_technicians` (solo administración).

Ficha única de cliente (23/12/2026, AMJ-ARQ-001, maqueta validada por Antonio): «Clientes y contratos» lee `amj_admin_ficha_clientes`.
Paso 2 (AMJ-ARQ-002): «Cambiar» y «Deshacer» usan `amj_admin_ficha_cambiar` y `amj_admin_ficha_deshacer`; el servidor simula el cambio y el Panel solo enseña el efecto. Los botones aparecen solo si el servidor devuelve `historial`. Prueba: `tests/ficha-cambiar.py`.
Si el servidor aún no tiene esa función, la sección sigue mostrando los inmuebles y sus órdenes como antes.
Qué falta o no coincide lo decide el servidor con la misma regla que la vigilancia; el Panel solo lo muestra. Prueba: `tests/ficha-cliente.py`.
Pisos (AMJ-ARQ-003): lista única `F.pisos` (servidor). Alta, cambio y baja con `amj_admin_piso_cambiar`; deshacer, con el mismo historial. Solo aparece si el servidor devuelve `estado` en cada piso. Prueba: `tests/pisos.py`.
Orden siempre con cliente (AMJ-ARQ-005, maqueta validada por Antonio el 23/12/2026 a las 20:23): lee `amj_admin_ordenes_cliente`; corregir y deshacer con `amj_admin_orden_cliente` y `amj_admin_orden_cliente_deshacer`; «Nueva orden» para particular o interna con `amj_admin_crear_orden_libre`. Sin esas funciones en el servidor no aparece nada nuevo. Prueba: `tests/orden-con-cliente.py`.
Trabajos pendientes (AMJ-ARQ-006, maqueta validada por Antonio el 24/12/2026 a las 08:54): lee `amj_admin_pendientes`; resolver y deshacer con `amj_admin_pendiente_resolver` y `amj_admin_pendiente_deshacer`. El Panel propone y Antonio confirma; nada se cierra solo. Sin esas funciones en el servidor, la sección no aparece. Prueba: `tests/trabajos-pendientes.py`. «Hecho, sin otra orden» y «Esperando al cliente» solo se ofrecen si el servidor devuelve `dias_espera`; esperar no cierra el pendiente.
Presupuestos por aprobar (AMJ-ARQ-007, maqueta validada por Antonio el 24/12/2026 a las 10:46): lee `amj_admin_aprobaciones`; anotar y deshacer con `amj_admin_aprobacion_guardar` y `amj_admin_aprobacion_deshacer`. La misma respuesta sale en la lista, en la ficha de la orden y en Alertas. Los 150 € de Barcelona son para compras pequeñas: lo que los supera es un presupuesto y no se descuenta de ellos. Sin esas funciones en el servidor, la sección no aparece. Prueba: `tests/presupuestos-por-aprobar.py`.
Uso irregular de la app (láminas 65 y 66, validadas por Antonio el 26/12/2026 a las 10:17): avisos solo para AMJ. Alertas `uso:AMJ-n` de `amj_admin_vigilancia` y lista del mes con `amj_admin_uso_irregular`; «Es correcto» usa `amj_admin_alerta_decidir`; «Parar el tiempo» y «Que siga contando», `amj_pagos_parar_trabajo` y `amj_order_resume` (las mismas de la app de gestión; al técnico le sale en su app, por eso se pregunta antes). Sin esas funciones en el servidor no aparece nada nuevo. Prueba: `tests/vigilancia.py`.
Facturas recibidas y correos sin contestar (AMJ-ARQ-014, maqueta validada por Antonio el 27/12/2026, aviso a las 4 horas): lee `amj_admin_facturas_control` y `amj_admin_correos`; decide con `amj_admin_factura_control_decidir` y `amj_admin_correo_cerrar`; el correo de corrección lo manda la función `amj-factura-correccion` solo al pulsar «Enviar este correo». De momento solo en `beta/` (`FRB`, mismo `panel.js`). No paga ni cambia la bandeja. Sin esas funciones en el servidor no aparece nada nuevo. Prueba: `tests/facturas-correos.py`.
Factura ya pagada (AMJ-ARQ-015, OK de Antonio el 27/12/2026, 13:36 y 15:24): en «Facturas recibidas», bloque «No las pagues» con lo que el banco ya muestra pagado o que se cobra solo; «No es ese pago» usa `amj_admin_factura_control_decidir` con `otro_pago`. No se avisa por no separar el IVA (decisión suya). Solo en `beta/`.
Diseño por cliente y situación (maqueta validada por Antonio el 27/12/2026, 18:36): `diseno/clientes.js`, `diseno/clientes.css` y `diseno/logos/`, cargados solo por `beta/index.html`. Inicio, ficha de cliente (con sus trabajos extra, sin materiales) y menú agrupado. Solo lee. `panel.js` lo llama al final si está `window.AMJDiseno`; en el principal no se carga. Se quita borrando sus dos líneas de `beta/index.html`. Los logos de clientes son de momento copias de su web y su correo. Prueba: `tests/diseno-clientes.py`.
Color por cliente (27/12/2026, 19:08, a petición de Antonio): `diseno/clientes.js` pone `data-cli` en filas, avisos, pestañas y ficha de la orden, y el color sale de `diseno/clientes.css`. No toca `panel.js`.
Localidad del técnico (AMJ-ARQ-017, OK de Antonio para pruebas el 27/12/2026, 20:56): el nombre con « - VLC» lo pone el servidor en `amj_admin_orders` y `amj_admin_technicians`; en pagos y tickets lo añade el Panel (`conZ`, `tcDe`) solo al enseñarlo. En «Técnicos» se cambia con `amj_admin_tecnico_zona`; si falta, alerta «Técnico sin localidad». Al asignar, primero los de la ciudad del piso. El informe de trabajos del técnico lleva su nombre limpio. Sin esa función en el servidor no aparece nada nuevo. Prueba: `tests/zona-tecnicos.py`.
«Salir» (27/12/2026, OK de Antonio 22:29): además de borrar la sesión del navegador, la cierra en el servidor (`cierraSesion`, solo esa sesión), en los dos Paneles. Prueba: `tests/salir.py`.
Icono y programa instalable (27/12/2026, «pon logo» de Antonio): `icono/` (emblema de AMJ sacado de `documentos/amj-horizontal.png`) y cuatro líneas `<link>` en los dos `index.html`. Permite instalar el Panel como programa en PC, Mac y móvil. No guarda datos ni funciona sin conexión. Prueba: `tests/icono.py`.
Vídeos de la orden (OK de Antonio el 29/12/2026, 14:32): apartado «Vídeos» en la ficha, con ver, descargar y reenviar; solo lectura, nunca en los informes. En el principal desde el 29/12/2026 (15:58, «si»). Van por el almacén (`storage/v1/object/authenticated`): la función `amj-service-media` no admite navegadores. Prueba: `tests/videos.py`.
Pegar fotos en «Nueva orden» y avisos de móviles (AMJ-ARQ-019, OK de Antonio el 29/12/2026, 19:04; validado con la AMJ-690 y pasado al principal el 29/12/2026, 20:44): en «Nueva orden» hay un recuadro donde se pegan fotos y vídeos copiados de WhatsApp o de cualquier sitio (Ctrl+V o botón derecho › Pegar), además de elegirlos; el botón «Pegar foto» solo sale si el navegador deja leer lo copiado (el de la app de Claude no deja); se suben por `amj-service-media`, como en la app. Los avisos `movil_aviso:` llevan «Llamar» y «WhatsApp» si es un técnico con teléfono. Pruebas: `tests/pegar-fotos.py` y `tests/vigilancia.py`.
Cancelar una orden y añadirle fotos (AMJ-ARQ-020, OK de Antonio el 29/12/2026, 20:52; validado con la AMJ-691 y pasado al principal el 29/12/2026, 21:33): en «Gestionar órdenes» y en la ficha. Cancelar llama a `amj_service_action` (`cancel`, con motivo y doble confirmación), igual que la app; añadir fotos usa la subida de «Nueva orden». Solo órdenes de la cuenta de AMJ sin cerrar: en las de la web, cancelar puede cobrarle al cliente la tarjeta retenida. Prueba: `tests/cancelar-y-fotos.py`.
Motivo del ticket (AMJ-ARQ-027, 01/01/2027): en «Tickets por revisar» los motivos salen en español y un ticket repetido avisa antes de aprobar. No cambia ninguna llamada. Prueba: `tests/motivo-ticket.mjs`.
Maqueta del aviso del cliente (01/01/2027): retirada de aquí. Está en la web (`amj-web-publica`, `avisos/`), cerrada con llave.
