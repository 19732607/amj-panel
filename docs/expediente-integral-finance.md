# AMJ — Expediente integral y FINANCE
18/12/2026. Migraciones de producción registradas con sus versiones reales de Supabase.
- El vigilante existente conserva sus reglas y deduplicación; no hay otro cron de alarmas.
- El RPC de expediente requiere administrador y presenta la cronología de la app, solicitud, reserva y situación económica. El panel principal y beta tienen el mismo código.
- FINANCE lee Stripe; el importador existente llama al verificador de PaymentIntent + Charge + BalanceTransaction, con devoluciones separadas.No se repiten ni crean cargos. Se verifica divisa e importe, además de identidad, y no se vincula por coincidencia de importe.
- Una garantía abierta no es ingreso. Pruebas de Stripe en modo test excluidas; ensayos operativos que sí movieron dinero real aparecen identificados como tales en FINANCE, no en KPI ordinario.
- Las remesas automáticas se enlazan mediante el desglose de Stripe; el abono bancario únicamente se identifica con referencia de remesa exacta, importe y apunte único. Si falta evidencia, permanece pendiente. Remesas manuales requieren desglose independiente.
- Alertas de FINANCE para nuevas reservas reales desde 18/12/2026 tras dos horas, sin interferir con la ejecución.
- No se incluyen credenciales ni datos de clientes en el repositorio. Reversión: restaurar definiciones anteriores del importador y vigilante; mantener vínculos auditados. 
- Las decisiones de ejecución/cierre, facturación y pagos del sistema preexistente se conservan; este circuito supervisa y verifica, no sustituye la orden.

- Bandeja Spotahome: enlaza la solicitud original con la contratación, reserva live y orden por identidad exacta; muestra cita confirmada en horario Madrid, separa reservas pendientes de órdenes reales y no ofrece simulaciones para ellas. Producción `20261218114405`.
