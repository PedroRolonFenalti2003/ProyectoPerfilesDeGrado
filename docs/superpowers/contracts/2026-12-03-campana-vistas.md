# Contrato de tarea

**Proyecto:** ProyectoPerfilesDeGrado (rama BranchPedro)
**Issue de Linear:** pendiente (lo crea el chairman)
**Objetivo (una frase):** El número de la campana pasa a 0 al abrirla y solo vuelve a subir con avisos llegados después; "leído" sigue separado de "visto".

## Contexto
Hoy el badge de la campana (`src/App.tsx:525`) muestra `unreadCount` = notificaciones con `leida_en IS NULL` (`server/index.js:2674-2679`). Abrir la campana no cambia nada, así que el número se acumula.

Decisión del usuario: al abrir la campana el contador vuelve a 0. Solo reaparece con avisos nuevos llegados después. Dentro de la lista las no leídas siguen resaltadas. "Marcar como leída" no cambia (leído no es lo mismo que visto).

Decisión técnica:
- La marca "visto" se guarda en el servidor, así funciona entre dispositivos y sesiones: columna `titulacion.usuarios.notificaciones_vistas_en timestamptz` (NULL = nunca abrió la campana).
- La marca es por usuario, no por rol. Las notificaciones ya se filtran solo por `usuario_id` (`server/index.js:2668`), y la campana muestra todos los roles mezclados. Por eso una sola marca cubre el caso multirrol.
- `newCount` = notificaciones no leídas con `creada_en > notificaciones_vistas_en`, o todas las no leídas si la marca es NULL. Con NULL, el badge queda igual que hoy justo después del deploy.
- Carrera entre abrir la campana y la llegada de un aviso: el cliente manda `until` = `createdAt` de la notificación más reciente que tiene en pantalla. Un aviso creado después del último poll no queda marcado como visto. El servidor limita la marca a `now()` y nunca la retrocede (`GREATEST`), así un dispositivo con datos viejos no reactiva avisos ya vistos.
- Otros lugares que muestran conteos siguen con no leídas. El encabezado del popover ("N sin leer", `src/App.tsx:527`) describe el estado de lectura y no el aviso de novedad. El `unreadCount` de los dashboards (`server/index.js:4619`, `:5635`, `:6155`) no se pinta en ninguna parte de la UI, así que no se toca.
- No hay badge de la PWA ni de la app: no existe `setAppBadge` en `src/` ni en `public/sw.js`. Push (`public/sw.js:66`) solo usa la imagen `badge` del sistema y no toca el contador. Llegar por push actualiza el número con el poll normal.

## Stack y restricciones
- Lenguaje / framework / librerías permitidas: React + TS (`src/App.tsx`), Express (`server/index.js`), `pg`. Sin dependencias nuevas.
- Tecnologías prohibidas o fuera de alcance: localStorage como fuente de verdad, websockets, cambios en `sw.js` o `pwa.ts`.

## Archivos
- A crear:
  - `database/20261203_notificaciones_vistas.sql`: `ALTER TABLE titulacion.usuarios ADD COLUMN IF NOT EXISTS notificaciones_vistas_en timestamptz;` (idempotente y aditiva).
  - `server/qa-notifications-seen.mjs`: QA de API con limpieza. Copiar el patrón de `server/qa-history.mjs` (`createUser`, `expect` y `cleanup` con prefijo `qa.seen.%`, borrando `cola_correos_notificacion`, `notificaciones`, `sesiones_usuario`, `usuario_roles` y `usuarios`).
- A modificar:
  - `server/index.js`
    - Cerca de `:606`: agregar `await pool.query(await readFile(new URL('../database/20261203_notificaciones_vistas.sql', import.meta.url), 'utf8'))` junto a las otras migraciones leídas en runtime.
    - `:2660-2681` (`GET /api/notifications`): agregar `newCount` a la respuesta. Mantener `unreadCount`.
    - Nueva ruta `POST /api/notifications/seen`, con `requireSession`. Declararla **antes** de `GET /api/notifications/:notificationId` (`:2705`); como es POST no choca, pero tiene que quedar junto a `/read` (`:2687`).
  - `vercel.json:4`: agregar `20261203_notificaciones_vistas` a la lista de `includeFiles`.
  - `package.json`: script `"qa:notifications-seen": "node server/qa-notifications-seen.mjs"`.
  - `src/App.tsx`
    - `:275`: `NotificationsResponse` agrega `newCount: number`.
    - `:3053`: estado `newCount` junto a `unreadCount`. Cada `setUnreadCount(x.unreadCount)` (`:3094`, `:3102`, `:3110`, `:3118`, `:3125`, `:3149`, `:3248`) también hace `setNewCount(x.newCount)`.
    - `:501` `SessionActions`: nueva prop `newCount` y callback `onOpen`. El badge (`:525`) usa `newCount` en lugar de `unreadCount`. El encabezado `:527` sigue usando `unreadCount`.
    - Al **abrir** la campana (el toggle pasa de cerrado a abierto, no al cerrarla): `setNewCount(0)` optimista y `POST /api/notifications/seen` con `{ until: notifications[0]?.createdAt ?? null }`. Si falla, no se muestra error: el poll de 30 s (`:3151`) restaura el valor del servidor.
