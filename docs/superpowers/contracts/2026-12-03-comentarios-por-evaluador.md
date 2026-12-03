# Contrato de tarea

**Proyecto:** ProyectoPerfilesDeGrado (React `src/App.tsx` + Express `server/index.js`), rama `BranchPedro`.
**Issue de Linear:** N/A (el chairman lo crea o vincula).
**Objetivo (una frase):** En Documentos del estudiante, reemplazar la lista de observaciones sueltas por una tarjeta por evaluador de la última ronda cerrada, con dictamen, "Comentarios" y botón "Descargar documento" si subió adjunto.

## Contexto
Pedido del usuario: "la vista está un poco compleja, quiero una tarjeta por cada revisor y docente donde diga comentarios y un botón para descargar el posible documento".

Hoy (`src/App.tsx:1476`) el bloque "Observaciones del perfil" pinta una caja por observación (6 en TIT-2026-000075) y repite en cada una "Pendiente de corrección. Responde este punto al seleccionar 'Subir nueva versión'". El comentario general y el adjunto solo están en "Ver historial de versiones" (`VersionHistoryBody`, `src/App.tsx:1156`). Quien aprobó sin observaciones (Javier) no aparece.

Lo que falta en el payload: `GET /api/documents` (`server/index.js:7193`) solo trae observaciones (`server/index.js:7243-7269`). No trae dictamen, comentario general, adjunto ni a los evaluadores que aprobaron. `GET /api/projects/:id/history` (`server/index.js:6613`) sí los trae, pero para todas las versiones y sin marcar qué ronda está cerrada en cada revisión. Decisión: agregar un campo nuevo a `/api/documents` con la misma subconsulta de "última ronda cerrada" que ya usan las observaciones (`server/index.js:7261-7266`). Así la regla de ronda abierta se cumple sin lógica nueva. No se pide `/history` desde la tarjeta.

## Stack y restricciones
- Lenguaje / framework / librerías permitidas: lo existente (React + TS, Express + `pg`, CSS en `src/*.css`). Reusar `reviewerRoleLabel` (`src/App.tsx:~1213`), `reviewDecisionLabel`, `Icon`, `formatFileSize`, la clase `document-download` o `version-download`.
- Tecnologías prohibidas o fuera de alcance: ninguna dependencia nueva. Ningún cambio de esquema SQL ni migración.

## Archivos
- A crear: ninguno.
- A modificar:
  - `server/index.js`: `/api/documents` (`7193-7330`): una consulta más en el `Promise.all` y el campo `lastRoundReviews` en cada documento.
  - `src/App.tsx`: tipo `StudentDocument` (`321-336`) y el bloque de observaciones de `DocumentsView` (`1476`).
  - El CSS donde viven `.document-observations` y `.observation-pending-note` (`src/*.css:311-327`): estilos de la tarjeta. Borrar las reglas que queden sin uso.
  - `server/qa-history.mjs`: aserciones nuevas (ver "Cómo probar").
- No tocar:
  - `document.observations` (forma y contenido). Lo usan el formulario "Subir nueva versión" (`src/App.tsx:1479`), el foco de navegación (`1397`), `openObservations` (`1418`) y la validación de respuestas del backend (`server/index.js:7438-7480`).
  - `/api/projects/:id/history`, el endpoint de descarga de adjuntos (`server/index.js:6571`) y `VersionHistory`.

## Interfaces y contratos
`GET /api/documents` agrega a cada documento:

```ts
lastRoundReviews: {
  id: string                // revisiones.id
  role: 'TUTOR' | 'REVISOR_1' | 'REVISOR_2' | 'DAAP' | string  // asignaciones_proyecto.tipo
  reviewer: string          // nombre completo del docente
  decision: 'APROBADO' | 'OBSERVADO' | 'RECHAZADO'
  generalComment: string | null
  observations: { number: number; detail: string; status: string; responseVersion: number | null }[]
  attachment: { filename: string; size: number; downloadUrl: string } | null
}[]
```

Reglas del backend:
- Ronda: la misma subconsulta de `server/index.js:7261-7266` (última ronda del documento con `cerrada_en IS NOT NULL`). Si el documento no tiene ronda cerrada: `[]`. Una ronda abierta nunca aporta datos, aunque haya dictámenes ya emitidos.
- Excluir revisiones con `decision = 'PENDIENTE'` (rondas cerradas por anulación o datos legados).
- Orden: TUTOR, REVISOR_1, REVISOR_2, y el resto al final (igual que `server/index.js:6648`).
- `observations`: subconsulta `json_agg` ordenada por `numero`, como en `server/index.js:6633-6635`.
- `downloadUrl`: `/api/projects/${proyecto_id}/review-attachments/${adjunto_id}/download` (el endpoint existente ya bloquea al estudiante en rondas abiertas).
- Nunca seleccionar `contenido_archivo`.
- Filtrar por estudiante con el mismo `JOIN proyecto_estudiantes ... estudiante_id = $1 AND pe.activo` de las otras consultas.

