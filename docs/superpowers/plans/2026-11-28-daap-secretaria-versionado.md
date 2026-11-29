# DAAP, Secretaría, adjuntos de revisión e historial por versión: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agregar el rol DAAP con aprobación previa a la defensa privada, la habilitación por fecha de los Formularios 3/4, la línea de tiempo de 8 pasos con color, los adjuntos de revisión, el historial por versión y el rol Secretaría de solo lectura con exportación Excel.

**Architecture:** El DAAP es un tipo más de asignación (`asignaciones_proyecto.tipo = 'DAAP'`) y de ronda (`rondas_revision.es_daap = true`), así que reutiliza revisiones, observaciones, notificaciones y el portal del revisor (en modo DAAP). La ronda del tribunal se crea al programar la defensa y se marca con `rondas_revision.habilitar_con_defensa = true`. Así, la habilitación por fecha sale de `defensas_programadas.fecha_hora` y sigue a cualquier reprogramación. Las rondas viejas quedan en `false` y no tienen restricción. Lectura compartida (historial, descargas, adjuntos) en rutas `/api/projects/:projectId/*` con un único control `projectAccess`. Secretaría tiene rutas propias `GET /api/secretary/*`. Los middlewares de escritura existentes ya la rechazan porque comparan el rol activo exacto.

**Tech Stack:** Node 26 / Express 5 (`server/index.js`), PostgreSQL Neon (esquema `titulacion`, driver `pg`), multer (memoria), React 19 + Vite + TypeScript (`src/App.tsx`), `exceljs@4.4.0` (nueva, solo Entrega 3). Pruebas: scripts `server/qa-*.mjs` con `node:assert/strict` contra la API local.

**Spec:** `docs/superpowers/specs/2026-11-28-daap-secretaria-versionado-design.md` (aprobada). Leer también `handoff.md` (secciones 3, 5 y 7).

## Global Constraints

- No romper perfil, tutoría, revisión, defensas ni cierre. Los `qa:*` existentes se ajustan solo donde el flujo cambia a propósito (lista cerrada en la Tarea 12).
- Ningún dato existente se borra ni se reescribe. Las rondas del tribunal abiertas antes del despliegue siguen sin restricción de hora. Un proyecto con ronda del tribunal sobre el documento privado y sin ninguna ronda DAAP es **legado**: no se le exige DAAP.
- Migraciones: un archivo SQL idempotente por entrega en `database/` con fecha `20261128_*`. `ensureRegistrationSchema()` lo lee con `readFile`, como ya hace con `20261023_pwa_sessions.sql`. Se agrega a `includeFiles` de `vercel.json`. Catálogos con `INSERT ... ON CONFLICT DO NOTHING`.
- `.env` local = Neon **producción**. Cada QA crea solo datos `qa.*` (correos) / `QA-*` (códigos), los borra en `finally` y termina imprimiendo `Limpieza QA: {...}` con todos los conteos en 0. Antes de limpiar llama a `cancelDeliveries()` (patrón de `server/qa-defense-scheduling.mjs:192`).
- API para QA (terminal A, PowerShell): `$env:VAPID_PUBLIC_KEY='x'; $env:VAPID_PRIVATE_KEY='x'; node server/index.js`. Las claves inválidas desactivan el push a admins reales. Nunca usar `--watch`. Los QA se corren en la terminal B.
- Fechas y horas en `America/La_Paz` (UTC-4). La comparación "ya llegó la hora" usa `now()` de la base, no el reloj del cliente.
- Límite de adjunto: **4 MB** (`4 * 1024 * 1024` bytes), Word (.doc/.docx) o PDF, validado por firma de archivo.
- Secretaría: rol `SECRETARIA`, no combinable, correo `@univalle.edu`. DAAP: rol `DAAP`, combinable con TUTOR/REVISOR/ADMINISTRADOR, incompatible con ESTUDIANTE, correo `@univalle.edu`.
- En la interfaz, el `OBSERVADO` del DAAP se muestra como **Rechazado**. En la base se guardan los mismos valores de hoy (`APROBADO` / `OBSERVADO`).
- Commits en `BranchPedro`, mensaje convencional, **sin** `Co-Authored-By` ni atribución a modelos.
- `handoff.md` lo actualiza el chairman al cerrar cada entrega. El coder no lo toca.
- Textos visibles en español con tildes correctas.

### Contrato común (aplica a todas las tareas)
- **Proyecto:** STIT — Seguimiento de Titulación (Univalle), repo `ProyectoPerfilesDeGrado`, rama `BranchPedro`.
- **Issue de Linear:** N/A. El usuario decidió no usar Linear (`handoff.md` §4). La trazabilidad va en `handoff.md`.
- **Stack permitido:** el del encabezado. Las únicas dependencias nuevas permitidas son `exceljs@4.4.0` (Tarea 10) y ninguna otra.
- **Prohibido / fuera de alcance:** framework de tests unitarios, ORM, migraciones versionadas con herramienta, pooler, SMTP real, DAAP en documento público, cambios de diseño visual fuera de las vistas nuevas.
- **No tocar:** `server/mail.mjs`, `server/push-delivery.mjs`, `api/[...path].js`, `.env`, `database/*.sql` existentes, `.qa-mail/`.
- **Entrega del coder:** al terminar cada tarea, llenar el bloque "Entrega del coder" de `C:\Users\Peter\.claude\templates\contrato-tarea.md` (archivos, comando y salida, criterios, dudas) en su respuesta.

## Review Focus

1. **Formulario 3/4 a un minuto de la hora:** con `fecha_hora = now() + 1 min`, el dictamen responde 409 `DEFENSE_FORM_NOT_YET_ENABLED`. Con `now() - 1 min`, responde 200. Prueba en la Tarea 5 (paso 1, casos `gate-before` y `gate-after`).
2. **Reprogramar tras correcciones del tribunal:** la versión corregida no tiene aprobación DAAP propia, pero el PUT de programación privada responde 200 (regla "alguna versión"). Prueba en la Tarea 5 (caso `reschedule-after-tribunal-observation`).
3. **Proyecto legado:** tiene ronda del tribunal abierta creada sin DAAP. Puede programarse y reprogramarse, y el formulario no queda bloqueado por la hora. Prueba en la Tarea 5 (caso `legacy-project`).
4. **Adjunto en el borde:** exactamente 4 194 304 bytes es aceptado. 4 194 305 bytes responde 422 `ATTACHMENT_TOO_LARGE`. Un `.pdf` sin firma `%PDF-` responde 422 `ATTACHMENT_INVALID`, y en ningún caso se guarda la revisión. Prueba en la Tarea 7 (casos `size-limit` y `fake-pdf`).
5. **Exclusión DAAP con tutor solo invitado:** el docente con invitación de tutoría pendiente (`activo = false`, `fecha_fin IS NULL`) no puede ser DAAP. Asignar como tutor o revisor al DAAP vigente responde 422 `DAAP_CONFLICT`. Prueba en la Tarea 2 (casos `pending-tutor-as-daap` y `daap-as-reviewer`).

---

## Mapa de archivos

| Archivo | Responsabilidad | Tareas |
|---|---|---|
| `database/20261128_daap.sql` (nuevo) | Rol DAAP, estado `PENDIENTE_APROBACION_DAAP`, tipo de asignación DAAP, columnas `es_daap` y `habilitar_con_defensa` | 1 |
| `database/20261128_adjuntos_revision.sql` (nuevo) | Tabla `adjuntos_revision` | 7 |
| `database/20261128_secretaria.sql` (nuevo) | Rol SECRETARIA | 9 |
| `vercel.json` | `includeFiles` con los 3 SQL nuevos | 1, 7, 9 |
| `server/index.js` | Toda la lógica de servidor (el proyecto usa un solo archivo; no se divide) | 1-11 |
| `src/timeline.ts` (nuevo) | Función pura `projectTimelineState` y tipos `DefenseSchedule(s)` | 6 |
| `src/App.tsx`, `src/styles.css` | Portales y componentes | 1-10 |
| `server/qa-daap.mjs` (nuevo) | QA del flujo DAAP | 1-5 |
| `server/qa-timeline.mjs` (nuevo) | QA de la función pura de la línea | 6 |
| `server/qa-attachments.mjs`, `server/qa-history.mjs` (nuevos) | QA de Entrega 2 | 7, 8 |
| `server/qa-secretary.mjs`, `server/qa-secretary-readonly.mjs` (nuevos) | QA de Entrega 3 | 9-11 |
| `server/qa-defense-scheduling.mjs` | Ajuste intencional al flujo nuevo | 5 |
| `package.json` | Scripts `qa:daap`, `qa:timeline`, `qa:attachments`, `qa:history`, `qa:secretary`, `qa:secretary-readonly`; dependencia `exceljs` | 1, 6, 7, 8, 9, 10, 11 |

---

# ENTREGA 1 — DAAP, habilitación por fecha y línea de tiempo

### Task 1: Esquema DAAP y rol DAAP en autenticación y administración de usuarios

**Objetivo:** El rol `DAAP` existe, se asigna desde Administración y permite iniciar sesión y cambiar al portal DAAP.

**Contexto:** Spec §3 y §10. Decisión: un archivo SQL por entrega, leído en el arranque.

**Files:**
- Create: `database/20261128_daap.sql`
- Create: `server/qa-daap.mjs`
- Modify: `server/index.js` (constantes ~31; `sessionFromRequest` ~186-194; `requireReviewer` ~262 como patrón; `hasIncompatibleRoleCombination` ~309; `staffDomainMessage` ~323; `ensureRegistrationSchema` ~496; login ~2029-2052; `active-role` ~2100-2118; admin users ~2376, 2411, 2436, 2447, 2472, 2554, 2649, 2721; pending-teachers ~3013, 3075; `notificationRole` ~145)
- Modify: `vercel.json`, `package.json`, `src/App.tsx` (`RoleCode` ~40, `roleLabel` ~428, `notificationDestination` ~371-384, `AdminUserForm` ~2130, `PendingTeacherRoleForm` ~2173-2190), `src/styles.css` (`.role-daap`)
- No tocar: rutas de proyectos y revisiones (Tareas 2-5).

**Interfaces:**
- Consumes: N/A.
- Produces:
  - SQL: `titulacion.roles` fila `codigo = 'DAAP'`. `titulacion.estados_proyecto` fila `codigo = 'PENDIENTE_APROBACION_DAAP'`, nombre "Pendiente de aprobación DAAP", `permite_edicion_estudiante = false`. CHECK de `asignaciones_proyecto.tipo` (si existe) acepta `'DAAP'`. `rondas_revision.es_daap boolean NOT NULL DEFAULT false` y `rondas_revision.habilitar_con_defensa boolean NOT NULL DEFAULT false`.
  - JS: `supportedRoles = ['ESTUDIANTE', 'TUTOR', 'REVISOR', 'ADMINISTRADOR', 'DAAP']`, `teacherRoleCodes = ['TUTOR', 'REVISOR', 'DAAP']` (reemplaza los literales `['TUTOR', 'REVISOR']` de `needsTeacher`, pending-teachers y conteo de staff), `async function requireDaap(request, response, next)` (403 "Esta vista está disponible únicamente para el DAAP." si `rol_codigo !== 'DAAP' || !docente_id`).
  - Orden de roles en los `CASE`: `... WHEN 'ADMINISTRADOR' THEN 4 WHEN 'DAAP' THEN 5 WHEN 'SECRETARIA' THEN 6 ELSE 7`.
  - `notificationRole`: un enlace que empieza con `/daap` devuelve `'DAAP'`.
  - Front: `type RoleCode = 'ESTUDIANTE' | 'TUTOR' | 'REVISOR' | 'ADMINISTRADOR' | 'DAAP' | 'SECRETARIA'` (SECRETARIA queda declarado y se usa en la Tarea 9). `roleLabel('DAAP') = 'DAAP'`.