- No tocar: `POST /api/notifications/:id/read`, el marcado masivo de leídas (`server/index.js:5738`, `:6259`, `:6481`), `public/sw.js`, `src/pwa.ts`, los payloads `unreadCount` de los dashboards, y los estilos (`.notification-bell b` se reutiliza tal cual).

## Interfaces y contratos
```
GET /api/notifications  ->  { notifications, unreadCount, newCount, nextCursor }
  newCount: SELECT count(*)::int FROM titulacion.notificaciones n
            WHERE n.usuario_id = $1 AND n.leida_en IS NULL
              AND n.creada_en > COALESCE((SELECT notificaciones_vistas_en FROM titulacion.usuarios WHERE id = $1), '-infinity')

POST /api/notifications/seen   body: { until?: string | null }   (ISO-8601)
  - until ausente o null  -> se usa now()
  - until no es fecha válida -> 400 { message }
  - UPDATE titulacion.usuarios
      SET notificaciones_vistas_en = GREATEST(COALESCE(notificaciones_vistas_en, '-infinity'), LEAST(COALESCE($2::timestamptz, now()), now()))
      WHERE id = $1 RETURNING notificaciones_vistas_en
  - 200 { seenAt }     sin sesión -> 401 (requireSession)
```
Comparación estricta `>`: la notificación cuya `creada_en` es igual a `until` cuenta como vista.

## Criterios de aceptación
- [ ] API: con la marca NULL, `newCount === unreadCount`.
- [ ] API: después de `POST /seen` con `until` = `createdAt` de la más reciente, `newCount` es 0 y `unreadCount` no cambia.
- [ ] API: una notificación insertada después de la marca da `newCount` 1.
- [ ] API: una notificación con `creada_en` posterior a `until` pero anterior al POST (carrera) sigue contando en `newCount`.
- [ ] API: un `POST /seen` con un `until` más viejo no retrocede la marca. Un `until` futuro queda limitado a `now()`.
- [ ] API: un `until` inválido da 400. Sin cookie da 401.
- [ ] API: una segunda sesión del mismo usuario (otro login, otra cookie) ve el mismo `newCount` (0 o 1).
- [ ] Playwright: usuario con N > 0 no leídas ve el badge N. Al abrir la campana el badge desaparece y el encabezado sigue diciendo "N sin leer". Las no leídas siguen con la clase `is-unread`.
- [ ] Playwright: llega un aviso nuevo (insertado en la BD o generado por una acción) y, tras el poll de 30 s o al cambiar de visibilidad, el badge muestra 1.
- [ ] Playwright: al recargar la página el badge sigue en 0 (o en 1 si llegó un aviso nuevo). No vuelve a N.
- [ ] Playwright: un segundo contexto de navegador (otra sesión del mismo usuario) ve el badge en 0 sin abrir la campana.
- [ ] Playwright: "Marcar como leída" sigue bajando "N sin leer" y no reactiva el badge.
- [ ] Sin errores de consola ni peticiones fallidas al abrir la campana.

## Cómo probar
Con la API levantada (`npm run dev:api`, que contra Neon aplica la migración al iniciar):
```
npm run build
npm run qa:notifications-seen
npm run qa:history
```
`qa-notifications-seen.mjs` crea un usuario QA (`qa.seen.<suffix>@univalle.edu`) e inserta notificaciones directo en `titulacion.notificaciones` con `creada_en` controlada (`now() - interval`). Cubre todos los criterios de API, incluida la segunda sesión con un segundo login. Termina con `cleanup()` en `finally`. Debe imprimir OK y salir con código 0. `qa:history` es la regresión de la campana y del historial.

## Fuera de alcance
- Badge del ícono de la PWA (`navigator.setAppBadge`) y cambios en push.
- Marca "visto" por rol.
- Cambiar el significado de `unreadCount` en los dashboards o en el encabezado del popover.
- Paginación del historial, estilos y animaciones.

---

## Entrega del `coder` (la llena el coder al terminar)
- Archivos cambiados:
- Comando de prueba ejecutado y salida (resumen):
- Criterios cumplidos / pendientes:
- Dudas para el `tech-lead`:
