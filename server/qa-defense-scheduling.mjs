import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'
import { runMissingDefenseDocumentReminders } from './index.js'

const { Pool } = pg
const port = Number(process.env.PORT ?? 3001)
const apiUrl = `http://127.0.0.1:${port}`
const pool = new Pool(databaseConnectionOptions())

const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'DefenseSchedulingQA-2026'
const accounts = {}
const projects = { A: '', B: '', C: '', E: '' }
const cookies = {}
const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// El .env apunta a producción: fechas lejanas y aleatorias para no chocar con defensas reales ni con otras corridas.
const baseDay = Date.UTC(2099, 0, 1) + Math.floor(Math.random() * 300) * 86400000
// Hora local de Bolivia (UTC-4 fijo) escrita como reloj UTC; `dayOffset` días y `minutes` minutos después de las 10:00.
const localParts = (localMs) => { const iso = new Date(localMs).toISOString(); return { date: iso.slice(0, 10), time: iso.slice(11, 16) } }
const slot = (dayOffset, minutes = 0) => localParts(baseDay + dayOffset * 86400000 + 10 * 3600000 + minutes * 60000)
const instantOf = ({ date, time }) => new Date(`${date}T${time}:00-04:00`)
const shifted = (instant, minutes) => localParts(instant.getTime() - 4 * 3600000 + minutes * 60000)
const dmy = ({ date, time }) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)} ${time}`

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status}`)
  return response
}

async function createAccount(client, { key, role, careerId }) {
  const email = `qa.defenses.${key.toLowerCase()}.${suffix}@univalle.edu`
  const user = await client.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', $1, $2, $3, true, now())
     RETURNING id`,
    [key, email, await bcrypt.hash(password, 10)],
  )
  const roleRow = await client.query(`SELECT id FROM titulacion.roles WHERE codigo = $1 AND activo`, [role])
  assert.ok(roleRow.rows[0], `No existe el rol ${role}`)
  await client.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) VALUES ($1, $2, true)`, [user.rows[0].id, roleRow.rows[0].id])
  accounts[key] = { userId: user.rows[0].id, email, teacherId: '', studentId: '' }
  if (role === 'ESTUDIANTE') {
    const student = await client.query(
      `INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario, activo)
       VALUES ($1, $2, $3, true) RETURNING id`,
      [user.rows[0].id, careerId, `QA-DEF-${key}-${suffix}`],
    )
    accounts[key].studentId = student.rows[0].id
  }
  if (role === 'TUTOR' || role === 'REVISOR' || role === 'DAAP') {
    const teacher = await client.query(
      `INSERT INTO titulacion.docentes (usuario_id, carrera_id, codigo_docente, especialidad, activo)
       VALUES ($1, $2, $3, 'Pruebas automatizadas', true) RETURNING id`,
      [user.rows[0].id, careerId, `QA-DEF-${key}-${suffix}`],
    )
    accounts[key].teacherId = teacher.rows[0].id
  }
}

async function createProject(client, values, { code, title, studentKey }) {
  const project = await client.query(
    `INSERT INTO titulacion.proyectos
      (codigo_seguimiento, gestion_id, modalidad_id, fase_actual_id, estado_actual_id, titulo_tentativo, descripcion, objetivo_general, creado_por_usuario_id)
     VALUES ($1, $2, $3, $4, $5, $6, 'Proyecto temporal para verificar convocatoria privada y pública.', 'Validar la programación de defensas y sus notificaciones.', $7)
     RETURNING id`,
    [code, values.management_id, values.modality_id, values.registration_phase_id, values.registered_state_id, title, accounts[studentKey].userId],
  )
  await client.query(`INSERT INTO titulacion.proyecto_estudiantes (proyecto_id, estudiante_id, es_responsable_principal) VALUES ($1, $2, true)`, [project.rows[0].id, accounts[studentKey].studentId])
  return project.rows[0].id
}

