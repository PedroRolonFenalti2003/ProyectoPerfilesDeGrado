// Simulación E2E del ciclo completo (registro -> titulación) usando solo la API HTTP, igual que el navegador.
// Uso: DEMO_PASSWORD='...' [API_URL=...] [STAGES=setup,A,...] node server/e2e-prod-sim.mjs
// La contraseña solo se lee del entorno; nunca se escribe en archivos ni en la salida.
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ExcelJS from 'exceljs'

const API = (process.env.API_URL ?? 'https://proyecto-perfiles-de-grado.vercel.app').replace(/\/$/, '')
const PW = process.env.DEMO_PASSWORD
if (!PW) { console.error('Define DEMO_PASSWORD en el entorno.'); process.exit(2) }
const DOC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'test-documents')
const STAGES = (process.env.STAGES ?? 'setup,A,Bprep,sched,AF3,Apublic,BF3,AF4,BF4,secretary,negatives').split(',')
const GAP_MIN = 3 // minutos entre defensas
// Estudiantes configurables (STUDENT_A / STUDENT_B = correo; *_NAME = nombre completo).
const EMAIL_A = process.env.STUDENT_A ?? 'valentina.mendez@est.univalle.edu'
const EMAIL_B = process.env.STUDENT_B ?? 'mateo.gutierrez@est.univalle.edu'
const NAME_A = process.env.STUDENT_A_NAME ?? 'Valentina Méndez Soria'
const NAME_B = process.env.STUDENT_B_NAME ?? 'Mateo Gutiérrez Vaca'

const EMAILS = {
  admin: ['gabriela.saavedra@univalle.edu', 'ADMINISTRADOR'],
  secretary: ['monica.arias@univalle.edu', 'SECRETARIA'],
  tutor: ['fernando.cespedes@univalle.edu', 'TUTOR'],
  r1: ['patricia.salinas@univalle.edu', 'REVISOR'],
  r2: ['hugo.lazarte@univalle.edu', 'REVISOR'],
  daap: ['rodrigo.aliaga@univalle.edu', 'DAAP'],
  sa: [EMAIL_A, 'ESTUDIANTE'],
  sb: [EMAIL_B, 'ESTUDIANTE'],
}
const FMT = ['TITULO', 'INDICE', 'ORDEN_GUIA', 'FORMATO', 'NUMERO_HOJAS', 'ETAPAS_INVESTIGACION', 'CRONOGRAMA', 'CITAS', 'REFERENCIAS', 'REDACCION']
const BG = ['PROBLEMA', 'JUSTIFICACION', 'FUENTES', 'ANALISIS_LITERATURA', 'PERSPECTIVA_TEORICA', 'VINCULO_TEORIA', 'VIABILIDAD_OBJETIVOS', 'COHERENCIA_OBJETIVOS', 'METODOLOGIA_PERTINENTE', 'METODOLOGIA_RESPONDE']
const PRIV = ['FUENTES_ACTUALIZADAS', 'ANALISIS_LITERATURA', 'METODOLOGIA', 'RESULTADOS_OBJETIVOS', 'CONCLUSIONES_OBJETIVOS']
const matrix = (codes, value) => codes.map((code) => ({ code, value }))
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

// ---------- infraestructura ----------
const results = []
let byTypeResult = {}
let section = ''
const U = {} // sesiones
const TEACH = {} // ids de docente por clave
const S = { A: {}, B: {} } // estado de los proyectos
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const short = (value) => (typeof value === 'string' ? value : JSON.stringify(value) ?? '').slice(0, 280)

async function call(who, method, url, { json, form } = {}) {
  const headers = {}
  if (who?.cookie) headers.Cookie = who.cookie
  let body
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json) }
  if (form) body = form
  const response = await fetch(API + url, { method, headers, body })
  const buf = Buffer.from(await response.arrayBuffer())
  let data = null
  if ((response.headers.get('content-type') ?? '').includes('json')) { try { data = JSON.parse(buf.toString('utf8')) } catch { /* sin JSON */ } }
  return { status: response.status, data, buf, headers: response.headers, url }
}

function record(label, ok, status, why) {
  results.push({ section, label, ok, status, why })
  console.log(`${ok ? '✔' : '✘'} [${section}] ${label}${status ? ` — HTTP ${status}` : ''}${why ? ` · ${why}` : ''}`)
}

// expect: estado HTTP esperado (o lista). Devuelve la respuesta con .ok.
function step(label, r, expect, { code, test, note } = {}) {
  const expected = [].concat(expect)
  let why = note ?? ''
  let ok = expected.includes(r.status)
  if (!ok) why = `esperado ${expected.join('/')} · ${short(r.data ?? r.buf?.toString('utf8'))}`
  else if (code && r.data?.code !== code) { ok = false; why = `código ${r.data?.code ?? 'ninguno'} (esperado ${code}) · ${short(r.data)}` }
  else if (test) { const t = test(r); if (t !== true) { ok = false; why = `${typeof t === 'string' ? t : 'verificación fallida'} · ${short(r.data)}` } }
  record(label, ok, r.status, why)
  r.ok = ok
  return r
}
function check(label, cond, why = '') { record(label, Boolean(cond), null, cond ? '' : why); return Boolean(cond) }
const info = (text) => console.log(`  · ${text}`)

async function login(key) {
  const [email, role] = EMAILS[key]
  const r = await call(null, 'POST', '/api/auth/login', { json: { identifier: email, password: PW, remember: false } })
  const cookie = r.headers.getSetCookie?.().map((c) => c.split(';')[0]).find((c) => c.startsWith('stit_session='))
  U[key] = { key, email, cookie }
  if (r.status === 200 && r.data?.user?.role !== role && cookie) {
    const sw = await call(U[key], 'POST', '/api/auth/active-role', { json: { role } })
    step(`rol activo ${role} (${email})`, sw, 200)
  }
  step(`login ${role} ${email}`, r, 200, { test: () => Boolean(cookie) || 'sin cookie de sesión' })
  return r.ok
}

const wordFile = async (n, name) => ({ name: name ?? `Perfil_Titulacion_Simulacion_V${n}.docx`, content: await readFile(path.join(DOC_DIR, `Perfil_Titulacion_Simulacion_V${n}.docx`)) })
const blob = (file) => new Blob([file.content], { type: DOCX })

// Hora de Bolivia (UTC-4, sin horario de verano) como pide el endpoint.
function bo(ms) { const d = new Date(ms - 4 * 3600e3).toISOString(); return { date: d.slice(0, 10), time: d.slice(11, 16) } }
async function schedule(projectId, type, whenMs, location) {
  return call(U.admin, 'PUT', `/api/admin/projects/${projectId}/defense-schedules/${type}`, { json: { ...bo(whenMs), location } })
}
async function waitUntil(ms, label) {
  while (Date.now() < ms) {
    const left = ms - Date.now()
    info(`esperando ${label}: faltan ${Math.ceil(left / 60000)} min`)
    await sleep(Math.min(left, 5 * 60000))
  }
}

