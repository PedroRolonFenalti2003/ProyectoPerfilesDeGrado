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
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status}`)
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

  console.log('QA DAAP aprobado: alta, bloqueos de estudiante y dominio, inicio de sesión, cambio de rol y docentes nuevos verificados.')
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
