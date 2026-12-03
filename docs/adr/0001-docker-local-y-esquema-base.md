# ADR 0001: Docker local con base propia y esquema base versionado como foto

- **Estado:** aceptado
- **Fecha:** 2026-12-03

## Contexto
El profesor pidió dockerizar el proyecto. `docker compose up` debe levantar la app con su propia PostgreSQL, sin Neon ni internet en runtime, y con datos demo de todos los roles.

El esquema base no está versionado. `database/` solo tiene migraciones incrementales. `ensureRegistrationSchema()` completa el DDL al arrancar. Hoy no se puede reconstruir la base desde git.

## Decisión
1. **Esquema base = foto de Neon.** `pg_dump --schema-only --no-owner --no-privileges -n titulacion` se guarda en `database/schema/00_schema.sql`. Los catálogos (`--data-only`, tablas puntuales) van en `01_catalogos.sql`, sin `configuracion_sistema`, que guarda el SMTP cifrado. Las cuentas demo van en `02_demo.sql`, con hash bcrypt fijo. Postgres los ejecuta desde `/docker-entrypoint-initdb.d` solo con el volumen vacío.
2. **Un contenedor de app.** Express sirve `dist/` si `STATIC_DIR` está definido, y escucha en `HOST`. Sin las variables, local y Vercel no cambian.
3. **Sin cron aparte.** El arranque no-Vercel ya programa los recordatorios, el push y los correos. En Docker se activa `RUN_DOCUMENT_REMINDERS_LOCALLY=true`.
4. **Correo en captura y sin `NODE_ENV=production`.** `production` fuerza la cookie `secure` y anula el modo captura.

## Alternativas descartadas
- **nginx + API en dos contenedores:** suma configuración de proxy y un servicio más, sin beneficio para una demo local.
- **Reconstruir el esquema aplicando las migraciones en orden:** las migraciones no están completas. Falta la base anterior a 2026-09.
- **Reutilizar `seed-demo-data.mjs`:** depende de una cuenta previa (`revisor.pruebas@…`), usa solo `DB_*` y no cubre DAAP ni Secretaría.
- **Contenedor de cron:** duplica lo que el proceso ya hace con `setInterval`.

## Consecuencias
- `00_schema.sql` es una foto. Cada migración nueva debe regenerarla o agregar un `03_*.sql`. Si no, Docker queda desfasado de producción.
- `ensureRegistrationSchema()` sigue corriendo al arrancar. Sobre la foto debe ser un no-op.
- La contraseña demo es pública por diseño. Esas cuentas existen solo en la base local de Docker.
