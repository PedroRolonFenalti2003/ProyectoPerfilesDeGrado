# handoff.md — Estado del proyecto

> Documento vivo. Se actualiza después de cada implementación, cada decisión y cada sesión de trabajo. Léelo completo antes de empezar cualquier tarea.

**Proyecto:** STIT — Seguimiento de Titulación (Univalle)
**Repositorio:** https://github.com/PedroRolonGh2003/ProyectoPerfilesDeGrado
**Última actualización:** 2026-11-26 · rama `BranchPedro` (sin commit) · sesión: calendario de defensas + línea de 7 pasos + avisos de documento
**Estado general:** en producción (deploy manual a Vercel del mismo commit que `main`)

## 1. Resumen (5 líneas máximo)
Sistema de gestión de titulación: perfil (Formulario 1), tutoría, rondas de revisión, defensas privada/pública y cierre.
Portales Estudiante, Tutor, Revisor y Administración (roles docentes combinables).
Notificaciones internas + Web Push + correo SMTP configurable desde Admin (Configuración); autorregistro con comprobación por correo o aprobación admin (switch).
Siguiente hito: endurecer migraciones/arranque en frío y el pool de conexiones (ver Riesgos).

## 2. Stack y arquitectura vigente
- Lenguaje / framework: React + Vite (`src/App.tsx`), Express 5 (`server/index.js`), TypeScript en el front.
- Base de datos: PostgreSQL en Neon, esquema `titulacion`. Conexión en `server/database-config.mjs` (`DATABASE_URL` o `DB_*`).
- Infraestructura y despliegue: Vercel (cuenta `pedrofenalti2003-2199`, equipo `SeguimientoProyectosTitulacion`, proyecto `proyecto-perfiles-de-grado`). La integración GitHub→Vercel NO recibe eventos (cuenta GitHub `PedroRolonGh2003` marcada/flagged; ticket de reinstauración enviado 2026-11-20). Flujo vigente: push a `main` para el equipo y deploy manual a Production con `vercel deploy --prod` desde `git archive <commit>` (copia limpia, sin untracked ni `.env`), siempre del mismo commit que `main`. GitHub Actions descartado: el token de `gh` no tiene scope `workflow` y la cuenta marcada no puede autorizar apps. Una sola función serverless `api/[...path].js` (`maxDuration` 60). Cron diario `/api/cron/review-reminders` (12:00 UTC, `CRON_SECRET`).
- Decisiones de arquitectura: no hay `docs/adr/`. Migraciones: SQL sueltos en `database/` aplicados a mano, más DDL idempotente en `ensureRegistrationSchema()` al arrancar.

## 3. Cómo correr y probar
- Instalar: `npm install`
- Ejecutar local: `npm run dev` (API en 127.0.0.1:3001 + Vite en 5173). Ojo: el `.env` local apunta `DATABASE_URL` a Neon (producción).
- Pruebas: `npm run build` y, con `npm run dev:api` arriba, `npm run qa:admin-users`, `qa:admin`, `qa:admin-operations`, `qa:defenses`, `qa:tutor`, `qa:reviewer`, `qa:pwa:worker`, `qa:admin-settings` (este con la API en modo captura: `MAIL_TRANSPORT=capture MAIL_CAPTURE_FILE=.qa-mail/outbox.jsonl` y VAPID inválidas). Último resultado: los 8 pasan (2026-11-20).

## 4. Estado de tareas
| Issue (Linear) | Título | Estado | Notas |
|---|---|---|---|
| N/A | Registro manual de usuarios validado + docente solo con correo | Hecho | Sin Linear por decisión del usuario |
| N/A | Notificaciones y botones de navegación | Hecho | App + push; correos fuera de alcance |
| N/A | Configuración SMTP + switch de comprobación + Solicitudes de registro + envío de cola | Hecho | Falta prueba con SMTP real (usuario) |
| N/A | Quitar matrícula del alta de estudiante | Hecho | `registro_universitario` NULL-able |

## 5. Bitácora (la más reciente primero, sin borrar entradas)
### 2026-11-28 · diseño y plan: DAAP, Secretaría, adjuntos, historial por versión, línea con colores (sin código aún)
- **Pedido (usuario):** rol DAAP (aprobación final del documento privado antes de programar la defensa), rol Secretaría (solo lectura + Excel), adjuntos opcionales en revisiones, historial por versión sin mezclar observaciones, línea de tiempo amarillo (esperando aprobación) / rojo (rechazado sin versión aprobada) / verde (todo aprobado y defensa programada).
- **Decisiones (usuario):** tras aprobar el perfil, el estudiante sube el documento privado y solo el DAAP lo revisa (formulario de revisión de perfil), en bucle hasta aprobar; recién ahí Admin programa. Después de cada defensa tutor y revisores envían Formulario 3 / 4 (se mantienen). Público: estudiante sube, Admin programa. Admin asigna un DAAP por proyecto. El DAAP de un proyecto no puede ser su tutor ni revisor.
- **Decisiones (chairman, no objetadas):** formulario del tribunal habilitado desde fecha/hora de defensa (solo rondas nuevas); observaciones del tribunal no vuelven al DAAP; programar exige alguna aprobación DAAP del documento privado; DAAP "Observado" se muestra "Rechazado"; adjunto Word/PDF 4 MB; filtros de Secretaría por fecha de registro; `exceljs`.
- **Documentos:** spec `docs/superpowers/specs/2026-11-28-daap-secretaria-versionado-design.md`; plan del tech-lead (12 tareas, 4 entregas) `docs/superpowers/plans/2026-11-28-daap-secretaria-versionado.md`. Plan aprobado por el usuario; arranca Entrega 1.
- **Entrega 1 implementada (coder, revisión por tarea):** commits `321a8e2..cc158f6` en `BranchPedro` (sin push).
  - T1 rol DAAP + SQL `database/20261128_daap.sql` (incluye `ALTER TYPE titulacion.tipo_asignacion ADD VALUE 'DAAP'`, YA aplicado en Neon producción; aditivo).
  - T2 `PUT /api/admin/projects/:id/daap`, exclusión `DAAP_CONFLICT` en ambos sentidos.
  - T3 subir documento privado → `PENDIENTE_APROBACION_DAAP` + ronda `es_daap`; `daapStatus`/`daapAssigned` en payloads; `DAAP_APPROVED_LOCKED`.
  - T4 portal DAAP (`/api/daap/*`, `projectAccess`, descarga genérica), textos "Rechazado".
  - T5 `DAAP_APPROVAL_REQUIRED`, `DEFENSE_TEAM_INCOMPLETE` (decisión chairman), ronda del tribunal al programar con `habilitar_con_defensa`, `DEFENSE_FORM_NOT_YET_ENABLED`; documento público ya no abre ronda al subir.
  - T6 `src/timeline.ts`, 8 pasos amarillo/rojo/verde; `qa:timeline` 20/20.
