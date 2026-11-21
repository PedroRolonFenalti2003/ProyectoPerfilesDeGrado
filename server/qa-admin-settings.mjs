import 'dotenv/config'

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { readFile, rm, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'
import { createMailTransport, decryptSecret, deliverPendingEmails, encryptSecret, resolveSmtpOptions } from './mail.mjs'

// Requiere la API en modo captura: MAIL_TRANSPORT=capture, MAIL_CAPTURE_FILE y SETTINGS_ENCRYPTION_KEY.
const { Pool } = pg
const port = Number(process.env.PORT ?? 3001)
const apiUrl = `http://127.0.0.1:${port}`
const pool = new Pool(databaseConnectionOptions())
const captureFile = path.resolve(process.env.MAIL_CAPTURE_FILE || '.qa-mail/outbox.jsonl')
const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'SettingsQA-2026'
const smtpSecret = `Sup3rSecret-${suffix}`
const emails = {
  admin: `qa.settings.admin.${suffix}@univalle.edu`,
  student: `qa.settings.student.${suffix}@est.univalle.edu`,
  regStudent: `qa.settings.reg.${suffix}@est.univalle.edu`,
  regTeacher: `qa.settings.doc.${suffix}@univalle.edu`,
  rejected: `qa.settings.rej.${suffix}@est.univalle.edu`,
  verifyOn: `qa.settings.on.${suffix}@est.univalle.edu`,
  deactivated: `qa.settings.deact.${suffix}@est.univalle.edu`,
}
let careerId = ''
let adminCookie = ''
let originalSettings = { existed: false, valor: null }

const json = (cookie) => ({ 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) })
const call = (method, route, { body, cookie } = {}) => fetch(`${apiUrl}${route}`, { method, headers: json(cookie), body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body) })
const expect = async (response, status, label) => {
  const body = await response.json().catch(() => ({}))
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status} ${JSON.stringify(body)}`)
  return body
}
async function login(identifier, pass = password) {
  const response = await call('POST', '/api/auth/login', { body: { identifier, password: pass } })
  return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '', body: await response.json().catch(() => ({})) }
}
async function captured() {
  const content = await readFile(captureFile, 'utf8').catch(() => '')
  return content.split('\n').filter(Boolean).map((line) => JSON.parse(line))
}
async function putSettings(overrides = {}) {
  return call('PUT', '/api/admin/settings/email', { cookie: adminCookie, body: { verifyAccountsByEmail: true, notificationEmailsEnabled: false, ...overrides } })
}
async function storedSettings() {
  return (await pool.query(`SELECT valor FROM titulacion.configuracion_sistema WHERE clave = 'correo'`)).rows[0]?.valor ?? null
}
async function register(email, firstName = 'QA') {
  return call('POST', '/api/auth/register', { body: { firstName, lastName: 'Registro Config', email, password, confirmPassword: password, careerId: email.endsWith('@est.univalle.edu') ? careerId : '' } })
}
async function queueRow(userEmail, label) {
  const user = (await pool.query('SELECT id FROM titulacion.usuarios WHERE lower(correo) = $1', [userEmail])).rows[0]
  const notification = (await pool.query(
    `INSERT INTO titulacion.notificaciones (usuario_id, tipo, titulo, mensaje, enlace) VALUES ($1, 'QA_CORREO', $2, $3, '/student') RETURNING id`,
    [user.id, `QA ${label}`, `Mensaje QA ${label} ${suffix}`],
  )).rows[0]
  await pool.query(
    `INSERT INTO titulacion.cola_correos_notificacion (notificacion_id, destinatario, tipo, asunto, cuerpo) VALUES ($1, $2, 'QA_CORREO', $3, $4)`,
    [notification.id, userEmail, `QA ${label}`, `Mensaje QA ${label} ${suffix}`],
  )
  return notification.id
}
async function queueState(notificationId) {
  return (await pool.query('SELECT estado, intentos, error_ultimo_intento FROM titulacion.cola_correos_notificacion WHERE notificacion_id = $1', [notificationId])).rows[0]
}

async function setup() {
  const career = await pool.query(`SELECT id FROM titulacion.carreras WHERE codigo = 'SIS' AND activa`)
  careerId = career.rows[0].id
  const hash = await bcrypt.hash(password, 10)
  for (const [key, role] of [['admin', 'ADMINISTRADOR'], ['student', 'ESTUDIANTE']]) {
    const user = await pool.query(
      `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash) VALUES ('QA', 'Configuración', $1, $2) RETURNING id`,
      [emails[key], hash],
    )
    await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id) SELECT $1, id FROM titulacion.roles WHERE codigo = $2 AND activo`, [user.rows[0].id, role])
    if (role === 'ESTUDIANTE') {
      await pool.query(`INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario, activo) VALUES ($1, $2, $3, true)`, [user.rows[0].id, careerId, `QA-SET-${suffix}`])
    }
  }
}