// ---------- helpers de dominio ----------
const bootstrap = async (who) => (await call(who, 'GET', '/api/student/bootstrap')).data
const adminDetail = async (projectId) => (await call(U.admin, 'GET', `/api/admin/projects/${projectId}`)).data
const history = async (who, projectId) => (await call(who, 'GET', `/api/projects/${projectId}/history`)).data
const docsOf = async (who) => (await call(who, 'GET', '/api/documents')).data?.documents ?? []
const noticesOf = async (who) => (await call(who, 'GET', '/api/notifications')).data?.notifications ?? []

function sendDecision(who, url, payload, file) {
  if (!file) return call(who, 'POST', url, { json: payload })
  const form = new FormData()
  form.set('payload', JSON.stringify(payload))
  form.set('attachment', blob(file), file.name)
  return call(who, 'POST', url, { form })
}
const tutorDecide = (projectId, payload, file) => sendDecision(U.tutor, `/api/tutor/projects/${projectId}/formulario2`, payload, file)
async function panelDecide(who, kind, projectId, payload, file) {
  const dash = await call(who, 'GET', `/api/${kind}/dashboard`)
  const review = dash.data?.pendingReviews?.find((item) => item.projectId === projectId)
  if (!review) return { status: 0, data: { message: `sin revisión pendiente para el proyecto en /api/${kind}/dashboard` }, buf: Buffer.alloc(0), headers: new Headers() }
  return sendDecision(who, `/api/${kind}/reviews/${review.id}/decision`, payload, file)
}
const revDecide = (who, projectId, payload, file) => panelDecide(who, 'reviewer', projectId, payload, file)

// Cuerpos de dictamen
const profileOk = { decision: 'APROBADO', generalComment: 'Cumple la guía del perfil.', observations: [], formatCriteria: matrix(FMT, 'SI'), backgroundCriteria: matrix(BG, 'BUENO') }
const profileObs = (...observations) => ({ decision: 'OBSERVADO', generalComment: 'Requiere ajustes antes de aprobar.', observations, formatCriteria: FMT.map((code, i) => ({ code, value: i === 0 ? 'NO' : 'SI' })), backgroundCriteria: matrix(BG, 'REGULAR') })
const privateOk = { decision: 'APROBADO', generalComment: 'Documento conforme.', observations: [], backgroundCriteria: matrix(PRIV, 'BUENO') }
const privateObs = (...observations) => ({ decision: 'OBSERVADO', generalComment: 'Ajustes tras la defensa privada.', observations, backgroundCriteria: matrix(PRIV, 'REGULAR') })
const publicRatify = (value, ...observations) => ({ decision: value === 'SI' ? 'APROBADO' : 'OBSERVADO', generalComment: `Ratificación ${value}.`, observations: value === 'SI' ? [] : observations, publicRatification: value })

async function uploadVersion(student, doc, file, comment) {
  const form = new FormData()
  form.set('document', blob(file), file.name)
  if (comment) form.set('comment', comment)
  const open = (doc.observations ?? []).filter((item) => item.status === 'ABIERTA')
  if (open.length) form.set('observationResponses', JSON.stringify(open.map((item) => ({ id: item.id, response: `Atendida la observación ${item.number}: se corrigió el documento.` }))))
  return call(student, 'POST', `/api/documents/${doc.id}/versions`, { form })
}
const docOfType = async (who, type) => (await docsOf(who)).find((item) => item.type === type)

// ---------- notificaciones ----------
const ROLEKEYS = ['admin', 'secretary', 'tutor', 'r1', 'r2', 'daap', 'sa', 'sb']
const known = new Map()
const nmatrix = []
const seenNotifs = []
async function snapshot() {
  for (const key of ROLEKEYS) known.set(key, new Set((await noticesOf(U[key])).map((n) => n.id)))
}
// expect: { destinatario: true | regex } (destinatario = clave de rol o 'student'); forbid: destinatarios que NO deben recibir nada.
async function notify(event, stu, expect = {}, forbid = []) {
  const user = (key) => (key === 'student' ? stu : key)
  const fresh = {}
  await Promise.all(ROLEKEYS.map(async (key) => {
    const list = await noticesOf(U[key])
    const set = known.get(key) ?? new Set()
    fresh[key] = list.filter((n) => !set.has(n.id))
    for (const n of fresh[key]) { set.add(n.id); seenNotifs.push({ id: n.id, user: key, event, type: n.type, link: n.link }) }
    known.set(key, set)
  }))
  const named = new Set()
  for (const [key, pattern] of Object.entries(expect)) {
    const u = user(key)
    named.add(u)
    const got = fresh[u].filter((n) => pattern === true || new RegExp(pattern).test(`${n.type} ${n.title} ${n.message}`))
    const ok = got.length > 0 && got.every((n) => n.link)
    const detail = ok ? got.map((n) => `${n.type} -> ${n.link}`).join(', ') : `faltante (nuevas: ${fresh[u].map((n) => n.type).join(', ') || 'ninguna'})`
    record(`aviso: ${event} -> ${key}`, ok, null, detail)
    nmatrix.push({ event, recipient: key, state: ok ? 'recibido' : 'faltante', detail })
  }
  for (const key of forbid) {
    const u = user(key)
    named.add(u)
    const ok = fresh[u].length === 0
    record(`sin aviso: ${event} -> ${key}`, ok, null, ok ? '' : `recibió ${fresh[u].map((n) => n.type).join(', ')}`)
    nmatrix.push({ event, recipient: key, state: ok ? 'no debía (ok)' : 'recibió sin deber', detail: fresh[u].map((n) => n.type).join(', ') })
  }
  for (const key of ROLEKEYS) if (!named.has(key) && fresh[key].length) nmatrix.push({ event, recipient: key === stu ? 'student' : key, state: 'extra', detail: fresh[key].map((n) => `${n.type} -> ${n.link}`).join(', ') })
}

// FORMULARIO_DEFENSA_HABILITADO se emite en la primera petición autenticada tras la hora (límite 60 s por instancia):
// sondea hasta maxMs. Busca entre todos los avisos (no solo los nuevos) los del proyecto que nadie reclamó aún.
const claimed = new Set()
async function waitEnabled(event, projectRef, stu, keys, maxMs = 240e3) {
  const deadline = Date.now() + maxMs
  const found = {}
  const mentions = (n) => projectRef.some((ref) => ref && `${n.title} ${n.message} ${n.link}`.includes(ref))
  for (;;) {
    for (const key of keys) {
      if (found[key]) continue
      const cands = (await noticesOf(U[key])).filter((n) => n.type === 'FORMULARIO_DEFENSA_HABILITADO' && !claimed.has(n.id))
      const hit = cands.find(mentions)
      if (hit) { found[key] = hit; claimed.add(hit.id) }
    }
    if (keys.every((key) => found[key]) || Date.now() > deadline) break
    await bootstrap(U[stu])
    await sleep(15e3)
  }
  for (const key of keys) {
    const hit = found[key]
    const detail = hit ? `${hit.type} -> ${hit.link}` : 'faltante tras sondear'
    if (hit) { known.get(key)?.add(hit.id); seenNotifs.push({ id: hit.id, user: key, event, type: hit.type, link: hit.link }) }
    record(`aviso: ${event} -> ${key}`, Boolean(hit?.link), null, detail)
    nmatrix.push({ event, recipient: key, state: hit ? 'recibido' : 'faltante', detail })
  }
}

