import 'dotenv/config'

import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'
import { databaseConnectionOptions } from './database-config.mjs'

const { Pool } = pg
const port = Number(process.env.PORT ?? 3001)
const apiUrl = `http://127.0.0.1:${port}`
const pool = new Pool(databaseConnectionOptions())

const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`
const password = 'AdminUsersQA-2026'
let adminId = ''
let targetUserId = ''
let teacherUserId = ''
let pendingTeacherUserId = ''
const extraUserIds = []
let projectId = ''
let uploadPath = ''
let cookie = ''

async function expect(response, status, label) {
  assert.equal(response.status, status, `${label}: se esperaba HTTP ${status} y se recibió ${response.status}`)
  return response
}

async function setup() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const catalog = await client.query(
      `SELECT
         (SELECT id FROM titulacion.carreras WHERE codigo = 'SIS' AND activa) AS career_id,
         (SELECT g.id FROM titulacion.gestiones g JOIN titulacion.carreras c ON c.id = g.carrera_id WHERE c.codigo = 'SIS' AND g.activa ORDER BY g.fecha_inicio DESC LIMIT 1) AS management_id,
         (SELECT m.id FROM titulacion.modalidades_titulacion m JOIN titulacion.carreras c ON c.id = m.carrera_id WHERE c.codigo = 'SIS' AND m.activa ORDER BY m.codigo LIMIT 1) AS modality_id`,
    )
    const values = catalog.rows[0]
    assert.ok(values.career_id && values.management_id && values.modality_id, 'Faltan catálogos de Sistemas para QA')
    const admin = await client.query(
      `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash)
       VALUES ('QA', 'Administración Usuarios', $1, $2)
       RETURNING id`,
      [`qa.admin.users.${suffix}@univalle.edu`, await bcrypt.hash(password, 10)],
    )
    adminId = admin.rows[0].id
    await client.query(
      `INSERT INTO titulacion.usuario_roles (usuario_id, rol_id)
       SELECT $1, id FROM titulacion.roles WHERE codigo = 'ADMINISTRADOR' AND activo`,
      [adminId],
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

async function cleanup() {
  const userIds = [adminId, targetUserId, teacherUserId, pendingTeacherUserId, ...extraUserIds].filter(Boolean)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    if (projectId) {
      await client.query('DELETE FROM titulacion.auditoria WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.notificaciones WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.historial_estados WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.anulaciones_proyecto WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.objetivos_especificos WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.documentos WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.proyecto_estudiantes WHERE proyecto_id = $1', [projectId])
      await client.query('DELETE FROM titulacion.proyectos WHERE id = $1', [projectId])
    }
    if (userIds.length > 0) {
      await client.query('DELETE FROM titulacion.auditoria WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.notificaciones WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.sesiones_usuario WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.usuario_roles WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.estudiantes WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.docentes WHERE usuario_id = ANY($1::uuid[])', [userIds])
      await client.query('DELETE FROM titulacion.usuarios WHERE id = ANY($1::uuid[])', [userIds])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
  if (uploadPath) await rm(path.resolve(process.cwd(), ...uploadPath.split('/')), { force: true })
}

try {
  const catalog = await setup()
  const login = await expect(await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: `qa.admin.users.${suffix}@univalle.edu`, password }),
  }), 200, 'Inicio de sesión de Administración')
  cookie = login.headers.get('set-cookie')?.split(';')[0] ?? ''

  await expect(await fetch(`${apiUrl}/api/admin/users`), 401, 'Protección del directorio de usuarios')
  const directory = await expect(await fetch(`${apiUrl}/api/admin/users`, { headers: { Cookie: cookie } }), 200, 'Carga de usuarios')
  assert.ok((await directory.json()).users.some((user) => user.id === adminId), 'El administrador de QA no aparece en el directorio')

  const userEmail = `qa.usuario.integral.${suffix}@est.univalle.edu`
  const created = await expect(await fetch(`${apiUrl}/api/admin/users`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      firstName: 'QA', lastName: 'Usuario Integral', email: userEmail, phone: '70000001', password,
      roles: ['ESTUDIANTE'], active: true, careerId: catalog.career_id,
    }),
  }), 201, 'Alta de estudiante')
  targetUserId = (await created.json()).userId
  assert.equal((await pool.query('SELECT registro_universitario FROM titulacion.estudiantes WHERE usuario_id = $1', [targetUserId])).rows[0].registro_universitario, null, 'Estudiante sin matrícula debe guardar NULL')

  await expect(await fetch(`${apiUrl}/api/admin/users/${targetUserId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      firstName: 'QA', lastName: 'Usuario Integral Editado', email: userEmail, phone: '70000002', password: '', active: true,
      roles: ['ESTUDIANTE', 'TUTOR'], careerId: catalog.career_id,
    }),
  }), 422, 'Bloqueo de combinación de estudiante y docente')

  const updated = await expect(await fetch(`${apiUrl}/api/admin/users/${targetUserId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      firstName: 'QA', lastName: 'Usuario Integral Editado', email: userEmail, phone: '70000002', password: '', active: true,
      roles: ['ESTUDIANTE', 'ADMINISTRADOR'], careerId: catalog.career_id,
    }),
  }), 200, 'Edición y roles múltiples')
  assert.match((await updated.json()).message, /actualizado/i)

  const reloaded = await expect(await fetch(`${apiUrl}/api/admin/users`, { headers: { Cookie: cookie } }), 200, 'Verificación de usuario editado')
  const target = (await reloaded.json()).users.find((user) => user.id === targetUserId)
  assert.deepEqual(target.roles, ['ESTUDIANTE', 'ADMINISTRADOR'], 'No se conservaron los roles permitidos del estudiante')
  assert.ok(target.studentId && !target.teacherId, 'El estudiante no debe adquirir un perfil docente')

  const post = (body) => fetch(`${apiUrl}/api/admin/users`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ firstName: 'QA', lastName: 'Dominio', password, ...body }),
  })
  const staffMessage = 'El correo de Tutor, Revisor, DAAP, Secretaría o Administrador debe terminar en @univalle.edu.'
  const studentMessage = 'El correo de un estudiante debe terminar en @est.univalle.edu.'
  let rejected = await expect(await post({ email: `qa.dom1.${suffix}@est.univalle.edu`, roles: ['TUTOR'] }), 422, 'Tutor con correo de estudiante')
  assert.equal((await rejected.json()).message, staffMessage)
  rejected = await expect(await post({ email: `qa.dom2.${suffix}@univalle.edu`, roles: ['ESTUDIANTE'], careerId: catalog.career_id }), 422, 'Estudiante con correo docente')
  assert.equal((await rejected.json()).message, studentMessage)
  await expect(await post({ email: `qa.dom3.${suffix}@gmail.com`, roles: ['ADMINISTRADOR'] }), 422, 'Administrador con correo externo')
  await expect(await post({ email: `qa.dom4.${suffix}@est.univalle.edu`, roles: ['ESTUDIANTE'] }), 422, 'Estudiante sin carrera')
  await expect(await post({ email: userEmail, roles: ['ESTUDIANTE'], careerId: catalog.career_id }), 409, 'Correo duplicado')

  const teacherEmail = `qa.docente.integral.${suffix}@univalle.edu`
  const teacherCreated = await expect(await fetch(`${apiUrl}/api/admin/users`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      firstName: 'QA', lastName: 'Docente Integral', email: teacherEmail, phone: '70000003', password,
      roles: ['TUTOR', 'REVISOR', 'ADMINISTRADOR'], active: true,
    }),
  }), 201, 'Alta directa de docente con roles múltiples')
  teacherUserId = (await teacherCreated.json()).userId
  const directoryWithTeacher = await expect(await fetch(`${apiUrl}/api/admin/users`, { headers: { Cookie: cookie } }), 200, 'Verificación de docente creado')
  const teacher = (await directoryWithTeacher.json()).users.find((user) => user.id === teacherUserId)
  assert.deepEqual(teacher.roles, ['TUTOR', 'REVISOR', 'ADMINISTRADOR'], 'No se conservaron los roles docentes múltiples')
  assert.ok(teacher.teacherId && teacher.teacherCode === null && teacher.careerId === null, 'El perfil docente directo debe quedar sin código ni carrera')
  const teacherRow = await pool.query(
    `SELECT d.codigo_docente, d.carrera_id, d.especialidad, u.email_confirmado_en
     FROM titulacion.docentes d JOIN titulacion.usuarios u ON u.id = d.usuario_id WHERE u.id = $1`,
    [teacherUserId],
  )
  assert.ok(teacherRow.rows[0].codigo_docente === null && teacherRow.rows[0].carrera_id === null && teacherRow.rows[0].especialidad === null, 'La BD debe guardar NULL en código, carrera y especialidad')
  assert.ok(teacherRow.rows[0].email_confirmado_en, 'El alta de Administración debe confirmar el correo')

  const pendingTeacher = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'Docente Pendiente', $1, $2, true, now())
     RETURNING id`,
    [`qa.docente.pendiente.${suffix}@univalle.edu`, await bcrypt.hash(password, 10)],
  )
  pendingTeacherUserId = pendingTeacher.rows[0].id
  await pool.query(
    `INSERT INTO titulacion.docentes (usuario_id, carrera_id, codigo_docente, especialidad, activo)
     VALUES ($1, $2, $3, 'Perfil registrado por el docente', true)`,
    [pendingTeacherUserId, catalog.career_id, `QA-PEND-${suffix}`],
  )
  const assignedRoles = await expect(await fetch(`${apiUrl}/api/admin/pending-teachers/${pendingTeacherUserId}/roles`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ roles: ['TUTOR', 'REVISOR', 'ADMINISTRADOR'] }),
  }), 200, 'Asignación de roles sin editar el perfil docente')
  assert.match((await assignedRoles.json()).message, /roles fueron asignados/i)
  const directoryWithPendingTeacher = await expect(await fetch(`${apiUrl}/api/admin/users`, { headers: { Cookie: cookie } }), 200, 'Verificación de roles del docente pendiente')
  const assignedTeacher = (await directoryWithPendingTeacher.json()).users.find((user) => user.id === pendingTeacherUserId)
  assert.deepEqual(assignedTeacher.roles, ['TUTOR', 'REVISOR', 'ADMINISTRADOR'], 'No se asignaron todos los roles docentes pendientes')
  assert.equal(assignedTeacher.teacherCode, `QA-PEND-${suffix}`, 'La asignación de roles no debe alterar los datos del docente')

  const patchTeacher = (id, body) => fetch(`${apiUrl}/api/admin/users/${id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ firstName: 'QA', lastName: 'Docente Pendiente', password: '', active: true, ...body }),
  })
  await expect(await patchTeacher(pendingTeacherUserId, { email: `qa.docente.pendiente.${suffix}@univalle.edu`, roles: ['TUTOR', 'REVISOR', 'ADMINISTRADOR'] }), 200, 'PATCH de docente sin código ni carrera')
  const keptCode = await pool.query('SELECT codigo_docente FROM titulacion.docentes WHERE usuario_id = $1', [pendingTeacherUserId])
  assert.equal(keptCode.rows[0].codigo_docente, `QA-PEND-${suffix}`, 'PATCH debe conservar el código docente previo')
  await expect(await patchTeacher(pendingTeacherUserId, { email: `qa.docente.pendiente.${suffix}@est.univalle.edu`, roles: ['TUTOR'] }), 422, 'PATCH que cambia el correo a dominio de estudiante')

  const insertPending = async (label) => {
    const user = await pool.query(
      `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
       VALUES ('QA', $3, $1, $2, true, now()) RETURNING id`,
      [`qa.pendiente.${label}.${suffix}@univalle.edu`, await bcrypt.hash(password, 10), `Docente ${label}`],
    )
    extraUserIds.push(user.rows[0].id)
    await pool.query('INSERT INTO titulacion.docentes (usuario_id, activo) VALUES ($1, true)', [user.rows[0].id])
    return user.rows[0].id
  }
  const legacy = await pool.query(
    `INSERT INTO titulacion.usuarios (nombres, apellidos, correo, password_hash, activo, email_confirmado_en)
     VALUES ('QA', 'Cuenta Legada', $1, $2, true, now()) RETURNING id`,
    [`qa.legada.${suffix}@universidad.edu.bo`, await bcrypt.hash(password, 10)],
  )
  extraUserIds.push(legacy.rows[0].id)
  await pool.query(`INSERT INTO titulacion.usuario_roles (usuario_id, rol_id) SELECT $1, id FROM titulacion.roles WHERE codigo = 'ADMINISTRADOR' AND activo`, [legacy.rows[0].id])
  const legacyEmail = `qa.legada.${suffix}@universidad.edu.bo`
  await expect(await patchTeacher(legacy.rows[0].id, { email: legacyEmail, roles: ['ADMINISTRADOR', 'TUTOR'] }), 422, 'PATCH que agrega rol a cuenta legada fuera de dominio')
  await expect(await patchTeacher(legacy.rows[0].id, { email: legacyEmail, roles: ['ADMINISTRADOR'], active: false }), 200, 'Desactivar cuenta legada sin cambiar roles')
  await expect(await patchTeacher(legacy.rows[0].id, { email: legacyEmail, roles: ['ADMINISTRADOR'], active: true }), 200, 'Reactivar cuenta legada sin cambiar roles')

  const bareTeacherId = await insertPending('b')
  await expect(await fetch(`${apiUrl}/api/admin/pending-teachers/${bareTeacherId}/roles`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ roles: ['TUTOR'] }),
  }), 200, 'Asignación de roles a docente sin código ni carrera')
  const patchPendingId = await insertPending('c')
  await expect(await patchTeacher(patchPendingId, { email: `qa.pendiente.c.${suffix}@univalle.edu`, roles: ['REVISOR'] }), 200, 'PATCH que activa a un docente pendiente')
  const linkRow = await pool.query(
    `SELECT enlace FROM titulacion.notificaciones WHERE usuario_id = $1 AND tipo = 'ROLES_DOCENTE_ASIGNADOS'`,
    [patchPendingId],
  )
  assert.equal(linkRow.rows[0]?.enlace, '/revisor', 'La notificación de roles asignados debe llevar enlace')

  const form = new FormData()
  form.append('studentId', target.studentId)
  form.append('managementId', catalog.management_id)
  form.append('modalityId', catalog.modality_id)
  form.append('title', 'Proyecto administrativo temporal para QA integral')
  form.append('description', 'Proyecto temporal creado por Administración para comprobar el alta general de proyectos.')
  form.append('generalObjective', 'Comprobar el registro administrativo de un proyecto completo y trazable.')
  form.append('objectives', JSON.stringify(['Verificar la creación inicial de los datos académicos.']))
  form.append('profile', new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00])], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), 'perfil-qa.docx')
  const projectResponse = await expect(await fetch(`${apiUrl}/api/admin/projects`, { method: 'POST', headers: { Cookie: cookie }, body: form }), 201, 'Alta administrativa de proyecto')
  projectId = (await projectResponse.json()).project.id
  const stored = await pool.query(
    `SELECT vd.ruta_archivo
     FROM titulacion.versiones_documento vd
     JOIN titulacion.documentos d ON d.id = vd.documento_id
     WHERE d.proyecto_id = $1`,
    [projectId],
  )
  uploadPath = stored.rows[0]?.ruta_archivo ?? ''

  await expect(await fetch(`${apiUrl}/api/admin/users/${targetUserId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ ...target, password: '', active: false }),
  }), 409, 'Protección de estudiante con proyecto activo')

  await expect(await fetch(`${apiUrl}/api/admin/projects/${projectId}/cancel`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ reason: 'QA de eliminación lógica', detail: 'Prueba temporal de anulación para liberar al estudiante de control.' }),
  }), 200, 'Anulación lógica de proyecto')

  const deactivated = await expect(await fetch(`${apiUrl}/api/admin/users/${targetUserId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ ...target, password: '', active: false }),
  }), 200, 'Desactivación lógica de usuario')
  assert.match((await deactivated.json()).message, /desactivado/i)
  const afterDeactivationDirectory = await expect(await fetch(`${apiUrl}/api/admin/users`, { headers: { Cookie: cookie } }), 200, 'Consulta de usuario inactivo')
  const inactiveTarget = (await afterDeactivationDirectory.json()).users.find((user) => user.id === targetUserId)
  assert.deepEqual(inactiveTarget.roles, ['ESTUDIANTE', 'ADMINISTRADOR'], 'Los roles deben conservarse para poder reactivar al usuario')
  const reactivated = await expect(await fetch(`${apiUrl}/api/admin/users/${targetUserId}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ ...inactiveTarget, password: '', active: true }),
  }), 200, 'Reactivación de usuario')
  assert.match((await reactivated.json()).message, /actualizado/i)
  console.log('QA de Administración general aprobado: combinaciones de roles, altas directas, perfiles, proyecto y bajas lógicas verificados.')
} finally {
  if (cookie) await fetch(`${apiUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: cookie } }).catch(() => undefined)
  await cleanup()
  await pool.end()
}
