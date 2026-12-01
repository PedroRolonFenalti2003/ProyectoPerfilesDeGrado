import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'
import { runPendingReviewReminders } from './index.js'

const { Pool } = pg
const port = Number(process.env.PORT ?? 3001)
const apiUrl = `http://127.0.0.1:${port}`
const pool = new Pool(databaseConnectionOptions())

const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'DaapQA-2026-clave'
const adminEmail = `qa.daap.admin.${suffix}@univalle.edu`
const daapEmail = `qa.daap.docente.${suffix}@univalle.edu`
const pendingEmail = `qa.daap.pendiente.${suffix}@univalle.edu`
let adminCookie = ''

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status} ${response.status === status ? "" : await response.clone().text()}`)
  return response
}

async function createUser(email, role, { teacher = false } = {}) {
  const user = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'DAAP', $1, $2, true, now()) RETURNING id`,
    [email, await bcrypt.hash(password, 10)],
  )
  if (role) await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = $2`, [user.rows[0].id, role])
  if (teacher) await pool.query(`INSERT INTO titulacion.docentes (usuario_id, activo) VALUES ($1, true)`, [user.rows[0].id])
  return user.rows[0].id
}

async function login(email) {
  const response = await expect(await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: email, password }),
  }), 200, `Inicio de sesión ${email}`)
  return { cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '', body: await response.json() }
}

const post = (path, body, cookie) => fetch(`${apiUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })
const newUser = (email, roles, extra = {}) => ({ firstName: 'QA', lastName: 'DAAP', email, phone: '70000000', password, roles, active: true, ...extra })

// Evita que el worker de producción envíe push o correo de avisos QA.
async function cancelDeliveries() {
  const notices = `SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.daap.%')
    OR proyecto_id IN (SELECT id FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-DAAP-%')`
  await pool.query(`UPDATE titulacion.entregas_notificaciones_push SET estado = 'CANCELADO', actualizada_en = now() WHERE estado IN ('PENDIENTE', 'PROCESANDO') AND notificacion_id IN (${notices})`)
  await pool.query(`UPDATE titulacion.cola_correos_notificacion SET estado = 'CANCELADO' WHERE estado = 'PENDIENTE' AND notificacion_id IN (${notices})`)
}

async function activeRoles(userId) {
  return (await pool.query(`SELECT r.codigo FROM titulacion.usuario_roles ur JOIN titulacion.roles r ON r.id = ur.rol_id WHERE ur.usuario_id = $1 AND ur.activo ORDER BY r.codigo`, [userId])).rows.map((row) => row.codigo)
}

async function cleanup() {
  await cancelDeliveries()
  const projects = `SELECT id FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-DAAP-%'`
  await pool.query(`DELETE FROM titulacion.auditoria WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.notificaciones WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.observaciones WHERE revision_id IN (SELECT r.id FROM titulacion.revisiones r JOIN titulacion.rondas_revision rr ON rr.id = r.ronda_revision_id JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id IN (${projects}))`)
  await pool.query(`DELETE FROM titulacion.revisiones WHERE ronda_revision_id IN (SELECT rr.id FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id IN (${projects}))`)
  await pool.query(`DELETE FROM titulacion.rondas_revision WHERE version_documento_id IN (SELECT vd.id FROM titulacion.versiones_documento vd JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id IN (${projects}))`)
  for (const table of ['asignaciones_proyecto', 'historial_estados', 'documentos', 'proyecto_estudiantes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE proyecto_id IN (${projects})`)
  }
  await pool.query(`DELETE FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-DAAP-%'`)
  const ids = `SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.daap.%'`
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (${ids}))`)
  for (const table of ['auditoria', 'notificaciones', 'sesiones_usuario', 'usuario_roles', 'estudiantes', 'docentes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE usuario_id IN (${ids})`)
  }
  await pool.query(`DELETE FROM titulacion.usuarios WHERE correo LIKE 'qa.daap.%'`)
}