- **Pruebas:** `qa:daap`, `qa:defenses`, `qa:tutor`, `qa:reviewer`, `qa:admin-users`, `qa:admin-operations`, `qa:timeline`, build: exit 0, limpiezas en 0.
- **Playwright (chairman, fixture `qa.ui.*`/`QA-UI-1..8`, API QA :3002, Vite :5199):** línea correcta en 5 portales; DAAP aprueba y rechaza en vivo (incl. multirrol); admin bloqueado sin DAAP y programa en vivo; asignar DAAP en vivo; 390 px sin desborde; sin errores de consola. 5 hallazgos de interfaz (textos tras rechazo DAAP, etiqueta "Revisor 2", aviso de programación, contraste) corregidos en `cc158f6` y re-verificados. Evidencia `.playwright-mcp/e1-*`.
- **Pendiente:** QA revisor Claude de toda la Entrega 1; prueba del usuario en local; limpiar fixture con `node <scratchpad>/ui-e1-cleanup.mjs`; luego push/merge/deploy con aprobación del usuario.

### 2026-11-26 · calendario de defensas, línea de 7 pasos y avisos de documento (pendiente de aprobación del usuario en local)
- **Motivo (usuario):** en una defensa real no se pudo seguir el flujo porque no era visible que el estudiante debía subir el documento antes de cada defensa.
- **Decisiones (usuario):**
  - Defensa concluida (verde) = aprobada por el tribunal; la privada al pasar a `DOCUMENTO_PUBLICO` o una fase posterior, la pública al quedar `APROBADO_INSTITUCIONAL` o `FINALIZADO`.
  - Los admins reciben aviso cuando concluye la defensa pública.
  - El servidor bloquea la programación sin documento (409 `DEFENSE_DOCUMENT_MISSING`).
  - Reprogramar exige fecha futura.
  - Mínimo 2 h entre defensas, en cualquier lugar.
  - El estudiante recibe un aviso al habilitarse cada documento y un recordatorio diario si pasan 48 h sin subirlo.
  - Tutor y revisores reciben un aviso en cada versión subida.
  - La línea de tiempo se ve en todos los portales.
  - QA contra producción aceptado, con limpieza.
- **Implementado (contrato tech-lead, coder):**
  - Componente `ProjectPhaseTimeline` de 7 pasos (Estudiante, Tutor, Revisor, Admin).
  - Vista Admin "Calendario" (`GET /api/admin/defense-calendar`; en ≤600 px pasa a lista).
  - `PUT /api/admin/projects/:id/defense-schedules/:type`: 422 `DEFENSE_IN_PAST`, 409 `DEFENSE_TIME_CONFLICT` con `conflict` (lo muestra un Modal "Choque de horario"); usa `pg_advisory_xact_lock` de agenda.
  - `documentUploaded` en los payloads de defensas.
  - Avisos: `notifyStudentsDefenseDocumentEnabled` (`*_HABILITADO`), textos de `DEFENSA_*_ASIGNADA` con V{n}, `notifyAdministratorsOfPublicDefenseApproval` (`DEFENSA_PUBLICA_CONCLUIDA`), `notifyStudentsPublicDefenseApproved` en las rutas de tutor y revisor.
  - `runMissingDefenseDocumentReminders` (`RECORDATORIO_DOCUMENTO_*`) en el cron existente y en el arranque local; deduplicación por día de Bolivia.
  - Archivos: `server/index.js`, `src/App.tsx`, `src/api.ts`, `src/styles.css`, `server/qa-defense-scheduling.mjs` (reescrito), `server/qa-reviewer-flow.mjs`.
- **QA (revisor Claude):** 0 altas, 9 medias, todas corregidas en la vuelta 1. Entre ellas: try/catch del recordatorio en el cron, aviso de pública aprobada al estudiante en la ruta del tutor, aserciones de QA más estrictas, casos de 23:30 Bolivia, 48 h exactas y cierre por revisor, y defensas de días fuera del mes en móvil.
- **Playwright (chairman, fixture `qa.ui.*` / `QA-UI-A..D`):** verificados a 1280 y 390:
  - colores y clic del calendario hacia el detalle;
  - modal de choque con TIT-2026-000002;
  - botón bloqueado y texto sin documento;
  - línea en los 4 portales y multirrol;
  - error de fecha pasada.

  En la vuelta 2 se corrigieron 5 hallazgos de interfaz: conector que tachaba el texto, error de fecha detrás del modal, avisos "Administración debe registrar…" sin documento, barra inferior móvil y "De Diciembre". Evidencia en `.playwright-mcp/`.
- **Pruebas:** `npm run build` y los 8 QA con exit 0 (vuelta 1); build y `qa:defenses` con exit 0 (vuelta 2). Correr los QA con `node server/index.js` plano: `--watch` reinicia la API a mitad de la prueba.
- **Datos reales observados:** un estudiante real nuevo (registrado el 2026-11-26) y proyecto TIT-2026-000003 (veterinaria, defensa privada 25/11). No se tocaron. `seq_codigo_proyecto`: el próximo código es TIT-2026-000004.
- **Riesgos aceptados:**
  - `dev:api` contra producción ejecuta el recordatorio de documentos al arrancar; la deduplicación es diaria.
  - Ventana corta de push a admins reales durante `qa:defenses`.
  - Bug preexistente: el revisor pasa `codigo_seguimiento` como título a `ensure*DefenseDocument`.
- **Ajustes (pedido del usuario, vuelta 3):**
  - Círculos de la línea a 26x26 (verificado con Playwright).
  - El aviso de Mi proyecto sin documento queda en una sola frase.
  - El recordatorio de documentos en local solo corre con `RUN_DOCUMENT_REMINDERS_LOCALLY=true` (documentado en `.env.example` y `README.md`); el cron de Vercel no cambia.
  - Bug corregido: el revisor pasaba `codigo_seguimiento` como título; ahora pasa `titulo_tentativo`. No hay filas afectadas.
  - Push a admins reales en QA: sin solución limpia; se mitiga con una API de QA con VAPID inválidas y `cancelDeliveries()`.
  - Build, `qa:defenses`, `qa:reviewer` y `qa:tutor` con exit 0.