- [ ] **Step 1: Inspeccionar el catálogo real (solo lectura, producción)**

Run: `node -e "import('./server/database-config.mjs').then(async ({databaseConnectionOptions})=>{const pg=(await import('pg')).default;const p=new pg.Pool(databaseConnectionOptions());for(const t of ['roles','estados_proyecto'])console.log(t,(await p.query(\"SELECT column_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema='titulacion' AND table_name=$1 ORDER BY ordinal_position\",[t])).rows);console.log((await p.query(\"SELECT conname,pg_get_constraintdef(oid) d FROM pg_constraint WHERE conrelid IN ('titulacion.asignaciones_proyecto'::regclass,'titulacion.rondas_revision'::regclass,'titulacion.roles'::regclass)\")).rows);await p.end()})"`
Expected: columnas NOT NULL de `roles` y `estados_proyecto`, y la lista de constraints. Con eso se escriben los `INSERT`. Si un CHECK de `asignaciones_proyecto.tipo` enumera valores, el SQL lo recrea con `'DAAP'` dentro de un bloque `DO $$ ... $$`. El bloque solo actúa si `pg_get_constraintdef` no contiene `'DAAP'`.

- [ ] **Step 2: Escribir el QA que falla (`server/qa-daap.mjs`, sección `roles`)**

Estructura copiada de `server/qa-defense-scheduling.mjs` (createAccount, login, expect, cancelDeliveries, cleanup y verificación de restos con prefijo `qa.daap.` / `QA-DAAP-`). En `createAccount`, el rol `DAAP` también crea fila en `docentes`. Casos:
```js
// roles-admin-create: POST /api/admin/users {roles:['DAAP','REVISOR'], correo qa.daap.x@univalle.edu} -> 201
// roles-student-daap: POST /api/admin/users {roles:['ESTUDIANTE','DAAP']} -> 422
// roles-domain: POST /api/admin/users {roles:['DAAP'], correo @est.univalle.edu} -> 422
// roles-login: login de la cuenta DAAP -> 200 y session.user.roles incluye 'DAAP'
// roles-switch: POST /api/auth/active-role {role:'DAAP'} -> 200, user.role === 'DAAP'
// roles-pending-teacher: POST /api/admin/pending-teachers/:id/roles {roles:['DAAP']} -> 200
```
Agregar a `package.json`: `"qa:daap": "node server/qa-daap.mjs"`.

- [ ] **Step 3: Verificar que falla**

Run: `npm run qa:daap` (API arriba)
Expected: FAIL en `roles-admin-create` (422, el rol no está soportado).

- [ ] **Step 4: Implementar**

Escribir el SQL. Agregar a `ensureRegistrationSchema()`: `await pool.query(await readFile(new URL('../database/20261128_daap.sql', import.meta.url), 'utf8'))`. Agregar el archivo a `includeFiles` de `vercel.json` (patrón `database/{...}.sql`). Cambios en `server/index.js`:
- Las listas `IN (...)` de roles en sesión, login y dashboard admin ~3383 incluyen `'DAAP'`.
- Login y `active-role` aceptan `DAAP` solo con `d.id IS NOT NULL`.
- `hasIncompatibleRoleCombination` también es true para ESTUDIANTE + DAAP.
- El mensaje de dominio pasa a "El correo de Tutor, Revisor, DAAP o Administrador debe terminar en @univalle.edu.".
- Los enlaces de bienvenida (~2721, ~3075) llevan `/daap` cuando el único rol docente es DAAP.

En el front:
- `PendingTeacherRoleForm` ofrece DAAP.
- `AdminUserForm` trata DAAP como rol docente al excluir ESTUDIANTE.
- `notificationDestination` agrega `DAAP: '/daap'` al mapa de fallback y los destinos `'/daap' | '/daap/pendientes' | '/daap/revisados'`.

- [ ] **Step 5: Verificar que pasa**

Run: `npm run qa:daap` y `npm run qa:admin-users`
Expected: ambos exit 0, y `qa:daap` imprime `Limpieza QA: {"projects":0,"users":0}`.

- [ ] **Step 6: Commit**
```bash
git add database/20261128_daap.sql server/index.js server/qa-daap.mjs vercel.json package.json src/App.tsx src/styles.css
git commit -m "feat: rol DAAP y esquema base del flujo DAAP"
```

**Criterios de aceptación:**
- [ ] Arranque en frío dos veces seguidas sin error (idempotencia).
- [ ] DAAP se puede asignar en alta, edición y "Nuevos docentes", y se rechaza con ESTUDIANTE o con un correo fuera de dominio.
- [ ] Una cuenta multirrol cambia a DAAP desde el selector.

**Fuera de alcance:** portal DAAP (Tarea 4), asignación por proyecto (Tarea 2).

---

### Task 2: Asignación DAAP por proyecto con exclusión en ambos sentidos

**Objetivo:** Administración asigna o reasigna el DAAP de cada proyecto. El servidor impide que el DAAP sea tutor o revisor del mismo proyecto, en ambos sentidos.

**Contexto:** Spec §3. Decisión: el tipo de asignación es `'DAAP'` en `asignaciones_proyecto` (activo al asignar, sin invitación). Reutiliza `replaceProjectAssignment` y `transferPendingReview`.

**Files:**
- Modify: `server/index.js`: `replaceProjectAssignment` ~1463-1561 (rama DAAP), `PUT /api/admin/projects/:projectId/assignments` ~3731, `PUT .../reviewers` ~3787, `GET /api/admin/projects/:projectId` ~3606 (staff con DAAP) y ~3624 (orden de asignaciones: DAAP en 4.º lugar), nueva ruta `PUT /api/admin/projects/:projectId/daap`
- Modify: `src/App.tsx` (`AdminStaff.roles` ~240, `AdminProjectWorkspace` ~1768: selector DAAP y aviso)
- Test: `server/qa-daap.mjs` (sección `assignment`)

**Interfaces:**
- Consumes: Tarea 1 (`'DAAP'` en roles y tipos, `teacherRoleCodes`).
- Produces:
  - `PUT /api/admin/projects/:projectId/daap` body `{ daapId: uuid /* docentes.id */ }`. Respuestas:
    - 200 `{ message, changed: 0|1, roundOpened: boolean }`
    - 404 si el proyecto no existe
    - 409 si está `ANULADO`/`FINALIZADO`
    - 422 si falta el rol DAAP
    - 422 `{ code: 'DAAP_CONFLICT', message: 'El DAAP del proyecto no puede ser su tutor ni uno de sus revisores.' }`
  - Tutor y revisores: 422 `{ code: 'DAAP_CONFLICT', message: 'Este docente es el DAAP del proyecto; no puede ser su tutor ni revisor.' }`.
  - `async function activeDaapAssignment(databaseClient, projectId) → { id, docente_id, usuario_id, correo } | null`.
  - "Tutor" para la exclusión = asignación `TUTOR` con `fecha_fin IS NULL`, activa **o** invitación pendiente.
  - `replaceProjectAssignment` con `type: 'DAAP'`:
    - inserta `activo = true` con `motivo_cambio = 'DAAP asignado por Administración.'`;
    - transfiere la revisión `PENDIENTE` de la ronda DAAP abierta (`es_daap AND cerrada_en IS NULL`);
    - notifica al DAAP nuevo con tipo `DAAP_ASIGNADO` (enlace `/daap`) o, si hubo transferencia, `DAAP_REVISION_REASIGNADA` (enlace `/daap/pendientes`).
  - `roundOpened`: si el proyecto está en `PENDIENTE_APROBACION_DAAP` y no hay ronda abierta en el documento privado, llama a `openDaapRound` (Tarea 3) sobre la última versión. **En esta tarea `roundOpened` siempre es `false`.** La Tarea 3 conecta la llamada.
  - Detalle admin: `staff[].roles` puede incluir `'DAAP'`. `assignments[].type` puede ser `'DAAP'`.

- [ ] **Step 1: Escribir el QA que falla (sección `assignment`)**

El fixture usa SQL directo: proyecto en `DOCUMENTO_PRIVADO`, tutor activo, R1, R2, docente D (rol DAAP), docente D2 (rol DAAP) y docente T2 (roles TUTOR + DAAP, invitado como tutor de otro proyecto). Casos:
```js
// assign-ok: PUT /daap {daapId:D} -> 200, changed 1; fila asignaciones_proyecto tipo 'DAAP' activo; notificación DAAP_ASIGNADO a D con enlace '/daap'
// assign-same: repetir -> 200, changed 0
// daap-is-tutor: PUT /daap {daapId: tutorActual} -> 422 code DAAP_CONFLICT
// pending-tutor-as-daap: invitar T2 como tutor (PUT /assignments) y luego PUT /daap {daapId:T2} -> 422 DAAP_CONFLICT
// daap-as-reviewer: PUT /reviewers {reviewer1Id: D, reviewer2Id: R2} -> 422 DAAP_CONFLICT
// daap-as-tutor: PUT /assignments {tutorId: D} -> 422 DAAP_CONFLICT
// reassign-transfer: insertar por SQL una ronda es_daap abierta con revisión PENDIENTE de D; PUT /daap {daapId:D2} -> 200; la misma revisión (mismo id) apunta ahora a la asignación de D2; la asignación de D queda activo=false y fecha_fin no nula; notificación DAAP_REVISION_REASIGNADA a D2
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:daap`. Expected: FAIL en `assign-ok` (404, la ruta no existe).

- [ ] **Step 3: Implementar**

Agregar la ruta y `activeDaapAssignment`. La validación de exclusión corre dentro de la transacción, después de `lockedProject`. En el front: selector "DAAP" en el panel de responsables del workspace admin. Muestra docentes con rol DAAP y excluye al tutor y los revisores vigentes. Si `defenses.private.daapAssigned` es false y la fase es `DOCUMENTO_PRIVADO`, aparece el aviso "Falta asignar DAAP". El campo llega en la Tarea 3; mientras tanto el aviso usa `assignments.some(a => a.type === 'DAAP' && a.active)`.

- [ ] **Step 4: Verificar que pasa** — Run: `npm run qa:daap` y `npm run qa:admin-operations`. Expected: exit 0 y limpieza en 0.

- [ ] **Step 5: Commit**
```bash
git add server/index.js server/qa-daap.mjs src/App.tsx
git commit -m "feat: asignación de DAAP por proyecto con exclusión de tutor y revisores"
```

**Criterios de aceptación:** los 7 casos pasan. Una reasignación con ronda abierta conserva la misma ronda y la misma versión. **Fuera de alcance:** apertura de la ronda (Tarea 3).

---

### Task 3: Carga del documento privado abre la ronda DAAP

