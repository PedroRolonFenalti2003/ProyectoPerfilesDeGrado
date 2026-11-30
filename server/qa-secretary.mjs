import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import ExcelJS from 'exceljs'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

const { Pool } = pg
const apiUrl = process.env.API_URL ?? `http://127.0.0.1:${Number(process.env.PORT ?? 3001)}`
const pool = new Pool(databaseConnectionOptions())

const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'SecretariaQA-2026-clave'
const email = (key) => `qa.sec.${key}.${suffix}@univalle.edu`

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status} ${response.status === status ? '' : await response.clone().text()}`)
  return response
}

async function createUser(key, role, { teacher = false, student = false, careerId = null, lastName = 'Secretaria' } = {}) {
  const user = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', $3, $1, $2, true, now()) RETURNING id`,
    [email(key), await bcrypt.hash(password, 10), lastName],
  )
  const userId = user.rows[0].id
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id, activo) SELECT $1, id, true FROM titulacion.roles WHERE codigo = $2`, [userId, role])
  let docenteId = null
  let estudianteId = null
  if (teacher) docenteId = (await pool.query(`INSERT INTO titulacion.docentes (usuario_id, activo) VALUES ($1, true) RETURNING id`, [userId])).rows[0].id
  if (student) estudianteId = (await pool.query(`INSERT INTO titulacion.estudiantes (usuario_id, carrera_id, registro_universitario, activo) VALUES ($1, $2, $3, true) RETURNING id`, [userId, careerId, `QA-SEC-${key}-${suffix}`])).rows[0].id
  return { userId, docenteId, estudianteId, email: email(key) }
}

async function login(address) {
  const response = await expect(await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: address, password }),
  }), 200, `login ${address}`)
  return { cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '', body: await response.json() }
}

const get = (path, cookie) => fetch(`${apiUrl}${path}`, { headers: { Cookie: cookie } })
const postJson = (path, body, cookie) => fetch(`${apiUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) })
const postUser = (body, cookie) => fetch(`${apiUrl}/api/admin/users`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) })

async function cleanup() {
  const projects = `SELECT id FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-SEC-%'`
  const notices = `SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.sec.%') OR proyecto_id IN (${projects})`
  // Evita que el worker de producción envíe push o correo de avisos QA.
  await pool.query(`UPDATE titulacion.entregas_notificaciones_push SET estado = 'CANCELADO', actualizada_en = now() WHERE estado IN ('PENDIENTE', 'PROCESANDO') AND notificacion_id IN (${notices})`)
  await pool.query(`UPDATE titulacion.cola_correos_notificacion SET estado = 'CANCELADO' WHERE estado = 'PENDIENTE' AND notificacion_id IN (${notices})`)
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (${notices})`)
  await pool.query(`DELETE FROM titulacion.auditoria WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.notificaciones WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.defensas_programadas WHERE proyecto_id IN (${projects})`)
  for (const table of ['asignaciones_proyecto', 'historial_estados', 'proyecto_estudiantes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE proyecto_id IN (${projects})`)
  }
  await pool.query(`DELETE FROM titulacion.versiones_documento WHERE documento_id IN (SELECT id FROM titulacion.documentos WHERE proyecto_id IN (${projects}))`)
  await pool.query(`DELETE FROM titulacion.documentos WHERE proyecto_id IN (${projects})`)
  await pool.query(`DELETE FROM titulacion.proyectos WHERE codigo_seguimiento LIKE 'QA-SEC-%'`)
  const ids = `SELECT id FROM titulacion.usuarios WHERE correo LIKE 'qa.sec.%'`
  await pool.query(`DELETE FROM titulacion.cola_correos_notificacion WHERE notificacion_id IN (SELECT id FROM titulacion.notificaciones WHERE usuario_id IN (${ids}))`)
  for (const table of ['auditoria', 'notificaciones', 'sesiones_usuario', 'usuario_roles', 'estudiantes', 'docentes']) {
    await pool.query(`DELETE FROM titulacion.${table} WHERE usuario_id IN (${ids})`)
  }
  await pool.query(`DELETE FROM titulacion.usuarios WHERE correo LIKE 'qa.sec.%'`)
}

