# Diseño: rol DAAP, rol Secretaría, adjuntos de revisión, historial por versión y línea de tiempo con estados

Fecha: 2026-11-28 · Proyecto STIT (Seguimiento de Titulación, Univalle) · rama `BranchPedro`

## 1. Intención y por qué

El sistema ya gestiona perfil, tutoría, rondas de revisión y defensas. Faltan cuatro cosas del proceso real de la universidad:

1. **DAAP**: un docente designado aprueba el documento de la defensa privada antes de que Administración pueda programarla. Hoy Administración puede programar apenas existe un documento, sin que nadie lo haya aprobado.
2. **Adjuntos de revisión**: muchos tutores y revisores corrigen directamente sobre el Word del estudiante y hoy no tienen dónde devolverlo.
3. **Historial por versión**: el estudiante ve hoy las observaciones de todas las rondas mezcladas; cada revisión debe quedar atada a la versión exacta evaluada.
4. **Secretaría**: personal administrativo necesita consultar todo y sacar reportes Excel sin poder cambiar nada.

Además, la línea de tiempo debe mostrar con color en qué situación está el proyecto (esperando aprobación, rechazado, listo para defensa).

## 2. Flujo acordado con el usuario

**Perfil** (sin cambios): registro → tutor y revisores aprueban el perfil (Formulario 2, criterios de formato y fondo).

**Documento privado** (cambia):
1. El estudiante sube el documento para la defensa privada. Se crea una nueva versión.
2. El proyecto queda en **Pendiente de aprobación DAAP**. Se abre una ronda solo con el DAAP asignado al proyecto (no tutor ni revisores).
3. El DAAP usa el **mismo formulario que tutor/revisores en la revisión del perfil** (comentario general, observaciones, criterios de formato y fondo) y aprueba o rechaza. Puede adjuntar archivo (sección 4).
4. Si rechaza: el estudiante ve comentarios y correcciones, sube una nueva versión, vuelve al DAAP. Se repite hasta aprobar.
5. Con la aprobación del DAAP, Administración puede programar fecha/hora de la defensa privada. **El servidor rechaza programar sin aprobación DAAP de la versión vigente** (no basta con ocultar el botón).
6. Después de la defensa, tutor y revisores envían el Formulario 3. Si todos aprueban, el proyecto pasa a Documento público (comportamiento actual).

**Documento público** (casi sin cambios):
7. El estudiante sube el documento. Administración programa la defensa pública. Se notifica a todos.
8. Después de la defensa, tutor y revisores envían el Formulario 4 (ratificación). Queda `APROBADO_INSTITUCIONAL` y Administración puede cerrar (actual).

**Propuestas del chairman no objetadas por el usuario** (validar al revisar este documento):
- La ronda del Formulario 3 / 4 se crea al programar la defensa, pero el formulario solo se puede enviar desde la fecha y hora programadas (servidor y UI). Hoy la ronda se abre al subir el documento.
- Si el tribunal observa tras la defensa (Formulario 3 o 4 con observaciones): se mantiene lo actual. El documento vuelve al estudiante, sube versión corregida y tutor/revisores la revisan de nuevo. Esa versión **no** vuelve a pasar por el DAAP ni exige nueva defensa.
- Si Administración reprograma la defensa, la habilitación del formulario sigue a la nueva fecha.

**Decisiones del chairman tras la revisión del builder** (validar al revisar):
- Mientras la ronda DAAP está abierta el estudiante no puede subir otra versión (regla actual de ronda abierta). Después de la aprobación DAAP y antes de la defensa tampoco: la versión aprobada es la que se defiende.
- La regla para programar/reprogramar la defensa privada es: **existe una aprobación DAAP sobre alguna versión del documento privado**. Así, reprogramar tras correcciones del tribunal no queda bloqueado.
- El DAAP decide APROBADO u OBSERVADO (los mismos valores de hoy). En la interfaz "OBSERVADO" del DAAP se muestra como **Rechazado**. Rechazar exige al menos una observación, igual que hoy.
- Reasignar el DAAP con ronda abierta: la revisión pendiente pasa al DAAP nuevo (misma ronda, misma versión). Si el patrón de revisor no lo hace así, se implementa así para el DAAP.
- La habilitación por fecha del Formulario 3/4 aplica solo a rondas creadas con el flujo nuevo (al programar la defensa). Las rondas del tribunal ya abiertas al momento del despliegue siguen sin restricción de hora.

## 3. Rol DAAP