async function setup() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const catalog = await client.query(`
      SELECT
        (SELECT id FROM titulacion.carreras WHERE codigo = 'SIS' AND activa) AS career_id,
        (SELECT id FROM titulacion.gestiones WHERE activa ORDER BY fecha_inicio DESC NULLS LAST LIMIT 1) AS management_id,
        (SELECT id FROM titulacion.modalidades_titulacion WHERE activa ORDER BY codigo LIMIT 1) AS modality_id,
        (SELECT id FROM titulacion.fases WHERE codigo = 'REGISTRO') AS registration_phase_id,
        (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'REGISTRADO') AS registered_state_id,
        (SELECT id FROM titulacion.fases WHERE codigo = 'DOCUMENTO_PRIVADO') AS private_phase_id,
        (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_DOCUMENTO_PRIVADO') AS private_state_id,
        (SELECT id FROM titulacion.fases WHERE codigo = 'DOCUMENTO_PUBLICO') AS public_phase_id,
        (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_DOCUMENTO_PUBLICO') AS public_state_id,
        (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'ANULADO') AS cancelled_state_id`,
    )
    const values = catalog.rows[0]
    assert.ok(Object.values(values).every(Boolean), 'Faltan catálogos para QA de programación de defensas')
    await createAccount(client, { key: 'Admin', role: 'ADMINISTRADOR', careerId: values.career_id })
    await createAccount(client, { key: 'Student', role: 'ESTUDIANTE', careerId: values.career_id })
    await createAccount(client, { key: 'StudentB', role: 'ESTUDIANTE', careerId: values.career_id })
    await createAccount(client, { key: 'StudentC', role: 'ESTUDIANTE', careerId: values.career_id })
    await createAccount(client, { key: 'StudentE', role: 'ESTUDIANTE', careerId: values.career_id })
    await createAccount(client, { key: 'Tutor', role: 'TUTOR', careerId: values.career_id })
    await createAccount(client, { key: 'ReviewerOne', role: 'REVISOR', careerId: values.career_id })
    await createAccount(client, { key: 'ReviewerTwo', role: 'REVISOR', careerId: values.career_id })
    await createAccount(client, { key: 'Daap', role: 'DAAP', careerId: values.career_id })
    projects.A = await createProject(client, values, { code: `QA-DEF-${suffix}`, title: 'Proyecto QA de defensas', studentKey: 'Student' })
    await client.query(
      `INSERT INTO titulacion.asignaciones_proyecto
        (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en)
       VALUES ($1, $2, 'TUTOR', $3, true, now()),
              ($1, $4, 'REVISOR_1', $3, true, null),
              ($1, $5, 'REVISOR_2', $3, true, null)`,
      [projects.A, accounts.Tutor.teacherId, accounts.Admin.userId, accounts.ReviewerOne.teacherId, accounts.ReviewerTwo.teacherId],
    )
    // Proyecto B: ya entregó su documento privado (SQL directo) para probar choques y concurrencia.
    projects.B = await createProject(client, values, { code: `QA-DEF-B-${suffix}`, title: 'Proyecto QA de defensas B', studentKey: 'StudentB' })
    await moveTo(client, projects.B, values.private_phase_id, values.private_state_id, 'QA: proyecto B habilitado para defensa privada.', '0 days')
    const documentB = await client.query(
      `INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id)
       VALUES ($1, $2, 'Documento privado QA B', 'DOCUMENTO_PRIVADO', $3) RETURNING id`,
      [projects.B, values.private_phase_id, accounts.StudentB.userId],
    )
    // B necesita equipo completo: programar crea la ronda del tribunal y exige tutor y dos revisores.
    await client.query(
      `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en)
       VALUES ($1, $2, 'TUTOR', $5, true, now()), ($1, $3, 'REVISOR_1', $5, true, null), ($1, $4, 'REVISOR_2', $5, true, null)`,
      [projects.B, accounts.Tutor.teacherId, accounts.ReviewerOne.teacherId, accounts.ReviewerTwo.teacherId, accounts.Admin.userId],
    )
    const versionB = await insertVersion(client, documentB.rows[0].id, accounts.StudentB.userId, 'privado-qa-b.docx')
    // El documento privado de B ya fue aprobado por el DAAP (ronda DAAP cerrada), así que su defensa se puede programar.
    const daapAssignmentB = await client.query(
      `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo)
       VALUES ($1, $2, 'DAAP', $3, true) RETURNING id`,
      [projects.B, accounts.Daap.teacherId, accounts.Admin.userId],
    )
    const daapRoundB = await client.query(
      `INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id, es_daap, cerrada_en)
       VALUES ($1, $2, 1, $3, true, now()) RETURNING id`,
      [versionB, values.private_phase_id, accounts.Admin.userId],
    )
    await client.query(
      `INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id, decision, decidida_en) VALUES ($1, $2, 'APROBADO', now())`,
      [daapRoundB.rows[0].id, daapAssignmentB.rows[0].id],
    )
    // Proyecto C: documento privado sin versión y fase iniciada hace 1 día (recordatorio).
    projects.C = await createProject(client, values, { code: `QA-DEF-C-${suffix}`, title: 'Proyecto QA de defensas C', studentKey: 'StudentC' })
    await moveTo(client, projects.C, values.private_phase_id, values.private_state_id, 'QA: proyecto C habilitado para defensa privada.', '1 day')
    await client.query(
      `INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id)
       VALUES ($1, $2, 'Documento privado QA C', 'DOCUMENTO_PRIVADO', $3)`,
      [projects.C, values.private_phase_id, accounts.StudentC.userId],
    )
    // Proyecto E: ronda pública abierta por SQL; la cierra un revisor como último dictamen.
    projects.E = await createProject(client, values, { code: `QA-DEF-E-${suffix}`, title: 'Proyecto QA de defensas E', studentKey: 'StudentE' })
    await moveTo(client, projects.E, values.public_phase_id, values.public_state_id, 'QA: proyecto E en defensa pública.', '0 days')
    await client.query(
      `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en)
       VALUES ($1, $2, 'TUTOR', $3, true, now()), ($1, $4, 'REVISOR_1', $3, true, null), ($1, $5, 'REVISOR_2', $3, true, null)`,
      [projects.E, accounts.Tutor.teacherId, accounts.Admin.userId, accounts.ReviewerOne.teacherId, accounts.ReviewerTwo.teacherId],
    )
    const documentE = await client.query(
      `INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id)
       VALUES ($1, $2, 'Documento final QA E', 'DOCUMENTO_PUBLICO', $3) RETURNING id`,
      [projects.E, values.public_phase_id, accounts.StudentE.userId],
    )
    const versionE = await insertVersion(client, documentE.rows[0].id, accounts.StudentE.userId, 'final-qa-e.docx')
    const roundE = await client.query(
      `INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id) VALUES ($1, $2, 1, $3) RETURNING id`,
      [versionE, values.public_phase_id, accounts.Admin.userId],
    )
    await client.query(
      `INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id)
       SELECT $1, id FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $2 AND tipo IN ('TUTOR', 'REVISOR_1', 'REVISOR_2')`,
      [roundE.rows[0].id, projects.E],
    )
    await client.query('COMMIT')
    return values
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

async function insertVersion(client, documentId, userId, filename) {
  const result = await client.query(
    `INSERT INTO titulacion.versiones_documento
      (documento_id, numero_version, nombre_archivo, ruta_archivo, mime_type, tamano_bytes, hash_archivo, subido_por_usuario_id, comentario_entrega)
     VALUES ($1, 1, $2, $3, $4, 128, $5, $6, 'Versión de QA.')
     RETURNING id`,
    [documentId, filename, `uploads/proyectos/qa/${filename}`, docxType, crypto.createHash('sha256').update(`${filename}-${suffix}`).digest('hex'), userId],
  )
  return result.rows[0].id
}

async function login(key) {
  const response = await expect(await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: accounts[key].email, password }),
  }), 200, `Inicio de sesión ${key}`)
  cookies[key] = response.headers.get('set-cookie')?.split(';')[0] ?? ''
}

async function moveTo(client, projectId, phaseId, stateId, reason, age = '0 days') {
  await client.query(
    `INSERT INTO titulacion.historial_estados
      (proyecto_id, estado_nuevo_id, fase_nueva_id, cambiado_por_usuario_id, motivo, cambiado_en)
     VALUES ($1, $2, $3, $4, $5, now() - $6::interval)`,
    [projectId, stateId, phaseId, accounts.Admin.userId, reason, age],
  )
}

// Evita que el worker de producción envíe push o correo de avisos QA a administradores reales.
async function cancelDeliveries() {
  const ids = Object.values(projects).filter(Boolean)
  if (ids.length === 0) return
  await pool.query(
    `UPDATE titulacion.entregas_notificaciones_push SET estado = 'CANCELADO', actualizada_en = now()
     WHERE estado IN ('PENDIENTE', 'PROCESANDO')
       AND notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE proyecto_id = ANY($1::uuid[]))`,
    [ids],
  )
  await pool.query(
    `UPDATE titulacion.cola_correos_notificacion SET estado = 'CANCELADO'
     WHERE estado = 'PENDIENTE'
       AND notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE proyecto_id = ANY($1::uuid[]))`,
    [ids],
  )
}

async function cleanup() {
  const userIds = Object.values(accounts).map((account) => account.userId).filter(Boolean)
  const projectIds = Object.values(projects).filter(Boolean)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    for (const projectId of projectIds) {
      const reviewIds = `SELECT r.id FROM titulacion.revisiones r JOIN titulacion.rondas_revision rr ON rr.id = r.ronda_revision_id JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id = $1`
      await client.query('DELETE FROM titulacion.auditoria WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE proyecto_id = $1)', [projectId])
      await client.query('DELETE FROM titulacion.notificaciones WHERE proyecto_id = $1', [projectId])
      await client.query(`DELETE FROM titulacion.observaciones WHERE revision_id IN (${reviewIds})`, [projectId])
      await client.query(`DELETE FROM titulacion.revisiones WHERE id IN (${reviewIds})`, [projectId])
      await client.query(`DELETE FROM titulacion.rondas_revision WHERE version_documento_id IN (SELECT vd.id FROM titulacion.versiones_documento vd JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id = $1)`, [projectId])
      await client.query('DELETE FROM titulacion.documentos WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.defensas_programadas WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.historial_estados WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.proyecto_estudiantes WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.proyectos WHERE id = $1', [projectId])
    }
    if (userIds.length > 0) {
      await client.query('DELETE FROM titulacion.auditoria WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE usuario_id = ANY($1::uuid[]))', [userIds])
      await client.query('DELETE FROM titulacion.notificaciones WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.sesiones_usuario WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.usuario_roles WHERE usuario_id = ANY($1::uuid[])', [userIds])
    }
    for (const account of Object.values(accounts)) {
      if (account.studentId) await client.query('DELETE FROM titulacion.estudiantes WHERE id = $1', [account.studentId])
      if (account.teacherId) await client.query('DELETE FROM titulacion.docentes WHERE id = $1', [account.teacherId])
    }
    if (userIds.length > 0) await client.query('DELETE FROM titulacion.usuarios WHERE id = ANY($1::uuid[])', [userIds])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

const json = (cookie, body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })
const getAs = (key, path) => fetch(`${apiUrl}${path}`, { headers: { Cookie: cookies[key] } })
const putSchedule = (projectId, type, parts, location = 'Auditorio QA') => fetch(`${apiUrl}/api/admin/projects/${projectId}/defense-schedules/${type}`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookies.Admin }, body: JSON.stringify({ ...parts, location }),
})
const privateCriteria = (value) => ['FUENTES_ACTUALIZADAS', 'ANALISIS_LITERATURA', 'METODOLOGIA', 'RESULTADOS_OBJETIVOS', 'CONCLUSIONES_OBJETIVOS'].map((code) => ({ code, value }))
const approvedPrivate = { decision: 'APROBADO', generalComment: 'Cumple la guía.', observations: [], backgroundCriteria: privateCriteria('BUENO') }
const observedPrivate = { decision: 'OBSERVADO', generalComment: 'Requiere ajustes.', observations: ['Ajustar la metodología.'], backgroundCriteria: privateCriteria('REGULAR') }
const approvedPublic = { decision: 'APROBADO', generalComment: 'Ratificado.', observations: [], publicRatification: 'SI' }

// Los formularios del tribunal se habilitan desde la hora de la defensa: se adelanta un minuto al pasado solo mientras dura el dictamen.
async function atDefenseTime(projectId, action) {
  const schedule = (await pool.query(
    `SELECT s.id, s.fecha_hora FROM titulacion.defensas_programadas s
     WHERE s.proyecto_id = $1
       AND s.tipo = (SELECT CASE d.tipo_documento WHEN 'DOCUMENTO_PRIVADO' THEN 'PRIVADA' ELSE 'PUBLICA' END
                     FROM titulacion.rondas_revision rr
                     JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id
                     JOIN titulacion.documentos d ON d.id = vd.documento_id
                     WHERE d.proyecto_id = $1 AND rr.cerrada_en IS NULL AND NOT rr.es_daap
                     LIMIT 1)`,
    [projectId],
  )).rows[0]
  if (!schedule) return action()
  await pool.query(`UPDATE titulacion.defensas_programadas SET fecha_hora = now() - interval '1 minute' WHERE id = $1`, [schedule.id])
  try { return await action() } finally { await pool.query(`UPDATE titulacion.defensas_programadas SET fecha_hora = $2 WHERE id = $1`, [schedule.id, schedule.fecha_hora]) }
}

async function reviewerDecide(key, body, label, projectId = projects.A) {
  const type = key === 'ReviewerOne' ? 'REVISOR_1' : 'REVISOR_2'
  const pending = await pool.query(
    `SELECT r.id FROM titulacion.revisiones r JOIN titulacion.asignaciones_proyecto a ON a.id = r.asignacion_proyecto_id
     WHERE a.proyecto_id = $1 AND a.tipo = $2 AND r.decision = 'PENDIENTE'`,
    [projectId, type],
  )
  assert.equal(pending.rows.length, 1, `${label}: debe existir exactamente una revisión pendiente`)
  return atDefenseTime(projectId, async () => expect(await fetch(`${apiUrl}/api/reviewer/reviews/${pending.rows[0].id}/decision`, json(cookies[key], body)), 200, label))
}
const tutorDecide = (body, label, projectId = projects.A) => atDefenseTime(projectId, () => fetch(`${apiUrl}/api/tutor/projects/${projectId}/formulario2`, json(cookies.Tutor, body)).then((response) => expect(response, 200, label)))

function uploadVersion(documentId, { name = 'documento-qa.docx', responses = null } = {}) {
  const body = new FormData()
  body.set('document', new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0])], { type: docxType }), name)
  if (responses) body.set('observationResponses', JSON.stringify(responses))
  return fetch(`${apiUrl}/api/documents/${documentId}/versions`, { method: 'POST', headers: { Cookie: cookies.Student }, body })
}

async function notices(type, projectId = projects.A) {
  const result = await pool.query(
    `SELECT usuario_id, titulo, mensaje, enlace, proyecto_id FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = $2 ORDER BY creada_en`,
    [projectId, type],
  )
  return result.rows
}

function assertTeamNotices(rows, { count, versionText, kind, label }) {
  const teamIds = [accounts.Tutor.userId, accounts.ReviewerOne.userId, accounts.ReviewerTwo.userId].sort()
  assert.equal(rows.length, count * 3, `${label}: se esperaban ${count * 3} avisos`)
  const latest = rows.slice(-3)
  assert.deepEqual(latest.map((item) => item.usuario_id).sort(), teamIds, `${label}: cada participante debe recibir exactamente 1 aviso`)
  for (const item of latest) {
    assert.match(item.mensaje, new RegExp(`${versionText.replace(/[()]/g, '\\$&')} del documento de defensa ${kind}`), `${label}: texto de versión`)
    assert.match(item.mensaje, /La revisión ya está disponible/, `${label}: texto de revisión disponible`)
    assert.match(item.titulo, /subido: revisión disponible/, `${label}: título`)
  }
  return latest
}

async function calendar(from, to) {
  return fetch(`${apiUrl}/api/admin/defense-calendar?from=${from}&to=${to}`, { headers: { Cookie: cookies.Admin } })
}

try {
  const catalog = await setup()
  for (const key of ['Admin', 'Student', 'Tutor', 'ReviewerOne', 'ReviewerTwo', 'Daap']) await login(key)
  const A = projects.A
  const B = projects.B
  const C = projects.C
  const E = projects.E
  const codeA = `QA-DEF-${suffix}`

  // Fase todavía no habilitada para A.
  await expect(await putSchedule(A, 'PRIVATE', slot(0)), 409, 'Bloqueo de defensa privada antes de su fase')

  const client = await pool.connect()
  try { await moveTo(client, A, catalog.private_phase_id, catalog.private_state_id, 'QA: proyecto habilitado para defensa privada.') } finally { client.release() }
  const privateDocument = await pool.query(
    `INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id)
     VALUES ($1, $2, 'Documento privado QA', 'DOCUMENTO_PRIVADO', $3) RETURNING id`,
    [A, catalog.private_phase_id, accounts.Student.userId],
  )
  const privateDocumentId = privateDocument.rows[0].id

  // Caso 1: sin documento entregado. Caso 2: fecha pasada (gana sobre las demás validaciones).
  let body = await (await expect(await putSchedule(A, 'PRIVATE', slot(0)), 409, 'Programar sin documento entregado')).json()
  assert.equal(body.code, 'DEFENSE_DOCUMENT_MISSING')
  assert.equal(body.message, 'Falta que el estudiante suba el documento.')
  const yesterday = localParts(Date.now() - 4 * 3600000 - 86400000)
  body = await (await expect(await putSchedule(A, 'PRIVATE', yesterday), 422, 'Fecha de ayer')).json()
  assert.equal(body.code, 'DEFENSE_IN_PAST')
  const justNow = localParts(Date.now() - 4 * 3600000)
  await expect(await putSchedule(A, 'PRIVATE', justNow), 422, 'Fecha-hora igual o anterior a ahora')
  const listWithoutDocument = (await (await expect(await getAs('Admin', '/api/admin/defenses/PRIVATE'), 200, 'Listado sin documento')).json()).projects
  assert.equal(listWithoutDocument.find((item) => item.projectId === A).documentUploaded, false, 'A aún no entregó documento')
  assert.equal(listWithoutDocument.find((item) => item.projectId === B).documentUploaded, true, 'B ya entregó documento')

  // Caso 11 (D3): primera entrega abre la ronda y avisa a tutor y revisores, sin duplicado para el tutor.
  await expect(await uploadVersion(privateDocumentId, { name: 'privado-qa.docx' }), 201, 'Primera entrega privada queda pendiente del DAAP')
  const pendingDaapNotices = await notices('DOCUMENTO_PRIVADO_PENDIENTE_DAAP')
  for (const key of ['Tutor', 'ReviewerOne', 'ReviewerTwo']) assert.equal(pendingDaapNotices.filter((item) => item.usuario_id === accounts[key].userId).length, 1, `Aviso pendiente DAAP a ${key}`)
  assert.equal((await notices('DEFENSA_PRIVADA_ASIGNADA')).length, 0, 'La carga privada ya no abre la ronda del tribunal ni avisa de ella')
  assert.equal((await notices('DOCUMENTO_ACTUALIZADO_TUTOR')).length, 0, 'El tutor no debe recibir el aviso genérico por el documento privado')
  await expect(await fetch(`${apiUrl}/api/admin/projects/${A}/daap`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookies.Admin }, body: JSON.stringify({ daapId: accounts.Daap.teacherId }) }), 200, 'Asignación del DAAP abre su ronda')
  const studentDocuments = await expect(await getAs('Student', '/api/documents'), 200, 'Documentos con ronda DAAP abierta')
  const privatePayload = (await studentDocuments.json()).documents.find((item) => item.id === privateDocumentId)
  assert.equal(privatePayload.reviewInProgress, true)
  assert.equal(privatePayload.canUploadVersion, false)
  await expect(await uploadVersion(privateDocumentId, { name: 'privado-qa.docx' }), 403, 'Nueva versión bloqueada mientras el DAAP revisa')
  const versionsAfterBlock = await pool.query('SELECT count(*)::int AS total FROM titulacion.versiones_documento WHERE documento_id = $1', [privateDocumentId])
  assert.equal(versionsAfterBlock.rows[0].total, 1, 'El rechazo no debe crear una segunda versión')
  // El DAAP aprueba la versión por su API: recién entonces se puede programar la defensa privada.
  const daapMatrix = (codes, value) => codes.map((code) => ({ code, value }))
  const daapReview = (await (await expect(await getAs('Daap', '/api/daap/dashboard'), 200, 'Dashboard del DAAP')).json()).pendingReviews.find((item) => item.projectId === A)
  await expect(await fetch(`${apiUrl}/api/daap/reviews/${daapReview.id}/decision`, json(cookies.Daap, {
    decision: 'APROBADO',
    generalComment: 'Cumple la guía.',
    observations: [],
    formatCriteria: daapMatrix(['TITULO', 'INDICE', 'ORDEN_GUIA', 'FORMATO', 'NUMERO_HOJAS', 'ETAPAS_INVESTIGACION', 'CRONOGRAMA', 'CITAS', 'REFERENCIAS', 'REDACCION'], 'SI'),
    backgroundCriteria: daapMatrix(['PROBLEMA', 'JUSTIFICACION', 'FUENTES', 'ANALISIS_LITERATURA', 'PERSPECTIVA_TEORICA', 'VINCULO_TEORIA', 'VIABILIDAD_OBJETIVOS', 'COHERENCIA_OBJETIVOS', 'METODOLOGIA_PERTINENTE', 'METODOLOGIA_RESPONDE'], 'BUENO'),
  })), 200, 'El DAAP aprueba el documento privado')

  // Criterios 2f y 4: cada payload entrega fase, estado y documentUploaded.
  const adminDetail = await (await expect(await getAs('Admin', `/api/admin/projects/${A}`), 200, 'Detalle administrativo de defensa privada')).json()
  assert.equal(adminDetail.project.defenses.private.scheduledAt, null, 'El detalle administrativo no informa la convocatoria privada pendiente')
  assert.equal(adminDetail.project.defenses.private.documentUploaded, true)
  assert.equal(adminDetail.project.defenses.public.documentUploaded, false)
  assert.equal(adminDetail.project.phaseCode, 'DOCUMENTO_PRIVADO')
  assert.equal(adminDetail.project.statusCode, 'EN_DOCUMENTO_PRIVADO')
  const studentBootstrap = (await (await expect(await getAs('Student', '/api/student/bootstrap'), 200, 'Bootstrap del estudiante')).json()).project
  assert.deepEqual([studentBootstrap.phaseCode, studentBootstrap.statusCode, studentBootstrap.defenses.private.documentUploaded], ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', true])
  const tutorProject = (await (await expect(await getAs('Tutor', '/api/tutor/dashboard'), 200, 'Dashboard del tutor')).json()).projects.find((item) => item.projectId === A)
  assert.deepEqual([tutorProject.phaseCode, tutorProject.statusCode, tutorProject.defenses.private.documentUploaded], ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', true])
  const reviewerDashboard = await (await expect(await getAs('ReviewerOne', '/api/reviewer/dashboard'), 200, 'Dashboard del revisor')).json()
  const reviewerProject = reviewerDashboard.defenseProjects.find((item) => item.projectId === A)
  assert.deepEqual([reviewerProject.phaseCode, reviewerProject.statusCode, reviewerProject.defenses.private.documentUploaded], ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', true])

  // Programación válida de A y verificación de lo guardado.
  const privateSchedule = await expect(await putSchedule(A, 'PRIVATE', slot(0), 'Auditorio A'), 200, 'Programación de defensa privada')
  assert.match((await privateSchedule.json()).message, /notificó/i, 'La programación no informó las notificaciones')
  const reviewerReview = (await (await expect(await getAs('ReviewerOne', '/api/reviewer/dashboard'), 200, 'Dashboard del revisor tras programar')).json()).pendingReviews.find((item) => item.projectId === A)
  assert.deepEqual([reviewerReview.phaseCode, reviewerReview.statusCode, reviewerReview.defenses.private.documentUploaded], ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', true])
  const storedPrivate = await pool.query(
    `SELECT to_char(fecha_hora AT TIME ZONE 'America/La_Paz', 'YYYY-MM-DD HH24:MI') AS fecha_hora, lugar
     FROM titulacion.defensas_programadas WHERE proyecto_id = $1 AND tipo = 'PRIVADA'`,
    [A],
  )
  assert.deepEqual(storedPrivate.rows[0], { fecha_hora: `${slot(0).date} ${slot(0).time}`, lugar: 'Auditorio A' }, 'La convocatoria privada no guardó fecha, hora y lugar')
  const privateScheduledProject = (await (await expect(await getAs('Admin', '/api/admin/defenses/PRIVATE'), 200, 'Listado de defensas privadas programadas')).json()).projects.find((project) => project.projectId === A)
  assert.equal(privateScheduledProject?.location, 'Auditorio A', 'El listado no conserva el lugar de la defensa privada')
  const programmedDetail = await (await expect(await getAs('Admin', `/api/admin/projects/${A}`), 200, 'Detalle administrativo con convocatoria')).json()
  assert.equal(programmedDetail.project.defenses.private.location, 'Auditorio A', 'Administración no ve la convocatoria programada')
  const student = await (await expect(await getAs('Student', '/api/student/bootstrap'), 200, 'Estado de defensa para estudiante')).json()
  assert.equal(student.project.defenses.private.location, 'Auditorio A', 'El estudiante no ve el lugar de la defensa privada')
  const tutor = await (await expect(await getAs('Tutor', '/api/tutor/dashboard'), 200, 'Estado de defensa para tutor')).json()
  assert.equal(tutor.projects.find((project) => project.projectId === A).defenses.private.location, 'Auditorio A', 'El tutor no ve la convocatoria privada')
  const reviewer = await (await expect(await getAs('ReviewerOne', '/api/reviewer/dashboard'), 200, 'Estado de defensa para revisor')).json()
  assert.equal(reviewer.defenseProjects.find((project) => project.projectId === A).defenses.private.location, 'Auditorio A', 'El revisor no ve la convocatoria privada')
  const reviewerTwo = await (await expect(await getAs('ReviewerTwo', '/api/reviewer/dashboard'), 200, 'Notificación para segundo revisor')).json()
  assert.ok(reviewerTwo.notifications.some((item) => item.type === 'DEFENSA_PRIVADA_PROGRAMADA' && item.link === '/revisor/defensas-privada'), 'La notificación del segundo revisor no conduce a Defensas')
  const notificationLinks = await pool.query(`SELECT enlace FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = 'DEFENSA_PRIVADA_PROGRAMADA' ORDER BY enlace`, [A])
  assert.deepEqual(notificationLinks.rows.map((item) => item.enlace), ['/daap', '/revisor/defensas-privada', '/revisor/defensas-privada', '/student', '/tutor/defensas-privada'], 'Las notificaciones privadas no alcanzaron a todos los participantes')

  // Caso 3: B a T+1h59m choca con A (cualquier proyecto, cualquier lugar).
  const conflictResponse = await expect(await putSchedule(B, 'PRIVATE', slot(0, 119), 'Otro lugar'), 409, 'Choque de horario con A')
  body = await conflictResponse.json()
  assert.equal(body.code, 'DEFENSE_TIME_CONFLICT')
  assert.equal(body.conflict.projectId, A)
  assert.equal(body.conflict.code, codeA)
  assert.equal(body.conflict.title, 'Proyecto QA de defensas')
  assert.equal(body.conflict.type, 'PRIVADA')
  assert.equal(body.conflict.scheduledAt, instantOf(slot(0)).toISOString())
  assert.equal(body.message, `Ya hay una defensa a esa hora: ${codeA} · Proyecto QA de defensas · Defensa privada · ${dmy(slot(0))}. Elige un horario con al menos 2 horas de diferencia.`)
  assert.match(body.message, /al menos 2 horas/)
  const stillUnscheduled = await pool.query(`SELECT 1 FROM titulacion.defensas_programadas WHERE proyecto_id = $1`, [B])
  assert.equal(stillUnscheduled.rowCount, 0, 'El choque no debe guardar la defensa de B')
  // Caso 4: 2 horas exactas no chocan.
  await expect(await putSchedule(B, 'PRIVATE', slot(0, 120)), 200, 'B a 2 h exactas de A')
  // Caso 5: reprogramar con choque solo contra la propia hora anterior. B a T+3h, luego A de T a T+30.
  await expect(await putSchedule(B, 'PRIVATE', slot(0, 180)), 200, 'B reprogramada a T+3h')
  await expect(await putSchedule(A, 'PRIVATE', slot(0, 30)), 200, 'A reprogramada a menos de 2 h de su hora anterior')

  // Caso 6: concurrencia al mismo horario libre.
  const sameSlot = slot(2)
  const concurrent = await Promise.all([putSchedule(A, 'PRIVATE', sameSlot), putSchedule(B, 'PRIVATE', sameSlot)])
  assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 409], 'Dos PUT simultáneos al mismo horario deben dar un 200 y un 409')
  const loserBody = await (concurrent[0].status === 409 ? concurrent[0] : concurrent[1]).json()
  assert.equal(loserBody.code, 'DEFENSE_TIME_CONFLICT')

  // Caso 8 (calendario): defensas QA presentes y no concluidas; validaciones del rango.
  const rangeFrom = localParts(baseDay - 86400000).date
  const rangeTo = localParts(baseDay + 5 * 86400000).date
  const calendarBody = await (await expect(await calendar(rangeFrom, rangeTo), 200, 'Calendario con defensas QA')).json()
  assert.deepEqual([calendarBody.from, calendarBody.to], [rangeFrom, rangeTo])
  const calendarA = calendarBody.defenses.find((item) => item.projectId === A && item.type === 'PRIVADA')
  const calendarB = calendarBody.defenses.find((item) => item.projectId === B && item.type === 'PRIVADA')
  assert.ok(calendarA && calendarB, 'El calendario debe mostrar las defensas de A y B')
  assert.equal(calendarA.concluded, false)
  assert.equal(calendarA.code, codeA)
  assert.equal(calendarA.title, 'Proyecto QA de defensas')
  assert.equal(calendarA.students, 'QA Student')
  assert.equal(calendarA.location, 'Auditorio QA')
  assert.ok(new Date(calendarBody.defenses[0].scheduledAt) <= new Date(calendarBody.defenses.at(-1).scheduledAt), 'El calendario debe ordenar por fecha')
  await expect(await calendar(localParts(baseDay - 86400000).date, localParts(baseDay + 41 * 86400000 - 86400000).date), 200, 'Rango de 42 días permitido')
  for (const [from, to, label] of [[rangeFrom, localParts(baseDay + 45 * 86400000).date, 'rango mayor a 42 días'], [rangeTo, rangeFrom, 'to anterior a from'], ['', rangeTo, 'sin from'], [rangeFrom, 'abc', 'to inválido'], ['2099-02-31', '2099-03-02', 'fecha inexistente']]) {
    const invalid = await (await expect(await calendar(from, to), 422, `Calendario ${label}`)).json()
    assert.equal(invalid.message, 'El rango de fechas no es válido.')
  }
  assert.equal((await fetch(`${apiUrl}/api/admin/defense-calendar?from=${rangeFrom}&to=${rangeTo}`)).status, 401, 'El calendario exige sesión')

  // 23:30 Bolivia (03:30 UTC del día siguiente) debe caer en el día Bolivia correcto del calendario.
  const lateSlot = slot(3, 13 * 60 + 30)
  assert.equal(lateSlot.time, '23:30')
  await expect(await putSchedule(B, 'PRIVATE', lateSlot), 200, 'B a las 23:30 hora Bolivia')
  const sameDay = await (await expect(await calendar(lateSlot.date, lateSlot.date), 200, 'Calendario del día Bolivia')).json()
  assert.ok(sameDay.defenses.some((item) => item.projectId === B), 'La defensa de las 23:30 debe aparecer en su día Bolivia')
  const nextLocalDay = localParts(instantOf(lateSlot).getTime() - 4 * 3600000 + 86400000).date
  const nextDay = await (await expect(await calendar(nextLocalDay, nextLocalDay), 200, 'Calendario del día siguiente')).json()
  assert.ok(!nextDay.defenses.some((item) => item.projectId === B), 'La defensa de las 23:30 no debe aparecer en el día siguiente')

  // Caso 7: defensas de proyectos ANULADO no generan choque ni aparecen en el calendario.
  const bSlot = (await pool.query(`SELECT fecha_hora FROM titulacion.defensas_programadas WHERE proyecto_id = $1 AND tipo = 'PRIVADA'`, [B])).rows[0].fecha_hora
  await pool.query(`UPDATE titulacion.proyectos SET estado_actual_id = $2 WHERE id = $1`, [B, catalog.cancelled_state_id])
  await expect(await putSchedule(A, 'PRIVATE', shifted(bSlot, 30)), 200, 'A a menos de 2 h de una defensa de proyecto ANULADO')
  const afterCancel = await (await expect(await calendar(rangeFrom, rangeTo), 200, 'Calendario sin proyectos anulados')).json()
  assert.ok(!afterCancel.defenses.some((item) => item.projectId === B), 'El calendario no debe mostrar defensas de proyectos anulados')
  assert.ok(afterCancel.defenses.some((item) => item.projectId === A))

  // Caso 10: recordatorio diario de documento (D2). Siempre con projectIds para no tocar a estudiantes reales.
  const reminderIds = [A, B, C]
  const runReminders = async () => {
    const reminderClient = await pool.connect()
    try { return await runMissingDefenseDocumentReminders({ databaseClient: reminderClient, projectIds: reminderIds }) } finally { reminderClient.release() }
  }
  const reminderRows = async (projectId = C) => (await pool.query(`SELECT enlace, proyecto_id, usuario_id, tipo FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo LIKE 'RECORDATORIO_DOCUMENTO_%'`, [projectId])).rows
  assert.equal(await runReminders(), 0, 'Con 1 día de plazo no se notifica')
  await pool.query(`UPDATE titulacion.historial_estados SET cambiado_en = now() - interval '2 days' WHERE proyecto_id = $1`, [C])
  assert.equal(await runReminders(), 1, 'Con 48 h exactas la primera ejecución debe crear exactamente 1 recordatorio')
  let reminders = await reminderRows()
  assert.equal(reminders.length, 1)
  assert.deepEqual([reminders[0].tipo, reminders[0].enlace, reminders[0].usuario_id], ['RECORDATORIO_DOCUMENTO_PRIVADO', '/documentos', accounts.StudentC.userId])
  const reminderText = (await pool.query(`SELECT titulo, mensaje FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = 'RECORDATORIO_DOCUMENTO_PRIVADO'`, [C])).rows[0]
  assert.equal(reminderText.titulo, 'Recordatorio: sube tu documento de defensa privada')
  assert.match(reminderText.mensaje, /Súbelo para que Administración pueda programar la defensa/)
  assert.equal(await runReminders(), 0, 'La segunda ejecución del mismo día no duplica')
  assert.equal((await reminderRows()).length, 1)
  assert.equal((await reminderRows(A)).length + (await reminderRows(B)).length, 0, 'A y B (con versión subida) no reciben recordatorio')
  await cancelDeliveries()
  await pool.query(`DELETE FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo LIKE 'RECORDATORIO_DOCUMENTO_%'`, [C])
  await pool.query(`UPDATE titulacion.proyectos SET estado_actual_id = $2 WHERE id = $1`, [C, catalog.cancelled_state_id])
  assert.equal(await runReminders(), 0, 'Un proyecto ANULADO no se notifica')
  await pool.query(`UPDATE titulacion.proyectos SET estado_actual_id = $2 WHERE id = $1`, [C, catalog.private_state_id])
  const documentC = (await pool.query(`SELECT id FROM titulacion.documentos WHERE proyecto_id = $1`, [C])).rows[0].id
  const versionClient = await pool.connect()
  try { await insertVersion(versionClient, documentC, accounts.StudentC.userId, 'privado-qa-c.docx') } finally { versionClient.release() }
  assert.equal(await runReminders(), 0, 'Con versión subida el recordatorio se detiene')
  assert.equal((await reminderRows()).length, 0)

  // Caso 11: observaciones en la primera ronda y corrección V2 (la ronda cierra por el tutor).
  await reviewerDecide('ReviewerOne', observedPrivate, 'Revisor 1 observa la ronda privada')
  await reviewerDecide('ReviewerTwo', approvedPrivate, 'Revisor 2 aprueba la ronda privada')
  await tutorDecide(approvedPrivate, 'El tutor cierra la ronda privada con observaciones')
  assert.equal((await notices('DOCUMENTO_PUBLICO_HABILITADO')).length, 0, 'Una ronda observada no habilita el documento público')
  const observedDocuments = (await (await expect(await getAs('Student', '/api/documents'), 200, 'Observaciones visibles al estudiante')).json()).documents.find((item) => item.id === privateDocumentId)
  assert.equal(observedDocuments.observations.length, 1)
  await expect(await uploadVersion(privateDocumentId, {
    name: 'privado-qa-v2.docx',
    responses: observedDocuments.observations.map((item) => ({ id: item.id, response: 'Se ajustó la metodología en la nueva versión.' })),
  }), 201, 'Versión V2 corregida del documento privado')
  const v2Notices = assertTeamNotices(await notices('DEFENSA_PRIVADA_ASIGNADA'), { count: 1, versionText: 'V2 (corrección)', kind: 'privada', label: 'Aviso V2 privado' })
  assert.ok(v2Notices.every((item) => /V2 \(corrección\)/.test(item.mensaje)))
  assert.equal((await notices('DOCUMENTO_ACTUALIZADO_TUTOR')).length, 0, 'La corrección privada tampoco duplica el aviso del tutor')

  // Aprobación de la segunda ronda con los 3 dictámenes por endpoint; el último es un revisor.
  await reviewerDecide('ReviewerOne', approvedPrivate, 'Revisor 1 aprueba la corrección privada')
  await tutorDecide(approvedPrivate, 'El tutor aprueba la corrección privada')
  await reviewerDecide('ReviewerTwo', approvedPrivate, 'Revisor 2 cierra la ronda privada aprobada')
  const afterPrivate = (await pool.query(
    `SELECT ep.codigo AS status, f.codigo AS phase FROM titulacion.proyectos p JOIN titulacion.estados_proyecto ep ON ep.id = p.estado_actual_id JOIN titulacion.fases f ON f.id = p.fase_actual_id WHERE p.id = $1`, [A],
  )).rows[0]
  assert.deepEqual(afterPrivate, { status: 'EN_DOCUMENTO_PUBLICO', phase: 'DOCUMENTO_PUBLICO' }, 'La aprobación privada debe habilitar la fase pública')
  const publicEnabled = await notices('DOCUMENTO_PUBLICO_HABILITADO')
  assert.equal(publicEnabled.length, 1, 'El estudiante debe recibir exactamente 1 aviso de documento público habilitado')
  assert.equal(publicEnabled[0].usuario_id, accounts.Student.userId)
  assert.equal(publicEnabled[0].enlace, '/documentos')
  assert.match(publicEnabled[0].mensaje, /documento limpio/)
  assert.match(publicEnabled[0].mensaje, /antes de la defensa pública/)
  assert.doesNotMatch(publicEnabled[0].mensaje, /fue aprobado por tutor y revisores para la defensa privada/)
  assert.equal(publicEnabled[0].titulo, 'Sube tu documento final para la defensa pública')
  const privateConcluded = (await (await expect(await calendar(rangeFrom, rangeTo), 200, 'Calendario con privada concluida')).json()).defenses.find((item) => item.projectId === A && item.type === 'PRIVADA')
  assert.equal(privateConcluded.concluded, true, 'La defensa privada de A debe figurar concluida')

  // Defensa pública: sin documento entregado no se programa; con el documento sí, respetando la agenda global.
  const publicDefensesPending = (await (await expect(await getAs('Admin', '/api/admin/defenses/PUBLIC'), 200, 'Listado de defensas públicas pendientes')).json()).projects.find((project) => project.projectId === A)
  assert.equal(publicDefensesPending?.scheduledAt, null, 'El listado no identifica la defensa pública sin fecha')
  assert.equal(publicDefensesPending.documentUploaded, false)
  body = await (await expect(await putSchedule(A, 'PUBLIC', slot(1)), 409, 'Defensa pública sin documento final')).json()
  assert.equal(body.code, 'DEFENSE_DOCUMENT_MISSING')
  const publicDocumentId = (await pool.query(`SELECT id FROM titulacion.documentos WHERE proyecto_id = $1 AND tipo_documento = 'DOCUMENTO_PUBLICO' AND activo`, [A])).rows[0].id
  await expect(await uploadVersion(publicDocumentId, { name: 'final-qa.docx' }), 201, 'Entrega del documento final')
  const publicUploaded = await notices('DOCUMENTO_PUBLICO_SUBIDO')
  for (const key of ['Tutor', 'ReviewerOne', 'ReviewerTwo']) assert.equal(publicUploaded.filter((item) => item.usuario_id === accounts[key].userId).length, 1, `Aviso de documento final subido a ${key}`)
  assert.equal((await notices('DEFENSA_PUBLICA_ASIGNADA')).length, 0, 'La carga pública ya no abre la ronda ni avisa de ella')
  assert.equal((await pool.query(`SELECT count(*)::int AS total FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id WHERE vd.documento_id = $1`, [publicDocumentId])).rows[0].total, 0, 'La carga pública no abre ronda')
  assert.equal((await notices('DOCUMENTO_ACTUALIZADO_TUTOR')).length, 0)
  const aPrivate = (await pool.query(`SELECT fecha_hora FROM titulacion.defensas_programadas WHERE proyecto_id = $1 AND tipo = 'PRIVADA'`, [A])).rows[0].fecha_hora
  const sameProjectConflict = await (await expect(await putSchedule(A, 'PUBLIC', shifted(aPrivate, 60)), 409, 'Choque con la otra defensa del mismo proyecto')).json()
  assert.deepEqual([sameProjectConflict.code, sameProjectConflict.conflict.projectId, sameProjectConflict.conflict.type], ['DEFENSE_TIME_CONFLICT', A, 'PRIVADA'])
  await expect(await putSchedule(A, 'PUBLIC', slot(1), 'Sala Magna'), 200, 'Programación de defensa pública')
  assert.equal((await pool.query(`SELECT count(*)::int AS total FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id WHERE vd.documento_id = $1 AND rr.habilitar_con_defensa AND rr.cerrada_en IS NULL`, [publicDocumentId])).rows[0].total, 1, 'La programación pública crea la ronda del tribunal')
  const publicScheduledProject = (await (await expect(await getAs('Admin', '/api/admin/defenses/PUBLIC'), 200, 'Listado de defensas públicas programadas')).json()).projects.find((project) => project.projectId === A)
  assert.equal(publicScheduledProject?.location, 'Sala Magna', 'El listado no conserva el lugar de la defensa pública')
  assert.equal(publicScheduledProject.documentUploaded, true)
  const publicNotifications = await pool.query(`SELECT count(*)::int AS total FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = 'DEFENSA_PUBLICA_PROGRAMADA'`, [A])
  assert.equal(publicNotifications.rows[0].total, 4, 'La defensa pública no notificó a los cuatro participantes')
  const pendingPublic = (await (await expect(await calendar(rangeFrom, rangeTo), 200, 'Calendario con pública pendiente')).json()).defenses.find((item) => item.projectId === A && item.type === 'PUBLICA')
  assert.equal(pendingPublic.concluded, false)

  const closureBeforeApproval = await (await expect(await getAs('Admin', `/api/admin/projects/${A}`), 200, 'Detalle antes del cierre')).json()
  assert.equal(closureBeforeApproval.closure.eligible, false, 'El cierre se habilito antes de aprobar la ronda publica')
  await expect(await fetch(`${apiUrl}/api/admin/projects/${A}/close`, { method: 'POST', headers: { Cookie: cookies.Admin } }), 409, 'Bloqueo del cierre antes de la aprobacion publica')
  assert.equal((await notices('DEFENSA_PUBLICA_CONCLUIDA')).length, 0, 'Aún no debe existir el aviso de defensa pública aprobada')

  // Caso 9: aprobación pública por endpoints reales; el tutor emite el último dictamen.
  await reviewerDecide('ReviewerOne', approvedPublic, 'Revisor 1 ratifica la defensa pública')
  await reviewerDecide('ReviewerTwo', approvedPublic, 'Revisor 2 ratifica la defensa pública')
  assert.equal((await notices('DEFENSA_PUBLICA_CONCLUIDA')).length, 0, 'El aviso a administradores espera al último dictamen')
  await tutorDecide(approvedPublic, 'El tutor cierra la ronda pública')
  await cancelDeliveries()
  const afterPublic = (await pool.query(`SELECT ep.codigo AS status FROM titulacion.proyectos p JOIN titulacion.estados_proyecto ep ON ep.id = p.estado_actual_id WHERE p.id = $1`, [A])).rows[0]
  assert.equal(afterPublic.status, 'APROBADO_INSTITUCIONAL')
  const adminNotices = await notices('DEFENSA_PUBLICA_CONCLUIDA')
  const activeAdmins = await pool.query(
    `SELECT count(DISTINCT u.id)::int AS total FROM titulacion.usuarios u
     JOIN titulacion.usuario_roles ur ON ur.usuario_id = u.id AND ur.activo
     JOIN titulacion.roles r ON r.id = ur.rol_id AND r.activo AND r.codigo = 'ADMINISTRADOR' WHERE u.activo`,
  )
  assert.equal(adminNotices.length, activeAdmins.rows[0].total, 'Cada administrador activo debe recibir exactamente 1 aviso')
  const qaAdminNotice = adminNotices.find((item) => item.usuario_id === accounts.Admin.userId)
  assert.ok(qaAdminNotice, 'El administrador QA no recibió el aviso')
  assert.equal(qaAdminNotice.enlace, '/admin')
  assert.equal(qaAdminNotice.proyecto_id, A)
  assert.equal(qaAdminNotice.titulo, 'Defensa pública aprobada')
  assert.match(qaAdminNotice.mensaje, new RegExp(`${codeA} · Proyecto QA de defensas fue aprobada por el tribunal\\. Ya puedes cerrar el proyecto\\.`))
  const studentApproved = await notices('DEFENSA_PUBLICA_APROBADA')
  assert.equal(studentApproved.length, 1, 'El cierre por el tutor debe avisar 1 vez al estudiante')
  assert.deepEqual([studentApproved[0].usuario_id, studentApproved[0].enlace], [accounts.Student.userId, '/student'])
  const concludedPublic = (await (await expect(await calendar(rangeFrom, rangeTo), 200, 'Calendario con pública concluida')).json()).defenses.find((item) => item.projectId === A && item.type === 'PUBLICA')
  assert.equal(concludedPublic.concluded, true, 'La defensa pública aprobada debe figurar concluida')

  // Ronda pública cerrada por un revisor como último dictamen (proyecto E).
  await tutorDecide(approvedPublic, 'El tutor ratifica la defensa pública de E', E)
  await reviewerDecide('ReviewerOne', approvedPublic, 'Revisor 1 ratifica la defensa pública de E', E)
  assert.equal((await notices('DEFENSA_PUBLICA_CONCLUIDA', E)).length, 0, 'E: sin aviso antes del último dictamen')
  await reviewerDecide('ReviewerTwo', approvedPublic, 'Revisor 2 cierra la ronda pública de E', E)
  await cancelDeliveries()
  const stateE = (await pool.query(`SELECT ep.codigo AS status FROM titulacion.proyectos p JOIN titulacion.estados_proyecto ep ON ep.id = p.estado_actual_id WHERE p.id = $1`, [E])).rows[0]
  assert.equal(stateE.status, 'APROBADO_INSTITUCIONAL')
  const adminNoticesE = await notices('DEFENSA_PUBLICA_CONCLUIDA', E)
  assert.equal(adminNoticesE.length, activeAdmins.rows[0].total, 'E: cada administrador activo recibe exactamente 1 aviso')
  assert.equal(new Set(adminNoticesE.map((item) => item.usuario_id)).size, adminNoticesE.length)
  const studentApprovedE = await notices('DEFENSA_PUBLICA_APROBADA', E)
  assert.equal(studentApprovedE.length, 1, 'E: el estudiante recibe exactamente 1 aviso')
  assert.deepEqual([studentApprovedE[0].usuario_id, studentApprovedE[0].enlace], [accounts.StudentE.userId, '/student'])

  // Cierre del proyecto (sin cambios).
  const closureReady = await (await expect(await getAs('Admin', `/api/admin/projects/${A}`), 200, 'Detalle listo para cierre')).json()
  assert.equal(closureReady.closure.eligible, true, 'El cierre no se habilito tras los tres dictamenes aprobados')
  assert.equal(closureReady.closure.roundNumber, 1, 'El detalle no informa la ronda publica aprobada')
  const closeResult = await expect(await fetch(`${apiUrl}/api/admin/projects/${A}/close`, { method: 'POST', headers: { Cookie: cookies.Admin } }), 200, 'Cierre del proyecto')
  assert.match((await closeResult.json()).message, /cerrado/i, 'El cierre no confirmo la finalizacion')
  const finalState = await pool.query(
    `SELECT ep.codigo AS estado_codigo, f.codigo AS fase_codigo
     FROM titulacion.proyectos p
     JOIN titulacion.estados_proyecto ep ON ep.id = p.estado_actual_id
     JOIN titulacion.fases f ON f.id = p.fase_actual_id
     WHERE p.id = $1`,
    [A],
  )
  assert.deepEqual(finalState.rows[0], { estado_codigo: 'FINALIZADO', fase_codigo: 'CIERRE' }, 'El proyecto no llego al estado final de cierre')
  const closingNotifications = await pool.query(`SELECT enlace FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = 'PROYECTO_FINALIZADO' ORDER BY enlace`, [A])
  assert.deepEqual(closingNotifications.rows.map((item) => item.enlace), ['/revisor/completados', '/revisor/completados', '/student', '/tutor/proyectos'], 'Las notificaciones de cierre no conducen a las vistas de cada participante')
  const finalStudentData = await (await expect(await getAs('Student', '/api/student/bootstrap'), 200, 'Proyecto final visible para estudiante')).json()
  assert.equal(finalStudentData.project.statusCode, 'FINALIZADO', 'El estudiante no ve el proyecto finalizado')
  assert.equal(finalStudentData.project.phaseCode, 'CIERRE', 'El estudiante no ve la fase de cierre')
  await expect(await fetch(`${apiUrl}/api/admin/projects/${A}/close`, { method: 'POST', headers: { Cookie: cookies.Admin } }), 409, 'Bloqueo de un segundo cierre')

  console.log('QA defensas aprobado: validaciones de fecha, documento y choque, calendario, recordatorio de documento, avisos D3 y aviso a administradores verificados.')
} finally {
  await cancelDeliveries().catch(() => undefined)
  for (const cookie of Object.values(cookies)) {
    if (cookie) await fetch(`${apiUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } }).catch(() => undefined)
  }
  await cleanup()
  const leftovers = await pool.query(
    `SELECT (SELECT count(*)::int FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-DEF-%') AS projects,
            (SELECT count(*)::int FROM titulacion.usuarios WHERE correo LIKE 'qa.defenses.%') AS users,
            (SELECT count(*)::int FROM titulacion.defensas_programadas d WHERE NOT EXISTS (SELECT 1 FROM titulacion.proyectos p WHERE p.id = d.proyecto_id)) AS orphan_defenses`,
  )
  console.log(`Limpieza QA: ${JSON.stringify(leftovers.rows[0])}`)
  if (Object.values(leftovers.rows[0]).some(Boolean)) process.exitCode = 1
  await pool.end()
}