async function cleanup() {
  const users = (await pool.query(`SELECT id FROM titulacion.usuarios WHERE lower(correo) LIKE $1`, [`qa.settings.%.${suffix}@%`])).rows.map((row) => row.id)
  // Avisos REGISTRO_NUEVO que este QA generó para administradores reales.
  await pool.query(`DELETE FROM titulacion.notificaciones WHERE tipo IN ('REGISTRO_NUEVO', 'REGISTRO_APROBADO') AND mensaje LIKE $1`, [`%.${suffix}@%`])
  if (users.length) {
    await pool.query('DELETE FROM titulacion.auditoria WHERE usuario_id = ANY($1::uuid[])', [users])
    await pool.query('DELETE FROM titulacion.notificaciones WHERE usuario_id = ANY($1::uuid[])', [users])
    await pool.query('DELETE FROM titulacion.sesiones_usuario WHERE usuario_id = ANY($1::uuid[])', [users])
    await pool.query('DELETE FROM titulacion.usuario_roles WHERE usuario_id = ANY($1::uuid[])', [users])
    await pool.query('DELETE FROM titulacion.estudiantes WHERE usuario_id = ANY($1::uuid[])', [users])
    await pool.query('DELETE FROM titulacion.docentes WHERE usuario_id = ANY($1::uuid[])', [users])
    await pool.query('DELETE FROM titulacion.usuarios WHERE id = ANY($1::uuid[])', [users])
  }
}

async function restoreSettings() {
  if (originalSettings.existed) {
    await pool.query(
      `INSERT INTO titulacion.configuracion_sistema (clave, valor) VALUES ('correo', $1::jsonb)
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now(), actualizado_por_usuario_id = NULL`,
      [JSON.stringify(originalSettings.valor)],
    )
  } else {
    await pool.query(`DELETE FROM titulacion.configuracion_sistema WHERE clave = 'correo'`)
  }
}

async function unitTests() {
  const key = process.env.SETTINGS_ENCRYPTION_KEY
  const encrypted = encryptSecret('hola-secreto', key)
  assert.ok(encrypted.startsWith('v1:') && !encrypted.includes('hola-secreto'))
  assert.equal(decryptSecret(encrypted, key), 'hola-secreto')
  const parts = encrypted.split(':')
  parts[3] = Buffer.from('manipulado').toString('base64url')
  assert.throws(() => decryptSecret(parts.join(':'), key), 'un payload manipulado debe fallar')
  assert.throws(() => encryptSecret('x', 'clave-corta'), 'una clave inválida debe fallar')

  const env = { SETTINGS_ENCRYPTION_KEY: key, SMTP_HOST: 'smtp.env.invalid', SMTP_USER: 'env-user', SMTP_PASSWORD: 'env-pass', SMTP_FROM: 'env@x.com' }
  const smtp = { host: 'smtp.db.invalid', port: 587, secure: false, user: 'db-user', from: 'db@x.com', passwordEncrypted: encrypted }
  assert.equal(resolveSmtpOptions({ smtp }, env).source, 'DATABASE')
  assert.equal(resolveSmtpOptions({ smtp: null }, env).source, 'ENVIRONMENT')
  assert.equal(resolveSmtpOptions({ smtp }, { ...env, SETTINGS_ENCRYPTION_KEY: '' }).source, 'ENVIRONMENT')
  assert.equal(resolveSmtpOptions({ smtp: null }, {}), null)
  assert.equal(resolveSmtpOptions({ smtp }, { ...env, MAIL_TRANSPORT: 'capture' }).source, 'CAPTURE')
  assert.notEqual(resolveSmtpOptions({ smtp }, { ...env, MAIL_TRANSPORT: 'capture', VERCEL: '1' }).source, 'CAPTURE', 'captura prohibida en Vercel')
  assert.notEqual(resolveSmtpOptions({ smtp }, { ...env, MAIL_TRANSPORT: 'capture', NODE_ENV: 'production' }).source, 'CAPTURE', 'captura prohibida en producción')
  assert.equal(createMailTransport(null, env), null)

  const recipient = `qa.settings.student.${suffix}@est.univalle.edu`
  const notificationId = await queueRow(recipient, 'fallo')
  const failing = { sendMail: async () => { const error = new Error('conexión rechazada'); error.code = 'ECONNREFUSED'; throw error } }
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await pool.query(`UPDATE titulacion.cola_correos_notificacion SET ultimo_intento_en = now() - interval '2 days' WHERE notificacion_id = $1`, [notificationId])
    const result = await deliverPendingEmails({ pool, mailer: failing, appBaseUrl: 'http://x', recipientFilter: recipient })
    assert.equal(result.failed, 1, `intento ${attempt}`)
    const row = await queueState(notificationId)
    assert.equal(row.intentos, attempt)
    assert.ok(row.error_ultimo_intento.startsWith('ECONNREFUSED'))
    assert.equal(row.estado, attempt === 5 ? 'ERROR' : 'PENDIENTE')
  }
}