- El docente se registra como hoy. Administración le asigna el rol `DAAP` desde las mismas pantallas donde asigna TUTOR/REVISOR/ADMINISTRADOR (`PendingTeacherRoleForm`, `AdminUserForm`). Combinable con otros roles docentes; incompatible con ESTUDIANTE. Dominio `@univalle.edu`.
- **Asignación por proyecto**: Administración asigna un DAAP a cada proyecto, igual que asigna revisores (tabla de asignaciones existente, nuevo tipo de asignación DAAP). Reasignar DAAP sigue el patrón de reasignación de revisor.
- **Decisión del usuario:** el DAAP de un proyecto no puede ser su tutor ni uno de sus revisores. El servidor lo valida en ambos sentidos (al asignar/reasignar DAAP, tutor o revisor) con un error claro.
- Sin DAAP asignado, la carga del documento privado igual se registra, pero el proyecto queda pendiente y Administración ve el aviso "Falta asignar DAAP". Al asignarlo se abre la ronda sobre la última versión.
- Portal DAAP (propio, en el selector de rol): Pendientes, Revisados, detalle del proyecto con descarga de la versión, historial y la línea de tiempo.
- Middleware `requireDaap` en el backend, siguiendo el patrón de `requireReviewer`; el DAAP solo ve proyectos donde está asignado.

## 4. Adjuntos en revisiones

- Opcional, un archivo por revisión, Word (.doc/.docx) o PDF. Disponible para tutor, revisores y DAAP en todos sus formularios de revisión.
- Se guarda en la base (bytea, como `versiones_documento`), asociado a la revisión, y por ella a la ronda, a la versión revisada, al proyecto y al usuario.
- Límite mostrado y validado: **4 MB** (por el límite de cuerpo de Vercel ~4,5 MB).
- Descarga autorizada en el servidor solo para: estudiantes del proyecto, docentes asignados al proyecto (tutor, revisores, DAAP), Administración y Secretaría.
- Nunca se borra ni se reemplaza una vez enviada la revisión.
- El estudiante ve el adjunto junto a la revisión, con quién lo envió y a qué versión corresponde. Sin adjunto, todo funciona como hoy.

## 5. Historial y versionado

Las versiones ya no se sobrescriben (`max(numero_version)+1`, inserción siempre). Lo que cambia:

- **Historial de versiones** (todas las vistas: estudiante, tutor, revisor, DAAP, admin, Secretaría): por cada versión → número, archivo descargable, fecha/hora, quién la subió, comentario de entrega, estado (pendiente / aprobada / rechazada-observada), y debajo cada revisión de esa versión: revisor y rol, fecha/hora, resultado, comentario general, observaciones con su respuesta, adjunto.
- **Observaciones pendientes del estudiante**: solo las de la última versión revisada del documento vigente. Las anteriores quedan solo en el historial, en su versión.
- `GET /api/documents` y `rejectionReasons` del bootstrap del estudiante se agrupan por versión/ronda en vez de juntar todo.
- El formulario del tutor (Formulario 2) pasa a guardar comentario general (hoy queda NULL).
- El detalle de proyecto admin muestra versiones de todos los documentos (hoy solo `PERFIL_PROYECTO`).
- Datos existentes: se muestran con la misma agrupación; no se migran ni se borran.

## 6. Notificaciones

Con `createNotification` existente (app + push; correo según configuración), vinculadas al proyecto y con la versión en el texto (V{n}):

| Evento | Destinatarios |
|---|---|
| Estudiante sube documento privado (nueva o corregida) | DAAP asignado, tutor, revisores, admins; al estudiante: "pendiente de DAAP, defensa bloqueada" |
| DAAP aprueba | estudiante, tutor, revisores, admins ("ya se puede programar la defensa") |
| DAAP rechaza / registra observaciones | estudiante, tutor, revisores, admins |
| DAAP asignado o reasignado | el DAAP nuevo |
| Revisión con adjunto | el estudiante (el aviso de devolución existente menciona el adjunto) |
| Defensa programada (privada/pública) | estudiante, tutor, revisores, DAAP (existente, se suma DAAP) |
| Formulario de tribunal habilitado (llegó la hora) | tutor y revisores (opcional, decisión del builder si cabe en el cron diario) |

## 7. Rol Secretaría