const dayTag =new Date().toISOString().slice(0, 10)
const registrationForm = (boot, student, tutorName, label) => {
  const form = new FormData()
  const modality = boot.modalities.find((item) => item.codigo === 'TRABAJO_DIRIGIDO') ?? boot.modalities[0]
  const tutor = boot.tutors.find((item) => item.name.toLowerCase().includes(tutorName))
  form.set('managementId', boot.managements[0].id)
  form.set('modalityId', modality.id)
  form.set('program', 'Ingenieria de Sistemas Informaticos')
  form.set('participants', student)
  form.set('address', 'Av. Blanco Galindo km 7, Cochabamba')
  form.set('contactEmail', boot.user.email)
  form.set('scope', `Simulación E2E ${label} (${dayTag}): alcance del trabajo de grado para validar el ciclo completo de titulación.`)
  form.set('tutorId', tutor?.id ?? '')
  form.set('title', `Simulación E2E ${label}: seguimiento integral de titulación`)
  form.set('description', `Simulación E2E ${label} (${dayTag}): alcance del trabajo de grado para validar el ciclo completo de titulación.`)
  form.set('generalObjective', 'Validar el ciclo completo de titulación en producción.')
  form.set('objectives', JSON.stringify(['Registrar el proyecto y su tutor.', 'Completar las revisiones y defensas.']))
  return { form, tutor }
}

// ---------- etapas ----------
async function stageSetup() {
  section = 'Preparación'
  for (const key of Object.keys(EMAILS)) await login(key)
  const teachers = await call(U.secretary, 'GET', '/api/secretary/teachers')
  step('Secretaría lista docentes', teachers, 200)
  for (const key of ['tutor', 'r1', 'r2', 'daap']) TEACH[key] = teachers.data?.teachers?.find((item) => item.email === EMAILS[key][0])?.teacherId
  check('ids de docente (tutor, R1, R2, DAAP)', Object.values(TEACH).filter(Boolean).length === 4, JSON.stringify(TEACH))
  await snapshot()
  for (const [key, who] of [['A', 'sa'], ['B', 'sb']]) {
    const boot = await bootstrap(U[who])
    S[key].boot = boot
    info(`${who}: proyecto previo = ${boot?.project ? `${boot.project.code} (${boot.project.statusCode})` : 'ninguno'}`)
    S[key].id = boot?.project?.id
    S[key].code ??= boot?.project?.code
  }
}

