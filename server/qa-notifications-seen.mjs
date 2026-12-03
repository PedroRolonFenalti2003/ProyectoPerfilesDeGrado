import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

const { Pool } = pg
const apiUrl = process.env.API_URL ?? `http://127.0.0.1:${Number(process.env.PORT ?? 3001)}`
const pool = new Pool(databaseConnectionOptions())
const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'VistasQA-2026-clave'
const email = `qa.seen.${suffix}@univalle.edu`
const headers = { 'Content-Type': 'application/json' }

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status} ${response.status === status ? '' : await response.clone().text()}`)
  return response
}

async function login(label) {
  const response = await expect(await fetch(`${apiUrl}/api/auth/login`, { method: 'POST', headers, body: JSON.stringify({ identifier: email, password }) }), 200, label)
  return response.headers.get('set-cookie')?.split(';')[0] ?? ''
}

async function cleanup() {
  const ids = `SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.seen.%'`
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (${ids}))`)
  for (const table of ['notificaciones', 'sesiones_usuario', 'usuario_roles']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE usuario_id IN (${ids})`)
  }
  await pool.query(`DELETE FROM titulacion.usuarios WHERE correo LIKE 'qa.seen.%'`)
}

try {
  const userId = (await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'Vistas', $1, $2, true, now()) RETURNING id`,
    [email, await bcrypt.hash(password, 10)],
  )).rows[0].id
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = 'ADMINISTRADOR'`, [userId])
  const addNotice = (secondsAgo) => pool.query(
    `INSERT INTO titulacion.notificaciones (usuario_id, tipo, titulo, mensaje, creada_en)
     VALUES ($1, 'PRUEBA_PUSH', 'Aviso QA vistas', 'Aviso temporal.', now() - make_interval(secs => $2::int))`,
    [userId, secondsAgo],
  )
  for (const secondsAgo of [600, 300, 60]) await addNotice(secondsAgo)

  const cookie = await login('login 1')
  const list = async (c = cookie) => (await (await expect(await fetch(`${apiUrl}/api/notifications`, { headers: { Cookie: c } }), 200, 'GET notifications')).json())
  const seen = (until, c = cookie) => fetch(`${apiUrl}/api/notifications/seen`, { method: 'POST', headers: { ...headers, Cookie: c }, body: JSON.stringify(until === undefined ? {} : { until }) })

  // marca NULL: newCount == unreadCount
  let data = await list()
  assert.equal(data.unreadCount, 3, 'null: unreadCount 3')
  assert.equal(data.newCount, 3, 'null: newCount == unreadCount')

  // until = createdAt de la más reciente
  const first = await (await expect(await seen(data.notifications[0].createdAt), 200, 'seen')).json()
  assert.ok(first.seenAt, 'seen: devuelve seenAt')
  data = await list()
  assert.equal(data.newCount, 0, 'seen: newCount 0')
  assert.equal(data.unreadCount, 3, 'seen: unreadCount no cambia')

  // aviso posterior a la marca
  await addNotice(0)
  data = await list()
  assert.equal(data.newCount, 1, 'posterior: newCount 1')

  // carrera: aviso creado antes del POST pero después de until sigue contando
  await pool.query(`DELETE FROM titulacion.notificaciones WHERE usuario_id = $1 AND creada_en > now() - interval '30 seconds'`, [userId])
  await addNotice(2)
  const raceUntil = new Date(Date.now() - 10000).toISOString()
  await expect(await seen(raceUntil), 200, 'carrera')
  data = await list()
  assert.equal(data.newCount, 1, 'carrera: el aviso posterior a until cuenta')

  // lista vacia: until = asOf, y un aviso posterior al asOf cuenta
  const emptyUserId = (await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'Vacia', $1, $2, true, now()) RETURNING id`,
    [`qa.seen.vacio.${suffix}@univalle.edu`, await bcrypt.hash(password, 10)],
  )).rows[0].id
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = 'ADMINISTRADOR'`, [emptyUserId])
  const emptyLogin = await expect(await fetch(`${apiUrl}/api/auth/login`, { method: 'POST', headers, body: JSON.stringify({ identifier: `qa.seen.vacio.${suffix}@univalle.edu`, password }) }), 200, 'login vacio')
  const emptyCookie = emptyLogin.headers.get('set-cookie')?.split(';')[0] ?? ''
  const empty = await list(emptyCookie)
  assert.equal(empty.notifications.length, 0, 'vacio: sin avisos')
  assert.ok(empty.asOf && !Number.isNaN(Date.parse(empty.asOf)), 'vacio: asOf presente')
  await expect(await seen(empty.asOf, emptyCookie), 200, 'seen asOf')
  await pool.query(`INSERT INTO titulacion.notificaciones (usuario_id, tipo, titulo, mensaje) VALUES ($1, 'PRUEBA_PUSH', 'Aviso QA vacio', 'Aviso temporal.')`, [emptyUserId])
  assert.equal((await list(emptyCookie)).newCount, 1, 'vacio: aviso posterior al asOf cuenta')

  // until viejo no retrocede; futuro se limita a now()
  const mark = async () => new Date((await (await expect(await seen(null), 200, 'seen null')).json()).seenAt).getTime()
  const before = await mark()
  const older = await (await expect(await seen(new Date(Date.now() - 3600000).toISOString()), 200, 'seen viejo')).json()
  assert.equal(new Date(older.seenAt).getTime(), before, 'viejo: la marca no retrocede')
  const future = await (await expect(await seen(new Date(Date.now() + 86400000).toISOString()), 200, 'seen futuro')).json()
  assert.ok(new Date(future.seenAt).getTime() <= Date.now() + 5000, 'futuro: limitado a now()')
  assert.equal((await list()).newCount, 0, 'futuro: newCount 0')

  // validación y sesión
  await expect(await seen('no-es-fecha'), 400, 'until inválido')
  await expect(await seen(12345), 400, 'until no string')
  await expect(await seen('2026'), 400, 'until "2026"')
  await expect(await seen('+275760-09-14T00:00:00.000Z'), 400, 'until fuera de rango')
  await expect(await fetch(`${apiUrl}/api/notifications/seen`, { method: 'POST', headers, body: '{}' }), 401, 'sin cookie')

  // segunda sesión ve lo mismo
  const second = await login('login 2')
  assert.notEqual(second, cookie, 'segunda sesión: otra cookie')
  assert.equal((await list(second)).newCount, 0, 'segunda sesión: newCount 0')
  await addNotice(0)
  assert.equal((await list(second)).newCount, 1, 'segunda sesión: newCount 1')
  assert.equal((await list(cookie)).newCount, 1, 'primera sesión: newCount 1')

  console.log('QA notificaciones vistas: OK (marca NULL, seen, aviso posterior, carrera, GREATEST/LEAST, 400/401 y segunda sesión verificados).')
} finally {
  await cleanup().catch((error) => { console.error(error); process.exitCode = 1 })
  const leftovers = await pool.query(`SELECT count(*)::int AS users FROM titulacion.usuarios WHERE correo LIKE 'qa.seen.%'`)
  console.log(`Limpieza QA: ${JSON.stringify(leftovers.rows[0])}`)
  if (leftovers.rows[0].users) process.exitCode = 1
  await pool.end()
}