- Administración crea la cuenta (correo `@univalle.edu`). Rol `SECRETARIA`, no combinable con otros.
- **Solo lectura**, aplicada en el servidor: middleware `requireSecretary` en rutas nuevas `GET /api/secretary/*`. Ninguna ruta de escritura acepta este rol. Prueba de QA que recorre las rutas de escritura con sesión de Secretaría y espera 403.
- Vistas: Proyectos (tabla con nombre, código, estado, fase, fecha de registro, fechas de revisión, fechas y estado de defensas, estudiante con datos académicos, tutor, revisores, DAAP), detalle de proyecto con historial y línea de tiempo (solo lectura, con descargas), Estudiantes, Docentes (tutores/revisores/DAAP), Calendario de defensas (reutiliza el componente del admin en modo lectura).
- Filtros: rango de fechas, día, mes, año, estado, estudiante, tutor, revisor, fecha de defensa. Aplican a proyectos y a estudiantes. Decisión del chairman: "fecha / día / mes / año / rango" se refieren a la **fecha de registro del proyecto**; la fecha de defensa es un filtro aparte (rango sobre defensas privada o pública).
- Exportación .xlsx con `exceljs` desde el servidor, respetando los filtros: proyectos (general), estudiantes, tutores y revisores, proyectos por estado, calendario de defensas, proyectos por mes, por año, por rango de fechas. Encabezados claros, una fila por registro.
- Nunca expone hashes, tokens, sesiones ni configuración SMTP.

## 8. Línea de tiempo (`ProjectPhaseTimeline`)

- 8 pasos: Perfil·Registro, Perfil·Revisión, Documento privado, **Aprobación DAAP**, Defensa privada, Documento final, Defensa pública, Cierre.
- Pasos terminados: verde, como hoy.
- Paso actual con color según situación:
  - **Amarillo**: esperando aprobación de cualquier docente (tutor, revisor, DAAP) o tribunal.
  - **Rojo**: la última versión del paso fue rechazada/observada y aún no hay una versión aprobada (incluye "corregida subida pero sin revisar" → pasa a amarillo al subirla, porque vuelve a esperar aprobación).
  - **Verde**: todo aprobado y defensa con fecha programada, a la espera de la defensa.
  - Otros casos (p. ej. falta que el estudiante suba): color actual del paso vigente (guinda).
- Se ve igual en todos los portales, incluidos DAAP y Secretaría. Colores con texto o ícono además del color (accesibilidad).

## 9. Enfoques considerados

- **Elegido:** DAAP como un tipo más de asignación y revisión, reutilizando `asignaciones_proyecto`, `rondas_revision` y `revisiones`. La ronda del DAAP apunta a la versión exacta; historial, formulario, notificaciones y adjuntos funcionan igual para todos los evaluadores.
- **Descartado:** tabla propia de aprobaciones DAAP. Duplicaría formulario, historial y reglas.
- **Descartado:** Administración registra el resultado de las defensas con un botón. El usuario eligió mantener los Formularios 3 y 4 del tribunal.
- **Descartado:** pool de DAAP sin asignación. El usuario eligió asignación por proyecto.

## 10. Restricciones

- No romper los flujos actuales de perfil, tutoría, revisión, defensas y cierre; los QA existentes (`qa:*`) deben seguir pasando, ajustados solo donde el flujo cambia a propósito.
- Ningún dato existente se borra ni se reescribe. Proyectos en curso: los que ya están en fase de documento privado con ronda abierta del tribunal siguen como están (no se les exige DAAP retroactivamente); las cargas nuevas sí.
- Migraciones: SQL en `database/` con fecha + DDL idempotente en arranque, como el resto del proyecto. Catálogos nuevos (roles DAAP/SECRETARIA, estado `PENDIENTE_APROBACION_DAAP`, tipo de asignación) con `INSERT ... ON CONFLICT DO NOTHING`.
- El `.env` local apunta a Neon producción: QA con datos `qa.*` y limpieza posterior.
- Commits sin atribución a modelos.

## 11. Fuera de alcance

- Correo SMTP real, migraciones versionadas, pooler de conexiones (riesgos ya registrados en `handoff.md`).
- DAAP en la fase de documento público.

## 12. Queda a criterio del builder

- Nombres exactos de tablas/columnas nuevas, endpoints y componentes.
- Orden interno de implementación, siempre que se entregue en 4 partes revisables: (1) DAAP + línea de tiempo + habilitación de formularios por fecha, (2) adjuntos + historial por versión, (3) Secretaría + Excel, (4) regresión completa.
- Diseño visual de las vistas nuevas, siguiendo el estilo actual.