async function stageA() {
  section = 'A'
  const A = S.A
  // 1. Formulario 1
  if (!A.id) {
    const { form, tutor } = registrationForm(A.boot, NAME_A, 'fernando', 'A')
    form.set('profile', blob(await wordFile(1)), 'Perfil_Camila_V1.docx')
    check('Fernando figura entre los tutores disponibles', tutor, 'no aparece en bootstrap.tutors')
    const r = step('A1 Formulario 1 (registro + perfil V1 + tutor Fernando)', await call(U.sa, 'POST', '/api/projects', { form }), 201)
    const boot = await bootstrap(U.sa)
    A.id = boot?.project?.id
    A.code = boot?.project?.code
    info(`proyecto A = ${A.code}`)
    if (!r.ok || !A.id) return
    await notify('A1 registro del proyecto', 'sa', { tutor: /SOLICITUD_TUTORIA|TUTOR_PROPUESTO/, admin: /NUEVO_PROYECTO/ })

  } else { A.code = (await bootstrap(U.sa)).project.code; info(`reutilizando proyecto A = ${A.code}`) }
  // 2. Tutor acepta
  const dash = await call(U.tutor, 'GET', '/api/tutor/dashboard')
  const invitation = dash.data?.invitations?.find((item) => item.projectId === A.id)
  if (invitation) step('A2 Fernando acepta la tutoría', await call(U.tutor, 'POST', `/api/tutor/invitations/${invitation.id}/respond`, { json: { decision: 'ACEPTAR' } }), 200)
  else info('A2 sin invitación pendiente (ya aceptada)')
  if (invitation) await notify('A2 tutor acepta la tutoría', 'sa', { student: /TUTORIA/, admin: true })
  // 3. Equipo: R1/R2 y conflictos DAAP
  step('A3 DAAP_CONFLICT: Fernando (tutor) como DAAP', await call(U.admin, 'PUT', `/api/admin/projects/${A.id}/daap`, { json: { daapId: TEACH.tutor } }), 422, { code: 'DAAP_CONFLICT' })
  step('A3 Admin asigna R1 Patricia y R2 Hugo', await call(U.admin, 'PUT', `/api/admin/projects/${A.id}/reviewers`, { json: { reviewer1Id: TEACH.r1, reviewer2Id: TEACH.r2 } }), 200)
  await notify('A3 revisores asignados', 'sa', { tutor: /REVISORES_ASIGNADOS/, student: /EQUIPO_REVISOR_ACTUALIZADO/ })
  step('A3 DAAP_CONFLICT: Patricia (revisora) como DAAP', await call(U.admin, 'PUT', `/api/admin/projects/${A.id}/daap`, { json: { daapId: TEACH.r1 } }), 422, { code: 'DAAP_CONFLICT' })
  let detail = await adminDetail(A.id)
  const v1 = detail?.profiles?.find((item) => item.version === 1)
  step('A3 Admin abre la ronda del perfil V1', await call(U.admin, 'POST', `/api/admin/projects/${A.id}/review-rounds`, { json: { versionId: v1?.versionId } }), [200, 201])
  await notify('A3 ronda del perfil abierta', 'sa', { tutor: true, r1: true, r2: true, student: /PERFIL_EN_REVISION/ })

  // 4. Ronda V1: tutor y R1 devuelven, R2 aprueba; R1 con adjunto con tilde
  const attach = await wordFile(2, 'Corrección_capítulo_ñ.docx')
  const r1 = step('A4 R1 Patricia devuelve con observaciones + adjunto (tilde)', await revDecide(U.r1, A.id, profileObs('Reformular el título.', 'Completar el cronograma.'), attach), 200)
  await notify('A4 dictamen R1 (ronda abierta)', 'sa', {}, ['student'])
  const midHistory = await history(U.sa, A.id)
  const hiddenReviews = midHistory?.documents?.flatMap((d) => d.versions.flatMap((v) => v.reviews)) ?? []
  check('A4 estudiante no ve decisiones con la ronda abierta', hiddenReviews.length > 0 && hiddenReviews.every((x) => x.decision === 'PENDIENTE' && !x.attachment && x.observations.length === 0), JSON.stringify(hiddenReviews.map((x) => [x.role, x.decision])))
  const adminHist = await history(U.admin, A.id)
  const attachment = adminHist?.documents?.flatMap((d) => d.versions.flatMap((v) => v.reviews)).find((x) => x.attachment)?.attachment
  A.attachmentId = attachment?.id
  check('A4 el adjunto existe en el historial de Administración', attachment, 'sin adjunto')
  step('A4 estudiante no puede descargar el adjunto con la ronda abierta', await call(U.sa, 'GET', `/api/projects/${A.id}/review-attachments/${A.attachmentId}/download`), 403)
  const bootOpen = await bootstrap(U.sa)
  check('A4 reviewProgress oculta el contenido (EMITIDO)', bootOpen?.reviewProgress?.some((x) => x.decision === 'EMITIDO'), JSON.stringify(bootOpen?.reviewProgress))
  step('A4 R2 Hugo aprueba', await revDecide(U.r2, A.id, profileOk), 200)
  await notify('A4 dictamen R2 (ronda abierta)', 'sa', {}, ['student'])
  step('A4 Tutor Fernando devuelve con observaciones (cierra la ronda)', await tutorDecide(A.id, profileObs('Aclarar los objetivos específicos.')), 200)
  await notify('A4 ronda cerrada con observaciones (adjunto)', 'sa', { student: /REVISION_DEVUELTA/ })
  const notices = await noticesOf(U.sa)
  check('A4 aviso de devolución menciona el archivo adjunto', notices.some((n) => n.type === 'REVISION_DEVUELTA' && /archivo adjunto/.test(n.message)), 'sin aviso con adjunto')
  const dl = step('A4 estudiante descarga el adjunto al cerrar la ronda', await call(U.sa, 'GET', `/api/projects/${A.id}/review-attachments/${A.attachmentId}/download`), 200, {
    test: (r) => /filename\*=UTF-8''Correcci%C3%B3n_cap%C3%ADtulo_%C3%B1\.docx/.test(r.headers.get('content-disposition') ?? '') || `content-disposition: ${r.headers.get('content-disposition')}`,
  })
  check('A4 los bytes descargados coinciden con el adjunto subido', dl.buf.equals(attach.content), 'bytes distintos')

  // 5. V2
  let profile = await docOfType(U.sa, 'PERFIL_PROYECTO')
  check('A5 observaciones abiertas visibles para el estudiante', profile?.observations?.filter((o) => o.status === 'ABIERTA').length === 3, `abiertas=${profile?.observations?.length}`)
  step('A5 V2 con respuesta a cada observación', await uploadVersion(U.sa, profile, await wordFile(2, 'Perfil_Camila_V2.docx'), 'Versión corregida V2'), 201, { test: (r) => r.data?.correctionReview?.scheduled === true || 'la corrección no se reenvió a revisión' })
  await notify('A5 V2 enviada a revisión', 'sa', { tutor: true, r1: true, r2: true })
  step('A5 Tutor aprueba V2', await tutorDecide(A.id, profileOk), 200)
  step('A5 R2 aprueba V2', await revDecide(U.r2, A.id, profileOk), 200)
  step('A5 R1 vuelve a devolver V2', await revDecide(U.r1, A.id, profileObs('Ajustar las referencias.')), 200)
  await notify('A5 ronda 2 cerrada con observaciones', 'sa', { student: /REVISION_DEVUELTA/ })

  // 6. V3: todos aprueban, uno con adjunto
  profile = await docOfType(U.sa, 'PERFIL_PROYECTO')
  step('A6 V3 con respuesta a las observaciones', await uploadVersion(U.sa, profile, await wordFile(3, 'Perfil_Camila_V3.docx'), 'Versión V3'), 201, { test: (r) => r.data?.correctionReview?.scheduled === true || 'sin ronda nueva' })
  await notify('A6 V3 enviada a revisión', 'sa', { tutor: true, r1: true, r2: true })
  step('A6 R1 aprueba V3', await revDecide(U.r1, A.id, profileOk), 200)
  step('A6 Tutor aprueba V3', await tutorDecide(A.id, profileOk), 200)
  step('A6 R2 aprueba V3 con adjunto (cierra)', await revDecide(U.r2, A.id, profileOk, await wordFile(3, 'Visto_bueno_Revisión.docx')), 200)
  await notify('A6 perfil aprobado por los tres', 'sa', { student: /DOCUMENTO_PRIVADO_HABILITADO/ })
  const approvedNotices = await noticesOf(U.sa)
  check('A6 aviso "La revisión incluye un archivo adjunto…"', approvedNotices.some((n) => n.type === 'DOCUMENTO_PRIVADO_HABILITADO' && /La revisión incluye un archivo adjunto/.test(n.message)), approvedNotices.filter((n) => n.type === 'DOCUMENTO_PRIVADO_HABILITADO').map((n) => n.message).join(' | '))
  check('A6 el proyecto pasó a documento privado', (await bootstrap(U.sa))?.project?.phaseCode === 'DOCUMENTO_PRIVADO', 'fase no es DOCUMENTO_PRIVADO')

  // 7. Documento privado V1 + DAAP rechaza
  let priv = await docOfType(U.sa, 'DOCUMENTO_PRIVADO')
  check('A7 existe el documento privado', priv, 'sin documento privado')
  if (!priv) return
  step('A7 documento privado V1', await uploadVersion(U.sa, priv, await wordFile(4, 'Documento_privado_V1.docx'), 'Documento limpio V1'), 201)
  await notify('A7 documento privado V1 subido (sin DAAP)', 'sa', { student: /DAAP/, tutor: true, r1: true, r2: true, admin: true })
  step('A7 sin DAAP, Administración no puede programar (DAAP_APPROVAL_REQUIRED)', await schedule(A.id, 'privada', Date.now() + 30 * 86400e3, 'Aula magna'), 409, { code: 'DAAP_APPROVAL_REQUIRED' })
  step('A7 Admin asigna DAAP Rodrigo', await call(U.admin, 'PUT', `/api/admin/projects/${A.id}/daap`, { json: { daapId: TEACH.daap } }), 200)
  await notify('A7 DAAP asignado', 'sa', { daap: /DAAP/ })
  step('A7 DAAP_CONFLICT: Rodrigo como tutor', await call(U.admin, 'PUT', `/api/admin/projects/${A.id}/assignments`, { json: { tutorId: TEACH.daap } }), 422, { code: 'DAAP_CONFLICT' })
  step('A7 DAAP_CONFLICT: Rodrigo como revisor', await call(U.admin, 'PUT', `/api/admin/projects/${A.id}/reviewers`, { json: { reviewer1Id: TEACH.daap, reviewer2Id: TEACH.r2 } }), 422, { code: 'DAAP_CONFLICT' })
  step('A7 DAAP rechaza con observaciones + adjunto', await panelDecide(U.daap, 'daap', A.id, profileObs('Falta la bibliografía actualizada.'), await wordFile(5, 'Observaciones_DAAP.docx')), 200)
  await notify('A7 DAAP rechaza (adjunto)', 'sa', { student: true, tutor: true, r1: true, r2: true, admin: true })
  const bootDaap = await bootstrap(U.sa)
  check('A7 estado visible de rechazo (OBSERVADO)', bootDaap?.project?.statusCode === 'OBSERVADO', `estado=${bootDaap?.project?.statusCode}`)
  const histDaap = await history(U.sa, A.id)
  check('A7 historial muestra el rechazo del DAAP con adjunto', histDaap?.documents?.some((d) => d.type === 'DOCUMENTO_PRIVADO' && d.versions.some((v) => v.status === 'OBSERVADA' && v.reviews.some((x) => x.isDaap && x.attachment))), 'sin rechazo DAAP con adjunto en /history')

  // 8. V2 privado, DAAP aprueba y bloqueo
  priv = await docOfType(U.sa, 'DOCUMENTO_PRIVADO')
  step('A8 documento privado V2 con respuestas', await uploadVersion(U.sa, priv, await wordFile(5, 'Documento_privado_V2.docx'), 'Documento limpio V2'), 201)
  await notify('A8 documento privado V2 subido', 'sa', { daap: true, tutor: true, r1: true, r2: true, admin: true, student: true })
  const approve = step('A8 DAAP aprueba V2', await panelDecide(U.daap, 'daap', A.id, profileOk), 200)
  await notify('A8 DAAP aprueba', 'sa', { student: true, tutor: true, r1: true, r2: true, admin: true })
  const daapReview = (await history(U.admin, A.id))?.documents?.flatMap((d) => d.versions.flatMap((v) => v.reviews)).find((x) => x.isDaap && x.decision === 'APROBADO')
  step('A8 re-aprobar con la ronda cerrada se rechaza', await call(U.daap, 'POST', `/api/daap/reviews/${daapReview?.id}/decision`, { json: profileOk }), 409)
  priv = await docOfType(U.sa, 'DOCUMENTO_PRIVADO')
  step('A8 nueva versión tras aprobar DAAP (DAAP_APPROVED_LOCKED)', await uploadVersion(U.sa, priv, await wordFile(4, 'Documento_privado_V3.docx')), 409, { code: 'DAAP_APPROVED_LOCKED' })
  check('A8 la API marca canUploadVersion=false', priv?.canUploadVersion === false, `canUploadVersion=${priv?.canUploadVersion}`)
  return approve
}