**Objetivo:** Al subir el documento privado, el proyecto pasa a `PENDIENTE_APROBACION_DAAP` y se abre una ronda solo con el DAAP. Si no hay DAAP, se avisa "Falta asignar DAAP". Las correcciones tras el tribunal siguen yendo al tribunal.

**Contexto:** Spec §2 (pasos 1-4, decisiones del chairman), §6 y §10 (proyectos en curso).

**Files:**
- Modify: `server/index.js`:
  - `defenseDocumentsJoin` ~771 y las 7 consultas que lo usan (~3472, 3582, 4454, 4903, 4984, 5407, 5526), agregando a su SELECT `defense_documents.daap_estado, defense_documents.daap_asignado`;
  - `defenseSchedulesPayload` ~752;
  - `POST /api/documents/:documentId/versions` ~5949-6173;
  - `GET /api/documents` `canUploadVersion` ~5895;
  - `scheduleDaapReview` y `openDaapRound` (nuevas, junto a `schedulePrivateDefenseReview` ~1065);
  - `notifyProjectParticipants` (nueva);
  - tutor `formulario2` ~4755-4756 y tutor dashboard `review_summary` ~4488 (excluir `es_daap`);
  - recordatorio de revisión ~932 (enlace DAAP);
  - `PUT .../daap` (conectar `openDaapRound`).
- Test: `server/qa-daap.mjs` (sección `upload`)

**Interfaces:**
- Consumes: Tareas 1 y 2 (`activeDaapAssignment`, `replaceProjectAssignment` DAAP).
- Produces:
  - `defenses.private.daapStatus: 'PENDIENTE' | 'OBSERVADO' | 'APROBADO' | 'NO_APLICA' | null` y `defenses.private.daapAssigned: boolean` en **todos** los payloads con `defenses`. Semántica de `daap_estado` (el SQL vive en `defenseDocumentsJoin`, única fuente), en este orden:
    1. sin versión del documento privado → `NULL`;
    2. alguna revisión `APROBADO` en ronda `es_daap` del documento privado → `'APROBADO'`;
    3. existe ronda `es_daap` → decisión de la revisión de la ronda `es_daap` más reciente (`'PENDIENTE'` u `'OBSERVADO'`);
    4. existe ronda no DAAP en el documento privado → `'NO_APLICA'` (legado);
    5. si no → `'PENDIENTE'` (subido sin DAAP asignado).
  - `daap_asignado` = existe asignación `DAAP` activa con `fecha_fin IS NULL`.
  - `async function privateDaapStatus(databaseClient, projectId) → Promise<string | null>`: hace `SELECT defense_documents.daap_estado FROM titulacion.proyectos p ${defenseDocumentsJoin('p')} WHERE p.id = $1`.
  - `async function privateUploadMode(databaseClient, documentId) → 'DAAP' | 'TRIBUNAL_CORRECTION' | 'DAAP_APPROVED_LOCKED'`, según la ronda más reciente del documento (por `fecha_solicitud`):
    - ninguna, o `es_daap` con `OBSERVADO` → `'DAAP'`;
    - `es_daap` con `APROBADO` → `'DAAP_APPROVED_LOCKED'`;
    - no DAAP y cerrada → `'TRIBUNAL_CORRECTION'`.
  - `async function openDaapRound(databaseClient, { project, documentId, versionId, versionNumber, assignment, session }) → roundId`:
    - inserta en `rondas_revision` con `es_daap = true`, `habilitar_con_defensa = false`, fase `DOCUMENTO_PRIVADO` y `numero_ronda = max(documento) + 1`;
    - inserta una sola fila en `revisiones` para `assignment.id`;
    - notifica al DAAP con tipo `DAAP_REVISION_ASIGNADA` (enlace `/daap/pendientes`), mensaje "Tienes pendiente la aprobación del documento de defensa privada V{n} del proyecto {código}.".
  - `async function scheduleDaapReview(databaseClient, { project, documentId, versionId, versionNumber, session }) → { scheduled: boolean, roundId: string | null, reason: 'daap-missing' | null }`:
    - `recordProjectStatus` a `PENDIENTE_APROBACION_DAAP` / `DOCUMENTO_PRIVADO`;
    - `openDaapRound` si hay DAAP;
    - avisos de tipo `DOCUMENTO_PRIVADO_PENDIENTE_DAAP` a estudiante (enlace `/documentos`, "Tu documento V{n} quedó pendiente de aprobación DAAP. La defensa privada no se puede programar hasta que el DAAP lo apruebe."), tutor (`/tutor/proyectos`), revisores (`/revisor`) y admins (`/admin`). El texto a admins agrega " Falta asignar DAAP." si no hay DAAP.
  - `async function notifyProjectParticipants(databaseClient, { projectId, audiences, type, title, message, links, emailStudent = false })`:
    - `audiences ⊆ ['STUDENT','TUTOR','REVIEWERS','DAAP','ADMINS']`, `links: Partial<Record<audience, string>>`;
    - deduplica por `usuario_id`;
    - `ADMINS` = usuarios activos con rol ADMINISTRADOR activo.
  - Carga de una versión del documento privado:
    - `'DAAP'` → `scheduleDaapReview`;
    - `'TRIBUNAL_CORRECTION'` → `schedulePrivateDefenseReview` actual (sin cambios de comportamiento);
    - `'DAAP_APPROVED_LOCKED'` → 409 `{ code: 'DAAP_APPROVED_LOCKED', message: 'El DAAP ya aprobó este documento; la versión aprobada es la que se defiende.' }`, sin crear versión.
  - Mensaje 201 en modo DAAP: "Se registró la versión {n} y quedó pendiente de aprobación DAAP.".
  - `canUploadVersion` es false también cuando el modo es `DAAP_APPROVED_LOCKED`.
  - Al asignar el DAAP: `PUT .../daap` llama a `openDaapRound` cuando `estado_codigo = 'PENDIENTE_APROBACION_DAAP'` y no hay ronda abierta en el documento privado. Entonces `roundOpened: true`.
  - Las consultas de "ronda actual" del tutor (`round_id`, `document_type`, `review_summary`) filtran `NOT rr.es_daap`. El recordatorio usa `/daap/pendientes` cuando `assignment_type = 'DAAP'`.

- [ ] **Step 1: Escribir el QA que falla (sección `upload`)**

Usa `uploadVersion` como en `qa-defense-scheduling.mjs:273`. Casos:
```js
// upload-no-daap: proyecto en DOCUMENTO_PRIVADO sin DAAP; subir V1 -> 201; estado PENDIENTE_APROBACION_DAAP; 0 rondas; aviso a admin contiene 'Falta asignar DAAP'; aviso al estudiante contiene 'pendiente de aprobación DAAP'; bootstrap.project.defenses.private => {daapStatus:'PENDIENTE', daapAssigned:false}
// upload-blocked-while-pending: subir otra versión -> 403 (estado no editable); sigue 1 versión
// assign-opens-round: PUT /daap -> roundOpened true; 1 ronda es_daap abierta sobre V1 con 1 revisión PENDIENTE del DAAP; notificación DAAP_REVISION_ASIGNADA con 'V1'
// tutor-not-in-daap-round: POST /api/tutor/projects/:id/formulario2 -> 409 y la ronda DAAP sigue con exactamente 1 revisión
// upload-with-daap: segundo proyecto con DAAP ya asignado; subir V1 -> ronda DAAP abierta al instante; avisos DOCUMENTO_PRIVADO_PENDIENTE_DAAP a estudiante, tutor, R1, R2 y admin (cada uno 1)
// locked-after-approval: por SQL marcar la revisión DAAP APROBADO y cerrar la ronda; subir -> 409 code DAAP_APPROVED_LOCKED; GET /api/documents canUploadVersion false
// tribunal-correction: por SQL crear ronda no DAAP cerrada con OBSERVADO y observación ABIERTA; subir con respuestas -> 201; se abre ronda no DAAP (es_daap false) con 3 revisiones
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:daap`. Expected: FAIL en `upload-no-daap` (estado `EN_DOCUMENTO_PRIVADO`).

- [ ] **Step 3: Implementar** según Interfaces.

- [ ] **Step 4: Verificar que pasa** — Run: `npm run qa:daap`, `npm run qa:tutor`, `npm run qa:reviewer`. Expected: los 3 con exit 0. `qa:defenses` puede fallar hasta la Tarea 5. Es el cambio intencional y queda anotado en la entrega del coder.

- [ ] **Step 5: Commit**
```bash
git add server/index.js server/qa-daap.mjs src/App.tsx
git commit -m "feat: el documento privado pasa por aprobación DAAP antes del tribunal"
```

**Criterios de aceptación:** los 7 casos pasan, cada aviso dice V{n} y ningún proyecto legado cambia de estado. **Fuera de alcance:** dictamen del DAAP (Tarea 4), programación (Tarea 5).

---

### Task 4: Portal DAAP y dictamen

**Objetivo:** El DAAP ve Pendientes y Revisados, descarga la versión y aprueba o rechaza con el formulario del perfil (formato y fondo).

**Contexto:** Spec §2 (paso 3), §3 (portal) y §6. Decisión: el portal DAAP es `ReviewerPortal` con `mode: 'DAAP'`. El dashboard DAAP devuelve la misma forma que `ReviewerDashboard`. Descarga y acceso con `projectAccess`, que la Tarea 8 reutiliza.

**Files:**
- Modify: `server/index.js`:
  - nuevas `GET /api/daap/dashboard`, `POST /api/daap/reviews/:reviewId/decision`, `GET /api/projects/:projectId/documents/:documentId/download`;
  - `projectAccess` y `requireProjectAccess` (nuevas, junto a `requireAdministrator` ~276).
- Modify: `src/App.tsx`:
  - `ReviewerReview.assignmentType` admite `'DAAP'`;
  - `ReviewerPortal` ~1579 recibe la prop `mode`;
  - `loadPortal` ~2797 (rama DAAP);
  - `ReviewProgress` ~1153 (etiqueta DAAP);
  - `projectStatusPresentation` (estado `PENDIENTE_APROBACION_DAAP`).
- Test: `server/qa-daap.mjs` (sección `decision`)