- **Publicado (aprobación del usuario):**
  - Fixture de UI borrado (4 proyectos, 8 usuarios).
  - Commit `18afb6b` en `BranchPedro` y `main` (fast-forward).
  - Deploy manual `dpl_CP6cb3jKPfdXjfriTNnFybh1fp94` READY desde `git archive 18afb6b`. Comprobación básica en producción: web 200; `/api/auth/session` y `/api/admin/defense-calendar` responden 401 sin sesión.
  - El CLI de Vercel tenía iniciada otra cuenta (`pedrorolonfenalti675`). El usuario hizo logout y login con `pedrofenalti2003-2199`; scope `seguimiento-proyectos-titulacion`.
- (Histórico) El fixture de UI quedó en la base durante la revisión del usuario. Limpiar con `node <scratchpad>/ui-fixture-cleanup.mjs` antes del push. Después: aprobación del usuario, commit, push a `BranchPedro`, merge a `main` y deploy manual a Vercel.

### 2026-11-21 · fondo del login en HD
- El usuario aportó la foto de la facultad en 1600x900 (`logo univalle HD.jpeg` en Descargas); reemplaza `src/assets/login-facultad.jpg` (antes 500x333). Se quitó el blur de 2px; se mantiene la capa guinda. Verificado a 1280 y 390.
- Observado: Vercel producción tiene `SMTP_HOST/PORT/USER/PASSWORD/FROM` en variables de entorno, así que en producción el correo está disponible (origen ENTORNO) aunque Configuración no tenga SMTP guardado. Pendiente: el usuario decide si se mantienen.

### 2026-11-21 · el sistema funciona sin correo configurado
- Decisión del usuario: Administración puede configurar el correo, pero si no lo hace el sistema debe funcionar igual.
- Backend: helpers `emailAvailable(settings)` y `emailVerificationActive(settings)` (basados en `resolveSmtpOptions`). La comprobación por correo solo rige si hay SMTP; sin SMTP el autorregistro va a Solicitudes de registro. `request-password-reset` sin SMTP responde `emailUnavailable: true` con el mismo mensaje para cualquier correo y sin emitir token ("Pide a Administración que cambie tu contraseña desde Usuarios"). PUT de configuración fuerza comprobación y notificaciones en false sin SMTP y devuelve `notice`; auditoría y cancelación de cola usan los valores efectivos. Default de `verifyAccountsByEmail` sigue en true (gateado por SMTP).
- UI: sin SMTP los dos switches quedan deshabilitados y desmarcados con aviso; texto dinámico de la comprobación; la guía SMTP aclara que configurar el correo es opcional.
- QA (revisor Claude): 2 bugs y 3 riesgos; corregidos 4 (default, auditoría, cancelación de cola, estado oculto de switches). Mismatch `source`/`emailAvailable` en modo capture se deja (solo QA local).
- Pruebas: API local sin SMTP → registro `pendingApproval` y aparece en Solicitudes, reset con `emailUnavailable` para correo existente e inexistente, switches deshabilitados. E2E completo (capture) 68/68. Datos QA limpiados, secuencia en 2.
- E2E: espera tras abrir notificación subida a 4,5 s (falso negativo por carga lenta).

### 2026-11-21 · guía de configuración SMTP
- Admin → Configuración → Servidor SMTP: botón "¿Cómo configurarlo?" abre un `Modal` (`SmtpHelp`) con requisitos, 7 pasos, tabla de valores comunes (Gmail smtp.gmail.com 587 / Microsoft 365 smtp.office365.com 587), problemas frecuentes y un prompt para IA (`SMTP_AI_PROMPT`) con botón Copiar (clipboard + fallback execCommand, aviso "Copiado").
- Verificado con Playwright a 1280 y 390: abre, cierra con Escape y con "Cerrar", Copiar entrega el prompt completo (931 caracteres), sin scroll horizontal de página.

### 2026-11-21 · fuente Montserrat y fondo del login
- Decisión del usuario: Montserrat (elegida entre 8 opciones) en toda la app, reemplaza Plus Jakarta Sans.
- Login: foto de la Facultad de Informática y Electrónica (`src/assets/login-facultad.jpg`, 500x333) como fondo con capa guinda (0.62) y blur 2px; tarjeta blanca centrada sin cambios.
- Fix: en "Ver historial de versiones" un nombre de archivo largo sin espacios se salía de la tarjeta en 390px (`overflow-wrap: anywhere`).
- Verificado con Playwright: login 1280/390 sin scroll horizontal; recorrido de las 8 cuentas demo y escaneo de desbordes en 5 cuentas a 1280 y 390, sin hallazgos tras el fix.
- Observado: tras el reinicio de datos, `configuracion_sistema.correo` no existe y el default es `verifyAccountsByEmail: true` sin SMTP (el usuario la tenía apagada). Pendiente de decisión del usuario.

### 2026-11-21 · animaciones de la interfaz
- **Qué pasó:** animaciones sobrias solo con CSS (sin dependencias), guiadas por ui-ux-pro-max: tokens `--ease-out`, `--ease-in`, `--dur-fast/base/slow`; entrada de vista (fade + translateY) disparada con `key` por vista (no por datos, sin re-animar en refrescos); stagger corto en listas/tarjetas; login con entrada y crossfade entre sub-vistas; botones con transición de color, press y elevación solo en `hover:hover`; modales/diálogos, campana y menú de rol con entrada; badge con "pop" al cambiar; avisos con entrada; barra de fases dibujada con scaleX; pulso en "Cargando…". `prefers-reduced-motion: reduce` las desactiva.
- **QA:** Playwright verificó animaciones activas y reducción de movimiento; se corrigió una key duplicada en el login (aviso de React). `e2e-full.js` 68/68; datos QA borrados, `seq_codigo_proyecto` reajustada, datos demo intactos.

### 2026-11-21 · tipografía Plus Jakarta Sans + ajustes con datos de demo
- **Qué pasó:** con la skill ui-ux-pro-max (pairing "Friendly SaaS": una sola familia para apps/paneles) se reemplazó DM Sans + Playfair Display + Georgia por Plus Jakarta Sans (pesos 400-800, jerarquía por peso, cifras tabulares en tarjetas de estadísticas). Colores, logos y layout sin cambios.
- **Ajustes:** el header oculta "Sin carrera asignada" en docentes/admins; el aviso del estudiante en fase de documento privado/público refleja si ya entregó el documento y la fecha/lugar de la defensa; tildes corregidas en textos visibles ("Revisión del tutor…", "Aún faltan dictámenes…").
- **Pruebas:** recorrido sin escrituras de las 8 cuentas demo en local (todas las vistas con h1, sin 5xx/JS; Carla cambia entre Tutor/Revisor/Administración); `e2e-full.js` 68/68; datos QA borrados y `seq_codigo_proyecto` reajustada (próximo TIT-2026-000003). Datos demo intactos (8 usuarios, 2 proyectos).