try {
  await createUser(adminEmail, 'ADMINISTRADOR')
  const pendingId = await createUser(pendingEmail, null, { teacher: true })
  adminCookie = (await login(adminEmail)).cookie

  // roles-admin-create
  await expect(await post('/api/admin/users', newUser(daapEmail, ['DAAP', 'REVISOR']), adminCookie), 201, 'roles-admin-create')
  const stored = await pool.query(`SELECT r.codigo FROM titulacion.usuario_roles ur JOIN titulacion.roles r ON r.id = ur.rol_id JOIN titulacion.usuarios u ON u.id = ur.usuario_id WHERE u.correo = $1 AND ur.activo ORDER BY r.codigo`, [daapEmail])
  assert.deepEqual(stored.rows.map((row) => row.codigo), ['DAAP', 'REVISOR'], 'roles-admin-create: el rol DAAP no quedó asignado')
  // roles-student-daap
  const career = await pool.query(`SELECT id FROM titulacion.carreras WHERE activa ORDER BY codigo LIMIT 1`)
  await expect(await post('/api/admin/users', newUser(`qa.daap.est.${suffix}@est.univalle.edu`, ['ESTUDIANTE', 'DAAP'], { careerId: career.rows[0].id }), adminCookie), 422, 'roles-student-daap')
  // roles-domain
  await expect(await post('/api/admin/users', newUser(`qa.daap.dominio.${suffix}@est.univalle.edu`, ['DAAP']), adminCookie), 422, 'roles-domain')
  // roles-login
  const daap = await login(daapEmail)
  assert.ok(daap.body.user.roles.includes('DAAP'), 'roles-login: la sesión no incluye DAAP')
  // roles-switch
  const switched = await (await expect(await post('/api/auth/active-role', { role: 'DAAP' }, daap.cookie), 200, 'roles-switch')).json()
  assert.equal(switched.user.role, 'DAAP', 'roles-switch: el rol activo no cambió a DAAP')
  // roles-pending-teacher
  await expect(await post(`/api/admin/pending-teachers/${pendingId}/roles`, { roles: ['DAAP'] }, adminCookie), 200, 'roles-pending-teacher')
  assert.ok((await activeRoles(pendingId)).includes('DAAP'), 'roles-pending-teacher: DAAP no quedó activo')
  // roles-patch
  const revisorEmail = `qa.daap.revisor.${suffix}@univalle.edu`
  const revisorId = await createUser(revisorEmail, 'REVISOR', { teacher: true })
  await expect(await fetch(`${apiUrl}/api/admin/users/${revisorId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify({ ...newUser(revisorEmail, ['REVISOR', 'DAAP']), password: '' }) }), 200, 'roles-patch')
  assert.deepEqual(await activeRoles(revisorId), ['DAAP', 'REVISOR'], 'roles-patch: DAAP no quedó activo')

  // ---- assignment ----
  const cat = (await pool.query(
    `SELECT (SELECT g.id FROM titulacion.gestiones g JOIN titulacion.carreras c ON c.id = g.carrera_id WHERE c.codigo = 'SIS' AND g.activa ORDER BY g.fecha_inicio DESC LIMIT 1) AS management_id,
            (SELECT m.id FROM titulacion.modalidades_titulacion m JOIN titulacion.carreras c ON c.id = m.carrera_id WHERE c.codigo = 'SIS' AND m.activa ORDER BY m.codigo LIMIT 1) AS modality_id,
            (SELECT id FROM titulacion.fases WHERE codigo = 'DOCUMENTO_PRIVADO') AS phase_id,
            (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'REGISTRADO') AS state_id`,
  )).rows[0]
  assert.ok(Object.values(cat).every(Boolean), 'Faltan catálogos para QA de asignación DAAP')
  const adminId = (await pool.query(`SELECT id FROM titulacion.usuarios WHERE correo = $1`, [adminEmail])).rows[0].id
  const teacher = async (key, roles) => {
    const email = `qa.daap.${key}.${suffix}@univalle.edu`
    const userId = await createUser(email, roles[0], { teacher: true })
    for (const role of roles.slice(1)) await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = $2`, [userId, role])
    return { userId, email, id: (await pool.query(`SELECT id FROM titulacion.docentes WHERE usuario_id = $1`, [userId])).rows[0].id }
  }
  const tutor = await teacher('tutor', ['TUTOR'])
  const r1 = await teacher('r1', ['REVISOR'])
  const r2 = await teacher('r2', ['REVISOR'])
  const d = await teacher('d', ['DAAP'])
  const d2 = await teacher('d2', ['DAAP'])
  const t2 = await teacher('t2', ['TUTOR', 'DAAP'])
  const projectId = (await pool.query(
    `INSERT INTO titulacion.proyectos (codigo_seguimiento, gestion_id, modalidad_id, fase_actual_id, estado_actual_id, titulo_tentativo, descripcion, objetivo_general, creado_por_usuario_id)
     VALUES ($1, $2, $3, $4, $5, 'Proyecto QA DAAP', 'Proyecto temporal para QA de asignación DAAP.', 'Verificar asignación DAAP.', $6) RETURNING id`,
    [`QA-DAAP-A-${suffix}`, cat.management_id, cat.modality_id, cat.phase_id, cat.state_id, adminId],
  )).rows[0].id
  const assign = (teacherId, type, respondida = false) => pool.query(
    `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en) VALUES ($1, $2, $3, $4, true, ${respondida ? 'now()' : 'NULL'})`,
    [projectId, teacherId, type, adminId],
  )
  await assign(tutor.id, 'TUTOR', true)
  await assign(r1.id, 'REVISOR_1')
  await assign(r2.id, 'REVISOR_2')
  const put = (path, body) => fetch(`${apiUrl}/api/admin/projects/${projectId}/${path}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify(body) })
  const notice = async (userId, type) => (await pool.query(`SELECT enlace FROM titulacion.notificaciones WHERE usuario_id = $1 AND tipo = $2`, [userId, type])).rows.map((row) => row.enlace)
  const conflict = async (response, label) => assert.equal((await (await expect(response, 422, label)).json()).code, 'DAAP_CONFLICT', `${label}: falta code DAAP_CONFLICT`)

  // assign-ok
  const ok = await (await expect(await put('daap', { daapId: d.id }), 200, 'assign-ok')).json()
  assert.equal(ok.changed, 1, 'assign-ok: changed')
  assert.equal(ok.roundOpened, false, 'assign-ok: roundOpened')
  const rows = (await pool.query(`SELECT activo FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $1 AND tipo = 'DAAP' AND docente_id = $2`, [projectId, d.id])).rows
  assert.deepEqual(rows, [{ activo: true }], 'assign-ok: fila DAAP activa')
  assert.deepEqual(await notice(d.userId, 'DAAP_ASIGNADO'), ['/daap'], 'assign-ok: notificación')
  // assign-same
  assert.equal((await (await expect(await put('daap', { daapId: d.id }), 200, 'assign-same')).json()).changed, 0, 'assign-same: changed')
  // daap-is-tutor
  await conflict(await put('daap', { daapId: tutor.id }), 'daap-is-tutor')
  // daap-as-reviewer
  await conflict(await put('reviewers', { reviewer1Id: d.id, reviewer2Id: r2.id }), 'daap-as-reviewer')
  // daap-as-tutor
  await conflict(await put('assignments', { tutorId: d.id }), 'daap-as-tutor')
  // pending-tutor-as-daap
  await expect(await put('assignments', { tutorId: t2.id }), 200, 'pending-tutor-invite')
  await conflict(await put('daap', { daapId: t2.id }), 'pending-tutor-as-daap')
  // reassign-transfer
  const previous = (await pool.query(`SELECT id FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $1 AND tipo = 'DAAP' AND activo`, [projectId])).rows[0].id
  const doc = (await pool.query(`INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id) VALUES ($1, $2, 'Documento privado QA', 'DOCUMENTO_PRIVADO', $3) RETURNING id`, [projectId, cat.phase_id, adminId])).rows[0].id
  const version = (await pool.query(`INSERT INTO titulacion.versiones_documento (documento_id, numero_version, nombre_archivo, ruta_archivo, mime_type, tamano_bytes, hash_archivo, subido_por_usuario_id, comentario_entrega) VALUES ($1, 1, 'qa.docx', $2, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10, $3, $4, 'QA') RETURNING id`, [doc, `uploads/qa-daap/${suffix}.docx`, suffix.padEnd(64, '0'), adminId])).rows[0].id
  const round = (await pool.query(`INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id, es_daap) VALUES ($1, $2, 1, $3, true) RETURNING id`, [version, cat.phase_id, adminId])).rows[0].id
  const review = (await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id) VALUES ($1, $2) RETURNING id`, [round, previous])).rows[0].id
  await expect(await put('daap', { daapId: d2.id }), 200, 'reassign-transfer')
  const moved = (await pool.query(`SELECT a.docente_id FROM titulacion.revisiones r JOIN titulacion.asignaciones_proyecto a ON a.id = r.asignacion_proyecto_id WHERE r.id = $1`, [review])).rows[0]
  assert.equal(moved.docente_id, d2.id, 'reassign-transfer: la revisión no pasó a D2')
  const old = (await pool.query(`SELECT activo, fecha_fin FROM titulacion.asignaciones_proyecto WHERE id = $1`, [previous])).rows[0]
  assert.ok(!old.activo && old.fecha_fin, 'reassign-transfer: la asignación de D no se cerró')
  assert.deepEqual(await notice(d2.userId, 'DAAP_REVISION_REASIGNADA'), ['/daap/pendientes'], 'reassign-transfer: notificación')
  assert.match((await pool.query(`SELECT mensaje FROM titulacion.notificaciones WHERE usuario_id = $1 AND tipo = 'DAAP_REVISION_REASIGNADA'`, [d2.userId])).rows[0].mensaje, /V1/, 'reassign-transfer: el aviso indica la versión')
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM titulacion.rondas_revision WHERE id = $1 AND cerrada_en IS NULL`, [round])).rows[0].n, 1, 'reassign-transfer: la ronda cambió')

  // ---- upload ----
  const privateState = (await pool.query(`SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_DOCUMENTO_PRIVADO'`)).rows[0].id
  const docxType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  const makeProject = async (key, { daapTeacher = null, withVersion = false } = {}) => {
    const email = `qa.daap.est${key}.${suffix}@univalle.edu`
    const userId = await createUser(email, 'ESTUDIANTE')
    const studentId = (await pool.query(`INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario, activo) VALUES ($1, $2, $3, true) RETURNING id`, [userId, career.rows[0].id, `QA-DAAP-${key}-${suffix}`])).rows[0].id
    const id = (await pool.query(
      `INSERT INTO titulacion.proyectos (codigo_seguimiento, gestion_id, modalidad_id, fase_actual_id, estado_actual_id, titulo_tentativo, descripcion, objetivo_general, creado_por_usuario_id)
       VALUES ($1, $2, $3, $4, $5, 'Proyecto QA DAAP carga', 'Proyecto temporal para QA de carga DAAP.', 'Verificar carga DAAP.', $6) RETURNING id`,
      [`QA-DAAP-${key}-${suffix}`, cat.management_id, cat.modality_id, cat.phase_id, privateState, userId],
    )).rows[0].id
    await pool.query(`INSERT INTO titulacion.proyecto_estudiantes (proyecto_id, estudiante_id, es_responsable_principal) VALUES ($1, $2, true)`, [id, studentId])
    await pool.query(
      `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en)
       VALUES ($1, $2, 'TUTOR', $5, true, now()), ($1, $3, 'REVISOR_1', $5, true, null), ($1, $4, 'REVISOR_2', $5, true, null)`,
      [id, tutor.id, r1.id, r2.id, adminId],
    )
    if (daapTeacher) await pool.query(`INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo) VALUES ($1, $2, 'DAAP', $3, true)`, [id, daapTeacher.id, adminId])
    const documentId = (await pool.query(`INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id) VALUES ($1, $2, 'Documento privado QA', 'DOCUMENTO_PRIVADO', $3) RETURNING id`, [id, cat.phase_id, userId])).rows[0].id
    let versionId = null
    if (withVersion) versionId = (await pool.query(`INSERT INTO titulacion.versiones_documento (documento_id, numero_version, nombre_archivo, ruta_archivo, mime_type, tamano_bytes, hash_archivo, subido_por_usuario_id, comentario_entrega) VALUES ($1, 1, 'qa.docx', $2, $3, 10, $4, $5, 'QA') RETURNING id`, [documentId, `uploads/qa-daap/${key}-${suffix}.docx`, docxType, `${key}${suffix}`.padEnd(64, '0'), userId])).rows[0].id
    return { id, userId, email, documentId, versionId, cookie: (await login(email)).cookie }
  }
  const uploadVersion = (project, responses = null) => {
    const body = new FormData()
    body.set('document', new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0])], { type: docxType }), 'documento-qa.docx')
    if (responses) body.set('observationResponses', JSON.stringify(responses))
    return fetch(`${apiUrl}/api/documents/${project.documentId}/versions`, { method: 'POST', headers: { Cookie: project.cookie }, body })
  }
  const stateOf = async (id) => (await pool.query(`SELECT ep.codigo FROM titulacion.proyectos p JOIN titulacion.estados_proyecto ep ON ep.id = p.estado_actual_id WHERE p.id = $1`, [id])).rows[0].codigo
  const noticesOf = async (id, type) => (await pool.query(`SELECT usuario_id, mensaje, enlace FROM titulacion.notificaciones WHERE proyecto_id = $1 AND tipo = $2`, [id, type])).rows
  const roundsOf = async (id) => (await pool.query(`SELECT rr.id, rr.es_daap, rr.cerrada_en, vd.numero_version, (SELECT count(*)::int FROM titulacion.revisiones r WHERE r.ronda_revision_id = rr.id) AS reviews FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id WHERE d.proyecto_id = $1 ORDER BY rr.numero_ronda`, [id])).rows
  const bootstrapPrivate = async (project) => (await (await expect(await fetch(`${apiUrl}/api/student/bootstrap`, { headers: { Cookie: project.cookie } }), 200, 'bootstrap')).json()).project.defenses.private
  const putDaap = (id, teacherId) => fetch(`${apiUrl}/api/admin/projects/${id}/daap`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify({ daapId: teacherId }) })

  // upload-no-daap
  const P1 = await makeProject('1')
  await expect(await uploadVersion(P1), 201, 'upload-no-daap')
  assert.equal(await stateOf(P1.id), 'PENDIENTE_APROBACION_DAAP', 'upload-no-daap: estado')
  assert.equal((await roundsOf(P1.id)).length, 0, 'upload-no-daap: no debe haber rondas')
  const pending1 = await noticesOf(P1.id, 'DOCUMENTO_PRIVADO_PENDIENTE_DAAP')
  assert.match(pending1.find((row) => row.usuario_id === adminId).mensaje, /Falta asignar DAAP/, 'upload-no-daap: aviso a admin')
  assert.match(pending1.find((row) => row.usuario_id === P1.userId).mensaje, /pendiente de aprobación DAAP/, 'upload-no-daap: aviso al estudiante')
  const noDaap = await bootstrapPrivate(P1)
  assert.deepEqual([noDaap.daapStatus, noDaap.daapAssigned], ['PENDIENTE', false], 'upload-no-daap: payload')
  // upload-blocked-while-pending
  await expect(await uploadVersion(P1), 403, 'upload-blocked-while-pending')
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM titulacion.versiones_documento WHERE documento_id = $1`, [P1.documentId])).rows[0].n, 1, 'upload-blocked-while-pending: versiones')
  // assign-opens-round
  const opened = await (await expect(await putDaap(P1.id, d.id), 200, 'assign-opens-round')).json()
  assert.equal(opened.roundOpened, true, 'assign-opens-round: roundOpened')
  const [daapRound, ...otherRounds] = await roundsOf(P1.id)
  assert.ok(daapRound.es_daap && !daapRound.cerrada_en && daapRound.numero_version === 1 && daapRound.reviews === 1 && otherRounds.length === 0, 'assign-opens-round: ronda DAAP')
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM titulacion.revisiones r JOIN titulacion.asignaciones_proyecto a ON a.id = r.asignacion_proyecto_id WHERE r.ronda_revision_id = $1 AND a.docente_id = $2 AND r.decision = 'PENDIENTE'`, [daapRound.id, d.id])).rows[0].n, 1, 'assign-opens-round: revisión del DAAP')
  assert.match((await noticesOf(P1.id, 'DAAP_REVISION_ASIGNADA'))[0].mensaje, /V1/, 'assign-opens-round: aviso con V1')
  assert.equal((await bootstrapPrivate(P1)).daapAssigned, true, 'assign-opens-round: daapAssigned')
  // tutor-not-in-daap-round
  const tutorCookie = (await login(tutor.email)).cookie
  await expect(await post(`/api/tutor/projects/${P1.id}/formulario2`, { decision: 'APROBADO', generalComment: 'QA', observations: [] }, tutorCookie), 409, 'tutor-not-in-daap-round')
  assert.equal((await roundsOf(P1.id))[0].reviews, 1, 'tutor-not-in-daap-round: la ronda DAAP debe seguir con 1 revisión')
  // upload-with-daap
  const P2 = await makeProject('2', { daapTeacher: d2 })
  await expect(await uploadVersion(P2), 201, 'upload-with-daap')
  const [round2, ...extra2] = await roundsOf(P2.id)
  assert.ok(round2.es_daap && !round2.cerrada_en && round2.reviews === 1 && extra2.length === 0, 'upload-with-daap: ronda DAAP abierta')
  const pending2 = await noticesOf(P2.id, 'DOCUMENTO_PRIVADO_PENDIENTE_DAAP')
  for (const [label, userId] of [['estudiante', P2.userId], ['tutor', tutor.userId], ['R1', r1.userId], ['R2', r2.userId], ['admin', adminId]]) {
    assert.equal(pending2.filter((row) => row.usuario_id === userId).length, 1, `upload-with-daap: aviso a ${label}`)
  }
  assert.ok(pending2.every((row) => /V1/.test(row.mensaje)), 'upload-with-daap: V1 en cada aviso')
  assert.doesNotMatch(pending2.find((row) => row.usuario_id === adminId).mensaje, /Falta asignar DAAP/, 'upload-with-daap: admin sin falta')
  // locked-after-approval
  await pool.query(`UPDATE titulacion.revisiones SET decision = 'APROBADO', decidida_en = now() WHERE ronda_revision_id = $1`, [round2.id])
  await pool.query(`UPDATE titulacion.rondas_revision SET cerrada_en = now() WHERE id = $1`, [round2.id])
  await pool.query(`INSERT INTO titulacion.historial_estados (proyecto_id, estado_nuevo_id, fase_nueva_id, cambiado_por_usuario_id, motivo) VALUES ($1, $2, $3, $4, 'QA: editable de nuevo')`, [P2.id, privateState, cat.phase_id, adminId])
  const locked = await expect(await uploadVersion(P2), 409, 'locked-after-approval')
  assert.equal((await locked.json()).code, 'DAAP_APPROVED_LOCKED', 'locked-after-approval: code')
  const listed = (await (await expect(await fetch(`${apiUrl}/api/documents`, { headers: { Cookie: P2.cookie } }), 200, 'locked-after-approval: lista')).json()).documents.find((item) => item.id === P2.documentId)
  assert.equal(listed.canUploadVersion, false, 'locked-after-approval: canUploadVersion')
  // tribunal-correction
  const P3 = await makeProject('3', { withVersion: true })
  const round3 = (await pool.query(`INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id, cerrada_en) VALUES ($1, $2, 1, $3, now()) RETURNING id`, [P3.versionId, cat.phase_id, adminId])).rows[0].id
  const review3 = (await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id, decision, decidida_en) SELECT $1, id, 'OBSERVADO', now() FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $2 AND tipo IN ('TUTOR', 'REVISOR_1', 'REVISOR_2') ORDER BY tipo LIMIT 1 RETURNING id`, [round3, P3.id])).rows[0].id
  await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id, decision, decidida_en) SELECT $1, id, 'APROBADO', now() FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $2 AND tipo IN ('TUTOR', 'REVISOR_1', 'REVISOR_2') AND id NOT IN (SELECT asignacion_proyecto_id FROM titulacion.revisiones WHERE id = $3)`, [round3, P3.id, review3])
  const observation = (await pool.query(`INSERT INTO titulacion.observaciones (revision_id, numero, detalle) VALUES ($1, 1, 'Ajustar la metodología.') RETURNING id`, [review3])).rows[0].id
  await expect(await uploadVersion(P3, [{ id: observation, response: 'Se corrigió la metodología.' }]), 201, 'tribunal-correction')
  const rounds3 = await roundsOf(P3.id)
  const reopened = rounds3.find((row) => !row.cerrada_en)
  assert.ok(reopened && !reopened.es_daap && reopened.reviews === 3 && rounds3.length === 2, 'tribunal-correction: ronda del tribunal con 3 revisiones')
  assert.notEqual(await stateOf(P3.id), 'PENDIENTE_APROBACION_DAAP', 'tribunal-correction: no debe pasar por DAAP')

  // ---- decision ----
  const formatCodes = ['TITULO', 'INDICE', 'ORDEN_GUIA', 'FORMATO', 'NUMERO_HOJAS', 'ETAPAS_INVESTIGACION', 'CRONOGRAMA', 'CITAS', 'REFERENCIAS', 'REDACCION']
  const backgroundCodes = ['PROBLEMA', 'JUSTIFICACION', 'FUENTES', 'ANALISIS_LITERATURA', 'PERSPECTIVA_TEORICA', 'VINCULO_TEORIA', 'VIABILIDAD_OBJETIVOS', 'COHERENCIA_OBJETIVOS', 'METODOLOGIA_PERTINENTE', 'METODOLOGIA_RESPONDE']
  const matrix = (codes, value) => codes.map((code) => ({ code, value }))
  const P4 = await makeProject('4', { daapTeacher: d })
  await expect(await uploadVersion(P4), 201, 'decision-setup')
  const daapCookie = (await login(d.email)).cookie
  const daapGet = (path, cookie = daapCookie) => fetch(`${apiUrl}${path}`, { headers: { Cookie: cookie } })
  const decide = (reviewId, body, cookie = daapCookie) => post(`/api/daap/reviews/${reviewId}/decision`, { generalComment: 'QA', observations: [], formatCriteria: matrix(formatCodes, 'SI'), backgroundCriteria: matrix(backgroundCodes, 'BUENO'), ...body }, cookie)
  const pendingOf = async (projectId) => (await (await expect(await daapGet('/api/daap/dashboard'), 200, 'dashboard')).json()).pendingReviews.find((item) => item.projectId === projectId)
  // dashboard
  const pending = await pendingOf(P4.id)
  assert.ok(pending && pending.assignmentType === 'DAAP' && pending.canSubmit === true && pending.profile.type === 'DOCUMENTO_PRIVADO', 'dashboard: falta el proyecto pendiente del DAAP')
  // dashboard-forbidden
  await expect(await daapGet('/api/daap/dashboard', (await login(r1.email)).cookie), 403, 'dashboard-forbidden')
  // download
  const downloadPath = `/api/projects/${P4.id}/documents/${P4.documentId}/download`
  await expect(await daapGet(downloadPath), 200, 'download')
  const denied = await expect(await daapGet(downloadPath, P1.cookie), 403, 'download-other-student')
  assert.equal((await denied.json()).code, 'PROJECT_ACCESS_DENIED', 'download-other-student: code')
  await expect(await daapGet(`/api/projects/${P4.id}/documents/${P4.documentId}/download`, (await login(d2.email)).cookie), 403, 'download-other-daap')
  // decision-other-daap
  await expect(await decide(pending.id, { decision: 'APROBADO' }, (await login(d2.email)).cookie), 404, 'decision-other-daap')
  // reject-needs-observation
  assert.equal((await (await expect(await decide(pending.id, { decision: 'OBSERVADO' }), 422, 'reject-needs-observation')).json()).message, 'Registra al menos una observación antes de rechazar el documento.', 'reject-needs-observation: texto')
  // reject
  await expect(await decide(pending.id, { decision: 'OBSERVADO', observations: ['Falta el marco teórico.'] }), 200, 'reject')
  assert.equal(await stateOf(P4.id), 'OBSERVADO', 'reject: estado')
  assert.equal((await bootstrapPrivate(P4)).daapStatus, 'OBSERVADO', 'reject: daapStatus')
  const rejected = (await noticesOf(P4.id, 'DAAP_OBSERVADO')).filter((row) => row.usuario_id === P4.userId)
  assert.ok(rejected.length === 1 && /V1/.test(rejected[0].mensaje) && rejected[0].enlace === '/documentos', 'reject: aviso al estudiante')
  const rejectedAll = await noticesOf(P4.id, 'DAAP_OBSERVADO')
  for (const [label, userId, link] of [['tutor', tutor.userId, '/tutor/proyectos'], ['R1', r1.userId, '/revisor'], ['R2', r2.userId, '/revisor'], ['admin', adminId, '/admin']]) {
    const row = rejectedAll.find((item) => item.usuario_id === userId)
    assert.ok(row && /V1/.test(row.mensaje) && row.enlace === link, `reject: aviso DAAP_OBSERVADO a ${label}`)
  }
  // Todo aviso sale también por correo: una fila de cola por cada destinatario (QA sin correo vacío).
  const observedMail = (await pool.query(`SELECT count(*)::int AS notices, count(c.id)::int AS mails FROM titulacion.notificaciones n LEFT JOIN titulacion.cola_correos_notificacion c ON c.notificacion_id = n.id WHERE n.proyecto_id = $1 AND n.tipo = 'DAAP_OBSERVADO'`, [P4.id])).rows[0]
  assert.ok(observedMail.notices >= 1, 'reject: sin avisos')
  assert.equal(observedMail.mails, observedMail.notices, 'reject: cada aviso debe tener su correo en cola')
  // resubmit
  const observed = (await pool.query(`SELECT o.id FROM titulacion.observaciones o JOIN titulacion.revisiones r ON r.id = o.revision_id WHERE r.id = $1`, [pending.id])).rows[0].id
  await expect(await uploadVersion(P4, [{ id: observed, response: 'Se agregó el marco teórico.' }]), 201, 'resubmit')
  const rounds4 = (await pool.query(`SELECT rr.numero_ronda, rr.es_daap, rr.cerrada_en, vd.numero_version FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id WHERE vd.documento_id = $1 ORDER BY rr.numero_ronda`, [P4.documentId])).rows
  assert.ok(rounds4.length === 2 && rounds4[1].es_daap && !rounds4[1].cerrada_en && rounds4[1].numero_ronda === 2 && rounds4[1].numero_version === 2, 'resubmit: nueva ronda DAAP sobre V2')
  assert.equal(await stateOf(P4.id), 'PENDIENTE_APROBACION_DAAP', 'resubmit: estado')
  // approve-criteria
  const second = await pendingOf(P4.id)
  assert.ok(second && second.id !== pending.id && second.roundNumber === 2, 'approve-criteria: revisión de la ronda 2')
  await expect(await decide(second.id, { decision: 'APROBADO', formatCriteria: [{ code: 'TITULO', value: 'NO' }, ...matrix(formatCodes.slice(1), 'SI')] }), 422, 'approve-criteria')
  // approve
  await expect(await decide(second.id, { decision: 'APROBADO' }), 200, 'approve')
  assert.equal(await stateOf(P4.id), 'EN_DOCUMENTO_PRIVADO', 'approve: estado')
  assert.equal((await bootstrapPrivate(P4)).daapStatus, 'APROBADO', 'approve: daapStatus')
  const approved = await noticesOf(P4.id, 'DAAP_APROBADO')
  for (const [label, userId] of [['estudiante', P4.userId], ['tutor', tutor.userId], ['R1', r1.userId], ['R2', r2.userId], ['admin', adminId]]) {
    const row = approved.find((item) => item.usuario_id === userId)
    assert.ok(row && /V2/.test(row.mensaje) && /Ya se puede programar la defensa/.test(row.mensaje), `approve: aviso a ${label}`)
  }
  assert.ok(!(await pendingOf(P4.id)), 'approve: ya no debe seguir pendiente')
  // double-decision
  await expect(await decide(second.id, { decision: 'APROBADO' }), 409, 'double-decision')

  // ---- schedule ----
  // Fechas lejanas y aleatorias: el .env apunta a producción y la agenda es global (choques de 2 h).
  const baseDay = Date.UTC(2098, 0, 1) + Math.floor(Math.random() * 300) * 86400000
  const slot = (dayOffset) => { const iso = new Date(baseDay + dayOffset * 86400000 + 10 * 3600000).toISOString(); return { date: iso.slice(0, 10), time: iso.slice(11, 16) } }
  const putSchedule = (id, type, parts) => fetch(`${apiUrl}/api/admin/projects/${id}/defense-schedules/${type}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify({ ...parts, location: 'Auditorio QA' }) })
  const schedulesOf = async (id) => (await pool.query(`SELECT count(*)::int AS n FROM titulacion.defensas_programadas WHERE proyecto_id = $1`, [id])).rows[0].n
  const setDefenseTime = (id, type, interval) => pool.query(`UPDATE titulacion.defensas_programadas SET fecha_hora = now() ${interval} WHERE proyecto_id = $1 AND tipo = $2`, [id, type])
  const tribunalRounds = async (id, documentType) => (await pool.query(
    `SELECT rr.id, rr.cerrada_en, rr.habilitar_con_defensa, vd.numero_version, (SELECT count(*)::int FROM titulacion.revisiones r WHERE r.ronda_revision_id = rr.id) AS reviews
     FROM titulacion.rondas_revision rr JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id JOIN titulacion.documentos d ON d.id = vd.documento_id
     WHERE d.proyecto_id = $1 AND d.tipo_documento = $2 AND NOT rr.es_daap ORDER BY rr.numero_ronda`, [id, documentType])).rows
  const privateCriteria = (value) => ['FUENTES_ACTUALIZADAS', 'ANALISIS_LITERATURA', 'METODOLOGIA', 'RESULTADOS_OBJETIVOS', 'CONCLUSIONES_OBJETIVOS'].map((code) => ({ code, value }))
  const approvedForm = { decision: 'APROBADO', generalComment: 'Cumple la guía.', observations: [], backgroundCriteria: privateCriteria('BUENO') }
  const observedForm = { decision: 'OBSERVADO', generalComment: 'Requiere ajustes.', observations: ['Ajustar la metodología.'], backgroundCriteria: privateCriteria('REGULAR') }
  const reviewIdOf = async (id, type) => (await pool.query(`SELECT r.id FROM titulacion.revisiones r JOIN titulacion.asignaciones_proyecto a ON a.id = r.asignacion_proyecto_id WHERE a.proyecto_id = $1 AND a.tipo = $2 AND r.decision = 'PENDIENTE'`, [id, type])).rows[0]?.id
  const r1Cookie = (await login(r1.email)).cookie
  const r2Cookie = (await login(r2.email)).cookie
  const reviewerDecide = async (cookie, id, type, body, status, label) => expect(await post(`/api/reviewer/reviews/${await reviewIdOf(id, type)}/decision`, body, cookie), status, label)
  const tutorDecide = (id, body, status, label) => post(`/api/tutor/projects/${id}/formulario2`, body, tutorCookie).then((response) => expect(response, status, label))

  // blocked-without-daap
  const blocked = await (await expect(await putSchedule(P1.id, 'PRIVATE', slot(0)), 409, 'blocked-without-daap')).json()
  assert.equal(blocked.code, 'DAAP_APPROVAL_REQUIRED', 'blocked-without-daap: code')
  assert.equal(blocked.message, 'La defensa privada se puede programar cuando el DAAP apruebe el documento.', 'blocked-without-daap: texto')
  assert.equal(await schedulesOf(P1.id), 0, 'blocked-without-daap: no debe guardar la defensa')
  // schedule-creates-round (P4: V2 aprobada por el DAAP)
  assert.equal((await tribunalRounds(P4.id, 'DOCUMENTO_PRIVADO')).length, 0, 'schedule-creates-round: sin ronda del tribunal antes de programar')
  await expect(await putSchedule(P4.id, 'PRIVATE', slot(0)), 200, 'schedule-creates-round')
  const created = await tribunalRounds(P4.id, 'DOCUMENTO_PRIVADO')
  assert.ok(created.length === 1 && !created[0].cerrada_en && created[0].habilitar_con_defensa && created[0].numero_version === 2 && created[0].reviews === 3, 'schedule-creates-round: una ronda abierta, gateada, sobre V2 con 3 revisiones')
  assert.equal((await noticesOf(P4.id, 'DEFENSA_PRIVADA_ASIGNADA')).length, 0, 'schedule-creates-round: no debe haber avisos DEFENSA_PRIVADA_ASIGNADA')
  const programmed = await noticesOf(P4.id, 'DEFENSA_PRIVADA_PROGRAMADA')
  for (const [label, userId] of [['estudiante', P4.userId], ['tutor', tutor.userId], ['R1', r1.userId], ['R2', r2.userId], ['DAAP', d.userId]]) {
    const row = programmed.find((item) => item.usuario_id === userId)
    assert.ok(row && /Formulario 3/.test(row.mensaje), `schedule-creates-round: aviso a ${label} con Formulario 3`)
  }
  assert.equal(programmed.find((item) => item.usuario_id === d.userId).enlace, '/daap', 'schedule-creates-round: enlace del DAAP')
  assert.equal(await stateOf(P4.id), 'EN_DOCUMENTO_PRIVADO', 'schedule-creates-round: estado')
  // reschedule-no-duplicate
  await expect(await putSchedule(P4.id, 'PRIVATE', slot(1)), 200, 'reschedule-no-duplicate')
  assert.equal((await tribunalRounds(P4.id, 'DOCUMENTO_PRIVADO')).length, 1, 'reschedule-no-duplicate: sigue 1 sola ronda')
  // gate-before
  await setDefenseTime(P4.id, 'PRIVADA', `+ interval '1 minute'`)
  const gatedReview = (await (await expect(await daapGet('/api/reviewer/dashboard', r1Cookie), 200, 'gate-before: dashboard')).json()).pendingReviews.find((item) => item.projectId === P4.id)
  assert.ok(gatedReview && gatedReview.canSubmit === false && gatedReview.formAvailableFrom, 'gate-before: canSubmit false con formAvailableFrom')
  const gated = await (await reviewerDecide(r1Cookie, P4.id, 'REVISOR_1', observedForm, 409, 'gate-before: revisor')).json()
  assert.ok(gated.code === 'DEFENSE_FORM_NOT_YET_ENABLED' && gated.availableFrom, 'gate-before: code y availableFrom del revisor')
  const gatedTutor = await (await tutorDecide(P4.id, approvedForm, 409, 'gate-before: tutor')).json()
  assert.ok(gatedTutor.code === 'DEFENSE_FORM_NOT_YET_ENABLED' && gatedTutor.availableFrom, 'gate-before: code y availableFrom del tutor')
  const gatedAssignment = (await (await expect(await daapGet('/api/tutor/dashboard', tutorCookie), 200, 'gate-before: dashboard tutor')).json()).projects.find((item) => item.projectId === P4.id)
  assert.ok(gatedAssignment.formAvailableFrom, 'gate-before: dashboard del tutor con formAvailableFrom')
  // gate-after
  await setDefenseTime(P4.id, 'PRIVADA', `- interval '1 minute'`)
  await reviewerDecide(r1Cookie, P4.id, 'REVISOR_1', observedForm, 200, 'gate-after: R1 observa')
  await tutorDecide(P4.id, approvedForm, 200, 'gate-after: tutor aprueba')
  await reviewerDecide(r2Cookie, P4.id, 'REVISOR_2', approvedForm, 200, 'gate-after: R2 aprueba')
  assert.ok((await tribunalRounds(P4.id, 'DOCUMENTO_PRIVADO'))[0].cerrada_en, 'gate-after: ronda cerrada')
  assert.equal(await stateOf(P4.id), 'OBSERVADO', 'gate-after: estado')
  // reschedule-after-tribunal-observation
  const tribunalObservation = (await pool.query(`SELECT o.id FROM titulacion.observaciones o JOIN titulacion.revisiones r ON r.id = o.revision_id JOIN titulacion.rondas_revision rr ON rr.id = r.ronda_revision_id JOIN titulacion.versiones_documento vd ON vd.id = rr.version_documento_id WHERE vd.documento_id = $1 AND o.estado = 'ABIERTA'`, [P4.documentId])).rows[0].id
  await expect(await uploadVersion(P4, [{ id: tribunalObservation, response: 'Se ajustó la metodología.' }]), 201, 'reschedule-after-tribunal-observation: carga')
  const corrected = await tribunalRounds(P4.id, 'DOCUMENTO_PRIVADO')
  assert.ok(corrected.length === 2 && !corrected[1].cerrada_en && !corrected[1].habilitar_con_defensa && corrected[1].numero_version === 3 && corrected[1].reviews === 3, 'reschedule-after-tribunal-observation: ronda de corrección sin bloqueo de hora')
  await expect(await putSchedule(P4.id, 'PRIVATE', slot(2)), 200, 'reschedule-after-tribunal-observation: programar')
  assert.equal((await tribunalRounds(P4.id, 'DOCUMENTO_PRIVADO')).length, 2, 'reschedule-after-tribunal-observation: no se crea otra ronda')
  // legacy-project
  const P5 = await makeProject('5', { withVersion: true })
  const legacyRound = (await pool.query(`INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id) VALUES ($1, $2, 1, $3) RETURNING id`, [P5.versionId, cat.phase_id, adminId])).rows[0].id
  await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id) SELECT $1, id FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $2 AND tipo IN ('TUTOR', 'REVISOR_1', 'REVISOR_2')`, [legacyRound, P5.id])
  await pool.query(`INSERT INTO titulacion.defensas_programadas (proyecto_id, tipo, fecha_hora, lugar, programada_por_usuario_id) VALUES ($1, 'PRIVADA', $2, 'Auditorio QA', $3)`, [P5.id, new Date(Date.UTC(2098, 11, 1, 14)), adminId])
  await expect(await putSchedule(P5.id, 'PRIVATE', slot(3)), 200, 'legacy-project: reprogramar')
  assert.equal((await tribunalRounds(P5.id, 'DOCUMENTO_PRIVADO')).length, 1, 'legacy-project: no se crea otra ronda')
  await reviewerDecide(r1Cookie, P5.id, 'REVISOR_1', observedForm, 200, 'legacy-project: dictamen antes de la hora')
  // public-upload-no-round
  const P6 = await makeProject('6')
  const publicPhase = (await pool.query(`SELECT (SELECT id FROM titulacion.fases WHERE codigo = 'DOCUMENTO_PUBLICO') AS phase_id, (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_DOCUMENTO_PUBLICO') AS state_id`)).rows[0]
  await pool.query(`UPDATE titulacion.proyectos SET fase_actual_id = $2, estado_actual_id = $3 WHERE id = $1`, [P6.id, publicPhase.phase_id, publicPhase.state_id])
  P6.documentId = (await pool.query(`INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id) VALUES ($1, $2, 'Documento final QA', 'DOCUMENTO_PUBLICO', $3) RETURNING id`, [P6.id, publicPhase.phase_id, P6.userId])).rows[0].id
  const publicUpload = await (await expect(await uploadVersion(P6), 201, 'public-upload-no-round')).json()
  assert.equal(publicUpload.message, 'Se registró la versión 1 del documento final. Administración programará la defensa pública.', 'public-upload-no-round: mensaje')
  assert.equal((await tribunalRounds(P6.id, 'DOCUMENTO_PUBLICO')).length, 0, 'public-upload-no-round: no debe haber rondas')
  const uploaded = await noticesOf(P6.id, 'DOCUMENTO_PUBLICO_SUBIDO')
  for (const [label, userId] of [['tutor', tutor.userId], ['R1', r1.userId], ['R2', r2.userId], ['admin', adminId]]) {
    assert.ok(uploaded.some((row) => row.usuario_id === userId && /V1/.test(row.mensaje)), `public-upload-no-round: aviso a ${label}`)
  }
  assert.equal(await stateOf(P6.id), 'EN_DOCUMENTO_PUBLICO', 'public-upload-no-round: estado')
  await expect(await putSchedule(P6.id, 'PUBLIC', slot(4)), 200, 'public-upload-no-round: programar')
  const publicRounds = await tribunalRounds(P6.id, 'DOCUMENTO_PUBLICO')
  assert.ok(publicRounds.length === 1 && publicRounds[0].habilitar_con_defensa && !publicRounds[0].cerrada_en && publicRounds[0].reviews === 3, 'public-upload-no-round: ronda gateada creada al programar')
  assert.ok((await noticesOf(P6.id, 'DEFENSA_PUBLICA_PROGRAMADA')).every((row) => /Formulario 4/.test(row.mensaje)), 'public-upload-no-round: Formulario 4')

  // schedule-team-incomplete
  const P7 = await makeProject('7', { withVersion: true, daapTeacher: d })
  const daapRound7 = (await pool.query(`INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id, es_daap, cerrada_en) VALUES ($1, $2, 1, $3, true, now()) RETURNING id`, [P7.versionId, cat.phase_id, adminId])).rows[0].id
  await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id, decision, decidida_en) SELECT $1, id, 'APROBADO', now() FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $2 AND tipo = 'DAAP'`, [daapRound7, P7.id])
  await pool.query(`UPDATE titulacion.asignaciones_proyecto SET activo = false, fecha_fin = now() WHERE proyecto_id = $1 AND tipo = 'REVISOR_2'`, [P7.id])
  const incomplete = await (await expect(await putSchedule(P7.id, 'PRIVATE', slot(5)), 409, 'schedule-team-incomplete')).json()
  assert.equal(incomplete.code, 'DEFENSE_TEAM_INCOMPLETE', 'schedule-team-incomplete: code')
  assert.equal(incomplete.message, 'Asigna tutor y los dos revisores antes de programar la defensa.', 'schedule-team-incomplete: texto')
  assert.equal(await schedulesOf(P7.id), 0, 'schedule-team-incomplete: no debe guardar la defensa')
  assert.equal((await tribunalRounds(P7.id, 'DOCUMENTO_PRIVADO')).length, 0, 'schedule-team-incomplete: sin ronda')

  // ---- correcciones del QA de la Entrega 1 ----
  // tutor-proposal-daap-conflict: el DAAP del proyecto no puede proponerse como tutor
  const registroPhase = (await pool.query(`SELECT id FROM titulacion.fases WHERE codigo = 'REGISTRO'`)).rows[0].id
  const P8 = await makeProject('8', { daapTeacher: t2 })
  await pool.query(`UPDATE titulacion.proyectos SET fase_actual_id = $2, estado_actual_id = $3 WHERE id = $1`, [P8.id, registroPhase, cat.state_id])
  await pool.query(`DELETE FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $1 AND tipo = 'TUTOR'`, [P8.id])
  await pool.query(`INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, fecha_fin, motivo_cambio) VALUES ($1, $2, 'TUTOR', $3, false, now(), 'Tutor declinó la tutoría.')`, [P8.id, tutor.id, adminId])
  const proposal = await (await expect(await post(`/api/student/projects/${P8.id}/tutor-proposal`, { tutorId: t2.id }, P8.cookie), 422, 'tutor-proposal-daap-conflict')).json()
  assert.equal(proposal.code, 'DAAP_CONFLICT', 'tutor-proposal-daap-conflict: code')
  assert.equal(proposal.message, 'Este docente es el DAAP del proyecto; no puede ser su tutor ni revisor.', 'tutor-proposal-daap-conflict: texto')
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $1 AND tipo = 'TUTOR' AND fecha_fin IS NULL`, [P8.id])).rows[0].n, 0, 'tutor-proposal-daap-conflict: no debe crear invitación')

  // assign-opens-round-without-pending-state: versión subida sin ronda aunque el estado no sea PENDIENTE_APROBACION_DAAP
  const P9 = await makeProject('9', { withVersion: true })
  assert.equal(await stateOf(P9.id), 'EN_DOCUMENTO_PRIVADO', 'assign-opens-round-without-pending-state: estado inicial')
  const reopened9 = await (await expect(await putDaap(P9.id, d.id), 200, 'assign-opens-round-without-pending-state')).json()
  assert.equal(reopened9.roundOpened, true, 'assign-opens-round-without-pending-state: roundOpened')
  const rounds9 = await roundsOf(P9.id)
  assert.ok(rounds9.length === 1 && rounds9[0].es_daap && !rounds9[0].cerrada_en && rounds9[0].reviews === 1, 'assign-opens-round-without-pending-state: ronda DAAP abierta')
  assert.equal(await stateOf(P9.id), 'PENDIENTE_APROBACION_DAAP', 'assign-opens-round-without-pending-state: estado')
  // daap-single-notice: al abrirse la ronda en la misma acción solo llega DAAP_REVISION_ASIGNADA
  assert.equal((await noticesOf(P9.id, 'DAAP_ASIGNADO')).length, 0, 'daap-single-notice: no debe haber DAAP_ASIGNADO')
  assert.equal((await noticesOf(P9.id, 'DAAP_REVISION_ASIGNADA')).filter((row) => row.usuario_id === d.userId).length, 1, 'daap-single-notice: un DAAP_REVISION_ASIGNADA')
  // daap-role-in-use: no se puede quitar el rol DAAP a un docente con asignación DAAP activa
  const roleInUse = await (await expect(await fetch(`${apiUrl}/api/admin/users/${d.userId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify({ ...newUser(d.email, ['REVISOR']), password: '' }) }), 409, 'daap-role-in-use')).json()
  assert.equal(roleInUse.code, 'DAAP_ROLE_IN_USE', 'daap-role-in-use: code')
  assert.equal(roleInUse.message, 'El docente es DAAP activo de un proyecto; reasigna el DAAP antes de quitarle el rol.', 'daap-role-in-use: texto')
  assert.ok((await activeRoles(d.userId)).includes('DAAP'), 'daap-role-in-use: el rol DAAP no debe cambiar')
  // daap-role-closed-project: con el único proyecto anulado, el rol DAAP sí se puede quitar
  const closedDaap = await teacher('dclosed', ['DAAP', 'REVISOR'])
  const P13 = await makeProject('13', { daapTeacher: closedDaap })
  await pool.query(`UPDATE titulacion.proyectos SET estado_actual_id = (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'ANULADO') WHERE id = $1`, [P13.id])
  await expect(await fetch(`${apiUrl}/api/admin/users/${closedDaap.userId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify({ ...newUser(closedDaap.email, ['REVISOR']), password: '' }) }), 200, 'daap-role-closed-project')
  assert.ok(!(await activeRoles(closedDaap.userId)).includes('DAAP'), 'daap-role-closed-project: el rol DAAP debió quitarse')

  // pending-notice-dedupe: un admin que también es tutor recibe un solo aviso, el de su rol de equipo
  const adminTutor = await teacher('admtutor', ['ADMINISTRADOR', 'TUTOR'])
  const P10 = await makeProject('10', { daapTeacher: d2 })
  await pool.query(`UPDATE titulacion.asignaciones_proyecto SET docente_id = $2 WHERE proyecto_id = $1 AND tipo = 'TUTOR'`, [P10.id, adminTutor.id])
  await expect(await uploadVersion(P10), 201, 'pending-notice-dedupe: carga')
  const pending10 = (await noticesOf(P10.id, 'DOCUMENTO_PRIVADO_PENDIENTE_DAAP')).filter((row) => row.usuario_id === adminTutor.userId)
  assert.ok(pending10.length === 1 && pending10[0].enlace === '/tutor/proyectos' && !/Falta asignar DAAP/.test(pending10[0].mensaje), 'pending-notice-dedupe: un solo aviso con el enlace del tutor')
  assert.equal((await noticesOf(P10.id, 'DOCUMENTO_PRIVADO_PENDIENTE_DAAP')).filter((row) => row.usuario_id === adminId).length, 1, 'pending-notice-dedupe: el otro admin recibe su aviso')

  // daap-admin-dedupe: un DAAP que también es admin recibe un solo aviso al cargarse el documento
  const adminDaap = await teacher('admdaap', ['DAAP', 'ADMINISTRADOR'])
  const P12 = await makeProject('12', { daapTeacher: adminDaap })
  await expect(await uploadVersion(P12), 201, 'daap-admin-dedupe: carga')
  const daapAdminNotices = (await pool.query(`SELECT tipo FROM titulacion.notificaciones WHERE proyecto_id = $1 AND usuario_id = $2`, [P12.id, adminDaap.userId])).rows
  assert.deepEqual(daapAdminNotices.map((row) => row.tipo), ['DAAP_REVISION_ASIGNADA'], 'daap-admin-dedupe: un solo aviso')

  // reminders-gated: una ronda del tribunal gateada no genera recordatorios antes de la hora de la defensa
  {
    const P11 = await makeProject('11', { withVersion: true, daapTeacher: d })
    const daapRound11 = (await pool.query(`INSERT INTO titulacion.rondas_revision (version_documento_id, fase_id, numero_ronda, solicitada_por_usuario_id, es_daap, cerrada_en) VALUES ($1, $2, 1, $3, true, now()) RETURNING id`, [P11.versionId, cat.phase_id, adminId])).rows[0].id
    await pool.query(`INSERT INTO titulacion.revisiones (ronda_revision_id, asignacion_proyecto_id, decision, decidida_en) SELECT $1, id, 'APROBADO', now() FROM titulacion.asignaciones_proyecto WHERE proyecto_id = $2 AND tipo = 'DAAP'`, [daapRound11, P11.id])
    await expect(await putSchedule(P11.id, 'PRIVATE', slot(6)), 200, 'reminders-gated: programar')
    await pool.query(`UPDATE titulacion.asignaciones_proyecto SET fecha_asignacion = now() - interval '5 days', respondida_en = CASE WHEN respondida_en IS NULL THEN NULL ELSE now() - interval '5 days' END WHERE proyecto_id = $1`, [P11.id])
    await pool.query(`UPDATE titulacion.rondas_revision SET fecha_solicitud = now() - interval '3 days' WHERE id = ANY($1::uuid[])`, [(await tribunalRounds(P11.id, 'DOCUMENTO_PRIVADO')).map((row) => row.id)])
    const remindersOf = async () => (await noticesOf(P11.id, 'RECORDATORIO_REVISION_PENDIENTE')).length
    // El .env es producción: se acota la consulta de recordatorios al proyecto QA para no avisar a revisiones reales.
    const runReminders = async () => {
      const client = await pool.connect()
      const scoped = { query: (sql, params) => client.query(typeof sql === 'string' ? sql.replace("WHERE r.decision = 'PENDIENTE'", `WHERE r.decision = 'PENDIENTE' AND p.id = '${P11.id}'`) : sql, params) }
      try { return await runPendingReviewReminders({ databaseClient: scoped }) } finally { client.release() }
    }
    await runReminders()
    assert.equal(await remindersOf(), 0, 'reminders-gated: defensa futura no debe generar recordatorios')
    const formNoticesOf = async () => noticesOf(P11.id, 'FORMULARIO_DEFENSA_HABILITADO')
    assert.equal((await formNoticesOf()).length, 0, 'form-enabled-notice: defensa futura no debe avisar')
    await setDefenseTime(P11.id, 'PRIVADA', `- interval '3 days'`)
    await runReminders()
    assert.equal(await remindersOf(), 3, 'reminders-gated: defensa de hace 3 días sí genera recordatorios')
    // form-enabled-notice: una sola vez por revisión pendiente al habilitarse el formulario
    const formNotices = await formNoticesOf()
    assert.equal(formNotices.length, 3, 'form-enabled-notice: un aviso por tutor y revisor')
    assert.ok(formNotices.every((row) => /Ya puedes enviar la evaluación de la defensa \(privada\) de QA-DAAP-11-/.test(row.mensaje)), 'form-enabled-notice: texto')
    await runReminders()
    assert.equal((await formNoticesOf()).length, 3, 'form-enabled-notice: no se repite')
  }

  console.log('QA DAAP aprobado: alta, bloqueos, inicio de sesión, cambio de rol, docentes nuevos, asignación por proyecto, carga del documento privado, dictamen y programación con formularios del tribunal verificados.')
} finally {
  await cleanup().catch((error) => { console.error(error); process.exitCode = 1 })
  const leftovers = await pool.query(
    `SELECT (SELECT count(*)::int FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-DAAP-%') AS projects,
            (SELECT count(*)::int FROM titulacion.usuarios WHERE correo LIKE 'qa.daap.%') AS users`,
  )
  console.log(`Limpieza QA: ${JSON.stringify(leftovers.rows[0])}`)
  if (Object.values(leftovers.rows[0]).some(Boolean)) process.exitCode = 1
  await pool.end()
}