try {
  const career = (await pool.query(`SELECT id FROM titulacion.carreras WHERE activa ORDER BY codigo LIMIT 1`)).rows[0].id
  const cat = (await pool.query(
    `SELECT (SELECT g.id FROM titulacion.gestiones g JOIN titulacion.carreras c ON c.id = g.carrera_id WHERE c.codigo = 'SIS' AND g.activa ORDER BY g.fecha_inicio DESC LIMIT 1) AS management_id,
            (SELECT m.id FROM titulacion.modalidades_titulacion m JOIN titulacion.carreras c ON c.id = m.carrera_id WHERE c.codigo = 'SIS' AND m.activa ORDER BY m.codigo LIMIT 1) AS modality_id,
            (SELECT id FROM titulacion.fases WHERE codigo = 'REGISTRO') AS phase_id,
            (SELECT id FROM titulacion.estados_proyecto WHERE codigo = 'EN_REVISION') AS state_id`,
  )).rows[0]
  assert.ok(Object.values(cat).every(Boolean), 'Faltan catálogos para QA de Secretaría')

  const admin = await createUser('admin', 'ADMINISTRADOR')
  const adminSession = await login(admin.email)
  const tutor = await createUser('tutor', 'TUTOR', { teacher: true, lastName: 'TutorSec' })
  const reviewer = await createUser('rev', 'REVISOR', { teacher: true, lastName: 'RevisorSec' })
  const lastNameA = `AlumnoA${suffix.replace('-', '')}`
  const studentA = await createUser('esta', 'ESTUDIANTE', { student: true, careerId: career, lastName: lastNameA })
  const studentB = await createUser('estb', 'ESTUDIANTE', { student: true, careerId: career, lastName: `AlumnoB${suffix.replace('-', '')}` })

  const makeProject = async (key, student, registeredAt, title = 'Proyecto QA Secretaría') => {
    const id = (await pool.query(
      `INSERT INTO titulacion.proyectos (codigo_seguimiento, gestion_id, modalidad_id, fase_actual_id, estado_actual_id, titulo_tentativo, descripcion, objetivo_general, creado_por_usuario_id, registrado_en)
       VALUES ($1, $2, $3, $4, $5, $8, 'Proyecto temporal para QA de Secretaría.', 'Verificar consultas de Secretaría.', $6, $7) RETURNING id`,
      [`QA-SEC-${key}-${suffix}`, cat.management_id, cat.modality_id, cat.phase_id, cat.state_id, student.userId, registeredAt, title],
    )).rows[0].id
    await pool.query(`INSERT INTO titulacion.proyecto_estudiantes (proyecto_id, estudiante_id, es_responsable_principal) VALUES ($1, $2, true)`, [id, student.estudianteId])
    return id
  }
  const assign = (projectId, teacher, type) => pool.query(
    `INSERT INTO titulacion.asignaciones_proyecto (proyecto_id, docente_id, tipo, asignado_por_usuario_id, activo, respondida_en) VALUES ($1, $2, $3, $4, true, now())`,
    [projectId, teacher.docenteId, type, admin.userId],
  )
  const A = await makeProject('A', studentA, '2026-03-15T12:00:00-04:00', '=1+1 Proyecto QA')
  const B = await makeProject('B', studentB, '2025-11-02T12:00:00-04:00')
  await assign(A, tutor, 'TUTOR')
  await assign(B, reviewer, 'REVISOR_1')
  await pool.query(`INSERT INTO titulacion.defensas_programadas (proyecto_id, tipo, fecha_hora, lugar, programada_por_usuario_id) VALUES ($1, 'PRIVADA', '2026-12-10T10:00:00-04:00', 'Aula QA', $2)`, [B, admin.userId])
  const documentId = (await pool.query(`INSERT INTO titulacion.documentos (proyecto_id, fase_id, nombre, tipo_documento, creado_por_usuario_id) VALUES ($1, $2, 'Perfil QA', 'PERFIL_PROYECTO', $3) RETURNING id`, [A, cat.phase_id, studentA.userId])).rows[0].id
  const versionId = (await pool.query(
    `INSERT INTO titulacion.versiones_documento (documento_id, numero_version, nombre_archivo, ruta_archivo, mime_type, tamano_bytes, hash_archivo, subido_por_usuario_id, comentario_entrega, contenido_archivo)
     VALUES ($1, 1, 'qa.pdf', $2, 'application/pdf', 9, $3, $4, 'QA', $5) RETURNING id`,
    [documentId, `uploads/qa-sec/${suffix}.pdf`, `sec${suffix}`.padEnd(64, '0'), studentA.userId, Buffer.from('%PDF-1.4\n')],
  )).rows[0].id

  // create-secretary
  const secretaryEmail = email('secretaria')
  const newSecretary = (roles, address = secretaryEmail) => ({ firstName: 'QA', lastName: 'Secretaria', email: address, phone: '70000000', password, roles, active: true })
  await expect(await postUser(newSecretary(['SECRETARIA']), adminSession.cookie), 201, 'create-secretary')
  assert.equal((await (await expect(await postUser(newSecretary(['SECRETARIA', 'TUTOR'], email('mezcla')), adminSession.cookie), 422, 'create-secretary-combo')).json()).message, 'El rol Secretaría no puede combinarse con otros roles.', 'create-secretary-combo: mensaje')

  // login
  const secretary = await login(secretaryEmail)
  assert.equal(secretary.body.user.role, 'SECRETARIA', 'login: rol activo')
  assert.deepEqual(secretary.body.user.roles, ['SECRETARIA'], 'login: roles')
  const cookie = secretary.cookie
  const list = async (path, key) => (await (await expect(await get(path, cookie), 200, path)).json())[key]
  const codes = (projects) => projects.map((project) => project.code)
  const codeA = `QA-SEC-A-${suffix}`
  const codeB = `QA-SEC-B-${suffix}`

  // projects-all
  const all = codes(await list('/api/secretary/projects', 'projects'))
  assert.ok(all.includes(codeA) && all.includes(codeB), 'projects-all: faltan A o B')

  // filter-year
  const only = async (query, expectIn, expectOut) => {
    const found = codes(await list(`/api/secretary/projects?${query}`, 'projects'))
    for (const code of expectIn) assert.ok(found.includes(code), `${query}: debe contener ${code}`)
    for (const code of expectOut) assert.ok(!found.includes(code), `${query}: no debe contener ${code}`)
    return found
  }
  await only('anio=2026', [codeA], [codeB])
  await only('mes=2025-11', [codeB], [codeA])
  await only('desde=2026-03-15&hasta=2026-03-15', [codeA], [codeB])
  await only('dia=2026-03-15', [codeA], [codeB])
  await only(`estado=EN_REVISION&anio=2025`, [codeB], [codeA])

  // filter-people
  assert.deepEqual(await only(`tutorId=${tutor.docenteId}`, [codeA], [codeB]), [codeA], 'filter-people: tutorId solo A')
  assert.deepEqual(await only(`revisorId=${reviewer.docenteId}`, [codeB], [codeA]), [codeB], 'filter-people: revisorId solo B')
  await only(`estudiante=${lastNameA}`, [codeA], [codeB])

  // filter-defense
  await only('defensaDesde=2026-12-01&defensaHasta=2026-12-31', [codeB], [codeA])

  // filter-invalid
  for (const query of ['mes=2026-13', 'desde=2026-05-01&hasta=2026-04-01', 'anio=20x6', 'tutorId=no-es-uuid', 'estudiante=a', 'dia=2026-02-31']) {
    const invalid = await (await expect(await get(`/api/secretary/projects?${query}`, cookie), 422, `filter-invalid ${query}`)).json()
    assert.equal(invalid.code, 'INVALID_FILTER', `filter-invalid ${query}: code`)
  }
  // Inyección: el valor viaja como parámetro, no rompe la consulta.
  await expect(await get(`/api/secretary/projects?estudiante=${encodeURIComponent("zz'; DROP TABLE x; --")}`, cookie), 200, 'filter-injection')

  // students-filtered
  const students = await list('/api/secretary/students?anio=2026', 'students')
  assert.ok(students.some((item) => item.email === studentA.email) && !students.some((item) => item.email === studentB.email), 'students-filtered: solo estudiantes de A')

  // teachers
  const teachers = await list('/api/secretary/teachers', 'teachers')
  const tutorRow = teachers.find((item) => item.email === tutor.email)
  const reviewerRow = teachers.find((item) => item.email === reviewer.email)
  assert.ok(tutorRow?.roles.includes('TUTOR') && tutorRow.tutorProjects === 1, 'teachers: tutor')
  assert.ok(reviewerRow?.roles.includes('REVISOR') && reviewerRow.reviewerProjects === 1, 'teachers: revisor')

  // dashboard + calendar
  const dashboard = await (await expect(await get('/api/secretary/dashboard', cookie), 200, 'dashboard')).json()
  assert.ok(dashboard.summary.projects >= 2 && Array.isArray(dashboard.notifications) && typeof dashboard.unreadCount === 'number', 'dashboard: forma')
  const calendar = await (await expect(await get('/api/secretary/defense-calendar?from=2026-12-01&to=2026-12-31', cookie), 200, 'calendar')).json()
  assert.ok(calendar.defenses.some((item) => item.code === codeB), 'calendar: falta la defensa de B')
  const defenseOfB = codes(await list('/api/secretary/projects', 'projects')).includes(codeB)
  assert.ok(defenseOfB)
  const projectB = (await list('/api/secretary/projects', 'projects')).find((item) => item.code === codeB)
  assert.ok(projectB.defenses.private.scheduledAt && 'daapStatus' in projectB.defenses.private, 'projects: defensas con daapStatus')

  // detail-history
  const detailText = await (await expect(await get(`/api/secretary/projects/${A}`, cookie), 200, 'detail')).text()
  await expect(await get(`/api/projects/${A}/history`, cookie), 200, 'history')
  const download = await expect(await get(`/api/projects/${A}/documents/${documentId}/download?version=${versionId}`, cookie), 200, 'download')
  assert.equal(Buffer.from(await download.arrayBuffer()).length, 9, 'download: contenido')

  // no-secrets
  const payloads = [
    JSON.stringify(await list('/api/secretary/projects', 'projects')),
    JSON.stringify(students), JSON.stringify(teachers), detailText,
  ].join('\n').toLowerCase()
  for (const secret of ['password', 'token', 'smtp']) assert.ok(!payloads.includes(secret), `no-secrets: aparece "${secret}"`)

  // admin-route-forbidden
  await expect(await get('/api/admin/dashboard', cookie), 403, 'admin-route-forbidden secretaria')
  await expect(await get('/api/secretary/projects', adminSession.cookie), 403, 'admin-route-forbidden admin')

  // export
  const sheetOf = async (response) => {
    assert.equal(response.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'export: content-type')
    assert.match(response.headers.get('content-disposition') ?? '', /^attachment; filename="stit-[a-z-]+-\d{4}-\d{2}-\d{2}\.xlsx"$/, 'export: content-disposition')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(Buffer.from(await response.arrayBuffer()))
    const sheet = workbook.worksheets[0]
    return { sheet, rows: sheet.getSheetValues().slice(1).map((row) => row.slice(1)) }
  }
  // export-projects
  const exported = await sheetOf(await expect(await get('/api/secretary/export/proyectos?anio=2026', cookie), 200, 'export-projects'))
  assert.equal(exported.sheet.getCell('A1').value, 'Código', 'export-projects: A1')
  assert.ok(exported.sheet.getCell('A1').font?.bold && exported.sheet.views[0]?.state === 'frozen', 'export-projects: encabezado en negrita y congelado')
  assert.ok(exported.rows.some((row) => row[0] === codeA) && !exported.rows.some((row) => row[0] === codeB), 'export-projects: filas')
  assert.equal(exported.rows.find((row) => row[0] === codeA)?.[1], "'=1+1 Proyecto QA", 'export-formula: el título que empieza con = debe ir con apóstrofo')
  // export-grouped
  const grouped = await sheetOf(await expect(await get('/api/secretary/export/proyectos-por-mes', cookie), 200, 'export-grouped'))
  assert.equal(grouped.sheet.getCell('A1').value, 'Mes (AAAA-MM)', 'export-grouped: A1')
  assert.equal(grouped.rows.find((row) => row[1] === codeA)?.[0], '2026-03', 'export-grouped: mes de A')
  // export-defenses
  const defenses = await sheetOf(await expect(await get('/api/secretary/export/defensas?defensaDesde=2026-12-01&defensaHasta=2026-12-31', cookie), 200, 'export-defenses'))
  assert.ok(defenses.rows.some((row) => row[2] === codeB), 'export-defenses: falta B')
  for (const report of ['estudiantes', 'docentes', 'proyectos-por-estado', 'proyectos-por-anio']) await sheetOf(await expect(await get(`/api/secretary/export/${report}`, cookie), 200, `export-${report}`))
  // export-unknown
  await expect(await get('/api/secretary/export/otra', cookie), 404, 'export-unknown')
  // export-invalid
  assert.equal((await (await expect(await get('/api/secretary/export/proyectos?anio=20x6', cookie), 422, 'export-invalid')).json()).code, 'INVALID_FILTER', 'export-invalid: code')
  // export-forbidden
  await expect(await get('/api/secretary/export/proyectos', adminSession.cookie), 403, 'export-forbidden')

  // export-visible: POST con las filas visibles
  const one = await sheetOf(await expect(await postJson('/api/secretary/export/proyectos', { ids: [A] }, cookie), 200, 'export-visible-projects'))
  assert.equal(one.rows.length, 2, 'export-visible-projects: encabezado + 1 fila')
  assert.equal(one.rows[1][0], codeA, 'export-visible-projects: fila A')
  const both = await sheetOf(await expect(await postJson('/api/secretary/export/proyectos', { ids: [B, A] }, cookie), 200, 'export-visible-order'))
  assert.deepEqual(both.rows.slice(1).map((row) => row[0]), [codeB, codeA], 'export-visible-order: respeta el orden pedido')
  const oneStudent = await sheetOf(await expect(await postJson('/api/secretary/export/estudiantes', { rows: [{ studentId: studentA.estudianteId, projectCode: codeA }] }, cookie), 200, 'export-visible-students'))
  assert.equal(oneStudent.rows.length, 2, 'export-visible-students: encabezado + 1 fila')
  assert.equal(oneStudent.rows[1][1], studentA.email, 'export-visible-students: fila de A')
  const oneTeacher = await sheetOf(await expect(await postJson('/api/secretary/export/docentes', { ids: [tutor.docenteId] }, cookie), 200, 'export-visible-teachers'))
  assert.equal(oneTeacher.rows.length, 2, 'export-visible-teachers: encabezado + 1 fila')
  assert.equal(oneTeacher.rows[1][1], tutor.email, 'export-visible-teachers: fila del tutor')
  for (const [path, body] of [['proyectos', { ids: ['no-uuid'] }], ['proyectos', { ids: [] }], ['proyectos', {}], ['estudiantes', { rows: [{ studentId: A }] }], ['docentes', { ids: [1] }]]) {
    assert.equal((await (await expect(await postJson(`/api/secretary/export/${path}`, body, cookie), 422, `export-visible-invalid ${path}`)).json()).code, 'INVALID_FILTER', `export-visible-invalid ${path}: code`)
  }
  await expect(await postJson('/api/secretary/export/proyectos', { ids: [A] }), 401, 'export-visible-unauth')
  await expect(await postJson('/api/secretary/export/proyectos', { ids: [A] }, adminSession.cookie), 403, 'export-visible-forbidden')

  console.log('qa-secretary: OK (11 casos + 6 de exportación + 6 de exportación visible)')
} finally {
  await cleanup().catch((error) => console.error('Limpieza QA falló:', error.message))
  await pool.end()
}
