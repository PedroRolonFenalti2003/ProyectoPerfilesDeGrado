import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

const { Pool } = pg
const apiUrl = process.env.API_URL ?? `http://127.0.0.1:${Number(process.env.PORT ?? 3001)}`
const pool = new Pool(databaseConnectionOptions())

const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'HistorialQA-2026-clave'
const email = (key) => `qa.his.${key}.${suffix}@univalle.edu`

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status} ${response.status === status ? '' : await response.clone().text()}`)
  return response
}

async function createUser(key, role, { teacher = false, student = false, careerId = null } = {}) {
  const user = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', $3, $1, $2, true, now()) RETURNING id`,
    [email(key), await bcrypt.hash(password, 10), key],
  )
  const userId = user.rows[0].id
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = $2`, [userId, role])
  let docenteId = null
  let estudianteId = null
  if (teacher) docenteId = (await pool.query(`INSERT INTO titulacion.docentes (usuario_id, activo) VALUES ($1, true) RETURNING id`, [userId])).rows[0].id
  if (student) estudianteId = (await pool.query(`INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario, activo) VALUES ($1, $2, $3, true) RETURNING id`, [userId, careerId, `QA-HIS-${key}-${suffix}`])).rows[0].id
  const login = await expect(await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: email(key), password }),
  }), 200, `login ${key}`)
  return { userId, docenteId, estudianteId, cookie: login.headers.get('set-cookie')?.split(';')[0] ?? '' }
}

async function cleanup() {
  const projects = `SELECT id FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-HIS-%'`
  const rounds = `SELECT rr.id FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id IN (${projects})`
  const notices = `SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.his.%') OR proyecto_id IN (${projects})`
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
  await pool.query(`DELETE FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-HIS-%'`)
  const ids = `SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.his.%'`
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (${ids}))`)
  for (const table of ['auditoria', 'notificaciones', 'sesiones_usuario', 'usuario_roles', 'estudiantes', 'docentes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE usuario_id IN (${ids})`)
  }
  await pool.query(`DELETE FROM titulacion.usuarios WHERE correo LIKE 'qa.his.%'`)
}

const get = (path, cookie) => fetch(`${apiUrl}${path}`, { headers: { Cookie: cookie } })
const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1015, 0x20)])

