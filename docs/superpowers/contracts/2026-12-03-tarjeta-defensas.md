# Contrato de tarea

**Proyecto:** ProyectoPerfilesDeGrado (gestión de titulación)
**Issue de Linear:** N/A (lo crea el chairman antes de pasar la tarea al coder)
**Objetivo (una frase):** Mostrar una tarjeta "Defensas" de solo lectura con fecha, hora y lugar de las defensas privada y pública ("No asignado" si falta) en el detalle de proyecto de Administración, en la tarjeta de proyecto del Tutor y en Inicio / Mi proyecto del Estudiante.

## Contexto
- Pedido del usuario: tarjeta con fechas, lugares y horas de las defensas privada y pública, visible para admins, tutores y estudiantes; si no está programada, "No asignado".
- Los datos ya existen y ya llegan al front. No hace falta backend:
  - BD: columnas `defensa_privada_en`, `defensa_privada_lugar`, `defensa_publica_en`, `defensa_publica_lugar` (esquema `titulacion`), mapeadas por `defenseSchedulesPayload(row)` en `server/index.js:899`.
  - Admin: `GET /api/admin/projects/:projectId` (`server/index.js:4232`) devuelve `project.defenses` (línea 4365).
  - Tutor: `GET /api/tutor/dashboard` (`server/index.js:5483`) devuelve `defenses` por asignación (línea 5609).
  - Estudiante: `GET /api/student/bootstrap` (`server/index.js:6709`) usa `projectPayload()` con `defenses` (líneas 889 y 6870).
  - Tipo en el front: `DefenseSchedules` en `src/timeline.ts:1-2` (`scheduledAt: string | null`, `location: string | null`).
- Ya existe `DefenseScheduleStatus` (`src/App.tsx:887`). Solo muestra defensas cuya fase ya está habilitada (`available`), junta fecha y hora en un solo texto y, si falta algo, da indicaciones. No está en el detalle de Admin. No cumple el pedido: no muestra siempre las dos filas, ni "No asignado", ni separa fecha, hora y lugar.
- Decisión: crear un componente nuevo y pequeño, `DefensesCard`, que muestre los datos. `DefenseScheduleStatus` se queda solo con las indicaciones pendientes, así la fecha no sale dos veces en la misma vista.

## Stack y restricciones
- Lenguaje / framework / librerías permitidas: React + TypeScript en `src/App.tsx`, CSS en `src/styles.css`. `Intl.DateTimeFormat` nativo.
- Tecnologías prohibidas o fuera de alcance: dependencias nuevas, endpoints nuevos, cambios en `server/`, cambios de esquema de BD.

## Archivos
- A crear: ninguno (este contrato aparte).
- A modificar:
  - `src/App.tsx`
    - Junto a `formatDate` (~1112): agregar `DefensesCard` (o junto a `DefenseScheduleStatus`, ~887).
    - `DefenseScheduleStatus` (~887-896): cambiar el filtro a `item.schedule.available && !item.schedule.scheduledAt`. Desde ahora solo muestra las indicaciones pendientes. Los textos no cambian.
    - `ExistingProject` (Estudiante, Mi proyecto, ~939): poner `<DefensesCard defenses={project.defenses} />` junto a `DefenseScheduleStatus`, inmediatamente antes.
    - `HomeView` (Estudiante, Inicio, ~1338): igual, antes de `DefenseScheduleStatus`.
    - `TutorPortal` → `projectCard` (~1595): igual, antes de `DefenseScheduleStatus`.
    - `ReviewerPortal` (~1788 y ~1803): igual, antes de cada `DefenseScheduleStatus`. No se pidió, pero sin esto el revisor dejaría de ver la fecha programada al aplicar el cambio de filtro. Agregarlo es lo que cuesta menos.
    - `AdminProjectWorkspace` (~2014): poner `<DefensesCard defenses={detail.project.defenses} />` justo después de `<section className="admin-project-context">…</section>` y antes de la tarjeta "Formulario 1". Debe verse también con el proyecto cerrado (`isClosed`).
  - `src/styles.css`: reutilizar `.defense-schedule-status` (líneas 251-259 y 894) en lo posible. Agregar solo las reglas mínimas para `.defenses-card`: borde, padding, título y un `dl` de 3 pares por fila. En móvil (bloque de 894) va a 1 columna.