async function stageBprep() {
  section = 'B'
  const B = S.B
  const boot = B.boot
  if (!B.id) {
    // 1. Registro con Fernando; rechaza
    const { form } = registrationForm(boot, NAME_B, 'fernando', 'B')
    form.set('profile', blob(await wordFile(1)), 'Perfil_Diego_V1.docx')
    const r = step('B1 Formulario 1 (registro + tutor Fernando)', await call(U.sb, 'POST', '/api/projects', { form }), 201)
    await notify('B1 registro del proyecto', 'sb', { tutor: true, admin: true })
    B.id = (await bootstrap(U.sb))?.project?.id
    B.code = (await bootstrap(U.sb))?.project?.code
    info(`proyecto B = ${B.code}`)
    if (!r.ok || !B.id) return
    const dash = await call(U.tutor, 'GET', '/api/tutor/dashboard')
    const invitation = dash.data?.invitations?.find((item) => item.projectId === B.id)
    check('B1 Fernando ve la invitación de Diego', invitation, 'sin invitación')
    step('B1 Fernando rechaza la invitación', await call(U.tutor, 'POST', `/api/tutor/invitations/${invitation?.id}/respond`, { json: { decision: 'DECLINAR', reason: 'Carga académica completa este semestre.' } }), 200)
    await notify('B1 tutor declina', 'sb', { student: /TUTORIA/, admin: /TUTORIA_DECLINADA/ })
    const after = await bootstrap(U.sb)
    check('B1 el estudiante puede proponer otro tutor (needsTutorProposal)', after?.project?.needsTutorProposal === true, `needsTutorProposal=${after?.project?.needsTutorProposal}`)
    const fernandoId = after?.tutors?.find((item) => item.name.toLowerCase().includes('fernando'))?.id
    step('B1 re-proponer al mismo tutor que declinó se rechaza (regla del sistema)', await call(U.sb, 'POST', `/api/student/projects/${B.id}/tutor-proposal`, { json: { tutorId: fernandoId } }), 422)
    // Ruta alterna: Administración asigna a Fernando y Fernando acepta.
    step('B1 Administración asigna a Fernando como tutor', await call(U.admin, 'PUT', `/api/admin/projects/${B.id}/assignments`, { json: { tutorId: TEACH.tutor } }), 200)
    await notify('B1 admin reasigna tutor', 'sb', { tutor: true, student: /TUTOR_REASIGNADO/ })
  } else { B.code = (await bootstrap(U.sb)).project.code; info(`reutilizando proyecto B = ${B.code}`) }
  const dash2 = await call(U.tutor, 'GET', '/api/tutor/dashboard')
  const second = dash2.data?.invitations?.find((item) => item.projectId === B.id)
  if (second) step('B1 Fernando acepta la nueva invitación', await call(U.tutor, 'POST', `/api/tutor/invitations/${second.id}/respond`, { json: { decision: 'ACEPTAR' } }), 200)
  else info('B1 sin invitación pendiente (ya aceptada)')
  if (second) await notify('B1 tutor acepta', 'sb', { student: /TUTORIA/, admin: true })
  // 2. Perfil aprobado a la primera
  step('B2 Admin asigna R1/R2', await call(U.admin, 'PUT', `/api/admin/projects/${B.id}/reviewers`, { json: { reviewer1Id: TEACH.r1, reviewer2Id: TEACH.r2 } }), 200)
  await notify('B2 revisores asignados', 'sb', { student: /EQUIPO_REVISOR_ACTUALIZADO/ })
  const detail = await adminDetail(B.id)
  step('B2 Admin abre la ronda del perfil', await call(U.admin, 'POST', `/api/admin/projects/${B.id}/review-rounds`, { json: { versionId: detail?.profiles?.[0]?.versionId } }), [200, 201])
  await notify('B2 ronda del perfil abierta', 'sb', { tutor: true, r1: true, r2: true, student: /PERFIL_EN_REVISION/ })
  step('B2 R1 aprueba', await revDecide(U.r1, B.id, profileOk), 200)
  step('B2 R2 aprueba', await revDecide(U.r2, B.id, profileOk), 200)
  step('B2 Tutor aprueba (cierra)', await tutorDecide(B.id, profileOk), 200)
  await notify('B2 perfil aprobado a la primera', 'sb', { student: /DOCUMENTO_PRIVADO_HABILITADO/ })
  // 3. Documento privado -> DAAP aprueba directo
  const priv = await docOfType(U.sb, 'DOCUMENTO_PRIVADO')
  check('B3 existe el documento privado', priv, 'sin documento privado')
  if (!priv) return
  step('B3 documento privado V1', await uploadVersion(U.sb, priv, await wordFile(4, 'Documento_privado_Diego_V1.docx'), 'V1'), 201)
  await notify('B3 documento privado subido', 'sb', { student: true, tutor: true, r1: true, r2: true, admin: true })
  step('B3 Admin asigna DAAP Rodrigo', await call(U.admin, 'PUT', `/api/admin/projects/${B.id}/daap`, { json: { daapId: TEACH.daap } }), 200)
  await notify('B3 DAAP asignado', 'sb', { daap: true })
  step('B3 DAAP aprueba directo', await panelDecide(U.daap, 'daap', B.id, profileOk), 200)
  await notify('B3 DAAP aprueba', 'sb', { student: true, tutor: true, r1: true, r2: true, admin: true })
}