try {
  const career = (await pool.query(`SELECT id FROM titulacion.carreras WHERE activa ORDER BY codigo LIMIT 1`)).rows[0].id
  const cat = (await pool.query(
    `SELECT (SELECT g.id FROM titulacion.gestiones g JOIN titulacion.carreras c ON c.id = g.carrera_id WHERE c.codigo = 'SIS' AND g.activa ORDER BY g.fecha_inicio DESC LIMIT 1) AS management_id,
            (SELECT m.id FROM titulacion.modalidades_titulacion m JOIN titulacion.carreras c ON c.id = m.carrera_id WHERE c.codigo = 'SIS' AND m.activa ORDER BY m.codigo LIMIT 1) AS modality_id,
            (SELECT id FROM titulacion.fases WHERE codigo = 'REGISTRO') AS registro_id,
            (SELECT id FROM titulacion.fases WHERE codigo = 'DOCUMENTO_PRIVADO') AS privado_id,
            (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_REVISION') AS state_id`,
  )).rows[0]
  assert.ok(Object.values(cat).every(Boolean), 'Faltan catálogos para QA de historial')
  const admin = await createUser('admin', 'ADMINISTRADOR')
  const tutor = await createUser('tutor', 'TUTOR', { teacher: true })
  const r1 = await createUser('r1', 'REVISOR', { teacher: true })
  const r2 = await createUser('r2', 'REVISOR', { teacher: true })
  const daap = await createUser('daap', 'DAAP', { teacher: true })
  const stranger = await createUser('ajeno', 'REVISOR', { teacher: true })

  const makeProject = async (key, { phaseId = cat.privado_id, stateCode = 'EN_REVISION' } = {}) => {
    const stateId = (await pool.query(`SELECT id FROM titulacion.estados_proyecto WHERE codigo = $1`, [stateCode])).rows[0].id
    const student = await createUser(`est${key}`, 'ESTUDIANTE', { student: true, careerId: career })
    const projectId = (await pool.query(
      `INSERT INTO titulacion.proyectos (codigo_seguimiento, gestion_id, modalidad_id, fase_actual_id, estado_actual_id, titulo_tentativo, descripcion, objetivo_general, creado_por_usuario_id)
       VALUES ($1, $2, $3, $4, $5, 'Proyecto QA historial', 'Proyecto temporal para QA de historial.', 'Verificar historial.', $6) RETURNING id`,
      [`QA-HIS-${key}-${suffix}`, cat.management_id, cat.modality_id, phaseId, stateId, student.userId],
    )).rows[0].id
    await pool.query(`INSERT INTO titulacion.proyecto_estudiantes (proyecto_id, estudiante_id, es_responsable_principal) VALUES ($1, $2, true)`, [projectId, student.estudianteId])
    const assignments = {}
    for (const [type, teacher] of [['TUTOR', tutor], ['REVISOR_1', r1], ['REVISOR_2', r2], ['DAAP', daap]]) {
      assignments[type] = (await pool.query(
        `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en)
         VALUES ($1, $2, $3, $4, true, now()) RETURNING id`,
        [projectId, teacher.docenteId, type, admin.userId],
      )).rows[0].id
    }
    const addDocument = async (type, name, phaseId) => (await pool.query(
      `INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [projectId, phaseId, name, type, student.userId],
    )).rows[0].id
    const addVersion = async (documentId, number) => (await pool.query(
      `INSERT INTO titulacion.versiones_documento (documento_id, numero_version, nombre_archivo, ruta_archivo, mime_type, tamano_bytes, hash_archivo, subido_por_usuario_id, comentario_entrega)
       VALUES ($1, $2, $3, $4, 'application/pdf', 10, $5, $6, $7) RETURNING id`,
      [documentId, number, `doc-v${number}.pdf`, `uploads/qa-his/${key}-${documentId}-${number}.pdf`, `${key}${number}${suffix}${documentId}`.replace(/-/g, '').padEnd(64, '0').slice(0, 64), student.userId, `Entrega ${number}`],
    )).rows[0].id
    // closedDaysAgo null = ronda abierta. Cada revisión: { type, decision, comment, observation, attachment }.
    const addRound = async (versionId, number, { isDaap = false, closedDaysAgo = null, phaseId, reviews }) => {
      const roundId = (await pool.query(
        `INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id, es_daap, cerrada_en)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::int IS NULL THEN NULL ELSE now() - make_interval(days => $6::int) END) RETURNING id`,
        [versionId, phaseId, number, admin.userId, isDaap, closedDaysAgo],
      )).rows[0].id
      for (const review of reviews) {
        const decision = review.decision ?? 'PENDIENTE'
        const reviewId = (await pool.query(
          `INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id, decision, comentario_general, decidida_en)
           VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN now() END) RETURNING id`,
          [roundId, assignments[review.type], decision, review.comment ?? null, decision !== 'PENDIENTE'],
        )).rows[0].id
        if (review.observation) await pool.query(`INSERT INTO titulacion.observaciones (revision_id, numero, detalle) VALUES ($1, 1, $2)`, [reviewId, review.observation])
        if (review.attachment) {
          await pool.query(
            `INSERT INTO titulacion.adjuntos_revision (revision_id, nombre_archivo, mime_type, tamano_bytes, hash_archivo, contenido_archivo, subido_por_usuario_id)
             VALUES ($1, $2, 'application/pdf', $3, $4, $5, $6)`,
            [reviewId, review.attachment, pdf.length, 'a'.repeat(64), pdf, admin.userId],
          )
        }
      }
    }
    return { projectId, student, addDocument, addVersion, addRound }
  }

  // Proyecto A: perfil V1 observada por R1, V2 aprobada por los 3; privado V1 rechazado por DAAP, V2 con ronda DAAP pendiente.
  const A = await makeProject('a')
  const profile = await A.addDocument('PERFIL_PROYECTO', 'Perfil QA', cat.registro_id)
  const profileV1 = await A.addVersion(profile, 1)
  const profileV2 = await A.addVersion(profile, 2)
  await A.addRound(profileV1, 1, { phaseId: cat.registro_id, closedDaysAgo: 3, reviews: [
    { type: 'TUTOR', decision: 'APROBADO' },
    { type: 'REVISOR_1', decision: 'OBSERVADO', observation: 'Corregir el título.', attachment: 'correcciones-r1.pdf' },
    { type: 'REVISOR_2', decision: 'APROBADO' },
  ] })
  await A.addRound(profileV2, 2, { phaseId: cat.registro_id, closedDaysAgo: 2, reviews: [
    { type: 'TUTOR', decision: 'APROBADO', comment: 'Perfil listo.' },
    { type: 'REVISOR_1', decision: 'APROBADO' },
    { type: 'REVISOR_2', decision: 'APROBADO' },
  ] })
  const privateDoc = await A.addDocument('DOCUMENTO_PRIVADO', 'Documento privado QA', cat.privado_id)
  const privateV1 = await A.addVersion(privateDoc, 1)
  const privateV2 = await A.addVersion(privateDoc, 2)
  await A.addRound(privateV1, 1, { phaseId: cat.privado_id, isDaap: true, closedDaysAgo: 1, reviews: [{ type: 'DAAP', decision: 'OBSERVADO', observation: 'Falta el marco legal.' }] })
  await A.addRound(privateV2, 2, { phaseId: cat.privado_id, isDaap: true, reviews: [{ type: 'DAAP' }] })

  // grouped
  const history = await (await expect(await get(`/api/projects/${A.projectId}/history`, A.student.cookie), 200, 'grouped')).json()
  assert.equal(history.documents.length, 2, 'grouped: 2 documentos')
  const byType = Object.fromEntries(history.documents.map((item) => [item.type, item]))
  const version = (type, number) => byType[type].versions.find((item) => item.number === number)
  assert.deepEqual(byType.PERFIL_PROYECTO.versions.map((item) => item.number), [2, 1], 'grouped: versiones en orden descendente')
  assert.equal(version('PERFIL_PROYECTO', 2).status, 'APROBADA', 'grouped: perfil V2 APROBADA')
  assert.equal(version('PERFIL_PROYECTO', 2).reviews.length, 3, 'grouped: perfil V2 con 3 revisiones')
  assert.equal(version('PERFIL_PROYECTO', 2).reviews.find((item) => item.role === 'TUTOR').generalComment, 'Perfil listo.', 'grouped: comentario del tutor')
  assert.equal(version('PERFIL_PROYECTO', 2).uploadedBy, 'QA esta', 'grouped: autor de la versión')
  assert.equal(version('PERFIL_PROYECTO', 2).comment, 'Entrega 2', 'grouped: comentario de entrega')
  assert.equal(version('PERFIL_PROYECTO', 1).status, 'OBSERVADA', 'grouped: perfil V1 OBSERVADA')
  const r1Review = version('PERFIL_PROYECTO', 1).reviews.find((item) => item.role === 'REVISOR_1')
  assert.equal(r1Review.observations[0].detail, 'Corregir el título.', 'grouped: observación de R1')
  assert.equal(r1Review.attachment.filename, 'correcciones-r1.pdf', 'grouped: adjunto de R1')
  assert.match(r1Review.attachment.downloadUrl, new RegExp(`/api/projects/${A.projectId}/review-attachments/`), 'grouped: enlace del adjunto')
  assert.equal(version('DOCUMENTO_PRIVADO', 2).status, 'PENDIENTE', 'grouped: privado V2 PENDIENTE')
  const daapReview = version('DOCUMENTO_PRIVADO', 2).reviews[0]
  assert.ok(daapReview.role === 'DAAP' && daapReview.isDaap === true, 'grouped: revisión DAAP')
  assert.equal(version('DOCUMENTO_PRIVADO', 1).status, 'OBSERVADA', 'grouped: privado V1 OBSERVADA')
  // no-bytes
  const raw = JSON.stringify(history)
  assert.ok(!raw.includes('contenido_archivo') && !raw.includes('contenidoArchivo'), 'no-bytes: el JSON no debe llevar el contenido')
  // access
  await expect(await get(`/api/projects/${A.projectId}/history`, tutor.cookie), 200, 'access: tutor asignado')
  const denied = await expect(await get(`/api/projects/${A.projectId}/history`, stranger.cookie), 403, 'access: revisor no asignado')
  assert.equal((await denied.json()).code, 'PROJECT_ACCESS_DENIED', 'access: code')
  await expect(await get(`/api/projects/${A.projectId}/history`, admin.cookie), 200, 'access: admin')
  // pending-only-latest
  const documents = (await (await expect(await get('/api/documents', A.student.cookie), 200, 'pending-only-latest')).json()).documents
  const docOf = (type) => documents.find((item) => item.type === type)
  assert.deepEqual(docOf('PERFIL_PROYECTO').observations, [], 'pending-only-latest: perfil aprobado sin pendientes')
  assert.equal(docOf('DOCUMENTO_PRIVADO').observations.length, 1, 'pending-only-latest: privado con 1 observación')
  assert.equal(docOf('DOCUMENTO_PRIVADO').observations[0].detail, 'Falta el marco legal.', 'pending-only-latest: solo la del DAAP')
  // last-round-reviews
  const privateReviews = docOf('DOCUMENTO_PRIVADO').lastRoundReviews
  assert.equal(privateReviews.length, 1, 'last-round-reviews: privado con 1 evaluador')
  assert.ok(privateReviews[0].role === 'DAAP' && privateReviews[0].decision !== 'PENDIENTE', 'last-round-reviews: DAAP con dictamen')
  assert.ok(privateReviews[0].observations.some((item) => item.detail === 'Falta el marco legal.'), 'last-round-reviews: observación del DAAP')
  assert.ok(docOf('PERFIL_PROYECTO').lastRoundReviews.length >= 1, 'last-round-reviews: perfil con al menos 1 tarjeta')
  assert.ok(docOf('PERFIL_PROYECTO').lastRoundReviews.every((item) => item.decision === 'APROBADO'), 'last-round-reviews: perfil todo aprobado')
  assert.ok(!JSON.stringify(documents).includes('contenido_archivo'), 'last-round-reviews: sin contenido_archivo')
  for (const review of documents.flatMap((item) => item.lastRoundReviews)) {
    if (!review.attachment) continue
    assert.ok(review.attachment.downloadUrl.endsWith('/download'), 'last-round-reviews: downloadUrl')
    await expect(await get(review.attachment.downloadUrl, A.student.cookie), 200, 'last-round-reviews: descarga del estudiante')
  }
  // rejection-reasons
  const bootstrap = await (await expect(await get('/api/student/bootstrap', A.student.cookie), 200, 'rejection-reasons')).json()
  assert.equal(bootstrap.rejectionReasons.length, 1, 'rejection-reasons: 1 entrada')
  assert.ok(bootstrap.rejectionReasons[0].reviewer.startsWith('DAAP:'), 'rejection-reasons: etiqueta DAAP')
  assert.equal(bootstrap.rejectionReasons[0].sourceVersion, 1, 'rejection-reasons: versión de origen 1')

  // Proyecto B: ronda de perfil abierta con dictámenes ya emitidos por el tutor y R1.
  const B = await makeProject('b')
  const profileB = await B.addDocument('PERFIL_PROYECTO', 'Perfil QA', cat.registro_id)
  const profileBV1 = await B.addVersion(profileB, 1)
  await B.addRound(profileBV1, 1, { phaseId: cat.registro_id, reviews: [
    { type: 'TUTOR', decision: 'APROBADO', comment: 'Comentario reservado.' },
    { type: 'REVISOR_1', decision: 'OBSERVADO', observation: 'Observación reservada.', attachment: 'reservado.pdf' },
    { type: 'REVISOR_2' },
  ] })
  const openFor = async (cookie, label) => (await (await expect(await get(`/api/projects/${B.projectId}/history`, cookie), 200, label)).json()).documents[0].versions[0]
  // last-round-reviews: ronda abierta sin cerrada previa
  const openDocs = (await (await expect(await get('/api/documents', B.student.cookie), 200, 'last-round-reviews (B)')).json()).documents
  assert.deepEqual(openDocs.find((item) => item.type === 'PERFIL_PROYECTO').lastRoundReviews, [], 'last-round-reviews: ronda abierta no aporta datos')
  // student-open-round-hidden
  const hidden = await openFor(B.student.cookie, 'student-open-round-hidden')
  assert.equal(hidden.status, 'PENDIENTE', 'student-open-round-hidden: versión PENDIENTE')
  assert.equal(hidden.reviews.length, 3, 'student-open-round-hidden: aparecen las 3 revisiones')
  for (const review of hidden.reviews) {
    assert.equal(review.decision, 'PENDIENTE', `student-open-round-hidden: ${review.role} PENDIENTE`)
    assert.equal(review.generalComment, null, `student-open-round-hidden: ${review.role} sin comentario`)
    assert.equal(review.decidedAt, null, `student-open-round-hidden: ${review.role} sin fecha`)
    assert.deepEqual(review.observations, [], `student-open-round-hidden: ${review.role} sin observaciones`)
    assert.equal(review.attachment, null, `student-open-round-hidden: ${review.role} sin adjunto`)
  }
  const staff = await openFor(tutor.cookie, 'student-open-round-hidden (tutor)')
  const staffR1 = staff.reviews.find((item) => item.role === 'REVISOR_1')
  assert.equal(staffR1.decision, 'OBSERVADO', 'student-open-round-hidden: el tutor sí ve el dictamen')
  assert.equal(staffR1.attachment.filename, 'reservado.pdf', 'student-open-round-hidden: el tutor sí ve el adjunto')
  // student-attachment-open-round-403
  const reservedUrl = staffR1.attachment.downloadUrl
  const blocked = await expect(await get(reservedUrl, B.student.cookie), 403, 'student-attachment-open-round-403')
  assert.equal((await blocked.json()).code, 'PROJECT_ACCESS_DENIED', 'student-attachment-open-round-403: code')
  await expect(await get(reservedUrl, tutor.cookie), 200, 'student-attachment-open-round-403: tutor sí descarga')
  await expect(await get(reservedUrl, admin.cookie), 200, 'student-attachment-open-round-403: admin sí descarga')

  // I-2: con la ronda abierta el bootstrap no revela el dictamen de R1.
  const progress = (await (await expect(await get('/api/student/bootstrap', B.student.cookie), 200, 'reviewProgress ronda abierta')).json()).reviewProgress
  assert.ok(!JSON.stringify(progress).includes('OBSERVADO'), 'I-2: reviewProgress no debe contener OBSERVADO con la ronda abierta')
  assert.ok(progress.some((item) => item.type === 'REVISOR_2' && item.decision === 'PENDIENTE'), 'I-2: R2 sigue PENDIENTE')

  // I-1: ronda cerrada por anulación (revisiones PENDIENTE) no es APROBADA.
  const C = await makeProject('c')
  const profileC = await C.addDocument('PERFIL_PROYECTO', 'Perfil QA', cat.registro_id)
  await C.addRound(await C.addVersion(profileC, 1), 1, { phaseId: cat.registro_id, closedDaysAgo: 1, reviews: [{ type: 'TUTOR' }, { type: 'REVISOR_1' }, { type: 'REVISOR_2' }] })
  const voided = (await (await expect(await get(`/api/projects/${C.projectId}/history`, admin.cookie), 200, 'I-1')).json()).documents[0].versions[0]
  assert.notEqual(voided.status, 'APROBADA', 'I-1: ronda anulada no es APROBADA')
  assert.equal(voided.status, 'SIN_REVISION', 'I-1: ronda anulada es SIN_REVISION')

  // Ronda cerrada con R1 OBSERVADO y el tutor PENDIENTE (tutor reemplazado o cierre por el primer rechazo) sigue OBSERVADA.
  const E = await makeProject('e')
  const profileE = await E.addDocument('PERFIL_PROYECTO', 'Perfil QA', cat.registro_id)
  await E.addRound(await E.addVersion(profileE, 1), 1, { phaseId: cat.registro_id, closedDaysAgo: 1, reviews: [{ type: 'TUTOR' }, { type: 'REVISOR_1', decision: 'OBSERVADO', observation: 'Rechazo temprano.' }, { type: 'REVISOR_2' }] })
  const earlyClose = (await (await expect(await get(`/api/projects/${E.projectId}/history`, admin.cookie), 200, 'cierre por primer rechazo')).json()).documents[0].versions[0]
  assert.equal(earlyClose.status, 'OBSERVADA', 'cierre por primer rechazo: OBSERVADA')

  // M-1: una observación ABIERTA de una ronda anterior no bloquea la subida.
  const D = await makeProject('d', { phaseId: cat.registro_id, stateCode: 'OBSERVADO' })
  const profileD = await D.addDocument('PERFIL_PROYECTO', 'Perfil QA', cat.registro_id)
  await D.addRound(await D.addVersion(profileD, 1), 1, { phaseId: cat.registro_id, closedDaysAgo: 5, reviews: [{ type: 'TUTOR', decision: 'APROBADO' }, { type: 'REVISOR_1', decision: 'OBSERVADO', observation: 'Antigua.' }, { type: 'REVISOR_2', decision: 'APROBADO' }] })
  await D.addRound(await D.addVersion(profileD, 2), 2, { phaseId: cat.registro_id, closedDaysAgo: 2, reviews: [{ type: 'TUTOR', decision: 'APROBADO' }, { type: 'REVISOR_1', decision: 'APROBADO' }, { type: 'REVISOR_2', decision: 'APROBADO' }] })
  const upload = new FormData()
  upload.set('document', new Blob([Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'qa-his-v3.docx')
  await expect(await fetch(`${apiUrl}/api/documents/${profileD}/versions`, { method: 'POST', headers: { Cookie: D.student.cookie }, body: upload }), 201, 'M-1: subida con observación antigua abierta')

  console.log('QA historial aprobado: agrupación por versión, sin bytes, acceso por rol, pendientes solo de la última versión, motivos del DAAP y ronda abierta oculta al estudiante verificados.')
} finally {
  await cleanup().catch((error) => { console.error(error); process.exitCode = 1 })
  const leftovers = await pool.query(
    `SELECT (SELECT count(*)::int FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-HIS-%') AS projects,
            (SELECT count(*)::int FROM titulacion.usuarios WHERE correo LIKE 'qa.his.%') AS users`,
  )
  console.log(`Limpieza QA: ${JSON.stringify(leftovers.rows[0])}`)
  if (Object.values(leftovers.rows[0]).some(Boolean)) process.exitCode = 1
  await pool.end()
}