**Interfaces:**
- Consumes: Tarea 3 (`openDaapRound`, `notifyProjectParticipants`, `es_daap`).
- Produces:
  - `async function projectAccess(databaseClient, session, projectId) → Promise<boolean>`:
    - `ADMINISTRADOR` (y `SECRETARIA` desde la Tarea 9) → el proyecto existe;
    - `ESTUDIANTE` → `proyecto_estudiantes` activo con `session.estudiante_id`;
    - `TUTOR` | `REVISOR` | `DAAP` → asignación activa con `fecha_fin IS NULL` de `session.docente_id` con tipo `['TUTOR']` | `['REVISOR_1','REVISOR_2']` | `['DAAP']`.
  - `requireProjectAccess` = sesión + `projectAccess` sobre `request.params.projectId`. Devuelve 401 sin sesión y 403 `{ code: 'PROJECT_ACCESS_DENIED', message: 'No tienes acceso a este proyecto.' }`.
  - `GET /api/projects/:projectId/documents/:documentId/download?version=<uuid>`: la última versión si no se indica. Usa `sendStoredDocument`. 404 si el documento no es del proyecto.
  - `GET /api/daap/dashboard` (`requireDaap`) → `{ user, summary: { pending, completed }, pendingReviews: ReviewerReview[], completedReviews: ReviewerReview[], defenseProjects: [], notifications, unreadCount }`.
    - Pendientes: asignación DAAP activa, revisión `PENDIENTE` y ronda abierta.
    - Revisados: revisiones decididas de cualquier asignación DAAP del docente.
    - `profile.type = 'DOCUMENTO_PRIVADO'`, `assignmentType = 'DAAP'`, `canSubmit` = pendiente y ronda abierta.
  - `POST /api/daap/reviews/:reviewId/decision` (`requireDaap`) con body igual al del revisor de perfil: `{ decision: 'APROBADO'|'OBSERVADO', generalComment, observations: string[], formatCriteria /* reviewFormatCriteria, SI|NO */, backgroundCriteria /* reviewBackgroundCriteria, MALO|REGULAR|BUENO */ }`. Validaciones y mensajes iguales a `/api/reviewer/reviews/:reviewId/decision` ~5076-5141. Rechazar exige al menos una observación. Efectos:
    - Cierra la ronda y guarda criterios y observaciones.
    - `APROBADO`:
      - cierra las observaciones `RESPONDIDA` de esa versión (igual que ~5189);
      - `recordProjectStatus` a `EN_DOCUMENTO_PRIVADO` / `DOCUMENTO_PRIVADO`;
      - avisa `DAAP_APROBADO` a STUDENT/TUTOR/REVIEWERS/ADMINS: "El DAAP aprobó la versión V{n} del documento de defensa privada de {código}. Ya se puede programar la defensa.".
    - `OBSERVADO`:
      - `recordProjectStatus` a `OBSERVADO` / `DOCUMENTO_PRIVADO`;
      - avisa `DAAP_OBSERVADO` (estudiante con `emailStudent: true`, enlace `/documentos`): "El DAAP rechazó la versión V{n} del documento de defensa privada de {código}. Revisa las observaciones y sube una versión corregida.".
    - Errores: 404 si la revisión no es del DAAP en sesión o la ronda no es `es_daap`; 409 si está cerrada o ya decidida.
  - Front: `ReviewerPortal({ ..., mode = 'REVISOR' }: { ...; mode?: 'REVISOR' | 'DAAP' })`. En modo DAAP:
    - URL de dictamen `/api/daap/reviews/${id}/decision`;
    - matrices de perfil siempre (se fuerza `isPrivateDefense = isPublicDefense = false`);
    - botón "Rechazar" en lugar de "Devolver con observaciones", y la decisión `OBSERVADO` se muestra como "Rechazado";
    - sin pestaña Defensas;
    - descarga por la ruta genérica;
    - destinos `/daap/pendientes` y `/daap/revisados` en lugar de `/revisor/*`.

- [ ] **Step 1: Escribir el QA que falla (sección `decision`)**
```js
// dashboard: GET /api/daap/dashboard como DAAP -> pendingReviews contiene el proyecto con assignmentType 'DAAP' y canSubmit true
// dashboard-forbidden: GET /api/daap/dashboard como REVISOR -> 403
// download: GET /api/projects/:id/documents/:docId/download como DAAP -> 200; como estudiante de otro proyecto -> 403 code PROJECT_ACCESS_DENIED
// reject-needs-observation: OBSERVADO sin observaciones -> 422
// reject: OBSERVADO con 1 observación -> 200; estado OBSERVADO; daapStatus 'OBSERVADO'; DAAP_OBSERVADO al estudiante con 'V1' y fila en cola_correos_notificacion
// resubmit: estudiante sube V2 respondiendo la observación -> nueva ronda es_daap sobre V2 (numero_ronda 2), estado PENDIENTE_APROBACION_DAAP
// approve-criteria: APROBADO con un criterio 'NO' -> 422
// approve: APROBADO con criterios SI/BUENO -> 200; estado EN_DOCUMENTO_PRIVADO; daapStatus 'APROBADO'; DAAP_APROBADO a estudiante, tutor, R1, R2, admin; contiene 'Ya se puede programar la defensa'
// double-decision: repetir -> 409
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:daap`. Expected: FAIL en `dashboard` (404).

- [ ] **Step 3: Implementar** según Interfaces.

- [ ] **Step 4: Verificar que pasa** — Run: `npm run qa:daap`, `npm run qa:reviewer`, `npm run build`. Expected: exit 0 y build sin errores de TypeScript.

- [ ] **Step 5: Commit**
```bash
git add server/index.js server/qa-daap.mjs src/App.tsx src/styles.css
git commit -m "feat: portal DAAP con aprobación o rechazo del documento privado"
```

**Criterios de aceptación:** los 9 casos pasan y el portal DAAP renderiza Pendientes y Revisados (lo verifica el chairman con Playwright). **Fuera de alcance:** adjunto (Tarea 7), historial (Tarea 8).

---

### Task 5: Bloqueo de programación, ronda del tribunal al programar y habilitación por fecha

**Objetivo:** El servidor no deja programar la defensa privada sin DAAP. La ronda del Formulario 3/4 nace al programar y solo acepta dictámenes desde la fecha y hora de la defensa. Las rondas viejas y los proyectos legados siguen como antes.

**Contexto:** Spec §2 (paso 5 y propuestas/decisiones del chairman) y §10. Decisión "ronda nueva vs vieja": `habilitar_con_defensa = true` solo en rondas creadas al programar. Las demás son `false` (default del ALTER).

**Files:**
- Modify: `server/index.js`:
  - `schedulePrivateDefenseReview` ~1065 y `schedulePublicDefenseReview` ~1146 (opción `gateByDefense`);
  - `ensureTribunalRoundForDefense` y `defenseFormAvailability` (nuevas);
  - `PUT .../defense-schedules/:defenseType` ~4027-4203;
  - carga de documento público ~6128;
  - tutor `formulario2` ~4767;
  - revisor decision ~5112;
  - tutor dashboard ~4401;
  - revisor dashboard ~4866 (`formAvailableFrom`, `canSubmit`);
  - `GET /api/admin/defenses/:defenseType` ~3446.
- Modify: `src/App.tsx` (`DefenseScheduleStatus` ~872, `AdminDefensesPanel` ~1928, formularios de tutor ~1493 y revisor ~1751: deshabilitar con "Disponible desde {fecha}")
- Modify: `server/qa-defense-scheduling.mjs` (ajuste intencional)
- Test: `server/qa-daap.mjs` (sección `schedule`)

**Interfaces:**
- Consumes: Tarea 3 (`privateDaapStatus`), Tarea 4 (aprobación DAAP).
- Produces:
  - Programación privada: tras validar fecha y documento, si `privateDaapStatus` no está en `('APROBADO','NO_APLICA')` → 409 `{ code: 'DAAP_APPROVAL_REQUIRED', message: 'La defensa privada se puede programar cuando el DAAP apruebe el documento.' }`. La programación pública no cambia sus reglas.
  - `schedulePrivateDefenseReview` / `schedulePublicDefenseReview(databaseClient, { ..., gateByDefense = false })`: con `true` insertan `habilitar_con_defensa = true` y **no** emiten `DEFENSA_*_ASIGNADA`. Con `false` se comportan exactamente como hoy.
  - `async function ensureTribunalRoundForDefense(databaseClient, { project, defenseType, session }) → { created: boolean, roundId: string | null }`: se llama dentro de la transacción del PUT, después del upsert. Toma el documento del tipo y su última versión. Crea la ronda con `gateByDefense: true` solo si se cumplen las tres condiciones:
    - no hay ronda abierta en el documento;
    - la última versión no tiene ronda no DAAP;
    - (solo privada) la última versión tiene ronda DAAP `APROBADO`.
    Reprogramar no crea otra ronda.
  - Carga del documento público:
    - si la ronda no DAAP más reciente del documento público está cerrada con `OBSERVADO`/`RECHAZADO` → `schedulePublicDefenseReview` como hoy (corrección tras defensa, sin restricción de hora);
    - si no, no se abre ronda: el estado sigue en `EN_DOCUMENTO_PUBLICO`, se avisa con `DOCUMENTO_PUBLICO_SUBIDO` a TUTOR/REVIEWERS/ADMINS ("El estudiante subió el documento final V{n} de {código}. Administración programará la defensa pública.") y el mensaje 201 es "Se registró la versión {n} del documento final. Administración programará la defensa pública.".
  - `async function defenseFormAvailability(databaseClient, roundId) → { enabled: boolean, availableFrom: Date | null }`:
    - `habilitar_con_defensa = false` → `{ enabled: true, availableFrom: null }`;
    - si no, `fecha_hora` de `defensas_programadas` del proyecto con tipo `PRIVADA` (documento privado) o `PUBLICA` (público), y `enabled = fecha_hora <= now()`.
  - Tutor `formulario2` y revisor decision: si `!enabled` → 409 `{ code: 'DEFENSE_FORM_NOT_YET_ENABLED', availableFrom, message: 'El formulario se habilita desde la fecha y hora de la defensa.' }`.
  - Dashboards:
    - `TutorAssignment.formAvailableFrom: string | null`;
    - `ReviewerReview.formAvailableFrom: string | null`;
    - `canSubmit` del revisor es false mientras no llegue la hora.
  - Avisos de defensa programada:
    - destinatarios: se agrega el DAAP activo (enlace `/daap`);
    - al mensaje se le agrega " El Formulario 3 se habilita desde esa fecha y hora." (privada) o " El Formulario 4 se habilita desde esa fecha y hora." (pública).
    - Decisión: no hay aviso en el cron al llegar la hora (opcional en la spec §6).
  - `AdminDefenseProject` y `DefenseSchedule.private` ya traen `daapStatus`. El botón Programar privada queda deshabilitado con el texto "Pendiente de aprobación DAAP" si `daapStatus` no está en APROBADO/NO_APLICA.

- [ ] **Step 1: Escribir el QA que falla (sección `schedule`)**
```js
// blocked-without-daap: proyecto con V1 subido y DAAP pendiente; PUT schedule PRIVATE slot futuro -> 409 code DAAP_APPROVAL_REQUIRED; 0 filas en defensas_programadas
// schedule-creates-round: tras aprobación DAAP; PUT -> 200; 1 ronda no DAAP abierta sobre la versión aprobada, habilitar_con_defensa true, 3 revisiones; 0 avisos DEFENSA_PRIVADA_ASIGNADA; DEFENSA_PRIVADA_PROGRAMADA llega a estudiante, tutor, R1, R2 y DAAP, con 'Formulario 3'
// reschedule-no-duplicate: PUT con otro slot futuro -> 200; sigue 1 sola ronda del tribunal
// gate-before: UPDATE defensas_programadas SET fecha_hora = now() + interval '1 minute'; dictamen R1 -> 409 code DEFENSE_FORM_NOT_YET_ENABLED con availableFrom; tutor formulario2 -> 409 mismo code; dashboard revisor canSubmit false
// gate-after: fecha_hora = now() - interval '1 minute'; dictamen R1 observado -> 200; tutor y R2 aprueban -> ronda cerrada con observaciones, estado OBSERVADO
// reschedule-after-tribunal-observation: estudiante sube V corregida (ronda no DAAP, habilitar_con_defensa false, sin bloqueo de hora); PUT schedule PRIVATE nuevo slot futuro -> 200 (regla 'alguna versión') y no se crea otra ronda
// legacy-project: fixture SQL con ronda no DAAP abierta (habilitar false), sin rondas DAAP, defensa futura; PUT reprogramar -> 200; dictamen R1 antes de la hora -> 200
// public-upload-no-round: proyecto en DOCUMENTO_PUBLICO sin rondas; subir V1 -> 201; 0 rondas; aviso DOCUMENTO_PUBLICO_SUBIDO; PUT schedule PUBLIC -> 200 y crea ronda habilitar_con_defensa true
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:daap`. Expected: FAIL en `blocked-without-daap` (200 en vez de 409).