UI (reemplaza solo el `<section className="document-observations">` de `src/App.tsx:1476`):
- Se muestra si `document.lastRoundReviews.length > 0`. Título actual sin cambios ("Observaciones del perfil" / "... del documento privado" / "... del documento final"). Se mantiene el contador "N pendientes" (cuenta `document.observations` con estado `ABIERTA`), solo cuando es mayor que 0.
- Una línea fija bajo el título, solo si hay observaciones `ABIERTA`: "Responde las observaciones al seleccionar “Subir nueva versión”." Esa línea reemplaza la nota repetida por observación.
- Una tarjeta (`article`) por elemento de `lastRoundReviews`, con:
  - Cabecera: nombre del evaluador, rol con `reviewerRoleLabel(role)`, y una insignia de dictamen: "Aprobado" (verde) u "Observado" (ámbar). Para `role === 'DAAP'` con `OBSERVADO` o `RECHAZADO`, mostrar "Rechazado", igual que `VersionHistoryBody`.
  - Una sección con el encabezado visible "Comentarios": el `generalComment` como párrafo, si existe. Debajo, las `observations` como lista numerada simple. A una observación con estado distinto de `ABIERTA` se le añade una nota corta en gris: "Respondida en V{responseVersion}" o "Resuelta" si está `CERRADA`. Si no hay comentario ni observaciones: "Sin comentarios."
  - Si `attachment` no es null: un enlace con estilo de botón, "Descargar documento" con `Icon name="download"`, `href={attachment.downloadUrl}`, y debajo el nombre del archivo y su tamaño (`formatFileSize`).
- Layout: grilla de tarjetas. A 1280 px, dos o más columnas con `repeat(auto-fit, minmax(260px, 1fr))`. A 390 px, una columna sin scroll horizontal. El botón ocupa el ancho de la tarjeta en móvil.
- El historial de versiones queda igual debajo.

## Criterios de aceptación
Verificación en vivo: app local contra Neon (producción). Entrar como `sofia.arnez@est.univalle.edu`, solo lectura, proyecto TIT-2026-000075, Documentos, tarjeta del perfil. No subir versiones ni responder.
- [ ] C1 (1280 px): el bloque muestra 3 tarjetas, en este orden: Ernesto (Tutor, Observado), Claudia (Revisor 1 o 2, Observado) y Javier (Revisor, Aprobado).
- [ ] C2: cada tarjeta tiene el encabezado visible "Comentarios". Ernesto y Claudia muestran su comentario general (si lo hay) y sus 3 observaciones numeradas. Javier muestra su comentario.
- [ ] C3: las 3 tarjetas tienen el botón "Descargar documento". Al hacer clic se descarga el .docx de ese evaluador: respuesta 200 en la petición `/review-attachments/.../download`.
- [ ] C4: el texto "Pendiente de corrección. Responde este punto…" ya no aparece. La línea fija sobre "Subir nueva versión" aparece una sola vez.
- [ ] C5: el contador "6 pendientes" (o el número real de observaciones `ABIERTA`) sigue visible.
- [ ] C6: al pulsar "Subir nueva versión", el formulario lista las mismas 6 observaciones abiertas con su textarea, igual que antes. Cancelar sin enviar.
- [ ] C7 (390 px): las tarjetas se ven en una columna, sin scroll horizontal (`document.documentElement.scrollWidth <= 390`). El botón y el texto no se cortan.
- [ ] C8: "Ver historial de versiones" sigue funcionando igual.
- [ ] C9: sin errores en consola y sin peticiones fallidas al cargar Documentos.
- [ ] C10 (regla de ronda abierta, cubierta por QA): con una ronda abierta y sin ronda cerrada previa, `lastRoundReviews` es `[]`. Con una ronda cerrada seguida de una abierta, solo aparecen los datos de la cerrada.

## Cómo probar
1. `npm run build`: sin errores de TypeScript.
2. `npm run qa:history`: agregar en `server/qa-history.mjs`:
   - Proyecto A (bloque "pending-only-latest", ~línea 188): `docOf('DOCUMENTO_PRIVADO').lastRoundReviews` tiene 1 elemento con `role === 'DAAP'`, `decision` distinto de `PENDIENTE` y una observación con `detail === 'Falta el marco legal.'`. `docOf('PERFIL_PROYECTO').lastRoundReviews` tiene todas las decisiones en `APROBADO`. `JSON.stringify(documents)` no contiene `contenido_archivo`.
   - Proyecto B (ronda abierta con dictámenes, ~línea 199): `GET /api/documents` como `B.student` devuelve `lastRoundReviews` igual a `[]` para el perfil.
   - Si el fixture tiene una revisión con adjunto en una ronda cerrada: su `attachment.downloadUrl` termina en `/download` y un GET con la cookie del estudiante responde 200.
3. `npm run qa:attachments` y `npm run qa:flow`: deben seguir en verde (regresión de descarga y del ciclo de subida con respuestas).
4. Verificación en navegador (la hace el chairman con Playwright MCP): criterios C1 a C9 a 1280 y 390 px. Evidencia en `.playwright-mcp/`.

## Fuera de alcance
- Cambiar el formulario "Subir nueva versión" o la forma de `document.observations`.
- Cambiar `/history`, `VersionHistory`, las vistas de tutor, revisor y admin, o `rejectionReasons` de "Mi proyecto".
- Mostrar rondas anteriores a la última cerrada (eso queda en el historial).
- Tarjetas de tribunal o defensa: solo se pintan los evaluadores que existan en `revisiones` de esa ronda.
- Deploy a producción y commits (los decide el chairman).

---

## Entrega del `coder` (la llena el coder al terminar)
- Archivos cambiados:
- Comando de prueba ejecutado y salida (resumen):
- Criterios cumplidos / pendientes:
- Dudas para el `tech-lead`:
