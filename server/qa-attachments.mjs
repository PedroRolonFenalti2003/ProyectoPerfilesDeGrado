import 'dotenv/config'

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

const { Pool } = pg
const apiUrl = process.env.API_URL ?? `http://127.0.0.1:${Number(process.env.PORT ?? 3001)}`
const pool = new Pool(databaseConnectionOptions())

const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'AdjuntosQA-2026-clave'
const email = (key) => `qa.adj.${key}.${suffix}@univalle.edu`
const MAX = 4 * 1024 * 1024

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status} ${response.status === status ? '' : await response.clone().text()}`)
  return response
}

async function createUser(key, role, { teacher = false, student = false, careerId = null } = {}) {
  const user = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'Adjuntos', $1, $2, true, now()) RETURNING id`,
    [email(key), await bcrypt.hash(password, 10)],
  )
  const userId = user.rows[0].id
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = $2`, [userId, role])
  let docenteId = null
  let estudianteId = null
  if (teacher) docenteId = (await pool.query(`INSERT INTO titulacion.docentes (usuario_id, activo) VALUES ($1, true) RETURNING id`, [userId])).rows[0].id
  if (student) estudianteId = (await pool.query(`INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario, activo) VALUES ($1, $2, $3, true) RETURNING id`, [userId, careerId, `QA-ADJ-${key}-${suffix}`])).rows[0].id
  const login = await expect(await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: email(key), password }),
  }), 200, `login ${key}`)
  return { userId, docenteId, estudianteId, cookie: login.headers.get('set-cookie')?.split(';')[0] ?? '' }
}

async function cleanup() {
  const projects = `SELECT id FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-ADJ-%'`
  const rounds = `SELECT rr.id FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id IN (${projects})`
  const notices = `SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.adj.%') OR proyecto_id IN (${projects})`
  // Evita que el worker de producción envíe push o correo de avisos QA.
  await pool.query(`UPDATE titulacion.entregas_notificaciones_push SET estado = 'CANCELADO', actualizada_en = now() WHERE estado IN ('PENDIENTE', 'PROCESANDO') AND notificacion_id IN (${notices})`)
  await pool.query(`UPDATE titulacion.cola_correos_notificacion SET estado = 'CANCELADO' WHERE estado = 'PENDIENTE' AND notificacion_id IN (${notices})`)
  await pool.query(`DELETE FROM titulacion.auditoria WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (${notices})`)
  await pool.query(`DELETE FROM titulacion.notificaciones WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.observaciones WHERE revision_id IN (SELECT id FROM titulacion.revisiones WHERE ronda_revision_id IN (${rounds}))`)
  await pool.query(`DELETE FROM titulacion.revisiones WHERE ronda_revision_id IN (${rounds})`)
  await pool.query(`DELETE FROM titulacion.rondas_revision WHERE id IN (${rounds})`)
  for (const table of ['asignaciones_proyecto', 'historial_estados', 'proyecto_estudiantes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE proyecto_id IN (${projects})`)
  }
  await pool.query(`DELETE FROM titulacion.versiones_documento WHERE documento_id IN (SELECT id FROM titulacion.documentos WHERE proyecto_id IN (${projects}))`)
  await pool.query(`DELETE FROM titulacion.documentos WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-ADJ-%'`)
  const ids = `SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.adj.%'`
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (${ids}))`)
  for (const table of ['auditoria', 'notificaciones', 'sesiones_usuario', 'usuario_roles', 'estudiantes', 'docentes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE usuario_id IN (${ids})`)
  }
  await pool.query(`DELETE FROM titulacion.usuarios WHERE correo LIKE 'qa.adj.%'`)
}

const pdf = (size) => Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(size - 9, 0x20)])
const formatCodes = ['TITULO', 'INDICE', 'ORDEN_GUIA', 'FORMATO', 'NUMERO_HOJAS', 'ETAPAS_INVESTIGACION', 'CRONOGRAMA', 'CITAS', 'REFERENCIAS', 'REDACCION']
const backgroundCodes = ['PROBLEMA', 'JUSTIFICACION', 'FUENTES', 'ANALISIS_LITERATURA', 'PERSPECTIVA_TEORICA', 'VINCULO_TEORIA', 'VIABILIDAD_OBJETIVOS', 'COHERENCIA_OBJETIVOS', 'METODOLOGIA_PERTINENTE', 'METODOLOGIA_RESPONDE']
const matrix = (codes, value) => codes.map((code) => ({ code, value }))
const body = (extra) => ({ generalComment: 'QA', observations: [], formatCriteria: matrix(formatCodes, 'SI'), backgroundCriteria: matrix(backgroundCodes, 'BUENO'), ...extra })
const json = (path, payload, cookie) => fetch(`${apiUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(payload) })
const multipart = (path, payload, file, cookie) => {
  const form = new FormData()
  form.set('payload', JSON.stringify(payload))
  if (file) form.set('attachment', new Blob([file.content]), file.name)
  return fetch(`${apiUrl}${path}`, { method: 'POST', headers: { Cookie: cookie }, body: form })
}
const attachmentsOf = async (reviewId) => (await pool.query(`SELECT * FROM titulacion.adjuntos_revision WHERE revision_id = $1`, [reviewId])).rows
const decisionOf = async (reviewId) => (await pool.query(`SELECT decision, comentario_general FROM titulacion.revisiones WHERE id = $1`, [reviewId])).rows[0]

try {
  const career = (await pool.query(`SELECT id FROM titulacion.carreras WHERE activa ORDER BY codigo LIMIT 1`)).rows[0].id
  const cat = (await pool.query(
    `SELECT (SELECT g.id FROM titulacion.gestiones g JOIN titulacion.carreras c ON c.id = g.carrera_id WHERE c.codigo = 'SIS' AND g.activa ORDER BY g.fecha_inicio DESC LIMIT 1) AS management_id,
            (SELECT m.id FROM titulacion.modalidades_titulacion m JOIN titulacion.carreras c ON c.id = m.carrera_id WHERE c.codigo = 'SIS' AND m.activa ORDER BY m.codigo LIMIT 1) AS modality_id,
            (SELECT id FROM titulacion.fases WHERE codigo = 'REGISTRO') AS phase_id,
            (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_REVISION') AS state_id`,
  )).rows[0]
  assert.ok(Object.values(cat).every(Boolean), 'Faltan catálogos para QA de adjuntos')
  const admin = await createUser('admin', 'ADMINISTRADOR')
  const tutor = await createUser('tutor', 'TUTOR', { teacher: true })
  const r1 = await createUser('r1', 'REVISOR', { teacher: true })
  const r2 = await createUser('r2', 'REVISOR', { teacher: true })
  const other = await createUser('otro', 'ESTUDIANTE', { student: true, careerId: career })

  const makeProject = async (key) => {
    const student = await createUser(`est${key}`, 'ESTUDIANTE', { student: true, careerId: career })
    const projectId = (await pool.query(
      `INSERT INTO titulacion.proyectos (codigo_seguimiento, gestion_id, modalidad_id, fase_actual_id, estado_actual_id, titulo_tentativo, descripcion, objetivo_general, creado_por_usuario_id)
       VALUES ($1, $2, $3, $4, $5, 'Proyecto QA adjuntos', 'Proyecto temporal para QA de adjuntos.', 'Verificar adjuntos.', $6) RETURNING id`,
      [`QA-ADJ-${key}-${suffix}`, cat.management_id, cat.modality_id, cat.phase_id, cat.state_id, student.userId],
    )).rows[0].id
    await pool.query(`INSERT INTO titulacion.proyecto_estudiantes (proyecto_id, estudiante_id, es_responsable_principal) VALUES ($1, $2, true)`, [projectId, student.estudianteId])
    const assignments = {}
    for (const [type, teacher] of [['TUTOR', tutor], ['REVISOR_1', r1], ['REVISOR_2', r2]]) {
      assignments[type] = (await pool.query(
        `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en)
         VALUES ($1, $2, $3, $4, true, ${type === 'TUTOR' ? 'now()' : 'NULL'}) RETURNING id`,
        [projectId, teacher.docenteId, type, admin.userId],
      )).rows[0].id
    }
    const documentId = (await pool.query(`INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id) VALUES ($1, $2, 'Perfil QA', 'PERFIL_PROYECTO', $3) RETURNING id`, [projectId, cat.phase_id, student.userId])).rows[0].id
    const versionId = (await pool.query(
      `INSERT INTO titulacion.versiones_documento (documento_id, numero_version, nombre_archivo, ruta_archivo, mime_type, tamano_bytes, hash_archivo, subido_por_usuario_id, comentario_entrega)
       VALUES ($1, 1, 'qa.docx', $2, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10, $3, $4, 'QA') RETURNING id`,
      [documentId, `uploads/qa-adj/${key}-${suffix}.docx`, `${key}${suffix}`.padEnd(64, '0'), student.userId],
    )).rows[0].id
    const roundId = (await pool.query(`INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id) VALUES ($1, $2, 1, $3) RETURNING id`, [versionId, cat.phase_id, admin.userId])).rows[0].id
    const reviews = {}
    for (const [type, id] of Object.entries(assignments)) {
      reviews[type] = (await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id) VALUES ($1, $2) RETURNING id`, [roundId, id])).rows[0].id
    }
    return { projectId, student, reviews }
  }
  const A = await makeProject('a')
  const B = await makeProject('b')
  const decide = (project, type, payload, file, cookie) => multipart(`/api/reviewer/reviews/${project.reviews[type]}/decision`, payload, file, cookie)

  // reviewer-attach
  const bytes = pdf(1024)
  await expect(await decide(A, 'REVISOR_1', body({ decision: 'OBSERVADO', observations: ['Corregir el título.'], formatCriteria: matrix(formatCodes, 'NO') }), { name: 'correcciones.pdf', content: bytes }, r1.cookie), 200, 'reviewer-attach')
  const stored = await attachmentsOf(A.reviews.REVISOR_1)
  assert.equal(stored.length, 1, 'reviewer-attach: debe haber 1 adjunto')
  assert.equal(stored[0].tamano_bytes, 1024, 'reviewer-attach: tamano_bytes')
  assert.equal(stored[0].nombre_archivo, 'correcciones.pdf', 'reviewer-attach: nombre')
  // size-limit
  await expect(await decide(A, 'REVISOR_2', body({ decision: 'APROBADO' }), { name: 'exacto.pdf', content: pdf(MAX) }, r2.cookie), 200, 'size-limit: exacto 4 MB')
  assert.equal((await attachmentsOf(A.reviews.REVISOR_2))[0].tamano_bytes, MAX, 'size-limit: tamano_bytes exacto')
  const tooBig = await expect(await decide(B, 'REVISOR_1', body({ decision: 'APROBADO' }), { name: 'grande.pdf', content: pdf(MAX + 1) }, r1.cookie), 422, 'size-limit: 4 MB + 1')
  assert.equal((await tooBig.json()).code, 'ATTACHMENT_TOO_LARGE', 'size-limit: code')
  assert.equal((await decisionOf(B.reviews.REVISOR_1)).decision, 'PENDIENTE', 'size-limit: la revisión debe seguir PENDIENTE')
  // fake-pdf
  const fake = await expect(await decide(B, 'REVISOR_1', body({ decision: 'APROBADO' }), { name: 'x.pdf', content: Buffer.from('hola') }, r1.cookie), 422, 'fake-pdf')
  assert.equal((await fake.json()).code, 'ATTACHMENT_INVALID', 'fake-pdf: code')
  assert.equal((await decisionOf(B.reviews.REVISOR_1)).decision, 'PENDIENTE', 'fake-pdf: la revisión debe seguir PENDIENTE')
  assert.equal((await attachmentsOf(B.reviews.REVISOR_1)).length, 0, 'fake-pdf: sin adjuntos nuevos')
  // json-still-works
  await expect(await json(`/api/reviewer/reviews/${B.reviews.REVISOR_1}/decision`, body({ decision: 'APROBADO' }), r1.cookie), 200, 'json-still-works')
  assert.equal((await attachmentsOf(B.reviews.REVISOR_1)).length, 0, 'json-still-works: sin adjunto')
  // tutor-comment (también cierra la ronda A, observada por R1)
  await expect(await json(`/api/tutor/projects/${A.projectId}/formulario2`, body({ decision: 'APROBADO', generalComment: 'Comentario QA' }), tutor.cookie), 200, 'tutor-comment')
  assert.equal((await decisionOf(A.reviews.TUTOR)).comentario_general, 'Comentario QA', 'tutor-comment: comentario_general')
  // notice-mentions-attachment
  const notice = (await pool.query(`SELECT mensaje FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = 'REVISION_DEVUELTA' AND usuario_id = $2`, [A.projectId, A.student.userId])).rows
  assert.equal(notice.length, 1, 'notice-mentions-attachment: un aviso al estudiante')
  assert.match(notice[0].mensaje, /archivo adjunto/, 'notice-mentions-attachment: texto')
  // approved-notice: ronda aprobada con adjunto avisa al estudiante; sin adjunto no
  const approveRound = async (project, file) => {
    await expect(await decide(project, 'REVISOR_1', body({ decision: 'APROBADO' }), file, r1.cookie), 200, 'approved-notice: R1')
    await expect(await decide(project, 'REVISOR_2', body({ decision: 'APROBADO' }), null, r2.cookie), 200, 'approved-notice: R2')
    await expect(await json(`/api/tutor/projects/${project.projectId}/formulario2`, body({ decision: 'APROBADO' }), tutor.cookie), 200, 'approved-notice: tutor')
    return (await pool.query(`SELECT mensaje FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = 'DOCUMENTO_PRIVADO_HABILITADO' AND usuario_id = $2`, [project.projectId, project.student.userId])).rows
  }
  const D = await makeProject('d')
  const withNotice = await approveRound(D, { name: 'visto-bueno.pdf', content: pdf(1024) })
  assert.equal(withNotice.length, 1, 'approved-notice: un aviso con adjunto')
  assert.match(withNotice[0].mensaje, /archivo adjunto/, 'approved-notice: menciona el adjunto')
  const E = await makeProject('e')
  const withoutNotice = await approveRound(E, null)
  assert.equal(withoutNotice.length, 1, 'approved-notice: un aviso sin adjunto')
  assert.doesNotMatch(withoutNotice[0].mensaje, /archivo adjunto/, 'approved-notice: sin adjunto no lo menciona')

  // tutor-multipart: dictamen del tutor con adjunto y observaciones (proyecto C), nombre con tildes y ñ
  const C = await makeProject('c')
  await expect(await multipart(`/api/tutor/projects/${C.projectId}/formulario2`, body({ decision: 'OBSERVADO', observations: ['Ajustar objetivos.'], formatCriteria: matrix(formatCodes, 'NO') }), { name: 'corrección_ñ.pdf', content: pdf(2048) }, tutor.cookie), 200, 'tutor-multipart')
  const tutorAttachment = await attachmentsOf(C.reviews.TUTOR)
  assert.equal(tutorAttachment.length, 1, 'tutor-multipart: 1 adjunto')
  assert.equal(tutorAttachment[0].nombre_archivo, 'corrección_ñ.pdf', 'tutor-multipart: nombre UTF-8 exacto')
  const utf8Download = await expect(await fetch(`${apiUrl}/api/projects/${C.projectId}/review-attachments/${tutorAttachment[0].id}/download`, { headers: { Cookie: admin.cookie } }), 200, 'utf8-download')
  assert.match(utf8Download.headers.get('content-disposition') ?? '', /filename\*=UTF-8''correcci%C3%B3n_%C3%B1\.pdf/, 'utf8-download: filename* UTF-8')
  // download-student
  const attachmentId = stored[0].id
  const downloadPath = `/api/projects/${A.projectId}/review-attachments/${attachmentId}/download`
  const hash = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex')
  const downloaded = Buffer.from(await (await expect(await fetch(`${apiUrl}${downloadPath}`, { headers: { Cookie: A.student.cookie } }), 200, 'download-student')).arrayBuffer())
  assert.equal(hash(downloaded), hash(bytes), 'download-student: bytes distintos')
  // download-forbidden
  const denied = await expect(await fetch(`${apiUrl}${downloadPath}`, { headers: { Cookie: other.cookie } }), 403, 'download-forbidden')
  assert.equal((await denied.json()).code, 'PROJECT_ACCESS_DENIED', 'download-forbidden: code')
  await expect(await fetch(`${apiUrl}${downloadPath}`, { headers: { Cookie: admin.cookie } }), 200, 'download-admin')
  // download-wrong-project: el adjunto no pertenece a ese proyecto
  await expect(await fetch(`${apiUrl}/api/projects/${B.projectId}/review-attachments/${attachmentId}/download`, { headers: { Cookie: admin.cookie } }), 404, 'download-wrong-project')

  console.log('QA adjuntos aprobado: adjunto del revisor, límite exacto de 4 MB, PDF falso, JSON sin adjunto, comentario del tutor, aviso de devolución y de aprobación con adjunto y descarga autorizada verificados.')
} finally {
  await cleanup().catch((error) => { console.error(error); process.exitCode = 1 })
  const leftovers = await pool.query(
    `SELECT (SELECT count(*)::int FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-ADJ-%') AS projects,
            (SELECT count(*)::int FROM titulacion.usuarios WHERE correo LIKE 'qa.adj.%') AS users`,
  )
  console.log(`Limpieza QA: ${JSON.stringify(leftovers.rows[0])}`)
  if (Object.values(leftovers.rows[0]).some(Boolean)) process.exitCode = 1
  await pool.end()
}