async function stageSched() {
  section = 'Defensas'
  const A = S.A
  const B = S.B
  step('DEFENSE_IN_PAST: fecha pasada', await schedule(A.id, 'privada', Date.now() - 3600e3, 'Aula 101'), 422, { code: 'DEFENSE_IN_PAST' })
  S.X = Math.ceil((Date.now() + 150e3) / 60000) * 60000
  S.Y = S.X + GAP_MIN * 60000
  S.Z = S.Y + GAP_MIN * 60000
  S.W = S.Z + GAP_MIN * 60000
  const sched = step('A defensa privada programada a +~3 min (aula 101)', await schedule(A.id, 'privada', S.X, 'Aula 101'), 200)
  await notify('Defensa privada A programada', 'sa', { student: /DEFENSA/, tutor: true, r1: true, r2: true, daap: true })
  info(`defensa privada A: ${new Date(S.X).toISOString()}`)
  if (!sched.ok) return
  step('B defensa privada programada', await schedule(B.id, 'privada', S.Y, 'Aula 202'), 200)
  await notify('Defensa privada B programada', 'sb', { student: true, tutor: true, r1: true, r2: true, daap: true })
  info(`defensa privada B: ${new Date(S.Y).toISOString()}`)
  step('A antes de la hora: F3 Tutor -> DEFENSE_FORM_NOT_YET_ENABLED', await tutorDecide(A.id, privateOk), 409, { code: 'DEFENSE_FORM_NOT_YET_ENABLED' })
  step('A antes de la hora: F3 R1 -> DEFENSE_FORM_NOT_YET_ENABLED', await revDecide(U.r1, A.id, privateOk), 409, { code: 'DEFENSE_FORM_NOT_YET_ENABLED' })
}

async function stageAF3() {
  section = 'A'
  const A = S.A
  if (S.X) await waitUntil(S.X + 10e3, 'la defensa privada de A')
  await waitEnabled('F3 habilitado a la hora de la defensa (A)', [S.A.code, S.A.id], 'sa', ['tutor', 'r1', 'r2'])
  step('A9 F3 Tutor aprueba', await tutorDecide(A.id, privateOk), 200)
  await notify('A9 F3 emitido por el tutor (ronda abierta)', 'sa', {}, ['student'])
  step('A9 F3 R1 aprueba con adjunto', await revDecide(U.r1, A.id, privateOk, await wordFile(1, 'Acta_defensa_privada.docx')), 200)
  step('A9 F3 R2 aprueba', await revDecide(U.r2, A.id, privateOk), 200)
  await notify('A9 F3 aprobado: documento final habilitado', 'sa', { student: /DOCUMENTO_PUBLICO_HABILITADO/ })
  check('A9 el proyecto pasó a documento público', (await bootstrap(U.sa))?.project?.phaseCode === 'DOCUMENTO_PUBLICO', 'fase no es DOCUMENTO_PUBLICO')
}

async function stageApublic() {
  section = 'A'
  const A = S.A
  // 10. Documento final V1 y defensa pública (a >2 h de las demás)
  const pub = await docOfType(U.sa, 'DOCUMENTO_PUBLICO')
  check('A10 existe el documento final', pub, 'sin documento público')
  if (!pub) return
  step('A10 documento final V1', await uploadVersion(U.sa, pub, await wordFile(4, 'Documento_final_V1.docx'), 'Documento final'), 201)
  await notify('A10 documento final subido', 'sa', { tutor: true, r1: true, r2: true, admin: true })
  if (!S.Z || S.Z < Date.now() + 120e3) S.Z = Math.ceil((Date.now() + 150e3) / 60000) * 60000
  step('A10 defensa pública programada', await schedule(A.id, 'publica', S.Z, 'Auditorio'), 200)
  await notify('Defensa pública A programada', 'sa', { student: /DEFENSA/, tutor: true, r1: true, r2: true })
  info(`defensa pública A: ${new Date(S.Z).toISOString()}`)
  step('A10 antes de la hora: F4 Tutor -> DEFENSE_FORM_NOT_YET_ENABLED', await tutorDecide(A.id, publicRatify('SI')), 409, { code: 'DEFENSE_FORM_NOT_YET_ENABLED' })
}

