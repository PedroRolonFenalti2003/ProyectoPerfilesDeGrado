# handoff.md — Estado del proyecto

> Documento vivo. Se actualiza después de cada implementación, cada decisión y cada sesión de trabajo. Léelo completo antes de empezar cualquier tarea.

**Proyecto:** STIT — Seguimiento de Titulación (Univalle)
**Repositorio:** https://github.com/PedroRolonGh2003/ProyectoPerfilesDeGrado
**Última actualización:** 2026-11-20 · rama `BranchPedro` → `main` · sesión: registro admin + notificaciones
**Estado general:** en producción (Vercel despliega `main` automáticamente)

## 1. Resumen (5 líneas máximo)
Sistema de gestión de titulación: perfil (Formulario 1), tutoría, rondas de revisión, defensas privada/pública y cierre.
Portales Estudiante, Tutor, Revisor y Administración (roles docentes combinables).
Notificaciones internas + Web Push. Los correos de notificación se encolan pero no se envían (pendiente).
Siguiente hito: endurecer migraciones/arranque en frío y el pool de conexiones (ver Riesgos).

## 2. Stack y arquitectura vigente
- Lenguaje / framework: React + Vite (`src/App.tsx`), Express 5 (`server/index.js`), TypeScript en el front.
- Base de datos: PostgreSQL en Neon, esquema `titulacion`. Conexión en `server/database-config.mjs` (`DATABASE_URL` o `DB_*`).
- Infraestructura y despliegue: Vercel vía integración de GitHub. Push a `main` = Production; otras ramas = Preview. Una sola función serverless `api/[...path].js`. Cron diario `/api/cron/review-reminders` (12:00 UTC, `CRON_SECRET`).
- Decisiones de arquitectura: no hay `docs/adr/`. Migraciones: SQL sueltos en `database/` aplicados a mano, más DDL idempotente en `ensureRegistrationSchema()` al arrancar.

## 3. Cómo correr y probar
- Instalar: `npm install`
- Ejecutar local: `npm run dev` (API en 127.0.0.1:3001 + Vite en 5173). Ojo: el `.env` local apunta `DATABASE_URL` a Neon (producción).
- Pruebas: `npm run build` y, con `npm run dev:api` arriba, `npm run qa:admin-users`, `qa:admin`, `qa:admin-operations`, `qa:defenses`, `qa:tutor`, `qa:reviewer`, `qa:pwa:worker`. Último resultado: todos pasan (2026-11-20).

## 4. Estado de tareas
| Issue (Linear) | Título | Estado | Notas |
|---|---|---|---|
| N/A | Registro manual de usuarios validado + docente solo con correo | Hecho | Sin Linear por decisión del usuario |
| N/A | Notificaciones y botones de navegación | Hecho | App + push; correos fuera de alcance |

## 5. Bitácora (la más reciente primero, sin borrar entradas)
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
- [ ] Procesar `cola_correos_notificacion` (hoy nada envía esos correos).
- [ ] Botón para activar push en escritorio (hoy solo móvil).
- [ ] Si falla `loadPortal` tras un cambio de rol exitoso, la UI queda en el portal anterior sin reintento.
- [ ] Datos legados: cuentas con dominio no institucional; 1 notificación `ROLES_DOCENTE_ASIGNADOS` con enlace NULL.

## 7. Riesgos conocidos
- `ensureRegistrationSchema()` ejecuta DDL/UPDATE contra producción en cada arranque en frío (incluye `fecha_limite = NULL` en rondas abiertas).
- Esquema base no versionado; migraciones sin registro; no se puede reconstruir la BD desde git.
- `20261027_retirar_rol_director_carrera.sql` se lee en runtime y no está en `includeFiles` de `vercel.json`.
- `pg.Pool` sin `max` ni pooler de Neon; límite de body de Vercel (~4.5 MB) menor que el de multer (10 MB).
- Seeds con contraseñas demo fijas; sin CI; rama `dev` desfasada de `main`.
- El `.env` local usa Neon producción: los QA locales escriben en la base real.

## 8. Próximo paso exacto
Decidir con el usuario el orden para atacar los riesgos de la sección 7 (sugerido: mover el DDL de arranque a migraciones versionadas).
