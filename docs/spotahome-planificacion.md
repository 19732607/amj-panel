# Spotahome · Gestión desde la solicitud

## Borrador para Patricia, pendiente de envío

Hola, Patricia:

¿Podéis confirmar si vuestro formulario permite al propietario aceptar las condiciones de AMJ y autorizar en Stripe la garantía de la reserva?

Si alguno de esos pasos queda pendiente, el propietario tendrá que completarlo en la web de AMJ. Para evitar que vuelva a introducir los datos, proponemos redirigirlo al finalizar vuestra solicitud o enviarle automáticamente un enlace personal de contratación asociado a la misma referencia.

¿Podéis habilitar esa redirección o incluir el enlace en vuestro correo automático? Necesitamos saber también qué referencia única podemos usar para relacionar ambos pasos y a qué dirección de Spotahome debemos enviar la confirmación de la visita.

Gracias y un saludo.

## Alcance del cambio

En Solicitudes web, «Gestionar solicitud» conserva la fecha y franja del aviso. La propuesta registra una clase de trabajo y un técnico. La disponibilidad se comprueba por perfil, órdenes abiertas y propuestas en la misma franja. No se comprueba la zona de servicio del técnico ni su agenda externa. La hora de ensayo sigue siendo la del piloto, 11:00 o 15:00 en Madrid. En producción hay que pactar la hora antes de confirmar.

Las entradas comerciales quedan pendientes del canal de contratación. La conversión al piloto requiere un aviso de prueba y una declaración explícita de datos ficticios. El modo de ensayo solo admite técnicos ficticios. La tabla de habilitación debe permanecer vacía fuera de la transacción de prueba. Se mantiene la protección de producción. La rama no publica una web de pruebas ni instala funciones en producción.

## Verificación

Ejecutar el script de regresión solo con psql conectado a AMJ-Pruebas, con la estructura previa al registro de Gmail. La prueba usa una transacción con reversión, un aviso sintético sin número de portal, un administrador y un técnico ficticios. Simula la respuesta de Stripe en la base de datos. Comprueba duplicados, revisión concurrente, permisos, aceptación, garantía hasta después de la franja, asignación, visibilidad con permisos de técnico y confirmaciones tras aceptar. No usa dispositivos físicos, Stripe ni correo saliente.

La prueba de navegador requiere Node, Playwright y @sparticuz/chromium. Ejecutarla desde solicitudes con node ../tests/spotahome-panel.cjs. Intercepta las peticiones y utiliza respuestas de ejemplo.

## Pendiente antes de producción

Acordar con Spotahome el intercambio de referencia y contacto verificado, la redirección o el enlace automático. Conectar la contratación comercial con Stripe, la renovación de garantías, la asignación real y los avisos internos y externos. Verificar el trabajo en la app, la liquidación y el registro en FINANCE desde la web real de AMJ. No activar envíos ni cobros con casos de prueba.