- [ ] **Step 3: Implementar** según Interfaces.

- [ ] **Step 4: Ajustar `server/qa-defense-scheduling.mjs` (cambio intencional y acotado)**
- Proyecto A: después de la primera carga privada, asignar DAAP por SQL y aprobar la ronda DAAP por la API DAAP.
- Cambiar `assertTeamNotices(DEFENSA_PRIVADA_ASIGNADA ...)` por la comprobación de `DOCUMENTO_PRIVADO_PENDIENTE_DAAP`.
- Proyecto B (fixture SQL): insertar una ronda DAAP cerrada con revisión `APROBADO`.
- Antes de cada dictamen del tribunal: `UPDATE defensas_programadas SET fecha_hora = now() - interval '1 minute'`.
- Para el documento público: cambiar la expectativa de ronda al subir por la de ronda al programar.
- Proyecto E (ronda pública por SQL) no cambia.
- No se tocan las aserciones de choques, fechas pasadas, calendario ni recordatorios.

- [ ] **Step 5: Verificar que pasa** — Run: `npm run qa:daap`, `npm run qa:defenses`, `npm run qa:tutor`, `npm run qa:reviewer`, `npm run build`. Expected: todos exit 0 y las limpiezas en 0.

- [ ] **Step 6: Commit**
```bash
git add server/index.js server/qa-daap.mjs server/qa-defense-scheduling.mjs src/App.tsx src/styles.css
git commit -m "feat: defensa privada bloqueada sin DAAP y formularios del tribunal habilitados desde la hora de la defensa"
```

**Criterios de aceptación:** los 8 casos pasan, `qa:defenses` pasa con los ajustes listados y nada más, y las rondas viejas no quedan bloqueadas. **Fuera de alcance:** aviso por cron al llegar la hora.

---

### Task 6: Línea de tiempo de 8 pasos con color (cierre de Entrega 1)

**Objetivo:** `ProjectPhaseTimeline` muestra 8 pasos con el paso actual en amarillo, rojo, verde o guinda, más un texto que no depende solo del color.

**Contexto:** Spec §8. Decisión: el servidor entrega los hechos (`phaseCode`, `statusCode`, `defenses` con `daapStatus`) y el color se calcula en el front con una función pura en `src/timeline.ts`. Node 26 la importa directo para el QA. Es presentación, no regla de negocio, y la misma función sirve en todos los portales.

**Files:**
- Create: `src/timeline.ts`, `server/qa-timeline.mjs`
- Modify: `src/App.tsx` (borrar `DefenseSchedule`/`DefenseSchedules` ~77-78 e importarlos de `./timeline`; `timelineSteps` ~881; `ProjectPhaseTimeline` ~891), `src/styles.css`, `package.json` (`"qa:timeline": "node server/qa-timeline.mjs"`)

**Interfaces:**
- Consumes: `defenses.private.daapStatus` (Tarea 3), `scheduledAt`, `documentUploaded`.
- Produces (`src/timeline.ts`, solo sintaxis borrable: sin `enum` ni `namespace`):
```ts
export type DefenseSchedule = { available: boolean; scheduledAt: string | null; location: string | null; documentUploaded: boolean; daapStatus?: 'PENDIENTE' | 'OBSERVADO' | 'APROBADO' | 'NO_APLICA' | null; daapAssigned?: boolean }
export type DefenseSchedules = { private: DefenseSchedule; public: DefenseSchedule }
export type TimelineTone = 'waiting' | 'rejected' | 'ready' | 'default'
export const timelineSteps: { label: string; detail: string }[] // 8 pasos: Perfil·Registro, Perfil·Revisión, Documento privado, Aprobación DAAP, Defensa privada, Documento final, Defensa pública, Cierre
export const timelineToneLabels: Record<Exclude<TimelineTone, 'default'>, string> // waiting 'En espera de aprobación', rejected 'Rechazado: requiere corrección', ready 'Listo para la defensa'
export function projectTimelineState(input: { phaseCode: string | null | undefined; statusCode: string | undefined; defenses: DefenseSchedules; now?: number }): { current: number; tone: TimelineTone }
```
- Componente: el paso actual lleva la clase `is-${tone}` y debajo un `<small>` con `timelineToneLabels[tone]` y un ícono textual (`⏳`, `✕`, `✓`). En `default` se mantiene el texto actual del paso. Colores con tokens existentes: amarillo `#b7791f`, rojo `#b42318` y verde, que es el mismo de los pasos completos.

- [ ] **Step 1: Escribir el QA que falla (`server/qa-timeline.mjs`)**

`import { projectTimelineState } from '../src/timeline.ts'`. `now = Date.parse('2026-12-01T12:00:00Z')`. `future = '2026-12-01T13:00:00Z'`, `past = '2026-12-01T11:00:00Z'`. Cada fila es `assert.deepEqual(projectTimelineState(...), { current, tone })`:

| # | phaseCode | statusCode | private (uploaded, scheduledAt, daapStatus) | public (uploaded, scheduledAt) | esperado |
|---|---|---|---|---|---|
| 1 | REGISTRO | REGISTRADO | –, null, null | –, null | 0 default |
| 2 | REGISTRO | OBSERVADO | – | – | 1 rejected |
| 3 | REVISION_PERFIL | EN_REVISION | – | – | 1 waiting |
| 4 | REVISION_PERFIL | REGISTRADO | – | – | 1 default |
| 5 | DOCUMENTO_PRIVADO | EN_DOCUMENTO_PRIVADO | false, null, null | – | 2 default |
| 6 | DOCUMENTO_PRIVADO | PENDIENTE_APROBACION_DAAP | true, null, PENDIENTE | – | 3 waiting |
| 7 | DOCUMENTO_PRIVADO | OBSERVADO | true, null, OBSERVADO | – | 3 rejected |
| 8 | DOCUMENTO_PRIVADO | EN_DOCUMENTO_PRIVADO | true, null, APROBADO | – | 4 default |
| 9 | DOCUMENTO_PRIVADO | EN_DOCUMENTO_PRIVADO | true, future, APROBADO | – | 4 ready |
| 10 | DOCUMENTO_PRIVADO | EN_DOCUMENTO_PRIVADO | true, past, APROBADO | – | 4 waiting |
| 11 | DOCUMENTO_PRIVADO | OBSERVADO | true, past, APROBADO | – | 4 rejected |
| 12 | DOCUMENTO_PRIVADO | EN_DOCUMENTO_PRIVADO | true, future, NO_APLICA | – | 4 ready |
| 13 | DOCUMENTO_PUBLICO | EN_DOCUMENTO_PUBLICO | – | false, null | 5 default |
| 14 | DOCUMENTO_PUBLICO | EN_DOCUMENTO_PUBLICO | – | true, null | 6 default |
| 15 | DOCUMENTO_PUBLICO | EN_DOCUMENTO_PUBLICO | – | true, future | 6 ready |
| 16 | DOCUMENTO_PUBLICO | EN_DOCUMENTO_PUBLICO | – | true, past | 6 waiting |
| 17 | DOCUMENTO_PUBLICO | OBSERVADO | – | true, past | 6 rejected |
| 18 | DOCUMENTO_PUBLICO | APROBADO_INSTITUCIONAL | – | true, past | 7 default |
| 19 | CIERRE | FINALIZADO | – | – | 8 default |
| 20 | DOCUMENTO_PRIVADO | ANULADO | – | – | -1 default |

Al final: `console.log('Línea de tiempo: 20/20 casos')`.