### 2026-11-21 · base reiniciada con datos de demostración
- **Decisión (usuario, confirmada explícitamente):** borrar todos los datos de Neon y dejar datos de demostración realistas.
- **Respaldo previo:** `pg_dump` completo en `C:/Users/Peter/Documents/respaldos-stit/neon-produccion-2026-11-21-antes-de-datos-demo.dump` (restaurar con `pg_restore --clean --no-owner -d <DATABASE_URL> <archivo>`).
- **Reset:** `.qa-mail/reset-datos-demo.mjs` (ignorado por git; `DEMO_PASSWORD=... node ... [--dry-run]`). Conserva catálogos (roles, permisos, rol_permisos, carreras, gestiones, modalidades_titulacion, fases, estados_proyecto, tipos_formulario, configuracion_sistema); vacía las 26 tablas transaccionales; reinicia `seq_codigo_proyecto`.
- **Usuarios (misma contraseña de demo para todos, la conoce el usuario):** Carla Vargas Rocha (Admin+Tutor+Revisor), Jorge Antezana Mercado (Admin), Marcelo Quiroga Salazar y Daniela Torrico Fernández (Tutores), Ricardo Mendoza Arce y Paola Gutiérrez Claros (Revisores), Andrés Rojas Peredo y Valeria Choque Mamani (Estudiantes SIS). Correos nombre.apellido@univalle.edu / @est.univalle.edu.
- **Proyectos creados con el flujo real (`.qa-mail/demo-flow.js`):** TIT-2026-000001 (Andrés, inventario de farmacia; tutor Marcelo; revisores Ricardo y Paola): ronda 1 observada por Ricardo, V2 con respuestas, en revisión de la corrección. TIT-2026-000002 (Valeria, asistencia con QR; tutora Daniela; revisores Carla y Ricardo): perfil aprobado, documento privado entregado, defensa privada 04/12/2026 09:30 en Auditorio Bloque F, Campus Tiquipaya.
- **Nota:** los correos institucionales son inventados; el envío de correos de notificación está apagado (configuración por defecto), así que no se envía nada a esas direcciones.

### 2026-11-21 · limpieza de textos de la interfaz + login centrado
- **Qué pasó:** evaluación (Explore) de ~150 textos redundantes; se quitaron kickers en mayúsculas, subtítulos que repetían el título, breadcrumbs, tarjetas decorativas ("Seguimiento centralizado… PostgreSQL", "Antes de comenzar", progreso fijo 0%), contadores duplicados de la campana y la marca repetida en 7 portales (ahora componente `PortalBrand`: logo + "Seguimiento de Titulación ISI"). Login rediseñado como tarjeta centrada (logo + h1 "Seguimiento de Titulación ISI"), `<title>` actualizado. Logos y paleta sin cambios.
- **Restaurado tras QA (revisor Claude):** "Marcar como leída" en el historial de la campana (todos los roles; se eliminó la vista muerta `notifications` de tutor/revisor); confirmación al cancelar el Formulario 1 con datos; avisos cortos (respuestas+archivo juntos, Formulario 1 solo lectura para admin, recuperación de contraseña, convocatoria pendiente de defensa); límite de archivo siempre visible.
- **Respaldo:** tag `respaldo-antes-limpieza-ui-2026-11-21` y rama `respaldo/antes-limpieza-ui` en GitHub (= `832e666`). Para volver: `git checkout respaldo-antes-limpieza-ui-2026-11-21` o redeploy del deploy anterior en Vercel.
- **Pruebas:** build OK; `e2e-full.js` 68/68; Playwright verificó login escritorio/móvil, marcar como leída (contador 9→8) y modal de cancelar. Datos QA borrados.

### 2026-11-21 · regresión E2E completa (commit 5c86e43)
- **Qué pasó:** simulación automatizada `.qa-mail/e2e-full.js` (Playwright MCP, local contra Neon): recorrido de todos los menús y pestañas de Admin, Estudiante, Tutor y Revisor, historial de notificaciones, alta de cuentas desde Admin (sin matrícula), Formulario 1 (carrera preseleccionada, mensaje de campos faltantes), tutoría, revisores, ronda observada + V2, documento privado + defensa privada, documento final + defensa pública + ratificación, cierre con confirmación y vistas finales.
- **Resultado:** 68/68 comprobaciones OK, 0 respuestas 5xx, 0 errores JS. Datos E2E borrados (0 `qa.*`).
- **Para repetir:** `node <scratchpad>/e2e-admin.mjs` (o crear admin temporal), API local en modo captura, ejecutar `.qa-mail/e2e-full.js` con `browser_run_code_unsafe`, luego `node .qa-mail/e2e-cleanup.mjs`.

### 2026-11-20 · simulación E2E de titulación + auditoría de persistencia
- **Qué pasó:** simulación completa en navegador (Playwright, local contra Neon): cuentas creadas desde Admin (estudiante, tutor, 2 revisores) → Formulario 1 → tutor acepta → admin asigna revisores y habilita → ronda 1 con observaciones de Revisor 2 → V2 con respuestas → ronda 2 aprobada → documento privado + defensa privada programada → aprobado → documento final + defensa pública → ratificado (APROBADO_INSTITUCIONAL) → admin cierra (FINALIZADO). Notificaciones llevan a la vista correcta en cada paso.
- **Decisión (usuario):** cualquier observación de cualquier evaluador devuelve el documento al estudiante (comportamiento vigente).
- **Bugs corregidos:** POST /api/admin/projects escribía el archivo solo en disco (500 en Vercel) → ahora bytea; `vercel.json` includeFiles agrega `20261027_retirar_rol_director_carrera.sql`; mensaje del tutor ignoraba el resultado de la ronda; mensaje del revisor no decía quién faltaba; textos "perfil" en fases de defensa (`reviewDocumentLabel`); nombres de archivo largos desbordaban; Cerrar/Anular proyecto sin confirmación; vista del estudiante cerrada mostraba "Fase 1" y Cierre sin ✓; carrera no preseleccionada en Formulario 1; se podían subir versiones de perfil/doc privado en fases posteriores (ahora 409 `documentSuperseded`); alcance <20 chars daba 500 por CHECK (ahora 422); objetivo específico obligatorio sin asterisco y mensaje genérico (ahora lista campos faltantes); anulación abría modal sin motivo.
- **Persistencia (auditoría Explore):** todo en Neon (sesiones, notificaciones, push, cola de correos, configuración, documentos bytea). Navegador solo guarda preferencias de push. 5 versiones antiguas de demo sin bytea y sin archivo local: irrecuperables (descarga da "no disponible").
- **QA revisor (vuelta final):** `canUploadVersion` de DOCUMENTO_PUBLICO alineado con `documentSuperseded`; la sesión entrega `program` resuelto desde `programByCareerCode` (SIS/INF), usado por el Formulario 1 y por la validación de POST /api/projects. Carrera nueva = agregarla a `programByCareerCode`.
- **Pruebas:** build + QA (`qa:tutor`, `qa:reviewer`, `qa:defenses`, `qa:admin-operations`, `qa:admin-users`, `qa:admin`) exit 0; Playwright verificó cada fix. Datos E2E borrados con `.qa-mail/e2e-cleanup.mjs` (259 filas, 0 `qa.*` restantes).