async function stageBF3() {
  section = 'B'
  const B = S.B
  if (S.Y) await waitUntil(S.Y + 10e3, 'la defensa privada de B')
  await waitEnabled('F3 habilitado a la hora de la defensa (B)', [S.B.code, S.B.id], 'sb', ['tutor', 'r1', 'r2'])
  step('B3 F3 Tutor devuelve con observación', await tutorDecide(B.id, privateObs('Actualizar las fuentes del capítulo 2.')), 200)
  step('B3 F3 R1 aprueba', await revDecide(U.r1, B.id, privateOk), 200)
  step('B3 F3 R2 aprueba (cierra con observaciones)', await revDecide(U.r2, B.id, privateOk), 200)
  await notify('B3 F3 cerrado con observación', 'sb', { student: /REVISION_DEVUELTA/ })
  check('B3 el proyecto quedó OBSERVADO en documento privado', (await bootstrap(U.sb))?.project?.statusCode === 'OBSERVADO', 'estado distinto de OBSERVADO')
  const priv = await docOfType(U.sb, 'DOCUMENTO_PRIVADO')
  step('B3 Diego corrige: documento privado V2', await uploadVersion(U.sb, priv, await wordFile(5, 'Documento_privado_Diego_V2.docx'), 'V2'), 201, { test: (r) => r.data?.correctionReview?.scheduled === true || 'la corrección no abrió ronda del tribunal' })
  await notify('B3 corrección privada enviada al tribunal', 'sb', { tutor: true, r1: true, r2: true })
  step('B3 R1 aprueba la corrección', await revDecide(U.r1, B.id, privateOk), 200)
  step('B3 R2 aprueba la corrección', await revDecide(U.r2, B.id, privateOk), 200)
  step('B3 Tutor aprueba la corrección (cierra)', await tutorDecide(B.id, privateOk), 200)
  await notify('B3 corrección aprobada: documento final habilitado', 'sb', { student: /DOCUMENTO_PUBLICO_HABILITADO/ })
  const pub = await docOfType(U.sb, 'DOCUMENTO_PUBLICO')
  check('B4 existe el documento final', pub, 'sin documento público')
  if (!pub) return
  step('B4 documento final V1', await uploadVersion(U.sb, pub, await wordFile(4, 'Documento_final_Diego_V1.docx'), 'Final'), 201)
  await notify('B4 documento final subido', 'sb', { tutor: true, r1: true, r2: true, admin: true })
  if (!S.W || S.W < Date.now() + 120e3) S.W = Math.ceil((Date.now() + 150e3) / 60000) * 60000
  step('B4 defensa pública programada', await schedule(B.id, 'publica', S.W, 'Sala de grados'), 200)
  await notify('Defensa pública B programada', 'sb', { student: true, tutor: true, r1: true, r2: true })
  info(`defensa pública B: ${new Date(S.W).toISOString()}`)
  step('B4 antes de la hora: F4 Tutor -> DEFENSE_FORM_NOT_YET_ENABLED', await tutorDecide(B.id, publicRatify('SI')), 409, { code: 'DEFENSE_FORM_NOT_YET_ENABLED' })
}

async function stageAF4() {
  section = 'A'
  const A = S.A
  if (S.Z) await waitUntil(S.Z + 10e3, 'la defensa pública de A')
  await waitEnabled('F4 habilitado a la hora de la defensa (A)', [S.A.code, S.A.id], 'sa', ['tutor', 'r1', 'r2'])
  step('A10 F4 Tutor ratifica SI', await tutorDecide(A.id, publicRatify('SI')), 200)
  step('A10 F4 R1 marca PARCIALMENTE con observación', await revDecide(U.r1, A.id, publicRatify('PARCIALMENTE', 'Incorporar las conclusiones del tribunal.')), 200)
  step('A10 F4 R2 marca NO con observación (cierra)', await revDecide(U.r2, A.id, publicRatify('NO', 'Corregir el capítulo de resultados.')), 200)
  await notify('A10 F4 cerrado con observaciones', 'sa', { student: /REVISION_DEVUELTA/ })
  check('A10 el proyecto quedó OBSERVADO en documento público', (await bootstrap(U.sa))?.project?.statusCode === 'OBSERVADO', 'estado distinto de OBSERVADO')
  const pub = await docOfType(U.sa, 'DOCUMENTO_PUBLICO')
  step('A11 documento final V2 corregido', await uploadVersion(U.sa, pub, await wordFile(5, 'Documento_final_V2.docx'), 'Corregido'), 201, { test: (r) => r.data?.correctionReview?.scheduled === true || 'la corrección no abrió ronda' })
  await notify('A11 documento final V2 enviado a ratificación', 'sa', { tutor: true, r1: true, r2: true })
  step('A11 F4 Tutor SI', await tutorDecide(A.id, publicRatify('SI')), 200)
  step('A11 F4 R1 SI', await revDecide(U.r1, A.id, publicRatify('SI')), 200)
  step('A11 F4 R2 SI (cierra)', await revDecide(U.r2, A.id, publicRatify('SI')), 200)
  await notify('A11 defensa pública aprobada', 'sa', { student: /DEFENSA_PUBLICA_APROBADA/, admin: /DEFENSA_PUBLICA/ })
  check('A11 estado APROBADO_INSTITUCIONAL', (await bootstrap(U.sa))?.project?.statusCode === 'APROBADO_INSTITUCIONAL', `estado=${(await bootstrap(U.sa))?.project?.statusCode}`)
  step('A12 Administración cierra el proyecto', await call(U.admin, 'POST', `/api/admin/projects/${A.id}/close`), 200)
  await notify('A12 proyecto finalizado (titulación)', 'sa', { student: /FINALIZADO/, tutor: true, r1: true, r2: true })
  const final = await bootstrap(U.sa)
  check('A12 estado final FINALIZADO / fase CIERRE', final?.project?.statusCode === 'FINALIZADO' && final?.project?.phaseCode === 'CIERRE', `estado=${final?.project?.statusCode} fase=${final?.project?.phaseCode}`)
}

async function stageBF4() {
  section = 'B'
  const B = S.B
  if (S.W) await waitUntil(S.W + 10e3, 'la defensa pública de B')
  await waitEnabled('F4 habilitado a la hora de la defensa (B)', [B.code, B.id], 'sb', ['tutor', 'r1', 'r2'])
  step('B5 F4 Tutor SI', await tutorDecide(B.id, publicRatify('SI')), 200)
  step('B5 F4 R1 SI', await revDecide(U.r1, B.id, publicRatify('SI')), 200)
  step('B5 F4 R2 SI (cierra)', await revDecide(U.r2, B.id, publicRatify('SI')), 200)
  await notify('B5 defensa pública aprobada', 'sb', { student: /DEFENSA_PUBLICA_APROBADA/, admin: /DEFENSA_PUBLICA/ })
  const boot = await bootstrap(U.sb)
  check('B5 estado APROBADO_INSTITUCIONAL', boot?.project?.statusCode === 'APROBADO_INSTITUCIONAL', `estado=${boot?.project?.statusCode}`)
  step('B6 Administración cierra el proyecto', await call(U.admin, 'POST', `/api/admin/projects/${B.id}/close`), 200)
  await notify('B6 proyecto finalizado (titulación)', 'sb', { student: /FINALIZADO/, tutor: true, r1: true, r2: true })
  const final = await bootstrap(U.sb)
  check('B6 estado final FINALIZADO / fase CIERRE', final?.project?.statusCode === 'FINALIZADO' && final?.project?.phaseCode === 'CIERRE', `estado=${final?.project?.statusCode} fase=${final?.project?.phaseCode}`)
}