Las reglas salen de la tabla. Las fases `REGISTRO`/`REVISION_PERFIL` en amarillo solo con `EN_REVISION` o `PENDIENTE_APROBACION`. `FINALIZADO` → 8 (todos completos). `ANULADO` → -1.

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:timeline`. Expected: FAIL `ERR_MODULE_NOT_FOUND` de `src/timeline.ts`.

- [ ] **Step 3: Implementar** `src/timeline.ts`. Cambiar `ProjectPhaseTimeline` para que use `projectTimelineState` y `timelineSteps`. Agregar el caso `PENDIENTE_APROBACION_DAAP` a `projectStatusPresentation` y a `DefenseScheduleStatus` ("Pendiente de aprobación DAAP; la defensa se programará después.").

- [ ] **Step 4: Verificar Entrega 1 completa**

Run: `npm run qa:timeline`, `npm run qa:daap`, `npm run qa:defenses`, `npm run qa:tutor`, `npm run qa:reviewer`, `npm run qa:admin-users`, `npm run qa:admin-operations`, `npm run build`
Expected: `Línea de tiempo: 20/20 casos`, los demás con exit 0 y limpieza en 0, y build OK. El coder deja la API y `npm run dev` arriba y reporta la URL para el Playwright del chairman (DAAP, línea en los portales, botón Programar bloqueado).

- [ ] **Step 5: Commit**
```bash
git add src/timeline.ts server/qa-timeline.mjs src/App.tsx src/styles.css package.json
git commit -m "feat: línea de tiempo de 8 pasos con estado por color"
```

**Criterios de aceptación:** 20/20 casos. La línea se ve igual en Estudiante, Tutor, Revisor, DAAP y Admin, y cada color va acompañado de texto. **Fuera de alcance:** Secretaría (Tarea 9).

---

# ENTREGA 2 — Adjuntos de revisión e historial por versión

### Task 7: Adjunto opcional en cada revisión y comentario general del tutor

**Objetivo:** Tutor, revisores y DAAP pueden adjuntar un Word o PDF de hasta 4 MB a su dictamen. La descarga se autoriza en el servidor. El tutor guarda el comentario general.

**Contexto:** Spec §4 y §5 (comentario del tutor). Decisión: tabla aparte 1:1 con `revisiones` (`UNIQUE(revision_id)`) para no cargar bytea en las consultas de revisiones. La ronda, la versión y el proyecto salen de los joins. Se usa `ON DELETE CASCADE` solo para que las limpiezas de QA existentes sigan funcionando sin cambios. La app nunca borra ni actualiza adjuntos.

**Files:**
- Create: `database/20261128_adjuntos_revision.sql`, `server/qa-attachments.mjs`
- Modify: `server/index.js`:
  - instancia `reviewAttachmentUpload` junto a `upload` ~54;
  - `isReviewAttachment` junto a `isWordDocument` ~707;
  - `reviewRequestBody`;
  - rutas de dictamen de tutor ~4737, revisor ~5063 y DAAP (Tarea 4);
  - nueva `GET /api/projects/:projectId/review-attachments/:attachmentId/download`;
  - manejador de errores ~6438;
  - aviso `REVISION_DEVUELTA` ~4810 y ~5249;
  - `ensureRegistrationSchema`.
- Modify: `vercel.json`, `package.json` (`"qa:attachments": "node server/qa-attachments.mjs"`), `src/App.tsx` (input de archivo en el formulario de `ReviewerPortal` y en el del tutor ~1558, más textarea "Comentario general" en el tutor y `generalComment` en su body ~1498)

**Interfaces:**
- Consumes: `requireProjectAccess`/`projectAccess` (Tarea 4).
- Produces:
  - SQL `titulacion.adjuntos_revision`:
    - `id uuid PK DEFAULT gen_random_uuid()`
    - `revision_id uuid NOT NULL UNIQUE REFERENCES titulacion.revisiones(id) ON DELETE CASCADE`
    - `nombre_archivo text NOT NULL`
    - `mime_type varchar(120) NOT NULL`
    - `tamano_bytes integer NOT NULL CHECK (tamano_bytes > 0 AND tamano_bytes <= 4194304)`
    - `hash_archivo varchar(64) NOT NULL`
    - `contenido_archivo bytea NOT NULL`
    - `subido_por_usuario_id uuid NOT NULL REFERENCES titulacion.usuarios(id)`
    - `subido_en timestamptz NOT NULL DEFAULT now()`
  - `const reviewAttachmentUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } })`, montado como `reviewAttachmentUpload.single('attachment')` **después** del middleware de rol en las 3 rutas de dictamen. Las peticiones JSON siguen funcionando igual.
  - `function reviewRequestBody(request) → object | null`: en multipart, `JSON.parse(request.body.payload)` (null si es inválido, que da 422 "El formulario no tiene un formato válido."); en JSON, `request.body`.
  - `function isReviewAttachment(file) → boolean`: `isWordDocument(file)` o (`.pdf` y los primeros 5 bytes son `%PDF-`).
  - Archivo inválido → 422 `{ code: 'ATTACHMENT_INVALID', message: 'El adjunto debe ser Word (.doc, .docx) o PDF.' }`.
  - En el manejador de errores, `MulterError` `LIMIT_FILE_SIZE` con `field === 'attachment'` → 422 `{ code: 'ATTACHMENT_TOO_LARGE', message: 'El adjunto no puede superar los 4 MB.' }`.
  - El adjunto se inserta en la misma transacción que el dictamen. Si falla la validación, no se guarda nada.
  - Con adjunto, el aviso `REVISION_DEVUELTA` al estudiante agrega " Incluye un archivo adjunto con correcciones.". Si la ronda se aprueba sin aviso de devolución, no hay aviso adicional.
  - `GET /api/projects/:projectId/review-attachments/:attachmentId/download` (`requireProjectAccess`; el adjunto debe pertenecer al proyecto vía revisión → ronda → versión → documento): envía el archivo con `response.attachment(nombre_archivo)`. Devuelve 404 si no pertenece.
  - Front: `<input type="file" accept=".doc,.docx,.pdf">` con la leyenda "Opcional. Word o PDF, máximo 4 MB.". Si hay archivo se envía `FormData` con `payload` (JSON) y `attachment`. Si el archivo pesa más de 4 MB se rechaza en el cliente con el mismo texto del servidor.

- [ ] **Step 1: Escribir el QA que falla (`server/qa-attachments.mjs`)**

Fixture SQL: proyecto con ronda de perfil abierta (tutor, R1, R2), un estudiante del proyecto, un estudiante ajeno y un admin. Casos:
```js
// reviewer-attach: R1 OBSERVADO multipart con PDF válido ('%PDF-1.4...' 1 KB) -> 200; 1 fila en adjuntos_revision con revision_id de R1, tamano_bytes correcto
// size-limit: R2 con PDF de exactamente 4194304 bytes -> 200; (nuevo fixture) con 4194305 -> 422 code ATTACHMENT_TOO_LARGE y la revisión sigue PENDIENTE
// fake-pdf: archivo 'x.pdf' con contenido 'hola' -> 422 code ATTACHMENT_INVALID; revisión sigue PENDIENTE; 0 adjuntos nuevos
// tutor-comment: tutor formulario2 JSON con generalComment 'Comentario QA' -> revisiones.comentario_general = 'Comentario QA'
// json-still-works: dictamen sin adjunto por JSON -> 200
// notice-mentions-attachment: al cerrar la ronda observada, REVISION_DEVUELTA al estudiante contiene 'archivo adjunto'
// download-student: GET .../review-attachments/:id/download como estudiante del proyecto -> 200 y bytes idénticos (sha256)
// download-forbidden: como estudiante ajeno -> 403 PROJECT_ACCESS_DENIED; como admin -> 200
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:attachments`. Expected: FAIL en `reviewer-attach` (no existe la tabla o la ruta ignora el archivo).

- [ ] **Step 3: Implementar** según Interfaces.

- [ ] **Step 4: Verificar que pasa** — Run: `npm run qa:attachments`, `npm run qa:reviewer`, `npm run qa:tutor`, `npm run qa:daap`, `npm run build`. Expected: exit 0.

- [ ] **Step 5: Commit**
```bash
git add database/20261128_adjuntos_revision.sql server/index.js server/qa-attachments.mjs vercel.json package.json src/App.tsx src/styles.css
git commit -m "feat: adjuntos opcionales en revisiones y comentario general del tutor"
```

**Criterios de aceptación:** los 8 casos pasan. El límite es exacto a 4 194 304 bytes. Sin adjunto todo funciona como hoy. **Fuera de alcance:** mostrar el adjunto en el historial (Tarea 8), borrar o reemplazar adjuntos.

---

### Task 8: Historial por versión en todas las vistas y observaciones pendientes solo de la última versión revisada (cierre de Entrega 2)

**Objetivo:** Cada vista muestra, por versión, archivo, fecha, autor, comentario, estado y las revisiones de esa versión con su adjunto. El estudiante solo ve como pendientes las observaciones de la última versión revisada.

**Contexto:** Spec §5. Decisión: un solo endpoint `GET /api/projects/:projectId/history` y un solo componente `VersionHistory`, en lugar de agrandar seis payloads distintos.

**Files:**
- Create: `server/qa-history.mjs`
- Modify: `server/index.js` (nueva ruta y `versionReviewStatus`; `GET /api/documents` consulta de observaciones ~5839; bootstrap `feedback` ~5416 y `reviewProgress` ~5446)
- Modify: `src/App.tsx`:
  - componente `VersionHistory`;
  - usarlo en `DocumentsView` (reemplaza "Ver historial de versiones");
  - tarjeta de proyecto del tutor ~1522;
  - detalle de revisión del revisor/DAAP ~1702;
  - `AdminProjectWorkspace` ~1901.
- Modify: `package.json` (`"qa:history": "node server/qa-history.mjs"`)

**Interfaces:**
- Consumes: `requireProjectAccess` (Tarea 4), `adjuntos_revision` (Tarea 7), `es_daap` (Tarea 1).
- Produces:
  - `GET /api/projects/:projectId/history` (`requireProjectAccess`):
```ts
type ProjectHistory = { documents: {
  id: string; type: 'PERFIL_PROYECTO' | 'DOCUMENTO_PRIVADO' | 'DOCUMENTO_PUBLICO' | string; name: string
  versions: { id: string; number: number; filename: string; uploadedAt: string; uploadedBy: string; comment: string | null
    status: 'SIN_REVISION' | 'PENDIENTE' | 'APROBADA' | 'OBSERVADA'; downloadUrl: string
    reviews: { id: string; roundNumber: number; isDaap: boolean; role: 'TUTOR' | 'REVISOR_1' | 'REVISOR_2' | 'DAAP'; reviewer: string
      decision: 'PENDIENTE' | 'APROBADO' | 'OBSERVADO' | 'RECHAZADO'; decidedAt: string | null; generalComment: string | null
      observations: { number: number; detail: string; status: string; response: string | null; respondedAt: string | null }[]
      attachment: { id: string; filename: string; size: number; uploadedAt: string; uploadedBy: string; downloadUrl: string } | null }[] }[] }[] }
