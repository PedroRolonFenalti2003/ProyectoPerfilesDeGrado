import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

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
  const notices = `SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.daap.%')`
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
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM titulacion.rondas_revision WHERE id = $1 AND cerrada_en IS NULL`, [round])).rows[0].n, 1, 'reassign-transfer: la ronda cambió')

  console.log('QA DAAP aprobado: alta, bloqueos, inicio de sesión, cambio de rol, docentes nuevos y asignación por proyecto verificados.')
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