### 2026-11-20 · deploy manual + inicio configuración de correo
- **Qué pasó:** el push de `de13060` a `main` no disparó deploy en Vercel (webhook de la integración GitHub no reaccionó). Se desplegó manualmente con `vercel deploy --prod` desde `git archive de13060` (deploy `dpl_7Xs3DWCuS8ZnWM3YHWLC8kFUbBpj`, Ready). Cuenta Vercel `pedrofenalti2003-2199`, equipo `SeguimientoProyectosTitulacion`, proyecto `proyecto-perfiles-de-grado`, Production Branch `main`.
- **Nueva tarea pedida:** configuración de correo desde Admin + switch de comprobación por correo + aprobación admin de registros.
- **Decisiones (usuario):** proveedor = solo SMTP genérico (nodemailer). Comprobación OFF → todo autorregistro (estudiantes y docentes) queda pendiente hasta aprobación admin; cuentas creadas por admin entran directo. Comprobación ON → como hoy (confirma correo y entra; docentes siguen por Nuevos docentes). Activar envío real de `cola_correos_notificacion` con la cuenta configurada. Admin recibe notificación (app + push) por cada registro nuevo; vista de lista de registros pendientes.
- **Contrato tech-lead:** columnas `usuarios.registro_solicitado_en` / `registro_rechazado_en`; tabla `configuracion_sistema` (fila `correo`, jsonb); contraseña SMTP AES-256-GCM con `SETTINGS_ENCRYPTION_KEY`; worker de cola en `server/mail.mjs` (tras POST/PATCH y cron diario); notificación `REGISTRO_NUEVO` a admins; QA `qa:admin-settings` con `MAIL_TRANSPORT=capture`.
- **Decisiones (usuario, 2ª ronda):** clave generada y cargada por nosotros; correos atrasados de la cola se descartan al encender el envío; rechazo NO es definitivo (puede volver a registrarse con el mismo correo); QA contra producción aceptado.
- **Hecho:** `SETTINGS_ENCRYPTION_KEY` (32 bytes base64) agregada a `.env` local (ignorado por git) y a Vercel Production + Preview como sensitive.
- **Implementado (coder):** `server/mail.mjs` (AES-256-GCM, transporte SMTP/captura, worker de cola), endpoints `/api/admin/settings/email` (GET/PUT/test) y `/api/admin/registration-requests` (lista/approve/reject), switch de comprobación en register/resend/confirm/login, notificación `REGISTRO_NUEVO`, vistas Solicitudes y Configuración en AdminPortal. Rechazo reutilizable: re-registro con la misma fila (limpia `registro_rechazado_en`). Pruebas: build y qa:admin-settings, qa:admin-users, qa:admin, qa:pwa:worker con exit 0. Efecto colateral del QA en Neon: la cola tenía 93 correos PENDIENTE, ahora CANCELADO (el switch de notificaciones false a true los descarta por diseño).
- **Playwright (chairman):** login pendiente ON ("Confirma el enlace...") y OFF ("pendiente de aprobación"); notificación REGISTRO_NUEVO abre Solicitudes; guardar SMTP (contraseña cifrada `v1:` en BD, GET no la devuelve, placeholder "Configurada"); correo de prueba capturado; aprobar docente → asignación de roles; aprobar estudiante → login 200; rechazar con modal; pantalla post-registro OFF "Solicitud enviada" (bug corregido en vuelta 1); alta admin de estudiante sin matrícula. Evidencia en `.playwright-mcp/`.
- **QA (revisor Claude):** 1 alta (reenvío/confirm reactivaba cuentas desactivadas por admin — corregida), medias corregidas: backfill siempre, rechazo desactiva roles/estudiantes/docentes, middleware resuelve en `close`, presupuesto 45 s en el envío + `maxDuration: 60`, aviso de reintento; at-least-once documentado. Descartadas tras verificar BD: 0 cuentas legadas pendientes, `notificaciones.usuario_id` NOT NULL, UNIQUE(usuario_id, rol_id).
- **Matrícula (pedido extra):** se quitó del alta/edición de estudiantes en Admin y del autorregistro; `estudiantes.registro_universitario` NULL-able (DDL condicional, ya aplicado en Neon).
- **Pruebas finales:** build + 8 QA exit 0. Datos QA y fixtures `qa.browser.*` borrados; fila `configuracion_sistema.correo` eliminada (valores por defecto: comprobación ON, correos de notificación OFF).
- **Pendiente:** el usuario carga credenciales SMTP reales en Configuración y prueba el envío en producción.