```
  - Orden: documentos por `creado_en`, versiones por `numero_version DESC` y revisiones por `numero_ronda` y luego rol.
  - `downloadUrl` usa las rutas genéricas de las Tareas 4 y 7. Nunca se envía `contenido_archivo`.
  - `function versionReviewStatus(rounds: { closedAt: string | null; decisions: string[] }[]) → 'SIN_REVISION' | 'PENDIENTE' | 'APROBADA' | 'OBSERVADA'`:
    - sin rondas → `SIN_REVISION`;
    - alguna abierta → `PENDIENTE`;
    - la cerrada más reciente con `OBSERVADO`/`RECHAZADO` → `OBSERVADA`;
    - si no → `APROBADA`.
  - `GET /api/documents`: `observations` de cada documento = solo las de la ronda cerrada más reciente de ese documento (por `cerrada_en`) que tuvo observaciones, y solo si es la última ronda cerrada del documento. Si no, `[]`. La forma del objeto no cambia.
  - Bootstrap `rejectionReasons`: las mismas reglas aplicadas al documento vigente (el de la fase actual). La forma no cambia y la etiqueta del DAAP es `DAAP: {nombre}`. `reviewProgress` toma la ronda más reciente por `fecha_solicitud` (hoy usa `numero_ronda` entre documentos distintos).
  - `function VersionHistory({ projectId }: { projectId: string })`:
    - carga el historial al montarse;
    - un bloque plegable por documento y una tarjeta por versión con estado como texto (Sin revisión / Pendiente / Aprobada / Observada, y "Rechazada" si la única revisión es del DAAP);
    - las revisiones van debajo de su versión, con enlaces de descarga a la versión y al adjunto.

- [ ] **Step 1: Escribir el QA que falla (`server/qa-history.mjs`)**

Fixture SQL de un proyecto con perfil:
- V1 observada por R1 (con 1 observación y adjunto);
- V2 aprobada por los 3 (tutor con comentario general);
- documento privado V1 rechazado por el DAAP;
- documento privado V2 con ronda DAAP pendiente.

Casos:
```js
// grouped: GET /history como estudiante -> 2 documentos; perfil V2 status 'APROBADA' con 3 reviews; perfil V1 status 'OBSERVADA' con review R1 que trae observations[0].detail y attachment.filename; privado V2 'PENDIENTE' con review role 'DAAP' isDaap true; privado V1 'OBSERVADA'
// no-bytes: el JSON no contiene la clave 'contenido_archivo' ni 'contenidoArchivo'
// access: GET /history como tutor asignado -> 200; como revisor no asignado -> 403; como admin -> 200
// pending-only-latest: GET /api/documents -> perfil.observations = [] (V2 aprobada); privado.observations = solo las del rechazo DAAP sobre V1 (no las del perfil)
// rejection-reasons: bootstrap.rejectionReasons tiene 1 entrada, reviewer empieza con 'DAAP:' y sourceVersion 1
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:history`. Expected: FAIL en `grouped` (404).

- [ ] **Step 3: Implementar** según Interfaces.

- [ ] **Step 4: Verificar Entrega 2 completa**

Run: `npm run qa:history`, `npm run qa:attachments`, `npm run qa:daap`, `npm run qa:tutor`, `npm run qa:reviewer`, `npm run qa:defenses`, `npm run qa:flow`, `npm run build`
Expected: todos exit 0 y build OK. El coder reporta la URL local para el Playwright del chairman (historial en las 5 vistas, descarga de adjunto, formulario con archivo a 1280 y 390 px).

- [ ] **Step 5: Commit**
```bash
git add server/index.js server/qa-history.mjs src/App.tsx src/styles.css package.json
git commit -m "feat: historial por versión con revisiones y adjuntos en todas las vistas"
```

**Criterios de aceptación:** los 5 casos pasan. Los datos viejos se muestran agrupados sin migración. El admin ve las versiones de los 3 documentos. **Fuera de alcance:** Secretaría (usa este mismo componente en la Tarea 9).

---

# ENTREGA 3 — Secretaría

### Task 9: Rol Secretaría y rutas de lectura con filtros

**Objetivo:** Administración crea cuentas `SECRETARIA`. Secretaría consulta proyectos, estudiantes, docentes, calendario y detalle con historial, con filtros, y no puede cambiar nada.

**Contexto:** Spec §7. Decisión: rutas propias `GET /api/secretary/*` con `requireSecretary`. Las lecturas compartidas (historial, descargas) aceptan SECRETARIA a través de `projectAccess`. Las rutas de escritura no se tocan: cada una ya exige un rol activo distinto y una sesión de Secretaría nunca lo tiene, porque el rol no es combinable (lo prueba la Tarea 11).

**Files:**
- Create: `database/20261128_secretaria.sql`, `server/qa-secretary.mjs`
- Modify: `server/index.js`:
  - roles y combinaciones (las mismas líneas de la Tarea 1, ahora con `SECRETARIA`);
  - `requireSecretary`;
  - `projectAccess`;
  - extracción de `defenseCalendarPayload(from, to)` del cuerpo de `GET /api/admin/defense-calendar` ~3502;
  - extracción de `adminProjectDetailPayload(projectId)` del cuerpo de `GET /api/admin/projects/:projectId` ~3554;
  - `secretaryFilters`;
  - rutas `/api/secretary/*`;
  - `notificationRole` (enlace `/secretaria`).
- Modify: `vercel.json`, `package.json` (`"qa:secretary": "node server/qa-secretary.mjs"`), `src/App.tsx` (`SecretaryPortal`, rama en `loadPortal`, `roleLabel('SECRETARIA') = 'Secretaría'`, `AdminDefenseCalendar` con prop `endpoint` (default `/api/admin/defense-calendar`)), `src/styles.css` (`.role-secretaria`)

**Interfaces:**
- Consumes: `projectAccess`, `VersionHistory`, `ProjectPhaseTimeline`, `AdminDefenseCalendar`.
- Produces:
  - SQL: `roles` con fila `SECRETARIA`.
  - JS:
    - `supportedRoles` agrega `'SECRETARIA'`;
    - `hasIncompatibleRoleCombination` es true si `SECRETARIA` va con cualquier otro rol (mensaje 422 existente);
    - login y `active-role` aceptan `SECRETARIA` sin fila en docentes ni estudiantes;
    - `requireSecretary` devuelve 403 "Esta vista está disponible únicamente para Secretaría.";
    - `projectAccess` devuelve true para `SECRETARIA` si el proyecto existe.
  - `function secretaryFilters(query) → { where: string; params: unknown[] } | { error: string }`. Parámetros opcionales:
    - `desde`, `hasta`, `dia`: `YYYY-MM-DD`;
    - `mes`: `YYYY-MM`;
    - `anio`: `YYYY`;
    - `estado`: código de `estados_proyecto`;
    - `estudiante`: texto ILIKE sobre nombre y correo, de 2 a 100 caracteres;
    - `tutorId`, `revisorId`: uuid de `docentes`, con asignación activa del tipo;
    - `defensaDesde`, `defensaHasta`: `YYYY-MM-DD` sobre cualquier `defensas_programadas.fecha_hora`.
    - Las fechas de registro comparan `(p.registrado_en AT TIME ZONE 'America/La_Paz')::date`.
    - Siempre con parámetros `$n`, nunca concatenando valores.
    - Formato inválido o `desde > hasta` → 422 `{ code: 'INVALID_FILTER', message: 'Revisa los filtros: {campo} no es válido.' }`.
  - `GET /api/secretary/dashboard` → `{ user, summary: { projects, students, teachers }, notifications, unreadCount }`.
  - `GET /api/secretary/projects?<filtros>` → `{ projects: SecretaryProject[] }`:
```ts
type SecretaryProject = { id: string; code: string; title: string; statusCode: string; status: string; phaseCode: string; phase: string
  registeredAt: string; firstReviewAt: string | null; lastReviewAt: string | null
  defenses: DefenseSchedules /* mismo payload, incluye daapStatus */
  students: { name: string; email: string; registration: string | null; career: string | null }[]
  tutor: string | null; reviewers: string[]; daap: string | null }
```
  - `GET /api/secretary/students?<filtros>` → `{ students: { studentId, name, email, registration, career, projectCode, projectTitle, statusCode, status, registeredAt }[] }`, con una fila por estudiante-proyecto que cumple los filtros.
  - `GET /api/secretary/teachers` → `{ teachers: { teacherId, name, email, roles: ('TUTOR'|'REVISOR'|'DAAP')[], tutorProjects: number, reviewerProjects: number, daapProjects: number }[] }`.
  - `GET /api/secretary/defense-calendar?from&to` → la misma respuesta que la ruta admin (`defenseCalendarPayload`).
  - `GET /api/secretary/projects/:projectId` → `adminProjectDetailPayload(projectId)`, la misma forma que el detalle admin.
  - Las consultas de Secretaría seleccionan columnas explícitas. Ningún payload incluye `password_hash`, `token_hash`, sesiones, suscripciones ni configuración SMTP.
  - Front `SecretaryPortal`: barra lateral con Proyectos, Estudiantes, Docentes y Calendario.
    - Barra de filtros compartida por Proyectos y Estudiantes.
    - El detalle muestra resumen, responsables, `ProjectPhaseTimeline` y `VersionHistory`, sin ningún botón de acción.
    - El calendario usa `AdminDefenseCalendar endpoint="/api/secretary/defense-calendar"`.

- [ ] **Step 1: Escribir el QA que falla (`server/qa-secretary.mjs`)**

Fixture: 2 proyectos `QA-SEC-*`. El proyecto A se registró el 2026-03-15 y tiene tutor T. El proyecto B se registró el 2025-11-02 y tiene revisor R y una defensa el 2026-12-10. Se agregan las cuentas admin y secretaria (creada por la API).
```js
// create-secretary: POST /api/admin/users {roles:['SECRETARIA'], correo qa.sec.x@univalle.edu} -> 201; {roles:['SECRETARIA','TUTOR']} -> 422
// login: secretaria -> user.role 'SECRETARIA', roles ['SECRETARIA']
// projects-all: GET /api/secretary/projects -> contiene A y B
// filter-year: ?anio=2026 -> contiene A y no B; ?mes=2025-11 -> B y no A; ?desde=2026-03-15&hasta=2026-03-15 -> A
// filter-people: ?tutorId=T -> solo A; ?revisorId=R -> solo B; ?estudiante=<apellido de A> -> A
// filter-defense: ?defensaDesde=2026-12-01&defensaHasta=2026-12-31 -> B y no A
// filter-invalid: ?mes=2026-13 -> 422 INVALID_FILTER; ?desde=2026-05-01&hasta=2026-04-01 -> 422
// students-filtered: GET /api/secretary/students?anio=2026 -> solo estudiantes de A
// detail-history: GET /api/secretary/projects/A -> 200; GET /api/projects/A/history -> 200; descarga de versión -> 200
// no-secrets: el JSON de projects, students, teachers y detail no contiene 'password', 'token', 'smtp'
// admin-route-forbidden: GET /api/admin/dashboard como secretaria -> 403; GET /api/secretary/projects como admin -> 403
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:secretary`. Expected: FAIL en `create-secretary` (422, rol no soportado).

- [ ] **Step 3: Implementar** según Interfaces. Al extraer `defenseCalendarPayload` y `adminProjectDetailPayload`, las rutas admin quedan con el mismo comportamiento: solo llaman a la función.

- [ ] **Step 4: Verificar que pasa** — Run: `npm run qa:secretary`, `npm run qa:defenses`, `npm run qa:admin`, `npm run qa:admin-users`, `npm run build`. Expected: exit 0.

- [ ] **Step 5: Commit**
```bash
git add database/20261128_secretaria.sql server/index.js server/qa-secretary.mjs vercel.json package.json src/App.tsx src/styles.css
git commit -m "feat: rol Secretaría con consultas filtrables de solo lectura"
```

**Criterios de aceptación:** los 11 casos pasan, las rutas admin extraídas siguen pasando sus QA y el portal no muestra controles de escritura. **Fuera de alcance:** Excel (Tarea 10).

---

### Task 10: Exportación .xlsx con `exceljs`

**Objetivo:** Secretaría descarga los reportes en Excel respetando los filtros activos.

**Contexto:** Spec §7 (exportación). Decisión: el informe "por rango de fechas" es `proyectos` con `desde`/`hasta`. Así hay un solo generador de proyectos y una variante agrupada por estado, mes o año.

**Files:**
- Modify: `package.json` (`npm install exceljs@4.4.0`), `server/index.js` (ruta de export y `buildSecretaryWorkbook`), `src/App.tsx` (botones de exportación en `SecretaryPortal`)
- Test: `server/qa-secretary.mjs` (sección `export`)

**Interfaces:**
- Consumes: `secretaryFilters` y las consultas de la Tarea 9 (reutilizar las mismas funciones de lectura, no duplicar SQL).
- Produces:
  - `GET /api/secretary/export/:report?<filtros>` (`requireSecretary`), con `report ∈ ['proyectos','estudiantes','docentes','defensas','proyectos-por-estado','proyectos-por-mes','proyectos-por-anio']`.
    - Otro valor → 404.
    - Filtro inválido → 422 `INVALID_FILTER`.
    - Respuesta: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="stit-{report}-{YYYY-MM-DD}.xlsx"`.
  - `async function buildSecretaryWorkbook(report: string, rows: object[]) → Promise<Buffer>`: una hoja, una fila por registro y la fila 1 con encabezados en negrita y congelada.
    - `proyectos`: `Código, Título, Estado, Fase, Fecha de registro, Primera revisión, Última revisión, Defensa privada, Lugar defensa privada, Defensa pública, Lugar defensa pública, Estudiantes, Correos, Registro universitario, Carrera, Tutor, Revisores, DAAP`.
    - `proyectos-por-estado` | `-por-mes` | `-por-anio`: las mismas columnas precedidas de `Estado` | `Mes (AAAA-MM)` | `Año`, ordenadas por esa columna.
    - `estudiantes`: `Nombre, Correo, Registro universitario, Carrera, Código de proyecto, Proyecto, Estado, Fecha de registro`.
    - `docentes`: `Nombre, Correo, Roles, Proyectos como tutor, Proyectos como revisor, Proyectos como DAAP`.
    - `defensas`: `Fecha y hora, Tipo, Código, Proyecto, Estudiantes, Lugar, Concluida`. Usa `defensaDesde`/`defensaHasta` (si faltan, todas).
    - Fechas formateadas `dd/mm/aaaa HH:MM` en `America/La_Paz`.
  - Front: un botón por informe, cada uno es un enlace `href` a la ruta con los filtros actuales en el query string.