try {
  await mkdir(path.dirname(captureFile), { recursive: true })
  await writeFile(captureFile, '')
  await setup()

  // Seguridad de acceso.
  const studentSession = await login(emails.student)
  assert.equal(studentSession.response.status, 200, 'login del estudiante QA')
  const routes = [
    ['GET', '/api/admin/settings/email'], ['PUT', '/api/admin/settings/email'], ['POST', '/api/admin/settings/email/test'],
    ['GET', '/api/admin/registration-requests'],
    ['POST', '/api/admin/registration-requests/00000000-0000-4000-8000-000000000000/approve'],
    ['POST', '/api/admin/registration-requests/00000000-0000-4000-8000-000000000000/reject'],
  ]
  for (const [method, route] of routes) {
    await expect(await call(method, route, { body: {} }), 401, `${method} ${route} sin sesión`)
    await expect(await call(method, route, { body: {}, cookie: studentSession.cookie }), 403, `${method} ${route} como estudiante`)
  }

  const adminSession = await login(emails.admin)
  assert.equal(adminSession.response.status, 200, 'login del administrador QA')
  adminCookie = adminSession.cookie
  await expect(await call('GET', '/api/admin/settings/email', { cookie: adminCookie }), 200, 'GET configuración (inicializa el esquema)')

  // Snapshot de la configuración real; se restaura en finally.
  const snapshot = await pool.query(`SELECT valor FROM titulacion.configuracion_sistema WHERE clave = 'correo'`)
  originalSettings = { existed: Boolean(snapshot.rows[0]), valor: snapshot.rows[0]?.valor ?? null }

  // PUT inválidos no cambian la fila.
  const base = { host: 'smtp.qa.invalid', port: 587, secure: false, user: 'qa-user', from: 'STIT QA <qa@stit.local>', password: smtpSecret }
  const before = JSON.stringify(await storedSettings())
  for (const bad of [{ smtp: { ...base, port: 0 } }, { smtp: { ...base, host: '' } }, { smtp: { ...base, from: 'no-es-correo' } }, { notificationEmailsEnabled: 'si' }]) {
    await expect(await putSettings(bad), 422, `PUT inválido ${JSON.stringify(Object.keys(bad))}`)
  }
  assert.equal(JSON.stringify(await storedSettings()), before, 'un PUT inválido cambió la configuración')

  // Cifrado y no exposición de la contraseña.
  const putBody = await expect(await putSettings({ smtp: base }), 200, 'PUT con SMTP')
  const getBody = await expect(await call('GET', '/api/admin/settings/email', { cookie: adminCookie }), 200, 'GET tras PUT')
  for (const body of [putBody, getBody]) {
    const serialized = JSON.stringify(body)
    assert.ok(!serialized.includes(smtpSecret) && !serialized.includes('passwordEncrypted'), 'la respuesta expone la contraseña')
    assert.equal(body.smtp.passwordConfigured, true)
    assert.equal(body.smtp.passwordReadable, true)
    assert.equal(body.source, 'DATABASE')
  }
  const stored = (await storedSettings()).smtp.passwordEncrypted
  assert.ok(stored.startsWith('v1:') && !stored.includes(smtpSecret))
  const { password: _omit, ...withoutPassword } = base
  await expect(await putSettings({ smtp: withoutPassword }), 200, 'PUT sin contraseña')
  assert.equal((await storedSettings()).smtp.passwordEncrypted, stored, 'la contraseña cifrada cambió sin nueva contraseña')
  await expect(await call('POST', '/api/admin/settings/email/test', { cookie: adminCookie, body: { to: 'no-valido' } }), 422, 'prueba con destino inválido')

  // Pruebas unitarias del módulo de correo (con envío de notificaciones apagado).
  await unitTests()

  // Correo de prueba.
  await writeFile(captureFile, '')
  await expect(await call('POST', '/api/admin/settings/email/test', { cookie: adminCookie, body: {} }), 200, 'correo de prueba')
  assert.ok((await captured()).some((line) => line.to === emails.admin), 'el correo de prueba no llegó a la captura')

  // Comprobación OFF: registro de estudiante pendiente de aprobación.
  await expect(await putSettings({ smtp: withoutPassword, verifyAccountsByEmail: false }), 200, 'switch OFF')
  await writeFile(captureFile, '')
  const registered = await expect(await register(emails.regStudent), 201, 'registro con comprobación OFF')
  assert.match(registered.message, /aprob/i)
  assert.equal(registered.pendingApproval, true)
  assert.ok(!(await captured()).some((line) => line.to === emails.regStudent), 'con OFF no debe salir correo de confirmación')
  const activeAdmins = (await pool.query(`SELECT count(DISTINCT u.id)::int AS total FROM titulacion.usuarios u JOIN titulacion.usuario_roles ur ON ur.usuario_id = u.id AND ur.activo JOIN titulacion.roles r ON r.id = ur.rol_id AND r.activo AND r.codigo = 'ADMINISTRADOR' WHERE u.activo`)).rows[0].total
  const notified = await pool.query(`SELECT count(*)::int AS total FROM titulacion.notificaciones WHERE tipo = 'REGISTRO_NUEVO' AND enlace = '/admin/solicitudes-registro' AND mensaje LIKE $1`, [`%${emails.regStudent}%`])
  assert.equal(notified.rows[0].total, activeAdmins, 'cada administrador activo debe recibir REGISTRO_NUEVO')
  const blocked = await login(emails.regStudent)
  assert.equal(blocked.response.status, 403)
  assert.match(blocked.body.message, /pendiente de aprobación/)
  const list = await expect(await call('GET', '/api/admin/registration-requests', { cookie: adminCookie }), 200, 'lista de solicitudes')
  const request = list.requests.find((item) => item.email === emails.regStudent)
  assert.ok(request && request.requestedRole === 'ESTUDIANTE' && request.career, 'la solicitud del estudiante no aparece con su carrera')
  const dashboard = await expect(await call('GET', '/api/admin/dashboard', { cookie: adminCookie }), 200, 'dashboard')
  assert.ok(dashboard.summary.pendingRegistrations >= 1)
  const approved = await expect(await call('POST', `/api/admin/registration-requests/${request.id}/approve`, { cookie: adminCookie }), 200, 'aprobar estudiante')
  assert.equal(approved.nextStep, 'LOGIN')
  await expect(await call('POST', `/api/admin/registration-requests/${request.id}/approve`, { cookie: adminCookie }), 404, 'aprobar dos veces')
  assert.equal((await login(emails.regStudent)).response.status, 200, 'login tras aprobar')

  // Docente aprobado: pasa por la asignación de roles existente.
  await expect(await register(emails.regTeacher), 201, 'registro docente OFF')
  const teacherRequest = (await (await call('GET', '/api/admin/registration-requests', { cookie: adminCookie })).json()).requests.find((item) => item.email === emails.regTeacher)
  assert.equal(teacherRequest.requestedRole, 'DOCENTE')
  const teacherApproved = await expect(await call('POST', `/api/admin/registration-requests/${teacherRequest.id}/approve`, { cookie: adminCookie }), 200, 'aprobar docente')
  assert.equal(teacherApproved.nextStep, 'ASSIGN_ROLES')
  const afterTeacher = await (await call('GET', '/api/admin/dashboard', { cookie: adminCookie })).json()
  assert.ok(afterTeacher.newTeachers.some((teacher) => teacher.id === teacherRequest.id), 'el docente aprobado no aparece en Nuevos docentes')
  await expect(await call('POST', `/api/admin/pending-teachers/${teacherRequest.id}/roles`, { cookie: adminCookie, body: { roles: ['TUTOR'] } }), 200, 'asignar roles al docente')
  assert.equal((await login(emails.regTeacher)).response.status, 200, 'login del docente con roles')

  // Rechazo no definitivo: el mismo correo puede volver a registrarse.
  await expect(await register(emails.rejected, 'Primero'), 201, 'registro a rechazar')
  const rejectedRequest = (await (await call('GET', '/api/admin/registration-requests', { cookie: adminCookie })).json()).requests.find((item) => item.email === emails.rejected)
  await expect(await call('POST', `/api/admin/registration-requests/${rejectedRequest.id}/reject`, { cookie: adminCookie }), 200, 'rechazar')
  assert.ok(!(await (await call('GET', '/api/admin/registration-requests', { cookie: adminCookie })).json()).requests.some((item) => item.email === emails.rejected))
  const rejectedFlags = (await pool.query(`SELECT (SELECT bool_or(activo) FROM titulacion.usuario_roles WHERE usuario_id = $1) AS roles, (SELECT activo FROM titulacion.estudiantes WHERE usuario_id = $1) AS perfil`, [rejectedRequest.id])).rows[0]
  assert.equal(rejectedFlags.roles, false, 'rechazar debe desactivar los roles')
  assert.equal(rejectedFlags.perfil, false, 'rechazar debe desactivar el perfil de estudiante')
  const rejectedLogin = await login(emails.rejected)
  assert.equal(rejectedLogin.response.status, 403)
  assert.match(rejectedLogin.body.message, /rechazada/)
  const reuse = await expect(await call('POST', '/api/auth/register', { body: { firstName: 'Segundo', lastName: 'Intento Nuevo', email: emails.rejected, password: `${password}-2`, confirmPassword: `${password}-2`, careerId } }), 201, 'reenvío tras rechazo (OFF)')
  assert.match(reuse.message, /aprob/i)
  const reusedRow = (await pool.query('SELECT id, nombres, apellidos, activo, registro_rechazado_en, registro_solicitado_en FROM titulacion.usuarios WHERE lower(correo) = $1', [emails.rejected])).rows
  assert.equal(reusedRow.length, 1, 'el rechazado debe reutilizar la misma fila')
  assert.equal(reusedRow[0].id, rejectedRequest.id)
  assert.equal(reusedRow[0].nombres, 'Segundo')
  assert.equal(reusedRow[0].registro_rechazado_en, null)
  assert.equal(reusedRow[0].activo, false)
  const again = (await (await call('GET', '/api/admin/registration-requests', { cookie: adminCookie })).json()).requests.find((item) => item.email === emails.rejected)
  assert.ok(again && again.fullName.startsWith('Segundo'), 'la solicitud reenviada debe volver a la lista con los datos nuevos')
  const renotified = await pool.query(`SELECT count(*)::int AS total FROM titulacion.notificaciones WHERE tipo = 'REGISTRO_NUEVO' AND mensaje LIKE $1`, [`%${emails.rejected}%`])
  assert.equal(renotified.rows[0].total, activeAdmins * 2, 'el reenvío debe notificar de nuevo a los administradores')
  const reactivated = (await pool.query(`SELECT (SELECT bool_and(activo) FROM titulacion.usuario_roles WHERE usuario_id = $1) AS roles, (SELECT activo FROM titulacion.estudiantes WHERE usuario_id = $1) AS perfil`, [rejectedRequest.id])).rows[0]
  assert.equal(reactivated.roles, true, 'el re-registro debe reactivar los roles')
  assert.equal(reactivated.perfil, true, 'el re-registro debe reactivar el perfil')
  const retryNotice = await pool.query(`SELECT count(*)::int AS total FROM titulacion.notificaciones WHERE tipo = 'REGISTRO_NUEVO' AND mensaje LIKE $1 AND mensaje LIKE '%reintento%'`, [`%${emails.rejected}%`])
  assert.equal(retryNotice.rows[0].total, activeAdmins, 'el aviso del reintento debe indicarlo')
  assert.equal((await login(emails.rejected, password)).response.status, 401, 'la contraseña anterior no debe servir')
  assert.match((await login(emails.rejected, `${password}-2`)).body.message, /pendiente de aprobación/)
  // Pendiente con OFF: registrarse otra vez responde 202 y no duplica avisos.
  await expect(await register(emails.rejected), 202, 'registro repetido de una solicitud pendiente')
  // Rechazar de nuevo y reenviar con comprobación ON: vuelve a enviar confirmación.
  await expect(await call('POST', `/api/admin/registration-requests/${rejectedRequest.id}/reject`, { cookie: adminCookie }), 200, 'segundo rechazo')
  await expect(await putSettings({ smtp: withoutPassword, verifyAccountsByEmail: true }), 200, 'switch ON')
  await writeFile(captureFile, '')
  await expect(await register(emails.rejected, 'Tercero'), 201, 'reenvío tras rechazo (ON)')
  assert.ok((await captured()).some((line) => line.to === emails.rejected && line.text.includes('?confirmToken=')), 'con ON debe enviarse la confirmación')

  // Cuenta desactivada por un admin (ya confirmada): ni el reenvío ni un token la reactivan.
  const deact = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, registro_solicitado_en, email_confirmado_en)
     VALUES ('QA', 'Desactivada', $1, 'x', false, now(), now()) RETURNING id`,
    [emails.deactivated],
  )
  const deactToken = `qa-token-${suffix}`
  await pool.query(`INSERT INTO titulacion.email_confirmation_tokens (usuario_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [deact.rows[0].id, crypto.createHash('sha256').update(deactToken).digest('hex')])
  await writeFile(captureFile, '')
  await expect(await call('POST', '/api/auth/resend-confirmation', { body: { email: emails.deactivated } }), 200, 'reenvío para cuenta desactivada')
  assert.ok(!(await captured()).some((line) => line.to === emails.deactivated), 'no debe enviarse confirmación a una cuenta desactivada')
  await expect(await call('POST', '/api/auth/confirm-email', { body: { token: deactToken } }), 410, 'token de cuenta desactivada')
  assert.equal((await pool.query('SELECT activo FROM titulacion.usuarios WHERE id = $1', [deact.rows[0].id])).rows[0].activo, false)

  // Comprobación ON y luego OFF: el enlace ya no activa la cuenta.
  await writeFile(captureFile, '')
  await expect(await register(emails.verifyOn), 201, 'registro con comprobación ON')
  const mail = (await captured()).find((line) => line.to === emails.verifyOn)
  assert.ok(mail?.text.includes('?confirmToken='), 'con ON debe salir el enlace de confirmación')
  const token = decodeURIComponent(/confirmToken=([^\s&]+)/.exec(mail.text)[1])
  const onNotified = await pool.query(`SELECT count(*)::int AS total FROM titulacion.notificaciones WHERE tipo = 'REGISTRO_NUEVO' AND mensaje LIKE $1`, [`%${emails.verifyOn}%`])
  assert.equal(onNotified.rows[0].total, activeAdmins, 'con ON también se notifica a los administradores')
  await expect(await putSettings({ smtp: withoutPassword, verifyAccountsByEmail: false }), 200, 'switch OFF otra vez')
  const confirm = await call('POST', '/api/auth/confirm-email', { body: { token } })
  assert.equal(confirm.status, 403)
  assert.equal((await pool.query('SELECT activo FROM titulacion.usuarios WHERE lower(correo) = $1', [emails.verifyOn])).rows[0].activo, false)

  // Cola de notificaciones: el backlog se descarta y lo nuevo se envía.
  const backlogId = await queueRow(emails.student, 'backlog')
  await expect(await putSettings({ smtp: withoutPassword, verifyAccountsByEmail: true, notificationEmailsEnabled: true }), 200, 'activar correos de notificación')
  assert.equal((await queueState(backlogId)).estado, 'CANCELADO', 'el backlog debe quedar CANCELADO')
  await writeFile(captureFile, '')
  const freshId = await queueRow(emails.student, 'nuevo')
  await expect(await call('POST', '/api/auth/logout', { cookie: studentSession.cookie }), 204, 'request no-GET que dispara el worker')
  let state = null
  for (let i = 0; i < 20; i += 1) {
    state = await queueState(freshId)
    if (state.estado === 'ENVIADO') break
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  assert.equal(state.estado, 'ENVIADO', `la notificación nueva debe enviarse (estado ${state.estado}, error ${state.error_ultimo_intento})`)
  assert.ok((await captured()).some((line) => line.to === emails.student && line.text.includes(`/?notification=${freshId}`)), 'la captura no trae el enlace a la notificación')

  console.log('qa:admin-settings OK')
} finally {
  await restoreSettings().catch((error) => { console.error('No se pudo restaurar la configuración:', error.message); process.exitCode = 1 })
  await cleanup().catch((error) => { console.error('No se pudo limpiar QA:', error.message); process.exitCode = 1 })
  await rm(captureFile, { force: true })
  await pool.end()
}