### 2026-11-20 · registro admin + notificaciones
- **Qué pasó:** se validó el alta/edición de usuarios en Admin y el autorregistro; docentes ya no requieren código, carrera ni especialidad; se corrigieron destinos y botones de notificaciones.
- **Decisiones (usuario):** docente = nombres, apellidos, correo institucional y contraseña (Admin y autorregistro). Envío de correos de notificación fuera de alcance. Sin Linear. Pruebas contra Neon producción. QA con revisor Claude (sin membresía de Codex).
- **Decisiones (técnicas):** dominio obligatorio — ESTUDIANTE `@est.univalle.edu`, TUTOR/REVISOR/ADMINISTRADOR `@univalle.edu`. En PATCH se valida si cambia el correo o se agregan roles nuevos (las cuentas legadas fuera de dominio pueden desactivarse/reactivarse). Alta admin marca `email_confirmado_en = now()`. `docentes.carrera_id` y `codigo_docente` pasan a NULL-ables (DDL idempotente en `ensureRegistrationSchema`, solo si aún son NOT NULL; ya aplicado en Neon). UNIQUE de `codigo_docente` se mantiene.
- **Archivos cambiados:** `server/index.js`, `src/App.tsx`, `server/qa-admin-users.mjs`, `database/20261120_docentes_codigo_carrera_opcionales.sql` (historial), `.gitignore` (`.playwright-mcp/`), `handoff.md`.
- **Notificaciones corregidas:** `ROLES_DOCENTE_ASIGNADOS` con enlace; "Asignar roles" del Inicio admin abre Nuevos docentes; el admin sale del workspace al abrir notificaciones sin proyecto; botón "Abrir" en las vistas Notificaciones de Tutor/Revisor; contador de no leídas unificado con la campana; errores 4xx al cambiar de rol muestran el mensaje del servidor; un solo `loadPortal` por clic; subtítulo de Defensas del revisor; bucle de reintentos de `/api/admin/users` cuando falla.
- **Pruebas:** `npm run build` OK; los 7 QA con exit 0. Playwright MCP: autorregistro, alta admin (dominio inválido sin POST, tutor 201), Asignar roles, notificaciones admin (con/sin proyecto), Tutor (Invitaciones, Mis proyectos, Defensas), Revisor (Pendientes, Completados, Defensas), multirrol (cambio de rol + 1 GET dashboard), 403 con mensaje del servidor, `/?notification=<id>`. Evidencia en `.playwright-mcp/` (no versionada). Usuarios QA temporales borrados.
- **QA (revisor Claude):** 0 altas, 1 media (dominio en PATCH al agregar roles — corregida), bajas: variable sin uso (borrada), ALTER en cada arranque (ahora condicional), carga tras cambio de rol fallido (no corregida, baja).
- **Pendiente:** ver sección 6.

## 6. Pendientes y preguntas abiertas
- [ ] Probar envío real con SMTP del usuario en producción (solo probado en modo captura).
- [ ] Datos de demo: 5 versiones de documento sin archivo (irrecuperables); considerar marcarlas o borrarlas.
- [ ] Vistas de tutor/revisor muestran vacío (no "—") cuando el estudiante no tiene matrícula.
- [ ] Botón para activar push en escritorio (hoy solo móvil).
- [ ] Si falla `loadPortal` tras un cambio de rol exitoso, la UI queda en el portal anterior sin reintento.
- [ ] Datos legados: cuentas con dominio no institucional; 1 notificación `ROLES_DOCENTE_ASIGNADOS` con enlace NULL.

## 7. Riesgos conocidos
- `ensureRegistrationSchema()` ejecuta DDL/UPDATE contra producción en cada arranque en frío (incluye `fecha_limite = NULL` en rondas abiertas).
- Esquema base no versionado; migraciones sin registro; no se puede reconstruir la BD desde git.
- `20261027_retirar_rol_director_carrera.sql` se lee en runtime y no está en `includeFiles` de `vercel.json`.
- `pg.Pool` sin `max` ni pooler de Neon; límite de body de Vercel (~4.5 MB) menor que el de multer (10 MB).
- Seeds con contraseñas demo fijas; sin CI; rama `dev` desfasada de `main`.
- El `.env` local usa Neon producción: los QA locales escriben en la base real (`qa:admin-settings` cambia unos segundos la config real de correo y la restaura).
- Cola de correos: entrega at-least-once (posible duplicado si la función se corta entre envío y UPDATE).
- Push a `main` no dispara deploy en Vercel por la cuenta GitHub marcada; hasta que GitHub la reinstaure, cada cambio requiere deploy manual. Secretos `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID` quedaron creados en el repo (inofensivos; sin uso).

## 8. Próximo paso exacto
Decidir con el usuario el orden para atacar los riesgos de la sección 7 (sugerido: mover el DDL de arranque a migraciones versionadas).