- [ ] **Step 1: Escribir el QA que falla (sección `export`)**

Lee el archivo con `new ExcelJS.Workbook().xlsx.load(buffer)`:
```js
// export-projects: GET /export/proyectos?anio=2026 -> 200, content-type xlsx; fila 1 celda A1 'Código'; contiene fila con código de A y ninguna con B
// export-grouped: GET /export/proyectos-por-mes -> A1 'Mes (AAAA-MM)'; la fila de A tiene '2026-03'
// export-defenses: GET /export/defensas?defensaDesde=2026-12-01&defensaHasta=2026-12-31 -> fila con código de B
// export-unknown: GET /export/otra -> 404
// export-invalid: GET /export/proyectos?anio=20x6 -> 422 INVALID_FILTER
// export-forbidden: GET /export/proyectos como admin -> 403
```

- [ ] **Step 2: Verificar que falla** — Run: `npm run qa:secretary`. Expected: FAIL en `export-projects` (404).

- [ ] **Step 3: Implementar** según Interfaces.

- [ ] **Step 4: Verificar que pasa** — Run: `npm run qa:secretary`, `npm run build`. Expected: exit 0.

- [ ] **Step 5: Commit**
```bash
git add package.json package-lock.json server/index.js server/qa-secretary.mjs src/App.tsx
git commit -m "feat: exportación Excel de reportes de Secretaría"
```

**Criterios de aceptación:** los 6 casos pasan, los 7 informes abren en Excel, los encabezados son legibles y hay una fila por registro. **Fuera de alcance:** gráficos y formatos condicionales.

---

### Task 11: QA de solo lectura de Secretaría sobre todas las rutas de escritura (cierre de Entrega 3)

**Objetivo:** Demostrar que ninguna ruta de escritura acepta una sesión de Secretaría y que el control se mantiene cuando se agreguen rutas nuevas.

**Contexto:** Spec §7 ("Prueba de QA que recorre las rutas de escritura"). Decisión: el QA extrae las rutas leyendo `server/index.js` con una regex, así cubre automáticamente las rutas futuras. Solo quedan permitidas las rutas de cuenta propia, que no modifican datos del negocio.

**Files:**
- Create: `server/qa-secretary-readonly.mjs`
- Modify: `package.json` (`"qa:secretary-readonly": "node server/qa-secretary-readonly.mjs"`)
- No tocar: `server/index.js`. Si alguna ruta falla, se corrige en una tarea aparte con referencia a `archivo:línea`.

**Interfaces:**
- Consumes: login de Secretaría (Tarea 9).
- Produces: el script. Algoritmo:
```js
const source = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const routes = [...source.matchAll(/app\.(post|put|patch|delete)\(\s*'([^']+)'/g)].map(([, method, path]) => ({ method: method.toUpperCase(), path }))
const allowed = new Set([ // cuenta propia o sin sesión
  'POST /api/auth/register', 'POST /api/auth/resend-confirmation', 'POST /api/auth/request-password-reset',
  'POST /api/auth/reset-password', 'POST /api/auth/confirm-email', 'POST /api/auth/login',
  'POST /api/auth/active-role', 'POST /api/auth/logout', 'POST /api/notifications/:notificationId/read',
  'POST /api/push/subscriptions', 'DELETE /api/push/subscriptions', 'POST /api/push/test',
])
// cada :param se reemplaza por crypto.randomUUID(); body JSON {}; cookie de Secretaría
```

- [ ] **Step 1: Escribir el QA**

Casos:
```js
// discovered: routes.length >= 35 (protege contra una regex rota)
// every-write-403: para cada ruta no permitida, status === 403; si falla se lista 'MÉTODO ruta -> status' y exit 1
// allowed-not-403-for-own-account: POST /api/auth/active-role {role:'SECRETARIA'} -> 200
// session-still-valid: GET /api/secretary/dashboard -> 200 después del barrido
```
Al final imprime `Rutas de escritura verificadas: {n} con 403, {m} permitidas` y `Limpieza QA: {"users":0}`.

- [ ] **Step 2: Correr** — Run: `npm run qa:secretary-readonly`. Expected: exit 0 con `Rutas de escritura verificadas: N con 403, 12 permitidas`. Si una ruta da distinto de 403, **parar** y devolver la lista al chairman. No se corrige dentro de esta tarea.

- [ ] **Step 3: Verificar Entrega 3 completa** — Run: `npm run qa:secretary`, `npm run qa:secretary-readonly`, `npm run qa:admin-users`, `npm run qa:admin`, `npm run build`. Expected: exit 0. El coder reporta la URL local para el Playwright del chairman (portal de Secretaría a 1280 y 390 px, filtros, descarga de Excel, ningún botón de escritura).

- [ ] **Step 4: Commit**
```bash
git add server/qa-secretary-readonly.mjs package.json
git commit -m "test: barrido de rutas de escritura con sesión de Secretaría"
```

**Criterios de aceptación:** todas las rutas de escritura no permitidas responden 403 y el conteo descubierto es de al menos 35. **Fuera de alcance:** rate limiting y auditoría de lecturas.

---

# ENTREGA 4 — Regresión completa

### Task 12: Regresión de todos los QA y build

**Objetivo:** Correr toda la batería con la API plana y dejar evidencia. Solo se ajustan QA viejos donde el flujo cambió a propósito.

**Contexto:** Spec §10. Cambios intencionales que pueden exigir ajuste:
- (a) la carga del documento privado ya no abre la ronda del tribunal;
- (b) la carga del documento público sin observaciones previas no abre ronda;
- (c) los Formularios 3/4 de rondas nuevas esperan la hora de la defensa;
- (d) la programación privada exige DAAP;
- (e) la línea tiene 8 pasos (si algún QA cuenta pasos).

Cualquier otro fallo es un bug y vuelve al flujo normal (coder, y si persiste, tech-lead). No se arregla cambiando la aserción.

**Files:**
- Modify (solo si fallan por a-e): `server/qa-fullflow.mjs`, `server/qa-multirole-demo.mjs`, `server/qa-admin-operations.mjs`, `server/qa-admin-dashboard.mjs`, `server/qa-pwa-flow.mjs`
- No tocar: código de producción (si hace falta, se abre una tarea nueva).

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: tabla de resultados en la entrega del coder.

- [ ] **Step 1: Levantar la API de QA** — terminal A: `$env:VAPID_PUBLIC_KEY='x'; $env:VAPID_PRIVATE_KEY='x'; node server/index.js`. Expected: escucha en 127.0.0.1:3001 sin errores de `ensureRegistrationSchema`.

- [ ] **Step 2: Correr la batería** (terminal B, una por una, anotando el exit code):
`npm run qa:admin-users`, `qa:admin`, `qa:admin-operations`, `qa:defenses`, `qa:tutor`, `qa:reviewer`, `qa:pwa:worker`, `qa:flow`, `qa:daap`, `qa:timeline`, `qa:attachments`, `qa:history`, `qa:secretary`, `qa:secretary-readonly`.
Expected: los 14 con exit 0 y cada limpieza en 0.

- [ ] **Step 3: `qa:admin-settings` en modo captura** — reiniciar la API en la terminal A con `$env:MAIL_TRANSPORT='capture'; $env:MAIL_CAPTURE_FILE='.qa-mail/outbox.jsonl'; $env:VAPID_PUBLIC_KEY='x'; $env:VAPID_PRIVATE_KEY='x'; node server/index.js`, y en la B: `npm run qa:admin-settings`. Expected: exit 0.

- [ ] **Step 4: Ajustar solo por a-e.** Por cada QA viejo que falle, citar el caso (a-e), cambiar la aserción mínima y volver a correrlo. Expected: exit 0.

- [ ] **Step 5: Restos en producción** — Run: `node -e "import('./server/database-config.mjs').then(async ({databaseConnectionOptions})=>{const pg=(await import('pg')).default;const p=new pg.Pool(databaseConnectionOptions());console.log((await p.query(\"SELECT (SELECT count(*)::int FROM titulacion.usuarios WHERE correo LIKE 'qa.%') u,(SELECT count(*)::int FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-%') p\")).rows[0]);await p.end()})"`. Expected: `{ u: 0, p: 0 }`.

- [ ] **Step 6: Build** — Run: `npm run build`. Expected: build OK sin errores de TypeScript.

- [ ] **Step 7: Commit (solo si hubo ajustes)**
```bash
git add server/qa-*.mjs
git commit -m "test: ajusta QA existentes al flujo DAAP y a la habilitación por fecha"
```

**Criterios de aceptación:** 15 QA y el build en verde, 0 restos `qa.*`/`QA-*`, y cada ajuste justificado con a-e. **Fuera de alcance:** Playwright (lo corre el chairman después) y deploy.

---

## Self-review (hecho)

1. **Cobertura de la spec:**

| Spec | Tareas |
|---|---|
| §2 pasos 1-5 | 3, 4, 5 |
| §2 pasos 6-8 | sin cambios, cubiertos por `qa:defenses` en las Tareas 5 y 12 |
| Ronda al programar, habilitación por fecha, reprogramación y rondas viejas | 5 |
| Bloqueo de carga tras aprobación DAAP | 3 |
| Reasignación con ronda abierta | 2 |
| §3 | 1, 2, 4 |
| §4 | 7 |
| §5 | 7 (comentario del tutor), 8 |
| §6 | 3, 4, 5, 7 (el aviso por cron queda fuera por decisión, como la spec permite) |
| §7 | 9, 10, 11 |
| §8 | 6 |
| §10 | Global Constraints, 5 (legado), 12 |

   Sin huecos.
2. **Pasos:** cada paso de código nombra firma, archivo y valores. Los SQL de catálogo dependen de la inspección del paso 1 de la Tarea 1, porque las columnas reales no están versionadas.
3. **Tipos y nombres consistentes:**
   - columnas y valores: `es_daap`, `habilitar_con_defensa`, `daapStatus`/`daap_estado`, `formAvailableFrom`;
   - funciones: `projectAccess`/`requireProjectAccess`, `openDaapRound`, `scheduleDaapReview`, `privateDaapStatus`, `privateUploadMode`, `ensureTribunalRoundForDefense`, `defenseFormAvailability`, `reviewRequestBody`, `isReviewAttachment`, `secretaryFilters`, `buildSecretaryWorkbook`;
   - códigos de error: `DAAP_CONFLICT`, `DAAP_APPROVAL_REQUIRED`, `DAAP_APPROVED_LOCKED`, `DEFENSE_FORM_NOT_YET_ENABLED`, `ATTACHMENT_INVALID`, `ATTACHMENT_TOO_LARGE`, `PROJECT_ACCESS_DENIED`, `INVALID_FILTER`.
4. **Review Focus:** las 5 líneas tienen su caso en las Tareas 5, 5, 5, 7 y 2.
5. **Proporción:** el plan da firmas, contratos y casos, y no transcribe cuerpos. Su largo se explica por 12 contratos completos.
