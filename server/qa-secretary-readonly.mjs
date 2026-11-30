import 'dotenv/config'

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { readFile } from 'node:fs/promises'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

const { Pool } = pg
const apiUrl = process.env.API_URL ?? `http://127.0.0.1:${Number(process.env.PORT ?? 3001)}`
const pool = new Pool(databaseConnectionOptions())
const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'SecretariaRO-2026-clave'
const secretaryEmail = `qa.secro.${suffix}@univalle.edu`

const source = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const routes = [...source.matchAll(/app\.(post|put|patch|delete)\(\s*'([^']+)'/g)].map(([, method, path]) => ({ method: method.toUpperCase(), path }))
const allowed = new Set([ // cuenta propia o sin sesión
  'POST /api/auth/register', 'POST /api/auth/resend-confirmation', 'POST /api/auth/request-password-reset',
  'POST /api/auth/reset-password', 'POST /api/auth/confirm-email', 'POST /api/auth/login',
  'POST /api/auth/active-role', 'POST /api/auth/logout', 'POST /api/notifications/:notificationId/read',
  'POST /api/push/subscriptions', 'DELETE /api/push/subscriptions', 'POST /api/push/test',
  // export de solo lectura: genera un Excel, no escribe en la BD
  'POST /api/secretary/export/proyectos', 'POST /api/secretary/export/estudiantes', 'POST /api/secretary/export/docentes',
])

async function cleanup() {
  const ids = `SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.secro.%'`
  const notices = `SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (${ids})`
  await pool.query(`UPDATE titulacion.entregas_notificaciones_push SET estado = 'CANCELADO', actualizada_en = now() WHERE estado IN ('PENDIENTE', 'PROCESANDO') AND notificacion_id IN (${notices})`)
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (${notices})`)
  for (const table of ['auditoria', 'notificaciones', 'suscripciones_push', 'sesiones_usuario', 'usuario_roles']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE usuario_id IN (${ids})`)
  }
  await pool.query(`DELETE FROM titulacion.usuarios WHERE correo LIKE 'qa.secro.%'`)
  return (await pool.query(`SELECT count(*)::int AS n FROM titulacion.usuarios WHERE correo LIKE 'qa.secro.%'`)).rows[0].n
}

let failed = false
try {
  // discovered
  assert.ok(routes.length >= 35, `discovered: solo se encontraron ${routes.length} rutas de escritura`)

  const user = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'SoloLectura', $1, $2, true, now()) RETURNING id`,
    [secretaryEmail, await bcrypt.hash(password, 10)],
  )
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = 'SECRETARIA'`, [user.rows[0].id])
  const login = await fetch(`${apiUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: secretaryEmail, password }) })
  assert.equal(login.status, 200, `login de Secretaría: HTTP ${login.status}`)
  const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? ''

  // every-write-403
  const offenders = []
  let forbidden = 0
  for (const route of routes.filter((item) => !allowed.has(`${item.method} ${item.path}`))) {
    const url = `${apiUrl}${route.path.replace(/:[A-Za-z]+/g, () => crypto.randomUUID())}`
    const response = await fetch(url, { method: route.method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({}) })
    if (response.status === 403) forbidden += 1
    else offenders.push(`${route.method} ${route.path} -> ${response.status}`)
  }
  if (offenders.length > 0) {
    failed = true
    console.error(`Rutas de escritura que NO respondieron 403 con sesión de Secretaría:\n${offenders.join('\n')}`)
  }

  // allowed-not-403-for-own-account
  const own = await fetch(`${apiUrl}/api/auth/active-role`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ role: 'SECRETARIA' }) })
  assert.equal(own.status, 200, `allowed-not-403-for-own-account: HTTP ${own.status}`)
  // session-still-valid
  const dashboard = await fetch(`${apiUrl}/api/secretary/dashboard`, { headers: { Cookie: cookie } })
  assert.equal(dashboard.status, 200, `session-still-valid: HTTP ${dashboard.status}`)

  if (!failed) console.log(`Rutas de escritura verificadas: ${forbidden} con 403, ${allowed.size} permitidas`)
} catch (error) {
  failed = true
  console.error(error)
} finally {
  const remaining = await cleanup().catch((error) => { console.error('Limpieza QA falló:', error.message); return -1 })
  console.log(`Limpieza QA: ${JSON.stringify({ users: remaining })}`)
  await pool.end()
}
if (failed) process.exit(1)