async function stageSecretary() {
  section = 'Secretaría'
  const A = S.A
  const B = S.B
  const list = step('Secretaría lista proyectos', await call(U.secretary, 'GET', '/api/secretary/projects'), 200)
  for (const item of [['A', A], ['B', B]]) {
    const row = list.data?.projects?.find((p) => p.id === item[1].id)
    check(`Secretaría ve el proyecto ${item[0]} (${item[1].code}) con su estado`, row, 'no aparece')
    if (row) info(`${row.code}: ${row.status}`)
  }
  step('Secretaría abre el detalle de A', await call(U.secretary, 'GET', `/api/secretary/projects/${A.id}`), 200)
  const exp = step('Secretaría exporta proyectos A y B', await call(U.secretary, 'POST', '/api/secretary/export/proyectos', { json: { ids: [A.id, B.id] } }), 200)
  if (exp.ok) {
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(exp.buf)
    const sheet = workbook.worksheets[0]
    const rows = []
    sheet.eachRow((row, n) => { if (n > 1) rows.push(row.values.slice(1)) })
    check('xlsx válido con exactamente 2 filas de datos', rows.length === 2, `filas=${rows.length}`)
    check('el xlsx contiene los códigos de A y B', [A.code, B.code].every((code) => rows.some((r) => r.includes(code))), JSON.stringify(rows.map((r) => r[0])))
  }
  step('Secretaría no puede escribir (PUT daap -> 403)', await call(U.secretary, 'PUT', `/api/admin/projects/${A.id}/daap`, { json: { daapId: TEACH.daap } }), 403)
}

async function stageNegatives() {
  section = 'Permisos'
  const A = S.A
  const doc = await docOfType(U.sa, 'PERFIL_PROYECTO')
  S.A.attachmentId ??= (await history(U.admin, A.id))?.documents?.flatMap((d) => d.versions.flatMap((v) => v.reviews)).find((x) => x.attachment)?.attachment?.id
  step('Estudiante B no descarga documentos del proyecto A', await call(U.sb, 'GET', `/api/projects/${A.id}/documents/${doc?.id}/download`), 403, { code: 'PROJECT_ACCESS_DENIED' })
  step('Estudiante B no descarga adjuntos del proyecto A', await call(U.sb, 'GET', `/api/projects/${A.id}/review-attachments/${S.A.attachmentId}/download`), 403, { code: 'PROJECT_ACCESS_DENIED' })
  step('Estudiante B no ve el historial de A', await call(U.sb, 'GET', `/api/projects/${A.id}/history`), 403)
  const hist = await history(U.admin, A.id)
  const r1Review = hist?.documents?.flatMap((d) => d.versions.flatMap((v) => v.reviews)).find((x) => x.role === 'REVISOR_1' && !x.isDaap)
  step('Revisor no asignado a esa revisión no puede evaluar (Hugo sobre la de Patricia)', await call(U.r2, 'POST', `/api/reviewer/reviews/${r1Review?.id}/decision`, { json: profileOk }), 404)
  step('Tutor no puede usar la ruta de revisor', await call(U.tutor, 'POST', `/api/reviewer/reviews/${r1Review?.id}/decision`, { json: profileOk }), 403)
  step('Sin sesión -> 401 (bootstrap)', await call(null, 'GET', '/api/student/bootstrap'), 401)
  step('Sin sesión -> 401 (decisión)', await call(null, 'POST', `/api/reviewer/reviews/${r1Review?.id}/decision`, { json: profileOk }), 401)
}

const stageFns = { setup: stageSetup, A: stageA, Bprep: stageBprep, sched: stageSched, AF3: stageAF3, Apublic: stageApublic, BF3: stageBF3, AF4: stageAF4, BF4: stageBF4, secretary: stageSecretary, negatives: stageNegatives }

try {
  for (const name of STAGES) {
    if (name !== 'setup' && !Object.keys(U).length) await stageSetup()
    if (name !== 'setup' && !S.A.id && !S.B.id) {
      // reanudación: recupera los proyectos desde el servidor
      S.A.id = (await bootstrap(U.sa))?.project?.id
      S.A.code = (await bootstrap(U.sa))?.project?.code
      S.B.id = (await bootstrap(U.sb))?.project?.id
      S.B.code = (await bootstrap(U.sb))?.project?.code
    }
    console.log(`\n=== Etapa ${name} ===`)
    try { await stageFns[name]() } catch (error) { record(`etapa ${name} abortada`, false, null, error?.stack?.split('\n').slice(0, 3).join(' | ')) }
  }
} finally {
  const passed = results.filter((r) => r.ok).length
  const failed = results.filter((r) => !r.ok)
  console.log(`\n=== Resumen ===\nPasos: ${results.length} · ✔ ${passed} · ✘ ${failed.length}`)
  console.log(`Proyectos: A=${S.A.code ?? S.A.id ?? '-'} B=${S.B.code ?? S.B.id ?? '-'}`)
  for (const r of failed) console.log(`✘ [${r.section}] ${r.label}${r.status ? ` (HTTP ${r.status})` : ''} · ${r.why}`)
  // Correos y push: lectura de BD (solo SELECT) de los avisos observados.
  try {
    const pg = (await import('pg')).default
    await import('dotenv/config')
    const { databaseConnectionOptions } = await import('./database-config.mjs')
    const pool = new pg.Pool(databaseConnectionOptions())
    const ids = seenNotifs.map((n) => n.id)
    const mails = (await pool.query(`SELECT notificacion_id, estado FROM titulacion.cola_correos_notificacion WHERE notificacion_id = ANY($1::uuid[])`, [ids])).rows
    const push = (await pool.query(`SELECT notificacion_id, estado FROM titulacion.entregas_notificaciones_push WHERE notificacion_id = ANY($1::uuid[])`, [ids])).rows
    await pool.end()
    const byType = {}
    for (const n of seenNotifs) {
      const row = (byType[n.type] ??= { total: 0, mail: 0, push: 0, mailStates: new Set() })
      row.total += 1
      const m = mails.filter((x) => x.notificacion_id === n.id)
      row.mail += m.length ? 1 : 0
      m.forEach((x) => row.mailStates.add(x.estado))
      row.push += push.some((x) => x.notificacion_id === n.id) ? 1 : 0
    }
    console.log('\n=== Correo/push por tipo de aviso (observados) ===')
    for (const [type, row] of Object.entries(byType)) console.log(`${type}: avisos=${row.total} con correo encolado=${row.mail} (${[...row.mailStates].join('/') || '-'}) con push=${row.push}`)
    byTypeResult = Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, { ...v, mailStates: [...v.mailStates] }]))
  } catch (error) { console.log(`Verificación de correos omitida: ${error.message}`) }
  console.log('\n=== Matriz de notificaciones ===')
  for (const row of nmatrix) console.log(`${row.state.padEnd(18)} | ${row.event} | ${row.recipient} | ${row.detail}`)
  if (process.env.E2E_RESULTS) await writeFile(process.env.E2E_RESULTS, JSON.stringify({ results, matrix: nmatrix, emails: byTypeResult, projects: { A: S.A.code, B: S.B.code } }, null, 2))
  process.exitCode = failed.length ? 1 : 0
}