> Nota 2026-11-28 (fin de sesión por límite de uso): QA de la Entrega 1 hecho; tanda de correcciones `0db7934` (recordatorios en rondas con compuerta, rechazo DAAP a todo el equipo, DAAP_CONFLICT en propuesta de tutor, apertura de ronda DAAP al asignar si está pendiente, textos/contraste). Pruebas y build OK; Playwright OK en los puntos de interfaz. Re-revisión del fix: limpia (11/11). Pendiente: prueba del usuario en local (http://localhost:5199, cuentas `qa.ui.*`, clave `QaUi2026!`), limpiar el fixture con `node <scratchpad>/ui-e1-cleanup.mjs`, y con OK del usuario push/merge/deploy. Luego Entrega 2.

- 2026-11-29: el usuario pidió ver la vista de Secretaría (aún no existe; es Entrega 3). Decisión del usuario: primero cerrar DAAP (Entrega 1) al 100% con QA completo, luego seguir con lo demás. QA completo en curso: suites `qa:*` + build y revisión de toda la rama ad71d8b..0db7934.
- 2026-11-29: QA completo E1. Suites: 12 PASS; 4 FAIL de entorno (qa:flow sin credenciales, qa:admin-settings sin modo captura, qa:neon-migration sin NEON_DATABASE_URL, qa:admin-operations frágil: cuenta 9 revisiones reales vencidas); qa:multirole-demo SKIP (usa cuenta demo real). Revisión de rama (opus): apto con condiciones, 0 Críticos/Altos, 3 Medios, 12 Bajos (`.superpowers/sdd/.../e1-full-qa-review.md`). Decisiones del usuario: invitación de tutor pendiente = amarillo; documento rechazado con corrección subida y pendiente = amarillo. Tanda final de correcciones en curso (M1-M3, B1-B5, B7-B9 y script qa-admin-operations); fuera: B6 cosmético, B10 preexistente, B11 sigue el plan.
- 2026-11-29: tanda final E1 aplicada en `2a17190` (12 puntos) y `c7c8e53` (vuelta 2: N4 rol DAAP con proyectos cerrados/anulados, N5 qa-admin-operations acotado al proyecto QA, N1 texto público sin fecha, N2 caso QA de Formulario 2, doble punto). Re-revisión: 12/12 cumplen; vuelta 2 revisada por el chairman (las dos consultas del recordatorio quedan acotadas). Pruebas: build, qa:daap, qa:tutor, qa:admin-users, qa:admin-operations, qa:timeline (23/23), qa:defenses, qa:reviewer OK. Playwright: M1, B9, B2 y doble punto OK; consola sin errores (solo 401 previos al login). Evidencia `.playwright-mcp/e1f-*`. Pendiente: prueba del usuario en local y OK para limpiar el fixture, push, merge y deploy. Riesgo conocido sin cambiar: cualquier API local con el `.env` de producción procesa recordatorios reales al arrancar.
- 2026-11-29: demo Playwright pedida por el usuario: qa.ui.daap llenó y aprobó el formulario DAAP de QA-UI-6 (10 criterios de formato SI, 10 de fondo BUENO, comentario). POST /api/daap/reviews/:id/decision 200, "Documento aprobado. Ya se puede programar la defensa privada."; tablero DAAP 0 pendientes / 5 emitidos; el estudiante ve "Aprobado por el DAAP; Administración programará la defensa." y el paso 4 en verde. Evidencia `.playwright-mcp/daap-form-*`.
- 2026-11-29: demo en el Chrome del usuario, ciclo completo con QA-UI-4: rojo (rechazado por DAAP) -> el estudiante sube V2 con respuesta a la observación -> amarillo "Pendiente de aprobación DAAP" -> qa.ui.daap llena el formulario y aprueba -> el admin programa la defensa para el 15 dic 2026 10:00 (aviso a participantes) -> el estudiante ve verde "Listo para la defensa". Detalles de UI vistos, sin corregir aún: (a) tras "Guardar nueva versión" la tarjeta del documento sigue en V1/"Observado" hasta recargar; (b) las observaciones del DAAP dicen "Observaciones del perfil" y "Ronda 1 · Perfil V1" en vez de documento privado; (c) en Defensas del admin, QA-UI-8 (rechazado por DAAP) dice "Pendiente de aprobación DAAP"; (d) tras aprobar, el tablero DAAP muestra el pendiente viejo ~3 s antes de pasar a "Proyectos revisados".
- 2026-11-29: detalles de la demo corregidos en `b62c570` (solo src/App.tsx): refresco de Documentos tras subir versión, etiquetas de observaciones por tipo de documento, tarjeta de Defensas con DAAP rechazado, portal DAAP/revisor/tutor sin vista vieja ("Guardando…"). build y qa:timeline OK. Playwright con QA-UI-8: los 4 puntos OK (V3 aparece sin recargar; "Observaciones del documento privado" / "Ronda 1 · Documento privado V1"; admin Defensas "Rechazado por el DAAP; el estudiante debe subir una versión corregida."; rechazo DAAP pasa de "Guardando…" a "Proyectos revisados" sin vista vieja). Evidencia `.playwright-mcp/e1v3-*`. Nota: guardar tarda ~4 s por la latencia de Neon desde local.
- 2026-11-29: OK del usuario para la Entrega 1. Fixture `qa.ui.*` / `QA-UI-*` borrado (0 proyectos, 0 usuarios restantes).
- 2026-11-29: push de `BranchPedro` y merge a `main` hechos (`f1ef109`). Deploy NO hecho en producción: la CLI de Vercel está logueada en otra cuenta (`pedrorolonfenalti675-7771`, no `pedrofenalti2003-2199`). El `vercel link` falló y el deploy creó por error un proyecto nuevo `deploy-f1ef109` en esa cuenta (https://deploy-f1ef109.vercel.app, sin variables de entorno, sin `.env`). Pendiente: que el usuario inicie sesión con la cuenta correcta, deploy a `proyecto-perfiles-de-grado`, y decidir si borrar el proyecto suelto.
- 2026-11-29: el usuario inició sesión en Vercel con `pedrofenalti2003-2199`. Deploy manual a Production desde `git archive f1ef109` (mismo commit que `main`), proyecto `proyecto-perfiles-de-grado`: `dpl_AyVr3qMGcmwXA6KaL2mLyaRAjPci` READY. Comprobación: web 200, `/api/health` 200 ok; `/api/auth/session`, `/api/daap/dashboard` y `/api/admin/defense-calendar` 401 sin sesión. Esquema DAAP presente en Neon (columnas es_daap/habilitar_con_defensa, estado PENDIENTE_APROBACION_DAAP, rol DAAP). Pendiente: el proyecto suelto `deploy-f1ef109` en la cuenta `pedrorolonfenalti675-7771` sigue existiendo (decisión del usuario). Siguiente: Entrega 2.
- 2026-11-29: Entrega 2, Tarea 7 (adjuntos en dictámenes + comentario general del tutor) en `eeb13c2` y `003696d`. Revisión: corregido 500 del tutor por multipart y nombres UTF-8. Pruebas qa:attachments/qa:tutor/qa:reviewer/qa:daap/build OK. Playwright: adjunto DAAP con nombre `corrección_ñ.pdf` guardado exacto y aviso al estudiante. Fixture UI recreado en la base (limpiar antes del deploy).
- 2026-11-29: Entrega 2, Tarea 8 (historial por versión en las vistas de estudiante, tutor, revisor/DAAP y admin; pendientes solo de la última ronda cerrada) en `8cc3b72`, `c199327`, `bfd0680`. Ruling del chairman: con la ronda abierta el estudiante no ve adjuntos, observaciones ni decisiones de esa ronda (ve "Dictamen emitido") y no puede descargar sus adjuntos. Pruebas: qa:history, qa:attachments, qa:daap, qa:tutor, qa:reviewer, qa:defenses, qa:timeline, build OK; qa:flow SKIP por entorno. Playwright OK en 1280 y 390 px. Entrega 2 lista para prueba del usuario; fixture `qa.ui.*` vivo en la base (limpiar antes del deploy).
- 2026-11-29: OK del usuario para la Entrega 2. Fixture `qa.ui.*` borrado (0/0). Cuenta DAAP de demostración creada a pedido del usuario: Lucía Fernández Vargas, `daap.lucia.fernandez@univalle.edu`, rol DAAP (docente), contraseña indicada por el usuario.
- 2026-11-29: deploy manual Entrega 2 a Production desde `git archive 0c7b5d5` (= `main`), cuenta `pedrofenalti2003-2199`: `dpl_DaMyKgf1HUoiQAAB6wNXuR8CXmBi` READY. Comprobación: web 200, `/api/health` 200; `/api/auth/session`, `/api/daap/dashboard`, `/api/projects/:id/history` 401 sin sesión; tabla `adjuntos_revision` presente en Neon. Siguiente: Entrega 3 (Secretaría).
- 2026-11-29: Entrega 3 (Secretaría) lista en local: Tarea 9 rol y portal de solo lectura con filtros (`c951519`, `064bceb`), Tarea 10 exportación Excel con exceljs 4.4.0 y 7 informes (`b3ca7d8`, `e229ad4`), Tarea 11 barrido de 36 rutas de escritura con sesión de Secretaría: 24 con 403 y 12 permitidas de cuenta propia (`5d6c6b2`), tablas sin palabras partidas (`b433720`). Revisiones de T9 y T10 aprobadas. Pruebas qa:secretary, qa:secretary-readonly, qa:admin, qa:admin-users, qa:defenses, build OK. Playwright OK a 1280 y 390 px. Cuenta de prueba `qa.ui.secretaria@univalle.edu` en la base (borrar antes del deploy).

- **2026-11-30 — Secretaría: buscador único (pedido del usuario).** El usuario vio el portal en local y pidió simplificar los filtros. Commit `020c390`: se quita el formulario de filtros; Proyectos, Estudiantes y Docentes muestran la tabla completa con un buscador arriba (sin mayúsculas ni tildes; código, nombre de proyecto, estudiante, tutor, revisores, DAAP, correo, matrícula). Excel exporta todo, sin filtros. El servidor sigue aceptando los filtros (sin cambios). Pruebas: build y `qa:secretary` OK. Playwright: búsqueda por código, nombre de proyecto, estudiante y docente (con y sin tildes) OK; "Ningún resultado para «…»" OK; se reinicia al cambiar de vista; 390 px sin desborde. Evidencia `.playwright-mcp/e3-search-*.png`. Pendiente: OK del usuario para push/merge/deploy.

- **2026-11-30 — Secretaría: un solo botón "Exportar Excel" (pedido del usuario).** Commit `adba4cb` + `fix` de alineación. En Proyectos, Estudiantes y Docentes hay un único botón junto al buscador que exporta exactamente las filas visibles (nuevas `POST /api/secretary/export/{proyectos,estudiantes,docentes}` con los ids; 422 `INVALID_FILTER` si la selección no es válida; permitidas en el barrido de solo lectura como export). Calendario: un botón que exporta las defensas del mes. Se quitan los botones Por estado/mes/año/defensas (las GET siguen en el servidor). Pruebas: build, `qa:secretary`, `qa:secretary-readonly` (24 con 403, 15 permitidas) OK. Playwright: búsqueda "veterinaria" exporta 1 fila, sin búsqueda 3, docentes "carla" 1; botón deshabilitado sin filas; 390 px sin desborde. Pendiente: OK del usuario para push/merge/deploy.

- **2026-11-30 — Aviso de adjunto también en aprobaciones (pedido del usuario).** Commit `37ade6e`: `roundHasAttachment` cuenta adjuntos de cualquier decisión; los avisos de cierre de ronda con aprobación (perfil, F3/F4, DAAP) agregan "La revisión incluye un archivo adjunto; descárgalo desde el historial del proyecto." Pruebas: build, `qa:daap`, `qa:reviewer` OK; caso nuevo `approved-notice` OK. **`qa:attachments` falla en `utf8-download`** (falta `filename*=UTF-8''` en nombres con tildes/ñ): pendiente de investigar si es regresión antes del deploy.
- **Demo en vivo (Chrome del usuario, datos QA-UI):** script `<scratchpad>/ui-profile-round.mjs` abrió ronda de perfil en QA-UI-1. Tutor aprobó con comentario y adjunto Word; R1 y R2 aprobaron; la ronda cerró. El estudiante qa.ui.est1 recibió "Sube tu documento para la defensa privada … La revisión incluye un archivo adjunto; descárgalo desde el historial del proyecto." y en Documentos → historial ve el adjunto del tutor (descarga 200, docx). Se ajustó la aserción del fixture para excluir qa.ui.secretaria.
- **2026-11-30 — Nombres de descarga con tildes/ñ.** Commit `265b71c`: helper `setDownloadName` envía `filename="<ascii>"` + `filename*=UTF-8''…` en descargas de versiones y adjuntos (`res.attachment` no pasa fallback a content-disposition 1.1.0, que entonces solo emite el nombre Latin-1). `content-disposition` 1.1.0 queda como dependencia directa, sin cambios en node_modules. Pruebas: build, `qa:attachments` (completo, en verde) y `qa:secretary` OK. Excel sigue con nombres ASCII `stit-*.xlsx`.
- **2026-11-30 — Historial en tarjetas de revisor y DAAP (pedido del usuario).** Commit `31be962`: `reviewCard` de ReviewerPortal lleva `VersionHistory` desplegable (pendientes y revisados, REVISOR y DAAP). Servidor sin cambios. Pruebas: build y `qa:history` OK. Chrome: qa.ui.r1 → Proyectos revisados → QA-UI-1 → historial muestra comentarios de los 3 y el adjunto del tutor. Nota: el enmascarado de ronda abierta solo aplica al estudiante; revisores/DAAP ven decisiones de otros con la ronda abierta (como ya pasaba en el formulario).
- **2026-11-30 — Dictamen observado muestra las observaciones.** Commit con `fix: mostrar las observaciones en el dictamen de revisor y DAAP`: el recuadro "N observación(es) registrada(s)" de las tarjetas de ReviewerPortal lista las observaciones y deja el comentario general como "Comentario: …" (antes solo mostraba el comentario). Build OK; verificado en Chrome como qa.ui.daap en QA-UI-4.
- **2026-11-30 — Entrega 3 aprobada por el usuario ("dale súbelo al main, a mi rama, al vercel").** Datos de prueba `qa.ui.*` / `QA-UI-*` borrados (0 restantes; cuenta demo DAAP Lucía intacta). Push de `BranchPedro`, fast-forward de `main` y deploy a producción desde el mismo commit.
- **2026-11-30 — Deploy Entrega 3.** `main` = `BranchPedro` = `1d6c560`. Producción `dpl_CTdP5QUEB7seFnZrnWHF4F6DpTnH` (https://proyecto-perfiles-de-grado.vercel.app), cuenta Vercel pedrofenalti2003-2199. Smoke: web 200, `/api/health` 200, `/api/secretary/*` (GET y POST export) 401 sin sesión, `/api/projects/:id/history` 401. exceljs y content-disposition se importan al inicio del módulo (health 200 = cargan en Vercel). Sin cuenta de Secretaría en producción: la descarga real de Excel no se probó allí.