- No tocar: `server/**`, `src/timeline.ts`, `database/**`, `AdminDefensesPanel`, `AdminDefenseCalendar`, la lógica de `ProjectPhaseTimeline` y `defensePendingMessage`.

## Interfaces y contratos
```tsx
function DefensesCard({ defenses }: { defenses: DefenseSchedules }): JSX.Element
```
- Siempre muestra un `<section className="defenses-card" aria-label="Defensas">` con el título visible "Defensas" y dos filas en este orden: "Defensa privada" (`defenses.private`) y "Defensa pública" (`defenses.public`). No filtra por `available`.
- Cada fila tiene tres pares etiqueta/valor: "Fecha", "Hora", "Lugar".
  - Fecha: `new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: 'America/La_Paz' }).format(new Date(scheduledAt))`.
  - Hora: `new Intl.DateTimeFormat('es-BO', { timeStyle: 'short', timeZone: 'America/La_Paz' }).format(new Date(scheduledAt))`. Usa el mismo locale y el mismo estilo que `formatDate`, más la zona fija de Bolivia que ya usa `defenseInputParts`.
  - Lugar: `location`.
  - Si `scheduledAt` es `null`: Fecha, Hora y Lugar dicen "No asignado". Si hay fecha pero `location` es vacío o `null`: solo Lugar dice "No asignado".
- Solo lectura: sin botones, inputs ni llamadas a la API.
- Para marcar el estado se reutilizan las clases `is-scheduled` / `is-pending` de cada fila.

## Criterios de aceptación
- [ ] 1. Admin → Proyectos → abrir un proyecto: aparece la tarjeta con el título "Defensas" y las filas "Defensa privada" y "Defensa pública", cada una con "Fecha", "Hora" y "Lugar".
- [ ] 2. En un proyecto sin defensas programadas (p. ej. fase Perfil), las 6 celdas de valor dicen "No asignado".
- [ ] 3. En un proyecto con defensa privada programada (fixture `qa.ui.*`), la fila privada muestra fecha, hora y lugar iguales a los de Admin → Defensas privadas / calendario, en hora de Bolivia. La fila pública dice "No asignado".
- [ ] 4. Tutor (`qa.ui.*`): la tarjeta de su proyecto muestra la misma tarjeta "Defensas" con los mismos valores que vio el admin en el criterio 3.
- [ ] 5. Estudiante del mismo proyecto: Inicio y Mi proyecto muestran la tarjeta "Defensas" con los mismos valores.
- [ ] 6. Cuando una defensa está habilitada y sin programar, las indicaciones de `DefenseScheduleStatus` siguen apareciendo (p. ej. "Sube tu documento de defensa…" o "Pendiente de aprobación DAAP…"). Cuando ya está programada, la fecha no sale dos veces en la misma vista.
- [ ] 7. A 390 px de ancho, en los tres portales, no hay scroll horizontal (`document.documentElement.scrollWidth <= 390`) y los valores no se salen de la tarjeta.
- [ ] 8. Sin errores de consola ni peticiones de red fallidas en las vistas tocadas.
- [ ] 9. `npm run build` pasa sin errores de TypeScript.

## Cómo probar
1. `npm run build` (debe terminar con exit 0).
2. Con `npm run dev:api` en marcha: `npm run qa:defenses` y `npm run qa:timeline` (exit 0). No hay cambios de API: sirven como prueba de no regresión.
3. Verificación en navegador (la hace el chairman con Playwright MCP): los criterios 1-8, a 1280 px y a 390 px, con capturas en `.playwright-mcp/`.
- Aviso: el `.env` local apunta a Neon de producción. Los QA y el fixture `qa.ui.*` escriben en producción. El fixture debe tener un proyecto en fase Perfil y otro con la defensa privada programada. Al terminar, borrar el fixture y los datos QA (ver handoff.md, sección 5). El coder no crea datos fuera de los scripts `qa:*`.

## Fuera de alcance
- Cambios en backend, endpoints o BD.
- Mostrar revisores, DAAP, Secretaría, tribunal o estado del documento en la tarjeta.
- Editar o programar defensas desde la tarjeta (eso ya está en `AdminDefensesPanel`).
- Reescribir los textos de `DefenseScheduleStatus` o de `defensePendingMessage`.
- Portales DAAP y Secretaría.

---

## Entrega del `coder` (la llena el coder al terminar)
- Archivos cambiados:
- Comando de prueba ejecutado y salida (resumen):
- Criterios cumplidos / pendientes:
- Dudas para el `tech-lead`:
