import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { api, ApiError, attachmentLimitMessage, reviewDecisionInit } from './api'
import { PwaControls, pushPromptKey } from './PwaControls'
import { PortalSidebar } from './PortalSidebar'
import { devicePushState } from './pwa'
import { Modal } from './Modal'

type IconName =
  | 'arrow'
  | 'bell'
  | 'check'
  | 'chevron'
  | 'clipboard'
  | 'dashboard'
  | 'download'
  | 'exit'
  | 'eye'
  | 'eyeOff'
  | 'file'
  | 'lock'
  | 'plus'
  | 'trash'
  | 'upload'
  | 'user'

const formatCriteria = [
  ['TITULO', 'El título es adecuado'], ['INDICE', 'Presenta índice de contenido'], ['ORDEN_GUIA', 'Orden del contenido según guía'], ['FORMATO', 'Se encuentra en el formato solicitado'], ['NUMERO_HOJAS', 'Número de hojas adecuado'], ['ETAPAS_INVESTIGACION', 'Cuenta con las etapas principales del proceso de investigación'], ['CRONOGRAMA', 'Cronograma acorde a sus actividades y objetivos'], ['CITAS', 'Presenta citas bibliográficas'], ['REFERENCIAS', 'Presenta referencias bibliográficas'], ['REDACCION', 'Redacción y ortografía adecuadas'],
] as const
const backgroundCriteria = [
  ['PROBLEMA', 'El problema está definido con claridad, precisión y pertinencia'], ['JUSTIFICACION', 'La justificación académica, científica, tecnológica, social, económica y legal es clara'], ['FUENTES', 'Las fuentes son confiables y actualizadas'], ['ANALISIS_LITERATURA', 'La literatura está críticamente analizada'], ['PERSPECTIVA_TEORICA', 'La perspectiva teórica del problema es clara'], ['VINCULO_TEORIA', 'La teoría se vincula con el problema y los objetivos'], ['VIABILIDAD_OBJETIVOS', 'Los objetivos son viables, claros y alcanzables'], ['COHERENCIA_OBJETIVOS', 'Existe coherencia entre el objetivo general y los específicos'], ['METODOLOGIA_PERTINENTE', 'La metodología y técnicas son claras y pertinentes'], ['METODOLOGIA_RESPONDE', 'La metodología responde a los objetivos o hipótesis'],
] as const
const privateDefenseCriteria = [
  ['FUENTES_ACTUALIZADAS', 'Las fuentes bibliográficas son confiables y actualizadas'],
  ['ANALISIS_LITERATURA', 'La literatura está analizada críticamente y se relaciona con el problema, objetivos o hipótesis'],
  ['METODOLOGIA', 'La metodología es adecuada, precisa y está correctamente descrita'],
  ['RESULTADOS_OBJETIVOS', 'Los resultados se relacionan con los objetivos planteados'],
  ['CONCLUSIONES_OBJETIVOS', 'Las conclusiones se relacionan con los objetivos planteados'],
] as const

type RoleCode = 'ESTUDIANTE' | 'TUTOR' | 'REVISOR' | 'ADMINISTRADOR' | 'DAAP' | 'SECRETARIA'
type RegistrationCareer = { id: string; code: string; name: string }

type UserBase = {
  id: string
  fullName: string
  email: string
  career: string
  program: string
  roles: RoleCode[]
}
type StudentUser = UserBase & {
  role: Extract<RoleCode, 'ESTUDIANTE'>
  studentId: string
  teacherId: null
  registration: string
}
type TutorUser = UserBase & {
  role: Extract<RoleCode, 'TUTOR'>
  studentId: null
  teacherId: string
  registration: null
}
type ReviewerUser = UserBase & {
  role: Extract<RoleCode, 'REVISOR' | 'DAAP'>
  studentId: null
  teacherId: string
  registration: null
}
type AdministratorUser = UserBase & {
  role: Extract<RoleCode, 'ADMINISTRADOR'>
  studentId: null
  teacherId: null
  registration: null
}
type SecretaryUser = UserBase & {
  role: Extract<RoleCode, 'SECRETARIA'>
  studentId: null
  teacherId: null
  registration: null
}
type User = StudentUser | TutorUser | ReviewerUser | AdministratorUser | SecretaryUser
type ReviewParticipant = { assignmentType: string; reviewer: string; decision: string; decidedAt: string | null }
import { projectTimelineState, timelineSteps, timelineToneLabels, type DefenseSchedules } from './timeline'
type TutorAssignment = {
  id: string
  projectId: string
  code: string
  title: string
  description: string
  generalObjective: string
  management: string
  modality: string
  phase: string
  phaseCode: string
  status: string
  statusCode?: string
  defenses: DefenseSchedules
  students: string
  registrations: string
  requestedAt: string
  respondedAt: string | null
  profile: { documentId: string; type: string; versionId: string | null; filename: string | null; version: number | null; uploadedAt: string | null } | null
  reviewId: string | null
  reviewDecision: 'PENDIENTE' | 'APROBADO' | 'OBSERVADO' | 'RECHAZADO' | null
  reviewDocumentType?: string | null
  canReviewProfile: boolean
  formAvailableFrom: string | null
  teamReviews: ReviewParticipant[]
}
type AppNotification = {
  id: string
  projectId: string | null
  type: string
  title: string
  message: string
  link: string | null
  role: RoleCode
  readAt: string | null
  createdAt: string
}
type NotificationDestination = '/student' | '/student/proponer-tutor' | '/documentos' | '/tutor' | '/tutor/invitaciones' | '/tutor/proyectos' | '/tutor/defensas-privada' | '/tutor/defensas-publica' | '/revisor' | '/revisor/pendientes' | '/revisor/completados' | '/revisor/defensas-privada' | '/revisor/defensas-publica' | '/admin' | '/admin/nuevos-proyectos' | '/admin/revisiones-por-iniciar' | '/admin/nuevos-docentes' | '/admin/solicitudes-registro' | '/admin/configuracion' | '/daap' | '/daap/pendientes' | '/daap/revisados' | '/secretaria'
type NotificationTarget = { destination: NotificationDestination; projectId: string | null; type: string }
type TutorDashboard = {
  user: TutorUser
  invitations: TutorAssignment[]
  projects: TutorAssignment[]
  notifications: AppNotification[]
  unreadCount: number
}
type ReviewerObservation = { id: string; number: number; detail: string; status: string }
type ReviewerReview = {
  id: string
  roundId: string
  assignmentId: string
  assignmentType: 'REVISOR_1' | 'REVISOR_2' | 'DAAP'
  projectId: string
  code: string
  title: string
  description: string
  generalObjective: string
  management: string
  modality: string
  phase: string
  phaseCode: string
  status: string
  statusCode?: string
  defenses: DefenseSchedules
  students: string
  registrations: string
  roundNumber: number
  requestedAt: string
  closedAt: string | null
  decision: 'PENDIENTE' | 'APROBADO' | 'OBSERVADO' | 'RECHAZADO'
  generalComment: string | null
  decidedAt: string | null
  assignmentActive: boolean
  canSubmit: boolean
  formAvailableFrom: string | null
  profile: { documentId: string; type: string; versionId: string; filename: string; version: number; uploadedAt: string }
  observations: ReviewerObservation[]
  teamReviews: ReviewParticipant[]
}
type ReviewerDashboard = {
  user: ReviewerUser
  summary: { pending: number; completed: number }
  pendingReviews: ReviewerReview[]
  completedReviews: ReviewerReview[]
  defenseProjects: { projectId: string; code: string; title: string; phase: string; phaseCode: string; status: string; statusCode?: string; students: string; defenses: DefenseSchedules }[]
  notifications: AppNotification[]
  unreadCount: number
}
type AdminProject = {
  id: string
  code: string
  title: string
  students: string
  tutor: string
  tutorStatus: 'CONFIRMADA' | 'PENDIENTE' | 'SIN_ASIGNAR'
  management: string
  modality: string
  phaseCode: string
  phase: string
  statusCode: string
  status: string
  defenses?: DefenseSchedules
  isFinal: boolean
  registeredAt: string
  pendingReviews: number
  reviewerCount: number
  reviewRoundCount: number
  canStartInitialReview: boolean
}
type AdminDashboard = {
  user: AdministratorUser
  summary: { total: number; registered: number; inReview: number; observed: number; pendingReviewStarts: number; newTeachers: number; pendingRegistrations: number }
  statuses: { code: string; name: string }[]
  projects: AdminProject[]
  pendingReviewStarts: AdminProject[]
  newTeachers: PendingTeacher[]
}
type AdminDefenseProject = {
  projectId: string
  code: string
  title: string
  students: string
  phase: string
  status: string
  registeredAt: string
  scheduledAt: string | null
  location: string | null
  documentUploaded: boolean
  daapStatus?: string | null
  isClosed: boolean
}
type AdminCalendarDefense = { projectId: string; code: string; title: string; students: string; type: 'PRIVADA' | 'PUBLICA'; scheduledAt: string; location: string; concluded: boolean }
type AdminDefensesResponse = { type: 'PRIVADA' | 'PUBLICA'; projects: AdminDefenseProject[] }
type PendingTeacher = { id: string; firstName: string; lastName: string; fullName: string; email: string; createdAt: string; confirmedAt: string }
type AdminUser = {
  id: string
  firstName: string
  lastName: string
  fullName: string
  email: string
  phone: string
  active: boolean
  createdAt: string
  lastAccessAt: string | null
  roles: RoleCode[]
  careerId: string | null
  career: string
  studentId: string | null
  registration: string | null
  teacherId: string | null
  teacherCode: string | null
  specialty: string | null
  relatedProjects: number
}
type AdminUsersResponse = {
  users: AdminUser[]
  summary: { total: number; active: number; students: number; staff: number }
  roles: { code: RoleCode; name: string }[]
  careers: { id: string; code: string; name: string }[]
}
type ProjectCatalog = {
  managements: { id: string; code: string; name: string; careerId: string }[]
  modalities: { id: string; code: string; name: string; careerId: string }[]
  students: { id: string; name: string; registration: string | null; careerId: string; career: string }[]
}
type AdminStaff = { id: string; name: string; email: string; roles: ('TUTOR' | 'REVISOR' | 'DAAP')[] }
type AdminAssignment = {
  id: string
  type: 'TUTOR' | 'REVISOR_1' | 'REVISOR_2' | 'DAAP'
  active: boolean
  teacherId: string
  teacher: string
  email: string
  assignedAt: string
  finishedAt: string | null
  respondedAt: string | null
  reason: string | null
}
type AdminProjectDetail = {
  project: Omit<AdminProject, 'students' | 'tutor' | 'tutorStatus' | 'isFinal' | 'pendingReviews' | 'reviewRoundCount' | 'canStartInitialReview'> & { description: string; generalObjective: string; defenses: DefenseSchedules }
  students: { name: string; registration: string }[]
  staff: AdminStaff[]
  assignments: AdminAssignment[]
  profiles: { documentId: string; versionId: string; version: number; filename: string; uploadedAt: string; size: number }[]
  rounds: { id: string; number: number; version: number; documentType: 'PERFIL_PROYECTO' | 'DOCUMENTO_PRIVADO' | 'DOCUMENTO_PUBLICO'; requestedAt: string; closedAt: string | null; isDaap: boolean; reviews: { id: string; decision: string; decidedAt: string | null; comment: string | null; assignmentType: string; reviewer: string; openObservations: number }[] }[]
  statuses: { code: string; name: string }[]
  phases: { code: string; name: string }[]
  closure: { eligible: boolean; roundNumber: number | null; reason: string | null }
  cancellation: { reason: string; detail: string; cancelledAt: string } | null
}
type SessionResponse = { user: User }
type NotificationsResponse = { notifications: AppNotification[]; unreadCount: number; newCount: number; nextCursor: string | null; asOf: string }

type Option = { id: string; codigo: string; nombre: string }
type Tutor = { id: string; name: string }
type Project = {
  id: string
  code: string
  title: string
  description: string
  generalObjective: string
  management: string
  modality: string
  phase: string
  phaseCode: string | null
  status: string
  statusCode: string
  registeredAt: string
  needsTutorProposal: boolean
  tutorInvitationPending: boolean
  defenses: DefenseSchedules
}
type ProjectRejectionReason = {
  reviewer: string
  roundNumber: number
  sourceVersion: number
  comment: string | null
  observations: { number: number; detail: string }[]
}
type Bootstrap = {
  user: StudentUser
  managements: Option[]
  modalities: Option[]
  tutors: Tutor[]
  project: Project | null
  rejectionReasons: ProjectRejectionReason[]
  reviewProgress: { type: 'TUTOR' | 'REVISOR_1' | 'REVISOR_2' | 'DAAP'; decision: string }[]
}
type DocumentVersion = {
  id: string
  number: number
  filename: string
  mimeType: string
  size: number
  uploadedAt: string
  comment: string | null
}
type StudentDocument = {
  id: string
  projectId: string
  projectCode: string
  name: string
  type: string
  phase: string
  status: string
  reviewInProgress: boolean
  canUploadVersion: boolean
  createdAt: string
  totalVersions: number
  latest: DocumentVersion | null
  versions: DocumentVersion[]
  observations: StudentObservation[]
  lastRoundReviews: {
    id: string
    role: string
    reviewer: string
    decision: string
    generalComment: string | null
    observations: { number: number; detail: string; status: string; responseVersion: number | null }[]
    attachment: { filename: string; size: number; downloadUrl: string } | null
  }[]
}
type StudentObservation = {
  id: string
  number: number
  detail: string
  status: 'ABIERTA' | 'RESPONDIDA' | 'CERRADA'
  response: string | null
  respondedAt: string | null
  roundNumber: number
  sourceVersion: number
  responseVersion: number | null
  reviewer: string
}
type OverviewTutor = {
  name: string
  status: 'CONFIRMADO' | 'PROPUESTO'
  assignedAt: string
}
type OverviewProfile = {
  documentId: string
  name: string
  versionId: string | null
  version: number | null
  filename: string | null
  size: number | null
  uploadedAt: string | null
}
type OverviewHistory = {
  changedAt: string
  status: string | null
  phase: string | null
  reason: string | null
}
type StudentOverview = {
  project: Project | null
  tutor: OverviewTutor | null
  objectives: { number: number; description: string }[]
  profile: OverviewProfile | null
  history: OverviewHistory[]
}

function PushToast({ notification, onClose, onOpen }: { notification: AppNotification; onClose: () => void; onOpen: () => void }) {
  return <aside aria-live="polite" className="push-toast"><div><span className={`notification-role-badge role-${notification.role.toLowerCase()}`}>{roleLabel(notification.role)}</span><strong>{notification.title}</strong><p>{notification.message}</p></div><div><button className="text-button" onClick={onOpen} type="button">Ver</button><button aria-label="Cerrar aviso" className="push-toast-close" onClick={onClose} type="button">×</button></div></aside>
}

function notificationDestination(notification: AppNotification, activeRole: RoleCode): NotificationDestination {
  const { link } = notification
  const fallback = ({ ESTUDIANTE: '/student', TUTOR: '/tutor', REVISOR: '/revisor', ADMINISTRADOR: '/admin', DAAP: '/daap', SECRETARIA: '/secretaria' } as Partial<Record<RoleCode, NotificationDestination>>)[activeRole] ?? '/student'
  const normalized = link === '/tutor/projects' ? '/tutor/proyectos'
    : link === '/reviewer/reviews' ? '/revisor/pendientes'
    : link === '/student/documents' ? '/documentos'
    : link?.startsWith('/proyectos/') ? notification.type === 'REVISION' ? '/documentos' : '/student'
    : link === '/tutor' && ['REVISION_TUTOR_ASIGNADA', 'REVISION_TUTOR_REASIGNADA', 'DEFENSA_PRIVADA_ASIGNADA', 'DEFENSA_PUBLICA_ASIGNADA'].includes(notification.type) ? '/tutor/proyectos'
    : link
  const destinations: NotificationDestination[] = ['/student', '/student/proponer-tutor', '/documentos', '/tutor', '/tutor/invitaciones', '/tutor/proyectos', '/tutor/defensas-privada', '/tutor/defensas-publica', '/revisor', '/revisor/pendientes', '/revisor/completados', '/revisor/defensas-privada', '/revisor/defensas-publica', '/admin', '/admin/nuevos-proyectos', '/admin/revisiones-por-iniciar', '/admin/nuevos-docentes', '/admin/solicitudes-registro', '/admin/configuracion', '/daap', '/daap/pendientes', '/daap/revisados', '/secretaria']
  if (!destinations.includes(normalized as NotificationDestination)) return fallback
  const destination = normalized as NotificationDestination
  const destinationRole = destination.startsWith('/tutor') ? 'TUTOR' : destination.startsWith('/revisor') ? 'REVISOR' : destination.startsWith('/admin') ? 'ADMINISTRADOR' : destination.startsWith('/daap') ? 'DAAP' : destination.startsWith('/secretaria') ? 'SECRETARIA' : 'ESTUDIANTE'
  return destinationRole === activeRole ? destination : fallback
}

function Icon({ name }: { name: IconName }) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 1.8,
    viewBox: '0 0 24 24',
  }

  const paths: Record<IconName, ReactNode> = {
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-2.4 7-2.4 9h16.8c0-2-2.4-2-2.4-9" /><path d="M10 21h4" /></>,
    check: <><circle cx="12" cy="12" r="8.5" /><path d="m8.3 12.1 2.35 2.35 5.1-5.1" /></>,
    chevron: <path d="m8.5 10 3.5 3.5 3.5-3.5" />,
    clipboard: <><rect x="5" y="5" width="14" height="15" rx="2" /><path d="M9 5V3.8h6V5M9 10h6M9 14h4.25" /></>,
    dashboard: <><rect x="4" y="4" width="6.5" height="6.5" rx="1" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" /></>,
    download: <><path d="M12 4v10M8 10l4 4 4-4" /><path d="M5 18v2h14v-2" /></>,
    exit: <><path d="M10 5H6.75A1.75 1.75 0 0 0 5 6.75v10.5C5 18.22 5.78 19 6.75 19H10" /><path d="M13 8l4 4-4 4M8 12h9" /></>,
    eye: <><path d="M2.8 12s3.25-5 9.2-5 9.2 5 9.2 5-3.25 5-9.2 5-9.2-5-9.2-5Z" /><circle cx="12" cy="12" r="2.2" /></>,
    eyeOff: <><path d="M2.8 12s3.25-5 9.2-5 9.2 5 9.2 5-3.25 5-9.2 5-9.2-5-9.2-5Z" /><circle cx="12" cy="12" r="2.2" /><path d="m4 4 16 16" /></>,
    file: <><path d="M6.5 3.5h7l4 4v12a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 5.5 19.5V5a1.5 1.5 0 0 1 1-1.5Z" /><path d="M13.5 3.5v4h4M8.5 12h7M8.5 15.5h5" /></>,
    lock: <><rect x="5" y="10" width="14" height="10" rx="2" /><path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    trash: <><path d="M4.5 7h15M9.5 7V5.2h5V7M7.5 7l.7 12h7.6l.7-12M10 10.5v5M14 10.5v5" /></>,
    upload: <><path d="M12 15V4M8 8l4-4 4 4" /><path d="M5 14.5V19h14v-4.5" /></>,
    user: <><circle cx="12" cy="8" r="3.25" /><path d="M5 20c.55-3.56 3.1-5.35 7-5.35s6.45 1.79 7 5.35" /></>,
  }

  return <svg aria-hidden="true" {...common}>{paths[name]}</svg>
}

function BrandLogo({ className = 'brand-logo' }: { className?: string }) {
  return <img alt="Universidad Privada del Valle" className={className} height="447" src="/univalle-logo.png" width="447" />
}

function PortalBrand() {
  return <div className="student-brand"><BrandLogo /><strong>Seguimiento de Titulación ISI</strong></div>
}

function roleLabel(role: RoleCode) {
  if (role === 'ADMINISTRADOR') return 'Administración'
  if (role === 'ESTUDIANTE') return 'Estudiante'
  if (role === 'DAAP') return 'DAAP'
  if (role === 'SECRETARIA') return 'Secretaría'
  return role[0] + role.slice(1).toLowerCase()
}

function RoleSwitcher({ user, isSwitching, onRoleChange }: { user: User; isSwitching: boolean; onRoleChange: (role: RoleCode) => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false)
  const roles = [...new Set(user.roles.length > 0 ? user.roles : [user.role])]

  if (roles.length === 1) return <span className={`role-single-badge role-${user.role.toLowerCase()}`}>{roleLabel(user.role)}</span>

  return <div className={isOpen ? 'role-switcher is-open' : 'role-switcher'}>
    <button aria-expanded={isOpen} aria-haspopup="menu" aria-label={`Cambiar vista, rol activo: ${roleLabel(user.role)}`} className="role-switcher-trigger" disabled={isSwitching} onClick={() => setIsOpen((open) => !open)} type="button">
      <span className={`active-role-label role-${user.role.toLowerCase()}`}>{roleLabel(user.role)}</span><Icon name="chevron" />
    </button>
    <div aria-label="Vistas disponibles" className="role-switcher-menu">
      <p>Cambiar rol</p>
      {roles.map((role) => <button aria-current={role === user.role ? 'page' : undefined} className={`role-option role-${role.toLowerCase()}${role === user.role ? ' is-active' : ''}`} disabled={isSwitching || role === user.role} key={role} onClick={() => { setIsOpen(false); void onRoleChange(role) }} type="button"><span className="role-option-color" /><span><strong>{roleLabel(role)}</strong></span>{role === user.role && <em>Actual</em>}</button>)}
    </div>
  </div>
}

function NotificationHistory({ onClose, onOpen, onMarkRead }: { onClose: () => void; onOpen: (notification: AppNotification) => Promise<void>; onMarkRead: (id: string) => Promise<void> }) {
  const [items, setItems] = useState<AppNotification[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  async function load(before?: string) {
    setBusy(true); setError('')
    try {
      const result = await api<NotificationsResponse>(`/api/notifications${before ? `?before=${encodeURIComponent(before)}` : ''}`)
      setItems((current) => before ? [...current, ...result.notifications.filter((item) => !current.some((old) => old.id === item.id))] : result.notifications)
      setCursor(result.nextCursor)
    } catch { setError('No se pudo recuperar el historial. Intenta nuevamente cuando tengas conexión.') }
    finally { setBusy(false) }
  }
  useEffect(() => { void load() }, [])
  async function markRead(id: string) {
    try {
      await onMarkRead(id)
      setItems((current) => current.map((item) => item.id === id ? { ...item, readAt: new Date().toISOString() } : item))
    } catch { setError('No fue posible actualizar la notificación.') }
  }
  return <Modal className="notification-history-dialog" label="Historial de notificaciones" onClose={onClose}>
    <div className="mobile-menu-heading"><strong>Historial de notificaciones</strong><button aria-label="Cerrar historial" onClick={onClose} type="button">×</button></div>
    <div className="notification-history-list">{items.map((item) => <div className="notification-history-row" key={item.id}><button className={item.readAt ? 'notification-popover-item' : 'notification-popover-item is-unread'} onClick={() => { onClose(); void onOpen(item) }} type="button"><span className={`notification-role-badge role-${item.role.toLowerCase()}`}>{roleLabel(item.role)}</span><strong>{item.title}</strong><small>{item.message}</small><small>{formatDate(item.createdAt)} · {item.readAt ? 'Leída' : 'Sin leer'}</small></button>{!item.readAt && <button className="text-button" onClick={() => void markRead(item.id)} type="button">Marcar como leída</button>}</div>)}</div>
    {!busy && !items.length && !error && <p>No tienes notificaciones.</p>}
    {error && <p role="alert">{error}</p>}
    {(busy || cursor || error) && <button className="secondary-button" disabled={busy} onClick={() => void load(cursor ?? undefined)} type="button">{busy ? 'Cargando…' : error ? 'Reintentar' : 'Cargar anteriores'}</button>}
  </Modal>
}

function SessionActions({ user, notifications, unreadCount, newCount, onOpen, isSwitching, onRoleChange, onNotificationClick, onMarkRead }: { user: User; notifications: AppNotification[]; unreadCount: number; newCount: number; onOpen: () => void; isSwitching: boolean; onRoleChange: (role: RoleCode) => Promise<void>; onNotificationClick: (notification: AppNotification) => Promise<void>; onMarkRead: (id: string) => Promise<void> }) {
  const [isNotificationOpen, setIsNotificationOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const notificationMenuRef = useRef<HTMLDivElement>(null)
  const initials = user.fullName.split(' ').filter(Boolean).slice(0, 2).map((name) => name[0]).join('').toUpperCase() || 'U'

  useEffect(() => {
    if (!isNotificationOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!notificationMenuRef.current?.contains(event.target as Node)) setIsNotificationOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsNotificationOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isNotificationOpen])

  return <div className="session-info">
    <div className={isNotificationOpen ? 'notification-menu is-open' : 'notification-menu'} ref={notificationMenuRef}>
      <button aria-expanded={isNotificationOpen} aria-haspopup="menu" aria-label="Ver notificaciones" className="notification-bell" onClick={() => { if (!isNotificationOpen) onOpen(); setIsNotificationOpen((open) => !open) }} type="button"><Icon name="bell" />{newCount > 0 && <b key={newCount}>{newCount > 9 ? '9+' : newCount}</b>}</button>
      <div aria-label="Notificaciones" className="notification-popover">
        <div><strong>Notificaciones</strong><span>{unreadCount > 0 ? `${unreadCount} sin leer` : 'Todo al día'}</span></div>
        {notifications.length === 0 ? <p className="notification-empty">No tienes notificaciones.</p> : notifications.slice(0, 6).map((notification) => <button className={notification.readAt ? 'notification-popover-item' : 'notification-popover-item is-unread'} key={notification.id} onClick={() => { setIsNotificationOpen(false); void onNotificationClick(notification) }} type="button"><span className={`notification-role-badge role-${notification.role.toLowerCase()}`}>{roleLabel(notification.role)}</span><strong>{notification.title}</strong><small>{notification.message}</small></button>)}
        <button className="text-button" onClick={() => { setIsNotificationOpen(false); setHistoryOpen(true) }} type="button">Ver historial completo</button>
      </div>
    </div>
    {historyOpen && <NotificationHistory onClose={() => setHistoryOpen(false)} onMarkRead={onMarkRead} onOpen={onNotificationClick} />}
    <PwaControls key={user.id} userId={user.id} />
    <RoleSwitcher isSwitching={isSwitching} onRoleChange={onRoleChange} user={user} />
    <span className="student-avatar">{initials}</span><span><strong>{user.fullName}</strong>{user.career && user.career !== "Sin carrera asignada" && <small>{user.career}</small>}</span>
  </div>
}

function LoginView({ onAuthenticated, onPasswordReset }: { onAuthenticated: () => Promise<void>; onPasswordReset: () => void }) {
  const [view, setView] = useState<'login' | 'signup' | 'confirmation-pending' | 'approval-pending' | 'role-assignment-pending' | 'password-recovery' | 'password-reset'>('login')
  useEffect(() => { window.scrollTo(0, 0) }, [view])
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [registerEmail, setRegisterEmail] = useState('')
  const [registerPassword, setRegisterPassword] = useState('')
  const [registerConfirmPassword, setRegisterConfirmPassword] = useState('')
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState('')
  const [passwordResetToken, setPasswordResetToken] = useState('')
  const [careerId, setCareerId] = useState('')
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState('')
  const [careers, setCareers] = useState<RegistrationCareer[]>([])
  const [showPassword, setShowPassword] = useState(false)
  const [showRegisterPassword, setShowRegisterPassword] = useState(false)
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isStudentRegistration = /^[^\s@]+@est\.univalle\.edu$/i.test(registerEmail.trim())

  useEffect(() => {
    const resetToken = new URLSearchParams(window.location.search).get('resetToken')
    if (!resetToken) return

    setPasswordResetToken(resetToken)
    setMessage('')
    setView('password-reset')
    const url = new URL(window.location.href)
    url.searchParams.delete('resetToken')
    window.history.replaceState({}, '', url)
  }, [])

  useEffect(() => {
    const confirmToken = new URLSearchParams(window.location.search).get('confirmToken')
    if (!confirmToken) return

    void api<{ message: string; autoLogin?: boolean }>('/api/auth/confirm-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: confirmToken }),
    }).then(async (result) => {
      if (result.autoLogin) {
        await onAuthenticated()
        return
      }

      setView('login')
      setMessage(result.message)
    }).catch((error) => {
      setView('login')
      setMessage(error instanceof Error ? error.message : 'El enlace de confirmación no es válido.')
    }).finally(() => {
      const url = new URL(window.location.href)
      url.searchParams.delete('confirmToken')
      window.history.replaceState({}, '', url)
    })
  }, [onAuthenticated])

  useEffect(() => {
    if (view !== 'signup' || careers.length > 0) return
    void api<{ careers: RegistrationCareer[] }>('/api/auth/register-options')
      .then((result) => setCareers(result.careers))
      .catch(() => setMessage('No fue posible cargar las carreras disponibles. Intenta nuevamente.'))
  }, [view, careers.length])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!identifier.trim() || !password) {
      setMessage('Ingresa tu correo institucional y tu contraseña para continuar.')
      return
    }

    setMessage('')
    setIsSubmitting(true)
    try {
      await api('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, remember }),
      })
      await onAuthenticated()
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'No fue posible iniciar sesión.'
      if (/Administración debe asignarte un rol/i.test(errorMessage)) {
        setPendingConfirmationEmail(identifier.trim().toLowerCase())
        setView('role-assignment-pending')
      }
      setMessage(errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  function resetRegistration() {
    setFirstName('')
    setLastName('')
    setRegisterEmail('')
    setRegisterPassword('')
    setRegisterConfirmPassword('')
    setCareerId('')
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = registerEmail.trim().toLowerCase()
    const isStudent = /^[^\s@]+@est\.univalle\.edu$/i.test(email)
    const isTeacher = /^[^\s@]+@univalle\.edu$/i.test(email)
    if (firstName.trim().length < 2 || lastName.trim().length < 2) {
      setMessage('Ingresa nombres y apellidos de al menos 2 caracteres.')
      return
    }
    if (!isStudent && !isTeacher) {
      setMessage('Usa @est.univalle.edu para estudiantes o @univalle.edu para docentes.')
      return
    }
    if (isStudent && !careerId) {
      setMessage('Selecciona tu carrera para crear tu perfil de estudiante.')
      return
    }
    if (registerPassword.length < 8) {
      setMessage('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (registerPassword !== registerConfirmPassword) {
      setMessage('Las contraseñas no coinciden.')
      return
    }

    setMessage('')
    setIsSubmitting(true)
    try {
      const result = await api<{ message: string; pendingApproval?: boolean }>('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email,
          password: registerPassword,
          confirmPassword: registerConfirmPassword,
          careerId: isStudent ? careerId : undefined,
        }),
      })
      resetRegistration()
      setPendingConfirmationEmail(email)
      setView(result.pendingApproval ? 'approval-pending' : 'confirmation-pending')
      setMessage(result.pendingApproval ? '' : result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible crear la cuenta.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function resendConfirmation() {
    if (!pendingConfirmationEmail) return
    setIsSubmitting(true)
    try {
      const result = await api<{ message: string }>('/api/auth/resend-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: pendingConfirmationEmail }),
      })
      setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible reenviar el correo de confirmación.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function requestPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const email = recoveryEmail.trim().toLowerCase()
    if (!email) {
      setMessage('Ingresa tu correo institucional para continuar.')
      return
    }

    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string; emailUnavailable?: boolean }>('/api/auth/request-password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible solicitar el cambio de contraseña.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!passwordResetToken) {
      setMessage('El enlace para cambiar la contraseña no es válido.')
      return
    }
    if (newPassword.length < 8) {
      setMessage('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (newPassword !== newPasswordConfirmation) {
      setMessage('Las contraseñas no coinciden.')
      return
    }

    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: passwordResetToken, password: newPassword, confirmPassword: newPasswordConfirmation }),
      })
      setPasswordResetToken('')
      setNewPassword('')
      setNewPasswordConfirmation('')
      onPasswordReset()
      setView('login')
      setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible cambiar la contraseña.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="form-panel" id="inicio" aria-label="Inicio de sesión">
        <div className="form-wrapper">
          <div className="login-brand"><BrandLogo /><h1>Seguimiento de Titulación ISI</h1></div>
          <header className="form-heading" key={`heading-${view}`}>
            <h2>{view === 'signup' ? 'Crea tu cuenta' : view === 'confirmation-pending' ? 'Confirma tu correo' : view === 'approval-pending' ? 'Solicitud enviada' : view === 'role-assignment-pending' ? 'Roles pendientes' : view === 'password-recovery' ? 'Recupera tu acceso' : view === 'password-reset' ? 'Nueva contraseña' : 'Bienvenido'}</h2>
            {(view === 'signup' || view === 'password-recovery') && <p>{view === 'signup' ? 'Usa tu correo institucional.' : 'Te enviaremos un enlace a tu correo institucional.'}</p>}
          </header>

          {view === 'approval-pending' ? (
            <section className="confirmation-pending role-assignment-pending" aria-live="polite">
              <span className="confirmation-icon"><Icon name="check" /></span>
              <h3>Pendiente de aprobación por Administración</h3>
              <p>Tu solicitud de registro para <strong>{pendingConfirmationEmail}</strong> fue enviada.</p>
              <p className="confirmation-tip">Podrás iniciar sesión cuando Administración la apruebe.</p>
              <button className="text-button" onClick={() => { setMessage(''); setView('login') }} type="button">Volver a iniciar sesión</button>
            </section>
          ) : view === 'confirmation-pending' ? (
            <section className="confirmation-pending" aria-live="polite">
              <span className="confirmation-icon"><Icon name="check" /></span>
              <h3>Esperando confirmación por email</h3>
              <p>Enviamos un enlace a <strong>{pendingConfirmationEmail}</strong>. Revisa tu bandeja de entrada y la carpeta de correo no deseado.</p>
              <p className="confirmation-tip">El enlace vence en 24 horas. Hasta confirmarlo, no podrás iniciar sesión.</p>
              <button className="submit-button" disabled={isSubmitting} onClick={() => void resendConfirmation()} type="button"><span>{isSubmitting ? 'Reenviando…' : 'Reenviar correo'}</span><Icon name="arrow" /></button>
              <button className="text-button" disabled={isSubmitting} onClick={() => { setMessage(''); setView('login') }} type="button">Volver a iniciar sesión</button>
              <p className={message ? 'form-message is-visible' : 'form-message'}>{message}</p>
            </section>
          ) : view === 'role-assignment-pending' ? (
            <section className="confirmation-pending role-assignment-pending" aria-live="polite">
              <span className="confirmation-icon"><Icon name="user" /></span>
              <h3>Aún no tienes roles asignados</h3>
              <p>El correo <strong>{pendingConfirmationEmail}</strong> ya fue confirmado. Administración recibió una notificación para asignarte el rol de Tutor, Revisor o ambos.</p>
              <p className="confirmation-tip">Cuando Administración complete la asignación, podrás ingresar con estas mismas credenciales.</p>
              <button className="text-button" disabled={isSubmitting} onClick={() => { setMessage(''); setView('login') }} type="button">Volver a iniciar sesión</button>
            </section>
          ) : view === 'password-recovery' ? (
            <form key="recovery" onSubmit={requestPasswordReset} noValidate>
              <label className="field-label" htmlFor="recovery-email">Correo institucional</label>
              <div className="input-shell"><Icon name="user" /><input autoComplete="email" disabled={isSubmitting} id="recovery-email" onChange={(event) => setRecoveryEmail(event.target.value)} placeholder="nombre@univalle.edu" type="email" value={recoveryEmail} /></div>
              <p className="registration-note">Si el correo tiene una cuenta activa, recibirás el enlace.</p>
              <button className="submit-button" disabled={isSubmitting} type="submit"><span>{isSubmitting ? 'Enviando enlace…' : 'Enviar enlace'}</span><Icon name="arrow" /></button>
              <button className="text-button" disabled={isSubmitting} onClick={() => { setMessage(''); setView('login') }} type="button">Volver a iniciar sesión</button>
              <p aria-live="polite" className={message ? 'form-message is-visible' : 'form-message'}>{message}</p>
            </form>
          ) : view === 'password-reset' ? (
            <form key="reset" onSubmit={resetPassword} noValidate>
              <label className="field-label" htmlFor="new-password">Nueva contraseña</label>
              <div className="input-shell"><Icon name="lock" /><input autoComplete="new-password" disabled={isSubmitting} id="new-password" onChange={(event) => setNewPassword(event.target.value)} placeholder="Mínimo 8 caracteres" type={showResetPassword ? 'text' : 'password'} value={newPassword} /><button aria-label={showResetPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="icon-button" onClick={() => setShowResetPassword((visible) => !visible)} type="button"><Icon name={showResetPassword ? 'eyeOff' : 'eye'} /></button></div>
              <label className="field-label" htmlFor="new-password-confirmation">Confirmar nueva contraseña</label>
              <div className="input-shell"><Icon name="lock" /><input autoComplete="new-password" disabled={isSubmitting} id="new-password-confirmation" onChange={(event) => setNewPasswordConfirmation(event.target.value)} type={showResetPassword ? 'text' : 'password'} value={newPasswordConfirmation} /></div>
              <button className="submit-button" disabled={isSubmitting} type="submit"><span>{isSubmitting ? 'Actualizando…' : 'Actualizar contraseña'}</span><Icon name="arrow" /></button>
              <button className="text-button" disabled={isSubmitting} onClick={() => { setPasswordResetToken(''); onPasswordReset(); setView('login') }} type="button">Volver a iniciar sesión</button>
              <p aria-live="polite" className={message ? 'form-message is-visible' : 'form-message'}>{message}</p>
            </form>
          ) : view === 'signup' ? (
            <form key="signup" onSubmit={handleRegister} noValidate>
              <label className="field-label" htmlFor="first-name">Nombres</label>
              <div className="input-shell"><Icon name="user" /><input autoComplete="given-name" disabled={isSubmitting} id="first-name" onChange={(event) => setFirstName(event.target.value)} type="text" value={firstName} /></div>
              <label className="field-label" htmlFor="last-name">Apellidos</label>
              <div className="input-shell"><Icon name="user" /><input autoComplete="family-name" disabled={isSubmitting} id="last-name" onChange={(event) => setLastName(event.target.value)} type="text" value={lastName} /></div>
              <label className="field-label" htmlFor="register-email">Correo institucional</label>
              <div className="input-shell"><Icon name="user" /><input autoComplete="username" disabled={isSubmitting} id="register-email" onChange={(event) => setRegisterEmail(event.target.value)} placeholder="nombre@univalle.edu" type="email" value={registerEmail} /></div>
              <p className="registration-note">Estudiantes: <b>@est.univalle.edu</b>. Docentes: <b>@univalle.edu</b> (Administración asignará tus roles).</p>
              {isStudentRegistration && <><label className="field-label" htmlFor="register-career">Carrera</label><div className={careerId ? 'career-select is-selected' : 'career-select'}><span aria-hidden="true" className="career-select-badge">{careerId ? careers.find((career) => career.id === careerId)?.code ?? 'OK' : 'UV'}</span><select disabled={isSubmitting} id="register-career" onChange={(event) => setCareerId(event.target.value)} value={careerId}><option value="">Selecciona tu carrera</option>{careers.map((career) => <option key={career.id} value={career.id}>{career.code} · {career.name}</option>)}</select><Icon name="chevron" /></div></>}
              <label className="field-label" htmlFor="register-password">Contraseña</label>
              <div className="input-shell"><Icon name="lock" /><input autoComplete="new-password" disabled={isSubmitting} id="register-password" onChange={(event) => setRegisterPassword(event.target.value)} placeholder="Mínimo 8 caracteres" type={showRegisterPassword ? 'text' : 'password'} value={registerPassword} /><button aria-label={showRegisterPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="icon-button" onClick={() => setShowRegisterPassword((visible) => !visible)} type="button"><Icon name={showRegisterPassword ? 'eyeOff' : 'eye'} /></button></div>
              <label className="field-label" htmlFor="register-confirm-password">Confirmar contraseña</label>
              <div className="input-shell"><Icon name="lock" /><input autoComplete="new-password" disabled={isSubmitting} id="register-confirm-password" onChange={(event) => setRegisterConfirmPassword(event.target.value)} type={showRegisterPassword ? 'text' : 'password'} value={registerConfirmPassword} /></div>
              <button className="submit-button" disabled={isSubmitting} type="submit"><span>{isSubmitting ? 'Creando cuenta…' : 'Crear cuenta'}</span><Icon name="arrow" /></button>
              <button className="text-button" disabled={isSubmitting} onClick={() => { resetRegistration(); setMessage(''); setView('login') }} type="button">Ya tengo una cuenta</button>
              <p aria-live="polite" className={message ? 'form-message is-visible' : 'form-message'}>{message}</p>
            </form>
          ) : <form key="login" onSubmit={handleSubmit} noValidate>
              <label className="field-label" htmlFor="identifier">Correo institucional</label>
              <div className="input-shell"><Icon name="user" /><input autoComplete="username" disabled={isSubmitting} id="identifier" name="identifier" onChange={(event) => setIdentifier(event.target.value)} placeholder="nombre@univalle.edu" type="email" value={identifier} /></div>
              <div className="password-heading"><label className="field-label" htmlFor="password">Contraseña</label><button className="text-button" onClick={() => { setRecoveryEmail(identifier.trim()); setMessage(''); setView('password-recovery') }} type="button">¿Olvidaste tu contraseña?</button></div>
              <div className="input-shell"><Icon name="lock" /><input autoComplete="current-password" disabled={isSubmitting} id="password" name="password" onChange={(event) => setPassword(event.target.value)} type={showPassword ? 'text' : 'password'} value={password} /><button aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} className="icon-button" onClick={() => setShowPassword((visible) => !visible)} type="button"><Icon name={showPassword ? 'eyeOff' : 'eye'} /></button></div>
              <label className="remember-option"><input checked={remember} disabled={isSubmitting} onChange={(event) => setRemember(event.target.checked)} type="checkbox" /><span>Recordarme</span></label>
              <button className="submit-button" disabled={isSubmitting} type="submit"><span>{isSubmitting ? 'Verificando acceso…' : 'Iniciar sesión'}</span><Icon name="arrow" /></button>
              <button className="text-button" disabled={isSubmitting} onClick={() => { setMessage(''); setView('signup') }} type="button">Crear cuenta</button>
              <p aria-live="polite" className={message ? 'form-message is-visible' : 'form-message'}>{message}</p>
            </form>}
        </div>
      </section>
    </main>
  )
}

function projectStatusPresentation(statusCode: string) {
  if (statusCode === 'PENDIENTE_APROBACION_DAAP') {
    return { tone: 'pending', label: 'Pendiente de aprobación DAAP', message: 'Tu documento para defensa privada está en espera de la aprobación del DAAP.' }
  }
  if (statusCode === 'EN_DOCUMENTO_PRIVADO') {
    return { tone: 'approved', label: 'Documento para defensa privada habilitado', message: 'Tu perfil fue aprobado. Ya puedes subir el documento para defensa privada desde Documentos.' }
  }
  if (['OBSERVADO', 'RECHAZADO'].includes(statusCode)) {
    return { tone: 'rejected', label: 'Rechazado con observaciones', message: 'Tu perfil requiere correcciones. Revisa los motivos indicados por los revisores.' }
  }
  if (statusCode === 'FINALIZADO') {
    return { tone: 'approved', label: 'Proyecto finalizado', message: 'Tu proyecto completó todas las etapas académicas y fue cerrado por Administración.' }
  }
  if (['APROBADO_TECNICO', 'APROBADO_INSTITUCIONAL'].includes(statusCode)) {
    return { tone: 'approved', label: 'Aprobado', message: 'Tu perfil fue aprobado. Puedes consultar el avance de tu proceso desde este portal.' }
  }
  return { tone: 'pending', label: 'Pendiente de revisión', message: 'Tu perfil está en espera de la revisión académica correspondiente.' }
}

function defensePendingMessage(defenses: DefenseSchedules) {
  const pending = [
    { label: 'privada', schedule: defenses.private },
    { label: 'pública', schedule: defenses.public },
  ].filter((item) => item.schedule.available && !item.schedule.scheduledAt && !(item.label === 'privada' && ['PENDIENTE', 'OBSERVADO'].includes(item.schedule.daapStatus ?? '')))
  const missingDocument = pending.filter((item) => !item.schedule.documentUploaded).map((item) => item.label)
  const waiting = pending.filter((item) => item.schedule.documentUploaded).map((item) => `la defensa ${item.label}`)
  return [
    missingDocument.length > 0 ? `Sube tu documento de defensa ${missingDocument.join(' y ')} desde Documentos; después Administración programará la defensa.` : '',
    waiting.length > 0 ? `Falta que Administración asigne fecha, hora y lugar para ${waiting.join(' y ')}.` : '',
  ].filter(Boolean).join(' ')
}

function DefenseScheduleStatus({ defenses, forStudent = false }: { defenses: DefenseSchedules; forStudent?: boolean }) {
  const items = [
    { key: 'private', label: 'Defensa privada', schedule: defenses.private },
    { key: 'public', label: 'Defensa pública', schedule: defenses.public },
  ].filter((item) => item.schedule.available && !item.schedule.scheduledAt)
  if (items.length === 0) return null
  return <section className="defense-schedule-status" aria-label="Programación de defensas">{items.map((item) => <article className={item.schedule.scheduledAt ? 'is-scheduled' : 'is-pending'} key={item.key}><small>{item.label}</small><strong>{item.schedule.scheduledAt ? formatDate(item.schedule.scheduledAt) : 'Fecha, hora y lugar pendientes'}</strong><span>{item.schedule.scheduledAt ? item.schedule.location : item.schedule.daapStatus === 'OBSERVADO' ? forStudent ? 'Rechazado por el DAAP; sube una versión corregida.' : 'Rechazado por el DAAP; el estudiante debe subir una versión corregida.' : item.schedule.daapStatus === 'PENDIENTE' ? 'Pendiente de aprobación DAAP; la defensa se programará después.' : item.schedule.documentUploaded ? 'Administración debe registrar la convocatoria.' : forStudent ? `Sube tu documento de defensa ${item.key === 'private' ? 'privada' : 'pública'} desde Documentos; después Administración programará la defensa.` : `Primero el estudiante debe subir el documento de defensa ${item.key === 'private' ? 'privada' : 'pública'}.`}</span></article>)}</section>
}

const timelineToneIcons = { waiting: '⏳', rejected: '✕', ready: '✓' }

function DefensesCard({ defenses }: { defenses: DefenseSchedules }) {
  const none = 'No asignado'
  const zone = { timeZone: 'America/La_Paz' } as const
  return <section className="defenses-card" aria-label="Defensas"><h3>Defensas</h3>{[{ key: 'private', label: 'Defensa privada', schedule: defenses.private }, { key: 'public', label: 'Defensa pública', schedule: defenses.public }].map(({ key, label, schedule }) => {
    const parsed = schedule.scheduledAt ? new Date(schedule.scheduledAt) : null
    const at = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null
    return <article className={at ? 'is-scheduled' : 'is-pending'} key={key}><strong>{label}</strong><dl><div><dt>Fecha</dt><dd>{at ? new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', ...zone }).format(at) : none}</dd></div><div><dt>Hora</dt><dd>{at ? new Intl.DateTimeFormat('es-BO', { timeStyle: 'short', ...zone }).format(at) : none}</dd></div><div><dt>Lugar</dt><dd>{at && schedule.location ? schedule.location : none}</dd></div></dl></article>
  })}</section>
}

function ProjectPhaseTimeline({ phaseCode, statusCode, defenses, inCard = false, tutorInvitationPending = false }: { phaseCode: string | null | undefined; statusCode: string | undefined; defenses: DefenseSchedules; inCard?: boolean; tutorInvitationPending?: boolean }) {
  const { current, tone } = projectTimelineState({ phaseCode, statusCode, defenses, tutorInvitationPending })
  const Heading = inCard ? 'h3' : 'h2'
  return <section className={`project-phase-timeline${inCard ? ' is-in-card' : ''}`} aria-label="Fases del proyecto"><Heading>Fases de titulación</Heading><ol>{timelineSteps.map((step, index) => <li aria-current={index === current ? 'step' : undefined} className={index < current ? 'is-complete' : index === current ? `is-current is-${tone}` : ''} key={index}><span>{index < current ? '✓' : index + 1}</span><div><strong>{step.label}</strong><small>{index === current && tone !== 'default' ? `${timelineToneIcons[tone]} ${timelineToneLabels[tone]}` : index === current && (index === 2 || index === 5) ? `Pendiente: el estudiante debe subir el documento de defensa ${index === 2 ? 'privada' : 'pública'}` : step.detail}</small></div></li>)}</ol></section>
}

function ExistingProject({ project, message, rejectionReasons, reviewProgress }: { project: Project; message: string; rejectionReasons: ProjectRejectionReason[]; reviewProgress: Bootstrap['reviewProgress'] }) {
  const status = projectStatusPresentation(project.statusCode)
  if (project.statusCode === 'OBSERVADO' && project.phaseCode === 'DOCUMENTO_PRIVADO' && project.defenses.private.daapStatus === 'OBSERVADO') {
    status.label = 'Rechazado por el DAAP'
    status.message = 'El DAAP rechazó tu documento; revisa las observaciones y sube una versión corregida.'
  }
  const isPrivateStage = project.statusCode === 'EN_DOCUMENTO_PRIVADO'
  let defenseGated = false
  if ((isPrivateStage || project.statusCode === 'EN_DOCUMENTO_PUBLICO') && (isPrivateStage ? project.defenses.private : project.defenses.public).documentUploaded) {
    const schedule = isPrivateStage ? project.defenses.private : project.defenses.public
    status.label = isPrivateStage ? 'Documento para defensa privada entregado' : 'Documento final entregado'
    const awaitingScheduling = isPrivateStage && project.defenses.private.daapStatus === 'APROBADO' && !reviewProgress.some((item) => item.type !== 'DAAP')
    // La ronda del tribunal se habilita con la hora de la defensa: antes de ella el formulario está bloqueado.
    defenseGated = Boolean(schedule.scheduledAt) && Date.parse(schedule.scheduledAt as string) > Date.now()
    status.message = defenseGated ? `Defensa ${isPrivateStage ? 'privada' : 'pública'} programada. Tras la defensa, el tutor y los revisores enviarán su evaluación.` : !isPrivateStage && !schedule.scheduledAt ? 'Documento subido; Administración programará la defensa pública.' : awaitingScheduling ? 'Aprobado por el DAAP; Administración programará la defensa.' : 'Documento entregado. Está en revisión del tutor y los revisores.'
  }
  const pending = defenseGated ? [] : reviewProgress.filter((item) => item.decision === 'PENDIENTE').map((item) => item.type === 'TUTOR' ? 'Revisión del tutor' : item.type === 'DAAP' ? 'Aprobación del DAAP' : item.type === 'REVISOR_1' ? 'Revisión del Revisor 1' : 'Revisión del Revisor 2')
  const defensePending = defensePendingMessage(project.defenses)
  // El aviso de defensa ya pide subir el documento: evita repetir la misma instrucción.
  if (defensePending && project.statusCode === 'EN_DOCUMENTO_PRIVADO' && !project.defenses.private.documentUploaded) status.message = 'Tu perfil fue aprobado.'
  if (defensePending && project.statusCode === 'EN_DOCUMENTO_PUBLICO' && !project.defenses.public.documentUploaded) status.message = 'Tu documento de defensa privada fue aprobado.'
  return (
    <>
      <section className={`student-callout project-status-callout is-${status.tone}`}><Icon name="check" /><div><strong>{status.label}</strong><p>{message || status.message}{pending.length > 0 ? ` Falta: ${pending.join(', ')}.` : ''}{defensePending ? ` ${defensePending}` : ''}</p></div></section>
      <ProjectPhaseTimeline phaseCode={project.phaseCode} statusCode={project.statusCode} defenses={project.defenses} tutorInvitationPending={project.tutorInvitationPending} />
      <section className="form-section project-summary">
        <div className="section-heading"><span>F1</span><div><h2>{project.title}</h2><p>Código de seguimiento: <strong>{project.code}</strong></p></div></div>
        <div className="project-summary-grid">
          <div><small>Gestión</small><strong>{project.management}</strong></div>
          <div><small>Modalidad</small><strong>{project.modality}</strong></div>
          <div><small>Fase actual</small><strong>{project.phase}</strong></div>
          <div><small>Estado</small><strong className={`project-status-text is-${status.tone}`}>{status.label}</strong></div>
        </div>
        <div className="project-summary-copy"><small>Descripción</small><p>{project.description}</p><small>Objetivo general</small><p>{project.generalObjective}</p></div>
        <DefensesCard defenses={project.defenses} />
        <DefenseScheduleStatus defenses={project.defenses} forStudent />
        {status.tone === 'rejected' && <section className="project-rejection-reasons"><div><h3>Motivos de rechazo</h3><span>Corrige cada punto desde Documentos antes de adjuntar una nueva versión.</span></div>{rejectionReasons.length === 0 ? <p className="project-rejection-empty">El perfil fue devuelto para correcciones. Revisa la sección Documentos para conocer el detalle.</p> : <div className="rejection-reason-list">{rejectionReasons.map((reason) => <article key={`${reason.reviewer}-${reason.roundNumber}`}><header><strong>{reason.reviewer}</strong><span>Ronda {reason.roundNumber} · V{reason.sourceVersion}</span></header>{reason.comment && <p className="rejection-general-comment">{reason.comment}</p>}{reason.observations.length > 0 && <ol>{reason.observations.map((observation) => <li key={observation.number}><b>{observation.number}</b><span>{observation.detail}</span></li>)}</ol>}</article>)}</div>}</section>}
      </section>
    </>
  )
}

function StudentForm({ data, onLogout, onRegistered, onDocuments, onHome, sessionActions }: { data: Bootstrap; onLogout: () => Promise<void>; onRegistered: () => Promise<void>; onDocuments: () => void; onHome: () => void; sessionActions: ReactNode }) {
  const [title, setTitle] = useState('')
  const [managementId, setManagementId] = useState('')
  const [modalityId, setModalityId] = useState('')
  const [tutorId, setTutorId] = useState('')
  const [program, setProgram] = useState(data.user.program)
  const [participants, setParticipants] = useState(data.user.fullName)
  const [address, setAddress] = useState('')
  const [landline, setLandline] = useState('')
  const [contactEmail, setContactEmail] = useState(data.user.email)
  const [mobile, setMobile] = useState('')
  const [scope, setScope] = useState('')
  const [generalObjective, setGeneralObjective] = useState('')
  const [specificObjectives, setSpecificObjectives] = useState([''])
  const [profileFile, setProfileFile] = useState<File | null>(null)
  const [supportingFiles, setSupportingFiles] = useState<File[]>([])
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const isDirty = Boolean(title.trim() || generalObjective.trim() || scope.trim() || address.trim() || landline.trim() || mobile.trim() || tutorId || modalityId || profileFile || supportingFiles.length || specificObjectives.some((item) => item.trim()))

  useEffect(() => {
    setManagementId((current) => current || data.managements[0]?.id || '')
  }, [data.managements])

  function updateObjective(index: number, value: string) {
    setSpecificObjectives((objectives) => objectives.map((objective, objectiveIndex) => objectiveIndex === index ? value : objective))
  }

  function selectProfile(event: ChangeEvent<HTMLInputElement>) {
    setProfileFile(event.target.files?.[0] ?? null)
  }

  function selectSupportingDocuments(event: ChangeEvent<HTMLInputElement>) {
    setSupportingFiles(Array.from(event.target.files ?? []).slice(0, 5))
  }

  function selectTutor(value: string) {
    setTutorId(value)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const filledObjectives = specificObjectives.filter((objective) => objective.trim())
    const missing = [
      !participants.trim() && 'participantes', !program && 'carrera', !address.trim() && 'domicilio', !contactEmail.includes('@') && 'correo de contacto válido',
      !title.trim() && 'posible título', !generalObjective.trim() && 'objetivo general', filledObjectives.length === 0 && 'al menos un objetivo específico',
      !scope.trim() && 'alcance del trabajo de grado', !managementId && 'gestión', !modalityId && 'modalidad', !profileFile && 'perfil (Word)', !tutorId && 'tutor (selecciónalo de la lista)',
    ].filter(Boolean)
    if (missing.length > 0 || !profileFile || !tutorId) {
      setMessage(`Completa los campos obligatorios: ${missing.join(', ')}.`)
      return
    }
    if (title.trim().length < 10 || generalObjective.trim().length < 10 || scope.trim().length < 20) {
      setMessage(scope.trim().length < 20 ? 'El alcance del trabajo de grado debe tener al menos 20 caracteres.' : 'El título y el objetivo general deben tener al menos 10 caracteres.')
      return
    }

    const extension = profileFile.name.split('.').pop()?.toLowerCase()
    if (extension !== 'doc' && extension !== 'docx') {
      setMessage('El perfil debe ser un documento Word (.doc o .docx).')
      return
    }

    const formData = new FormData()
    formData.set('managementId', managementId)
    formData.set('modalityId', modalityId)
    formData.set('program', program)
    formData.set('participants', participants.trim())
    formData.set('address', address.trim())
    formData.set('landline', landline.trim())
    formData.set('contactEmail', contactEmail.trim())
    formData.set('mobile', mobile.trim())
    formData.set('scope', scope.trim())
    formData.set('tutorId', tutorId)
    formData.set('title', title.trim())
    formData.set('description', scope.trim())
    formData.set('generalObjective', generalObjective.trim())
    formData.set('objectives', JSON.stringify(filledObjectives.map((objective) => objective.trim())))
    formData.set('profile', profileFile)
    supportingFiles.forEach((file) => formData.append('supportingDocuments', file))

    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>('/api/projects', { method: 'POST', body: formData })
      setMessage(result.message)
      await onRegistered()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible registrar el proyecto.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="student-page">
      <PortalSidebar className="">
        <div>
          <PortalBrand />
          <nav aria-label="Navegación del estudiante" className="student-nav">
            <button onClick={onHome} type="button"><Icon name="dashboard" /><span>Inicio</span></button>
            <button className="is-active" type="button"><Icon name="clipboard" /><span>Mi proyecto</span></button>
            <button onClick={onDocuments} type="button"><Icon name="file" /><span>Documentos</span></button>
          </nav>
        </div>
        <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
      </PortalSidebar>

      <section className="student-content">
        <header className="student-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
        <div className="student-main">
          <div className="student-title-row"><div>{data.project && <p className="eyebrow">{`Fase ${Math.max(1, ['REGISTRO', 'REVISION_PERFIL', 'DOCUMENTO_PRIVADO', 'DOCUMENTO_PUBLICO', 'CIERRE'].indexOf(data.project.phaseCode ?? '') + 1)} · ${data.project.phase}`}</p>}<h1>{data.project ? 'Mi proyecto' : 'Registra tu proyecto'}</h1></div></div>

          {data.project ? <ExistingProject message={message} project={data.project} rejectionReasons={data.rejectionReasons} reviewProgress={data.reviewProgress} /> : (
            <>
              <form className="project-form" onSubmit={handleSubmit} noValidate>
                <section className="form-section">
                  <div className="section-heading"><span>01</span><div><h2>Datos del estudiante</h2></div></div>
                  <label className="form-field"><span>Apellido(s) y nombre(s) del estudiante <b>*</b></span><textarea disabled={isSubmitting} onChange={(event) => setParticipants(event.target.value)} rows={3} value={participants} /><small>Si son dos o más estudiantes, registra una persona en cada línea.</small></label>
                  <div className="field-grid field-grid-two">
                    <label className="form-field"><span>Carrera <b>*</b></span><select disabled={isSubmitting} onChange={(event) => setProgram(event.target.value)} value={program}><option value="">Selecciona una carrera</option><option value="Ingenieria de Sistemas Informaticos">Ingeniería en Sistemas Informáticos</option><option value="Tecnico Superior en Desarrollo de Video Juegos">Técnico Superior en Videojuegos</option></select></label>
                    <label className="form-field"><span>Gestión <b>*</b></span><select disabled={isSubmitting || data.managements.length === 0} onChange={(event) => setManagementId(event.target.value)} value={managementId}><option value="">Selecciona una gestión</option>{data.managements.map((management) => <option key={management.id} value={management.id}>{management.codigo} · {management.nombre}</option>)}</select></label>
                  </div>
                  <label className="form-field"><span>Dirección de domicilio <b>*</b></span><input disabled={isSubmitting} onChange={(event) => setAddress(event.target.value)} placeholder="Zona, calle, número y ciudad" value={address} /></label>
                  <div className="field-grid field-grid-two">
                    <label className="form-field"><span>Teléfono fijo</span><input disabled={isSubmitting} onChange={(event) => setLandline(event.target.value)} placeholder="Ej.: 4 000000" value={landline} /></label>
                    <label className="form-field"><span>Número de celular</span><input disabled={isSubmitting} onChange={(event) => setMobile(event.target.value)} placeholder="Ej.: 7 0000000" value={mobile} /></label>
                  </div>
                  <label className="form-field"><span>Correo electrónico <b>*</b></span><input disabled={isSubmitting} onChange={(event) => setContactEmail(event.target.value)} type="email" value={contactEmail} /></label>
                </section>

                <section className="form-section">
                  <div className="section-heading"><span>02</span><div><h2>Datos del trabajo de grado</h2></div></div>
                  <div>
                    <label className="form-field"><span>Modalidad de titulación <b>*</b></span><select disabled={isSubmitting || data.modalities.length === 0} onChange={(event) => setModalityId(event.target.value)} value={modalityId}><option value="">Selecciona una modalidad</option>{data.modalities.map((modality) => <option key={modality.id} value={modality.id}>{modality.nombre}</option>)}</select></label>
                  </div>
                  <label className="form-field"><span>Posible título del trabajo <b>*</b></span><input disabled={isSubmitting} onChange={(event) => setTitle(event.target.value)} placeholder="Ej.: Sistema web para el seguimiento de procesos de titulación" value={title} /></label>
                  <label className="form-field"><span>Objetivo general <b>*</b></span><textarea disabled={isSubmitting} onChange={(event) => setGeneralObjective(event.target.value)} rows={3} value={generalObjective} /></label>
                  <div className="objectives-area"><div className="objective-label"><span>Objetivos específicos <b>*</b></span></div>{specificObjectives.map((objective, index) => <div className="objective-input" key={`objective-${index}`}><span>{index + 1}</span><input aria-label={`Objetivo específico ${index + 1}`} disabled={isSubmitting} onChange={(event) => updateObjective(index, event.target.value)} placeholder={`Objetivo específico ${index + 1}`} value={objective} />{specificObjectives.length > 1 && <button aria-label={`Eliminar objetivo específico ${index + 1}`} disabled={isSubmitting} onClick={() => setSpecificObjectives((objectives) => objectives.filter((_, objectiveIndex) => objectiveIndex !== index))} type="button"><Icon name="trash" /></button>}</div>)}<button className="add-objective" disabled={isSubmitting} onClick={() => setSpecificObjectives((objectives) => [...objectives, ''])} type="button"><Icon name="plus" />Añadir objetivo específico</button></div>
                  <label className="form-field"><span>Alcance del trabajo de grado <b>*</b></span><textarea disabled={isSubmitting} minLength={20} onChange={(event) => setScope(event.target.value)} placeholder="Delimita qué resolverá el proyecto, sus usuarios, entregables y límites." rows={4} value={scope} /><small>Mínimo 20 caracteres ({scope.trim().length}/20).</small></label>
                </section>

                <section className="form-section">
                  <div className="section-heading"><span>03</span><div><h2>Propuesta de tutor</h2></div></div>
                  <label className="form-field"><span>Tutor registrado en el sistema <b>*</b></span><select disabled={isSubmitting || data.tutors.length === 0} onChange={(event) => selectTutor(event.target.value)} value={tutorId}><option value="">Selecciona un tutor</option>{data.tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}</option>)}</select><small>El docente recibirá una invitación y deberá aceptarla para confirmar la tutoría.</small></label>
                  <div className="form-field"><span>Perfil del proyecto en Word <b>*</b></span><label className={profileFile ? 'upload-box has-file' : 'upload-box'} htmlFor="profile"><input accept=".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={isSubmitting} id="profile" onChange={selectProfile} type="file" /><Icon name={profileFile ? 'check' : 'upload'} /><div><strong>{profileFile?.name || 'Adjunta tu perfil de proyecto'}</strong><small>Formato permitido: .doc o .docx · máximo 10 MB</small></div><span>{profileFile ? 'Cambiar archivo' : 'Seleccionar archivo'}</span></label></div>
                  <div className="form-field"><span>Documento complementario (si es necesario o solicitado)</span><label className={supportingFiles.length ? 'upload-box has-file' : 'upload-box'} htmlFor="supporting-documents"><input accept=".doc,.docx,.xls,.xlsx,.ppt,.pptx,.pdf,.png,.jpg,.jpeg,.gif,.webp,.mp4,.mov,.avi,.mp3,.wav,.m4a" disabled={isSubmitting} id="supporting-documents" multiple onChange={selectSupportingDocuments} type="file" /><Icon name={supportingFiles.length ? 'check' : 'upload'} /><div><strong>{supportingFiles.length ? `${supportingFiles.length} documento(s) listo(s)` : 'Carga hasta 5 documentos complementarios'}</strong><small>Word, Excel, PowerPoint, PDF, imágenes, video o audio · máximo 10 MB por archivo.</small></div><span>{supportingFiles.length ? 'Cambiar archivos' : 'Seleccionar archivos'}</span></label></div>
                </section>

                <footer className="form-footer"><p><b>*</b> Campos obligatorios</p><div><button className="secondary-button" disabled={isSubmitting} onClick={() => isDirty ? setConfirmCancel(true) : onHome()} type="button">Cancelar</button><button className="primary-button" disabled={isSubmitting} type="submit">{isSubmitting ? 'Registrando…' : 'Registrar proyecto'} <Icon name="arrow" /></button></div></footer>
                <p aria-live="polite" className={message ? 'student-message is-visible' : 'student-message'}>{message}</p>
              </form>
            </>
          )}
        </div>
      </section>
      {confirmCancel && <Modal className="notification-history-dialog" label="Confirmar cancelación" onClose={() => setConfirmCancel(false)}>
        <h2>¿Cancelar el registro?</h2>
        <p>Se perderá lo que escribiste.</p>
        <div className="tutor-actions"><button className="secondary-button" onClick={() => setConfirmCancel(false)} type="button">Seguir editando</button><button className="danger-button" onClick={onHome} type="button">Salir sin guardar</button></div>
      </Modal>}
    </main>
  )
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function defenseInputParts(value: string | null) {
  if (!value) return { date: '', time: '' }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? ''
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` }
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function documentLabel(type: string) {
  if (type === 'PERFIL_PROYECTO') return 'Perfil de proyecto'
  if (type === 'DOCUMENTO_PRIVADO') return 'Documento para defensa privada'
  return type.replaceAll('_', ' ')
}

type ProjectHistory = { documents: { id: string; type: string; name: string; versions: {
  id: string; number: number; filename: string; uploadedAt: string; uploadedBy: string; comment: string | null
  status: 'SIN_REVISION' | 'PENDIENTE' | 'APROBADA' | 'OBSERVADA'; downloadUrl: string
  reviews: { id: string; roundNumber: number; isDaap: boolean; role: string; reviewer: string; decision: string; decidedAt: string | null; generalComment: string | null
    observations: { number: number; detail: string; status: string; response: string | null; respondedAt: string | null }[]
    attachment: { id: string; filename: string; size: number; uploadedAt: string; uploadedBy: string; downloadUrl: string } | null }[] }[] }[] }

const versionStatusLabels = { SIN_REVISION: 'Sin revisión', PENDIENTE: 'Pendiente', APROBADA: 'Aprobada', OBSERVADA: 'Observada' }

function VersionHistoryBody({ projectId, documentId }: { projectId: string; documentId?: string }) {
  const [history, setHistory] = useState<ProjectHistory | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<ProjectHistory>(`/api/projects/${projectId}/history`)
      .then((result) => { if (active) setHistory(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'No fue posible cargar el historial.') })
    return () => { active = false }
  }, [projectId])
  if (error) return <p className="version-history-empty" role="alert">{error}</p>
  if (!history) return <p className="version-history-empty">Cargando historial...</p>
  const documents = history.documents.filter((item) => !documentId || item.id === documentId)
  if (documents.every((item) => item.versions.length === 0)) return <p className="version-history-empty">Aún no hay versiones registradas.</p>
  return <div className="version-history-panel">{documents.filter((item) => item.versions.length > 0).map((item) => <details className="version-history-document" key={item.id}>
    <summary>{documentId ? 'Ver historial de versiones' : item.name} ({item.versions.length})</summary>
    {item.versions.map((version) => {
      // Un dictamen del DAAP no es "observado" sino "rechazado".
      const onlyDaap = version.reviews.length > 0 && version.reviews.every((review) => review.isDaap)
      const statusLabel = version.status === 'OBSERVADA' && onlyDaap ? 'Rechazada' : versionStatusLabels[version.status]
      return <article className="version-card" key={version.id}>
        <header><strong>Versión {version.number}</strong><span className={`version-status status-${version.status.toLowerCase()}`}>{statusLabel}</span></header>
        <p>{version.filename} · {formatDate(version.uploadedAt)} · {version.uploadedBy}{version.comment ? ` · ${version.comment}` : ''}</p>
        <a className="version-download" href={version.downloadUrl}><Icon name="download" />Descargar versión {version.number}</a>
        {version.reviews.length > 0 && <ul className="version-reviews">{version.reviews.map((review) => <li key={review.id}>
          <div><b>Ronda {review.roundNumber} · {reviewerRoleLabel(review.role)}</b> · {review.reviewer} · {review.isDaap && (review.decision === 'OBSERVADO' || review.decision === 'RECHAZADO') ? 'Rechazado' : reviewDecisionLabel(review.decision)}{review.decidedAt ? ` · ${formatDate(review.decidedAt)}` : ''}</div>
          {review.generalComment && <p>Comentario: {review.generalComment}</p>}
          {review.observations.length > 0 && <ol>{review.observations.map((observation) => <li key={observation.number}>{observation.detail} <em>({{ ABIERTA: 'Pendiente', RESPONDIDA: 'Respondida', CERRADA: 'Resuelta' }[observation.status] ?? observation.status})</em>{observation.response ? <span> Respuesta: {observation.response}</span> : null}</li>)}</ol>}
          {review.attachment && <a className="version-download" href={review.attachment.downloadUrl}><Icon name="download" />Adjunto: {review.attachment.filename} ({formatFileSize(review.attachment.size)})</a>}
        </li>)}</ul>}
      </article>
    })}
  </details>)}</div>
}

// lazy: el historial se pide recién al abrir el plegable (tarjetas de proyecto en listas largas).
function VersionHistory({ projectId, documentId, lazy = false }: { projectId: string; documentId?: string; lazy?: boolean }) {
  const [opened, setOpened] = useState(false)
  if (!lazy) return <VersionHistoryBody documentId={documentId} projectId={projectId} />
  return <details className="version-history" onToggle={(event) => { if (event.currentTarget.open) setOpened(true) }}>
    <summary>Historial de versiones</summary>
    {opened && <VersionHistoryBody documentId={documentId} projectId={projectId} />}
  </details>
}

function reviewRoundDocumentLabel(type: AdminProjectDetail['rounds'][number]['documentType']) {
  if (type === 'PERFIL_PROYECTO') return 'Perfil'
  if (type === 'DOCUMENTO_PRIVADO') return 'Documento privado'
  return 'Documento público'
}

function reviewDocumentLabel(type: string) {
  if (type === 'DOCUMENTO_PRIVADO') return 'Documento para defensa privada'
  if (type === 'DOCUMENTO_PUBLICO') return 'Documento final para defensa pública'
  return 'Perfil'
}

function reviewerRoleLabel(type: string) {
  if (type === 'TUTOR') return 'Tutor'
  if (type === 'REVISOR_1') return 'Revisor 1'
  if (type === 'REVISOR_2') return 'Revisor 2'
  if (type === 'DAAP') return 'DAAP'
  return type
}

function reviewDecisionLabel(decision: string) {
  if (decision === 'APROBADO') return 'Aprobado'
  if (decision === 'OBSERVADO' || decision === 'RECHAZADO') return 'Observado'
  if (decision === 'EMITIDO') return 'Dictamen emitido'
  return 'Pendiente'
}

function ReviewAttachmentField({ disabled, onChange }: { disabled: boolean; onChange: (file: File | null) => void }) {
  return <label className="form-field"><span>Adjunto</span><input accept=".doc,.docx,.pdf" disabled={disabled} onChange={(event) => onChange(event.target.files?.[0] ?? null)} type="file" /><small>Opcional. Word o PDF, máximo 4 MB.</small></label>
}

function ReviewProgress({ reviews }: { reviews: ReviewParticipant[] }) {
  const missing = reviews.filter((review) => review.decision === 'PENDIENTE')
  const observed = reviews.some((review) => review.decision === 'OBSERVADO' || review.decision === 'RECHAZADO')
  const isDaapRound = reviews.length > 0 && reviews.every((review) => review.assignmentType === 'DAAP')
  return <div className={`review-progress ${observed ? 'is-observed' : reviews.length > 0 && missing.length === 0 ? 'is-approved' : 'is-pending'}`}>
    <strong>{observed ? (isDaapRound ? 'Documento rechazado por el DAAP' : 'Proyecto observado') : reviews.length > 0 && missing.length === 0 ? (isDaapRound ? 'Documento aprobado por el DAAP' : 'Proyecto aprobado por la ronda') : 'Revisión en curso'}</strong>
    <div className="review-progress-members">{reviews.map((review) => <span className={`review-progress-member decision-${review.decision.toLowerCase()}`} key={`${review.assignmentType}-${review.reviewer}`}><b>{reviewerRoleLabel(review.assignmentType)}</b> · {reviewerRoleLabel(review.assignmentType) === 'Tutor' ? review.reviewer : review.reviewer} — {review.assignmentType === 'DAAP' && review.decision === 'OBSERVADO' ? 'Rechazado' : reviewDecisionLabel(review.decision)}</span>)}</div>
    {missing.length > 0 && <small>Falta: {missing.map((review) => `${reviewerRoleLabel(review.assignmentType)} (${review.reviewer})`).join(', ')}.</small>}
  </div>
}

function HomeView({ data, onLogout, onProject, onDocuments, onRefresh, sessionActions, navigationTarget, onNavigationHandled }: { data: Bootstrap; onLogout: () => Promise<void>; onProject: () => void; onDocuments: () => void; onRefresh: () => Promise<void>; sessionActions: ReactNode; navigationTarget: NotificationTarget | null; onNavigationHandled: () => void }) {
  const [overview, setOverview] = useState<StudentOverview | null>(null)
  const [isLoading, setIsLoading] = useState(Boolean(data.project))
  const [error, setError] = useState('')
  const [isTutorProposalOpen, setIsTutorProposalOpen] = useState(false)
  const [selectedTutorId, setSelectedTutorId] = useState('')
  const [proposalMessage, setProposalMessage] = useState('')
  const [isSubmittingTutorProposal, setIsSubmittingTutorProposal] = useState(false)

  useEffect(() => {
    if (!data.project) {
      setIsLoading(false)
      return
    }

    let isCurrent = true
    setIsLoading(true)
    setError('')
    void api<StudentOverview>('/api/student/overview')
      .then((result) => { if (isCurrent) setOverview(result) })
      .catch((loadError) => { if (isCurrent) setError(loadError instanceof Error ? loadError.message : 'No fue posible cargar el resumen del proceso.') })
      .finally(() => { if (isCurrent) setIsLoading(false) })

    return () => { isCurrent = false }
  }, [data.project?.id, data.project?.needsTutorProposal])

  useEffect(() => {
    if (navigationTarget?.destination === '/student/proponer-tutor') {
      setIsTutorProposalOpen(true)
      onNavigationHandled()
    } else if (navigationTarget?.destination === '/student') {
      window.scrollTo({ top: 0 })
      onNavigationHandled()
    }
  }, [navigationTarget, onNavigationHandled])

  async function submitTutorProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data.project || !selectedTutorId) {
      setProposalMessage('Selecciona un docente para enviar la invitación.')
      return
    }
    setIsSubmittingTutorProposal(true)
    setProposalMessage('')
    try {
      const result = await api<{ message: string }>(`/api/student/projects/${data.project.id}/tutor-proposal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tutorId: selectedTutorId }),
      })
      setProposalMessage(result.message)
      setSelectedTutorId('')
      setIsTutorProposalOpen(false)
      await onRefresh()
    } catch (proposalError) {
      setProposalMessage(proposalError instanceof Error ? proposalError.message : 'No fue posible enviar la invitación al tutor.')
    } finally {
      setIsSubmittingTutorProposal(false)
    }
  }

  const project = overview?.project ?? data.project

  return (
    <main className="student-page">
      <PortalSidebar className="">
        <div>
          <PortalBrand />
          <nav aria-label="Navegación del estudiante" className="student-nav">
            <button className="is-active" type="button"><Icon name="dashboard" /><span>Inicio</span></button>
            <button onClick={onProject} type="button"><Icon name="clipboard" /><span>Mi proyecto</span></button>
            <button onClick={onDocuments} type="button"><Icon name="file" /><span>Documentos</span></button>
          </nav>
        </div>
        <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
      </PortalSidebar>

      <section className="student-content">
        <header className="student-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
        <div className="student-main">
          <div className="student-title-row home-title"><div><h1>Bienvenido, {data.user.fullName.split(' ')[0]}</h1></div>{project && <div className="document-project-tag"><small>Código de seguimiento</small><strong>{project.code}</strong></div>}</div>

          {!project ? <section className="student-callout home-empty"><Icon name="clipboard" /><div><strong>Aún no registraste una propuesta</strong><p>Completa el Formulario 1 para iniciar tu proceso y generar tu código de seguimiento.</p><button className="primary-button" onClick={onProject} type="button">Registrar mi proyecto <Icon name="arrow" /></button></div></section> : (
            <>
              {data.project?.needsTutorProposal && <section className="student-callout tutor-proposal-callout"><Icon name="user" /><div><strong>El docente declinó tu tutoría</strong><p>Debes proponer un nuevo docente para que pueda aceptar y continuar con el acompañamiento de tu proyecto.</p>{!isTutorProposalOpen && <button className="primary-button" onClick={() => { setIsTutorProposalOpen(true); setProposalMessage('') }} type="button">Proponer nuevo docente <Icon name="arrow" /></button>}</div>{isTutorProposalOpen && <form className="tutor-proposal-form" onSubmit={submitTutorProposal}><label className="form-field"><span>Nuevo tutor <b>*</b></span><select disabled={isSubmittingTutorProposal || data.tutors.length === 0} onChange={(event) => setSelectedTutorId(event.target.value)} value={selectedTutorId}><option value="">Selecciona un tutor</option>{data.tutors.map((tutor) => <option key={tutor.id} value={tutor.id}>{tutor.name}</option>)}</select><small>El docente recibirá una invitación y deberá aceptarla para confirmar la tutoría.</small></label><div className="tutor-proposal-actions"><button className="secondary-button" disabled={isSubmittingTutorProposal} onClick={() => { setIsTutorProposalOpen(false); setProposalMessage('') }} type="button">Cancelar</button><button className="primary-button" disabled={isSubmittingTutorProposal || !selectedTutorId} type="submit">{isSubmittingTutorProposal ? 'Enviando…' : 'Enviar invitación'} <Icon name="arrow" /></button></div></form>}</section>}
              {proposalMessage && <p aria-live="polite" className="student-message is-visible documents-message">{proposalMessage}</p>}
              {isLoading && <div className="documents-loading">Cargando…</div>}
              {error && <p className="student-message is-visible documents-message">{error}</p>}
              {!isLoading && !error && overview && <div className="home-overview">
                <section className="overview-hero">
                  <div className="overview-hero-top"><span className="overview-phase">{project.phase}</span><span className="overview-status">{project.status}</span></div>
                  <h2>{project.title}</h2>
                  <p>{project.description}</p>
                  <div className="overview-facts">
                    <div><small>Propuesta presentada</small><strong>{formatDate(project.registeredAt)}</strong></div>
                    <div><small>Gestión</small><strong>{project.management}</strong></div>
                    <div><small>Modalidad</small><strong>{project.modality}</strong></div>
                  </div>
                </section>

                <div className="overview-two-columns">
                  <section className="overview-card tutor-card"><div className="overview-card-heading"><Icon name="user" /><div><p>Tutor</p><h2>{overview.tutor?.name ?? 'Sin asignar'}</h2></div></div>{overview.tutor ? <><span className={overview.tutor.status === 'CONFIRMADO' ? 'assignment-status confirmed' : 'assignment-status proposed'}>{overview.tutor.status === 'CONFIRMADO' ? 'Tutor confirmado' : 'Tutor propuesto · pendiente de respuesta'}</span><p className="overview-card-note">Solicitud registrada el {formatDate(overview.tutor.assignedAt)}.</p></>   : null}</section>
                  <section className="overview-card profile-card"><div className="overview-card-heading"><Icon name="file" /><div><p>Perfil del proyecto</p><h2>{overview.profile?.filename ?? 'Sin archivo'}</h2></div></div>{overview.profile?.version ? <><p className="overview-card-note">Versión {overview.profile.version} · {overview.profile.uploadedAt ? formatDate(overview.profile.uploadedAt) : 'Sin fecha disponible'}</p><a className="document-download" href={`/api/documents/${overview.profile.documentId}/download`}><Icon name="download" />Descargar perfil</a></> : null}</section>
                </div>

                <DefensesCard defenses={project.defenses} />
                <DefenseScheduleStatus defenses={project.defenses} forStudent />

                <section className="overview-card objectives-card"><div className="overview-card-heading"><Icon name="clipboard" /><div><h2>Objetivos</h2></div></div><div className="general-objective"><small>Objetivo general</small><p>{project.generalObjective}</p></div>{overview.objectives.length > 0 && <ol className="overview-objectives">{overview.objectives.map((objective) => <li key={objective.number}><span>{objective.number}</span><p>{objective.description}</p></li>)}</ol>}</section>

                <section className="overview-card history-card"><div className="overview-card-heading"><Icon name="check" /><div><h2>Actividad reciente</h2></div></div>{overview.history.length === 0 ? <p className="overview-card-note">Sin actividad</p> : <ol className="overview-history">{overview.history.map((entry, index) => <li key={`${entry.changedAt}-${index}`}><span className="history-dot" /><div><strong>{[entry.phase, entry.status].filter(Boolean).join(' · ') || 'Actualización del proceso'}</strong><p>{entry.reason || 'Se actualizó la información del proyecto.'}</p><small>{formatDate(entry.changedAt)}</small></div></li>)}</ol>}</section>
              </div>}
            </>
          )}
        </div>
      </section>
    </main>
  )
}

function DocumentsView({ data, onLogout, onRefresh, onProject, onHome, sessionActions, navigationTarget, onNavigationHandled }: { data: Bootstrap; onLogout: () => Promise<void>; onRefresh: () => Promise<void>; onProject: () => void; onHome: () => void; sessionActions: ReactNode; navigationTarget: NotificationTarget | null; onNavigationHandled: () => void }) {
  const [documents, setDocuments] = useState<StudentDocument[]>([])
  const [isLoading, setIsLoading] = useState(Boolean(data.project))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [selectedDocumentId, setSelectedDocumentId] = useState('')
  const [versionFile, setVersionFile] = useState<File | null>(null)
  const [comment, setComment] = useState('')
  const [observationReplies, setObservationReplies] = useState<Record<string, string>>({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function loadDocuments() {
    if (!data.project) return
    setIsLoading(true)
    setError('')
    try {
      const result = await api<{ documents: StudentDocument[] }>('/api/documents')
      setDocuments(result.documents)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No fue posible cargar tus documentos.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadDocuments()
  }, [data.project?.id])

  useEffect(() => {
    if (navigationTarget?.destination !== '/documentos' || isLoading) return
    const requestedType = navigationTarget.type === 'DOCUMENTO_PRIVADO_HABILITADO' ? 'DOCUMENTO_PRIVADO'
      : navigationTarget.type === 'DOCUMENTO_PUBLICO_HABILITADO' ? 'DOCUMENTO_PUBLICO' : 'PERFIL_PROYECTO'
    const selected = navigationTarget.type === 'REVISION_DEVUELTA'
      ? documents.find((item) => item.observations.some((observation) => observation.status === 'ABIERTA')) ?? documents.find((item) => item.canUploadVersion)
      : documents.find((item) => item.type === requestedType)
    const targetDocument = selected ?? documents[0]
    if (targetDocument) {
      if (navigationTarget.type === 'REVISION_DEVUELTA' && targetDocument.canUploadVersion) setSelectedDocumentId(targetDocument.id)
      document.getElementById(`student-document-${targetDocument.id}`)?.scrollIntoView({ block: 'center' })
    }
    onNavigationHandled()
  }, [navigationTarget, isLoading, documents, onNavigationHandled])

  async function submitVersion(event: FormEvent<HTMLFormElement>, document: StudentDocument) {
    event.preventDefault()
    if (!versionFile) {
      setMessage('Selecciona el archivo Word de la nueva versión.')
      return
    }
    const extension = versionFile.name.split('.').pop()?.toLowerCase()
    if (extension !== 'doc' && extension !== 'docx') {
      setMessage('Solo se permiten archivos Word (.doc o .docx).')
      return
    }
    const openObservations = document.observations.filter((observation) => observation.status === 'ABIERTA')
    const responses = openObservations.map((observation) => ({ id: observation.id, response: observationReplies[observation.id]?.trim() ?? '' }))
    if (responses.some((item) => item.response.length < 5)) {
      setMessage('Explica cómo corregiste cada observación antes de subir la nueva versión.')
      return
    }

    const form = new FormData()
    form.set('document', versionFile)
    form.set('comment', comment.trim())
    form.set('observationResponses', JSON.stringify(responses))
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/documents/${document.id}/versions`, { method: 'POST', body: form })
      setMessage(result.message)
      setSelectedDocumentId('')
      setVersionFile(null)
      setComment('')
      setObservationReplies({})
      await Promise.all([loadDocuments(), onRefresh()])
    } catch (submitError) {
      setMessage(submitError instanceof Error ? submitError.message : 'No fue posible guardar la nueva versión.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="student-page">
      <PortalSidebar className="">
        <div>
          <PortalBrand />
          <nav aria-label="Navegación del estudiante" className="student-nav">
            <button onClick={onHome} type="button"><Icon name="dashboard" /><span>Inicio</span></button>
            <button onClick={onProject} type="button"><Icon name="clipboard" /><span>Mi proyecto</span></button>
            <button className="is-active" type="button"><Icon name="file" /><span>Documentos</span></button>
          </nav>
        </div>
        <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
      </PortalSidebar>

      <section className="student-content">
        <header className="student-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
        <div className="student-main">
          <div className="student-title-row documents-title"><div><h1>Documentos</h1></div>{data.project && <div className="document-project-tag"><small>Código de seguimiento</small><strong>{data.project.code}</strong></div>}</div>

          {!data.project ? <section className="student-callout"><Icon name="file" /><div><strong>Aún no tienes documentos disponibles</strong><p>Registra primero tu proyecto y adjunta el perfil en el Formulario 1.</p></div></section> : (
            <>
              {isLoading && <div className="documents-loading">Cargando…</div>}
              {error && <p className="student-message is-visible documents-message">{error}</p>}
              {!isLoading && !error && documents.length === 0 && <section className="empty-documents"><Icon name="file" /><strong>Sin documentos registrados</strong></section>}
              <div className="documents-list">
                {documents.map((document) => {
                  const isUpdating = selectedDocumentId === document.id
                  return <section className="document-card" id={`student-document-${document.id}`} key={document.id}>
                    <div className="document-card-header"><div className="document-symbol"><Icon name="file" /></div><div><p>{documentLabel(document.type)}</p><h2>{document.name}</h2><span>{document.phase} · Estado: {document.status}</span></div><div className="document-version-badge">{document.totalVersions} {document.totalVersions === 1 ? 'versión' : 'versiones'}</div></div>
                    {document.latest ? <div className="document-latest"><div><small>Última versión</small><strong>V{document.latest.number} · {document.latest.filename}</strong><span>{formatFileSize(document.latest.size)} · {formatDate(document.latest.uploadedAt)}</span></div><a className="document-download" href={`/api/documents/${document.id}/download`}><Icon name="download" />Descargar</a></div> : <p className="document-lock-note">Este registro aún no tiene un archivo disponible.</p>}
                    {(document.lastRoundReviews.length > 0 || document.observations.some((observation) => observation.status === 'ABIERTA')) && <section className="document-observations"><div className="document-observations-heading"><div><h3>{document.type === 'PERFIL_PROYECTO' ? 'Observaciones del perfil' : document.type === 'DOCUMENTO_PRIVADO' ? 'Observaciones del documento privado' : 'Observaciones del documento final'}</h3>{document.observations.filter((observation) => observation.status === 'ABIERTA').length > 0 && <p>Responde las observaciones al seleccionar “Subir nueva versión”.</p>}</div>{document.observations.filter((observation) => observation.status === 'ABIERTA').length > 0 && <span>{document.observations.filter((observation) => observation.status === 'ABIERTA').length} pendientes</span>}</div><div className="review-cards">{document.lastRoundReviews.map((review) => <article className="review-card" key={review.id}><header><div><strong>{review.reviewer}</strong><span>{reviewerRoleLabel(review.role)}</span></div>{(() => { const rejected = review.role === 'DAAP' && (review.decision === 'OBSERVADO' || review.decision === 'RECHAZADO'); return <b className={`review-card-decision is-${review.decision === 'APROBADO' ? 'ok' : 'warn'}`}>{rejected ? 'Rechazado' : reviewDecisionLabel(review.decision)}</b> })()}</header><section><h4>Comentarios</h4>{review.generalComment && <p>{review.generalComment}</p>}{review.observations.length > 0 && <ol>{review.observations.map((observation) => <li key={observation.number}>{observation.detail}{observation.status !== 'ABIERTA' && <small>{observation.status === 'CERRADA' ? 'Resuelta' : (observation.responseVersion ? `Respondida en V${observation.responseVersion}` : 'Respondida')}</small>}</li>)}</ol>}{!review.generalComment && review.observations.length === 0 && <p className="review-card-empty">Sin comentarios.</p>}</section>{review.attachment && <div className="review-card-file"><a className="primary-button" href={review.attachment.downloadUrl}><Icon name="download" />Descargar documento</a><small>{review.attachment.filename} · {formatFileSize(review.attachment.size)}</small></div>}</article>)}</div></section>}
                    {document.versions.length > 0 && <VersionHistory documentId={document.id} key={`${document.id}-${document.totalVersions}-${document.status}-${document.reviewInProgress}`} projectId={document.projectId} />}
                    {document.canUploadVersion ? <div className="document-actions"><button className="secondary-button" disabled={isSubmitting} onClick={() => { setSelectedDocumentId(isUpdating ? '' : document.id); setMessage('') }} type="button">{isUpdating ? 'Cancelar actualización' : 'Subir nueva versión'}</button></div> : <p className="document-lock-note">{document.reviewInProgress ? 'Este documento tiene una revisión en curso. Espera a que termine antes de enviar una nueva versión.' : 'El estado actual no permite nuevas versiones. La edición se habilitará según el avance del proyecto.'}</p>}
                    {isUpdating && <form className="version-form" onSubmit={(event) => void submitVersion(event, document)}><div className="version-form-heading"><h3>Adjunta V{document.totalVersions + 1} y responde las observaciones</h3><p>Las respuestas y el archivo se envían juntos.</p></div>{document.observations.filter((observation) => observation.status === 'ABIERTA').length > 0 && <section className="version-observation-responses"><strong>Respuestas a observaciones <b>*</b></strong>{document.observations.filter((observation) => observation.status === 'ABIERTA').map((observation) => <label key={observation.id}><span>{observation.reviewer} · Observación {observation.number}</span><small>{observation.detail}</small><textarea disabled={isSubmitting} onChange={(event) => setObservationReplies((current) => ({ ...current, [observation.id]: event.target.value }))} placeholder="Explica qué corregiste y en qué sección de la nueva versión." rows={3} value={observationReplies[observation.id] ?? ''} /></label>)}</section>}<label className="form-field"><span>Nueva versión en Word <b>*</b></span><input accept=".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={isSubmitting} onChange={(event) => setVersionFile(event.target.files?.[0] ?? null)} type="file" /><small>{versionFile ? versionFile.name : 'Formato permitido: .doc o .docx · máximo 10 MB'}</small></label><label className="form-field"><span>Comentario de entrega</span><textarea disabled={isSubmitting} onChange={(event) => setComment(event.target.value)} placeholder="Indica brevemente qué corregiste en esta versión." rows={2} value={comment} /></label><button className="primary-button" disabled={isSubmitting} type="submit">{isSubmitting ? 'Guardando…' : 'Guardar nueva versión'} <Icon name="arrow" /></button></form>}
                  </section>
                })}
              </div>
              <p aria-live="polite" className={message ? 'student-message is-visible documents-message' : 'student-message documents-message'}>{message}</p>
            </>
          )}
        </div>
      </section>
    </main>
  )
}

function TutorPortal({ data, onNotificationClick, onLogout, onRefresh, sessionActions, navigationTarget, onNavigationHandled }: { data: TutorDashboard; onNotificationClick: (notification: AppNotification) => Promise<void>; onLogout: () => Promise<void>; onRefresh: () => Promise<void>; sessionActions: ReactNode; navigationTarget: NotificationTarget | null; onNavigationHandled: () => void }) {
  const [view, setView] = useState<'home' | 'invitations' | 'projects' | 'reviewed' | 'defenses'>('home')
  const [defenseType, setDefenseType] = useState<'PRIVATE' | 'PUBLIC'>('PRIVATE')
  const [decliningId, setDecliningId] = useState('')
  const [selectedEvaluation, setSelectedEvaluation] = useState<TutorAssignment | null>(null)
  const [formatRatings, setFormatRatings] = useState<Record<string, string>>({})
  const [backgroundRatings, setBackgroundRatings] = useState<Record<string, string>>({})
  const [publicRatification, setPublicRatification] = useState('')
  const [evaluationObservations, setEvaluationObservations] = useState('')
  const [evaluationComment, setEvaluationComment] = useState('')
  const [evaluationAttachment, setEvaluationAttachment] = useState<File | null>(null)
  const [declineReason, setDeclineReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(null)

  useEffect(() => {
    if (!navigationTarget) return
    const { destination, projectId } = navigationTarget
    setFocusedProjectId(projectId)
    if (destination === '/tutor/invitaciones') {
      setSelectedEvaluation(null)
      setView(projectId && !data.invitations.some((item) => item.projectId === projectId) && data.projects.some((item) => item.projectId === projectId) ? 'projects' : 'invitations')
      onNavigationHandled()
    }
    if (destination === '/tutor/proyectos') {
      const project = data.projects.find((item) => item.projectId === projectId)
      if (project?.canReviewProfile && !project.formAvailableFrom && ['REVISION_TUTOR_ASIGNADA', 'REVISION_TUTOR_REASIGNADA', 'RECORDATORIO_REVISION_PENDIENTE', 'CORRECCION_PENDIENTE_REVISION', 'DEFENSA_PRIVADA_ASIGNADA', 'DEFENSA_PUBLICA_ASIGNADA'].includes(navigationTarget.type)) setSelectedEvaluation(project)
      else setSelectedEvaluation(null)
      setView('projects')
      onNavigationHandled()
    }
    if (destination === '/tutor/defensas-privada' || destination === '/tutor/defensas-publica') {
      setSelectedEvaluation(null)
      setDefenseType(destination === '/tutor/defensas-privada' ? 'PRIVATE' : 'PUBLIC')
      setView('defenses')
      onNavigationHandled()
    }
    if (destination === '/tutor') {
      setSelectedEvaluation(null)
      setView('home')
      onNavigationHandled()
    }
  }, [navigationTarget, onNavigationHandled])

  useEffect(() => {
    if (!focusedProjectId || selectedEvaluation) return
    const prefix = view === 'invitations' ? 'tutor-invitation' : view === 'projects' || view === 'defenses' ? 'tutor-project' : null
    if (prefix) document.getElementById(`${prefix}-${focusedProjectId}`)?.scrollIntoView({ block: 'center' })
  }, [focusedProjectId, selectedEvaluation, view])

  useEffect(() => {
    if (selectedEvaluation) document.querySelector('.tutor-page .reviewer-workspace')?.scrollIntoView({ block: 'start' })
  }, [selectedEvaluation])

  async function respond(assignmentId: string, decision: 'ACEPTAR' | 'DECLINAR') {
    if (decision === 'DECLINAR' && declineReason.trim().length < 5) {
      setMessage('Escribe un motivo breve para declinar la tutoría.')
      return
    }
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/tutor/invitations/${assignmentId}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reason: decision === 'DECLINAR' ? declineReason.trim() : '' }),
      })
      setMessage(result.message)
      setDecliningId('')
      setDeclineReason('')
      await onRefresh()
      setView(decision === 'ACEPTAR' ? 'projects' : 'invitations')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible responder la invitación.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function submitEvaluation(decision: 'APROBADO' | 'OBSERVADO') {
    if (!selectedEvaluation) return
    const isPrivateDefense = selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PRIVADO'
    const isPublicDefense = selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PUBLICO'
    const formatCriteriaPayload = isPrivateDefense || isPublicDefense ? [] : formatCriteria.map(([code]) => ({ code, value: formatRatings[code] ?? '' }))
    const backgroundCriteriaPayload = isPublicDefense ? [] : (isPrivateDefense ? privateDefenseCriteria : backgroundCriteria).map(([code]) => ({ code, value: backgroundRatings[code] ?? '' }))
    const observations = evaluationObservations.split('\n').map((item) => item.trim()).filter(Boolean)
    if (formatCriteriaPayload.some((item) => !item.value) || backgroundCriteriaPayload.some((item) => !item.value) || (isPublicDefense && !publicRatification) || (decision === 'OBSERVADO' && observations.length === 0)) { setMessage(isPublicDefense ? 'Selecciona la ratificación y registra observaciones para No o Parcialmente.' : 'Completa las matrices y registra observaciones si devuelves el perfil.'); return }
    if (evaluationAttachment && evaluationAttachment.size > 4 * 1024 * 1024) { setMessage(attachmentLimitMessage); return }
    setIsSubmitting(true); setMessage('')
    try { const result = await api<{ message: string }>(`/api/tutor/projects/${selectedEvaluation.projectId}/formulario2`, reviewDecisionInit({ decision, generalComment: evaluationComment.trim(), observations, formatCriteria: formatCriteriaPayload, backgroundCriteria: backgroundCriteriaPayload, publicRatification }, evaluationAttachment)); await onRefresh(); setSelectedEvaluation(null); setMessage(result.message) } catch (error) { setMessage(error instanceof Error ? error.message : 'No fue posible guardar la evaluación.') } finally { setIsSubmitting(false) }
  }

  function invitationCard(invitation: TutorAssignment) {
    const isDeclining = decliningId === invitation.id
    return <article className={`tutor-card tutor-invitation${focusedProjectId === invitation.projectId ? ' is-notification-target' : ''}`} id={`tutor-invitation-${invitation.projectId}`} key={invitation.id}>
      <div className="tutor-card-top"><span className="tutor-code">{invitation.code}</span><span className="tutor-request-status">Solicitud pendiente</span></div>
      <h2>{invitation.title}</h2>
      <p className="tutor-card-description">{invitation.description}</p>
      <div className="tutor-project-meta"><span><Icon name="user" />{invitation.students}</span><span><Icon name="clipboard" />{invitation.modality}</span><span><Icon name="check" />{invitation.phase}</span></div>
      <p className="tutor-card-date">Solicitud recibida: {formatDate(invitation.requestedAt)}</p>
      {invitation.profile && <a className="document-download tutor-document-link" href={`/api/tutor/documents/${invitation.profile.documentId}/download`}><Icon name="download" />Ver perfil adjunto</a>}
      {!isDeclining ? <div className="tutor-actions"><button className="primary-button" disabled={isSubmitting} onClick={() => void respond(invitation.id, 'ACEPTAR')} type="button"><Icon name="check" />Aceptar tutoría</button><button className="secondary-button" disabled={isSubmitting} onClick={() => { setDecliningId(invitation.id); setMessage('') }} type="button">Declinar</button></div> : <div className="decline-box"><label className="form-field"><span>Motivo para declinar <b>*</b></span><textarea disabled={isSubmitting} onChange={(event) => setDeclineReason(event.target.value)} placeholder="Ej.: No cuento con disponibilidad para acompañar este tema." rows={3} value={declineReason} /></label><div className="tutor-actions"><button className="secondary-button" disabled={isSubmitting} onClick={() => { setDecliningId(''); setDeclineReason('') }} type="button">Cancelar</button><button className="primary-button" disabled={isSubmitting} onClick={() => void respond(invitation.id, 'DECLINAR')} type="button">Confirmar declinación</button></div></div>}
    </article>
  }

  function projectCard(project: TutorAssignment) {
    if (project.canReviewProfile) project.statusCode = 'PENDIENTE_APROBACION'
    return <article className={`tutor-card tutor-project-card${focusedProjectId === project.projectId ? ' is-notification-target' : ''}`} id={`tutor-project-${project.projectId}`} key={project.id}>
      <div className="tutor-card-top"><span className="tutor-code">{project.code}</span><span className="assignment-status confirmed">Tutoría confirmada</span></div>
      <h2>{project.title}</h2>
      <p className="tutor-card-description">{project.description}</p>
      {project.teamReviews.length > 0 && <ReviewProgress reviews={project.teamReviews} />}
      <div className="tutor-project-meta"><span><Icon name="user" />{project.students}</span><span><Icon name="clipboard" />{project.modality}</span><span><Icon name="check" />{project.phase} · {project.status}</span></div>
      <DefensesCard defenses={project.defenses} />
      <DefenseScheduleStatus defenses={project.defenses} />
      <ProjectPhaseTimeline inCard phaseCode={project.phaseCode} statusCode={project.statusCode} defenses={project.defenses} />
      <VersionHistory key={`${project.projectId}-${project.teamReviews.map((review) => review.decision).join()}`} lazy projectId={project.projectId} />
      <div className="tutor-project-footer"><div><small>Objetivo general</small><p>{project.generalObjective}</p></div>{project.profile && <a className="document-download tutor-document-link" href={`/api/tutor/documents/${project.profile.documentId}/download`}><Icon name="download" />{project.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? 'Documento final' : project.reviewDocumentType === 'DOCUMENTO_PRIVADO' ? 'Documento privado' : 'Perfil'} V{project.profile.version}</a>}</div>{project.canReviewProfile && <div className="tutor-actions"><button className="primary-button" disabled={Boolean(project.formAvailableFrom)} onClick={() => { setSelectedEvaluation(project); setFormatRatings({}); setBackgroundRatings({}); setPublicRatification(''); setEvaluationObservations(''); setEvaluationComment(''); setEvaluationAttachment(null) }} type="button"><Icon name="clipboard" />{project.formAvailableFrom ? `Disponible desde ${formatDate(project.formAvailableFrom)}` : project.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? 'Evaluar defensa pública' : project.reviewDocumentType === 'DOCUMENTO_PRIVADO' ? 'Evaluar defensa privada' : 'Evaluar Formulario 2'}</button></div>}
    </article>
  }

  const reviewedProjects = data.projects.filter((project) => project.teamReviews.some((review) => review.decision !== 'PENDIENTE'))
  const defenseProjects = data.projects.filter((project) => defenseType === 'PRIVATE' ? project.defenses.private.available : project.defenses.public.available)
  const heading = view === 'home' ? 'Inicio' : view === 'invitations' ? 'Invitaciones de tutoría' : view === 'projects' ? 'Mis proyectos' : view === 'reviewed' ? 'Proyectos revisados' : view === 'defenses' ? 'Defensas' : 'Notificaciones'

  return <main className="student-page tutor-page">
    <PortalSidebar className="tutor-sidebar">
      <div>
        <PortalBrand />
        <nav aria-label="Navegación del tutor" className="student-nav">
          <button className={view === 'home' ? 'is-active' : ''} onClick={() => setView('home')} type="button"><Icon name="dashboard" /><span>Inicio</span></button>
          <button className={view === 'invitations' ? 'is-active' : ''} onClick={() => setView('invitations')} type="button"><Icon name="user" /><span>Invitaciones</span>{data.invitations.length > 0 && <b className="nav-count">{data.invitations.length}</b>}</button>
          <button className={view === 'projects' ? 'is-active' : ''} onClick={() => setView('projects')} type="button"><Icon name="clipboard" /><span>Mis proyectos</span></button>
          <button className={view === 'reviewed' ? 'is-active' : ''} onClick={() => setView('reviewed')} type="button"><Icon name="check" /><span>Proyectos revisados</span></button>
          <button className={view === 'defenses' ? 'is-active' : ''} onClick={() => setView('defenses')} type="button"><Icon name="file" /><span>Defensas</span></button>
        </nav>
      </div>
      <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
    </PortalSidebar>

    <section className="student-content">
      <header className="student-header tutor-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
      <div className="student-main tutor-main" key={view}>
        <div className="student-title-row tutor-title"><div><h1>{heading}</h1></div></div>
        {message && <p className="student-message is-visible tutor-message">{message}</p>}

        {selectedEvaluation && <section className="reviewer-workspace">
          <button className="text-button reviewer-back" onClick={() => setSelectedEvaluation(null)} type="button">← Volver a mis proyectos</button>
          <div className="reviewer-workspace-heading"><div><span className="tutor-code">{selectedEvaluation.code}</span><h2>Evaluación del tutor</h2><p>{selectedEvaluation.title}</p></div></div>
          <section className="reviewer-form-card review-matrix-card">
            <div className="admin-operation-heading"><Icon name="clipboard" /><div><p>{selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? 'Formulario 4' : selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PRIVADO' ? 'Formulario 3' : 'Formulario 2'}</p><h2>{selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? 'Ratificación antes de defensa pública' : selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PRIVADO' ? 'Revisión antes de defensa privada' : 'Formato, forma y fondo'}</h2></div></div>
            {selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? <section className="review-matrix"><h3>Ratificación para defensa pública <b>*</b></h3><p>Habiéndose verificado las correcciones sugeridas en la defensa privada, ¿el postulante está facultado para ingresar a defensa pública?</p><div className="matrix-row"><span>Dictamen</span><div>{(['SI', 'NO', 'PARCIALMENTE'] as const).map((value) => <label key={value}><input checked={publicRatification === value} disabled={isSubmitting} name="tutor-public-ratification" onChange={() => setPublicRatification(value)} type="radio" />{value === 'SI' ? 'Sí' : value === 'NO' ? 'No' : 'Parcialmente'}</label>)}</div></div></section> : <>{selectedEvaluation.reviewDocumentType !== 'DOCUMENTO_PRIVADO' && <section className="review-matrix"><h3>Formato y forma <b>*</b></h3>{formatCriteria.map(([code, label]) => <div className="matrix-row" key={code}><span>{label}</span><div>{(['SI', 'NO'] as const).map((value) => <label key={value}><input checked={formatRatings[code] === value} disabled={isSubmitting} name={`tutor-format-${code}`} onChange={() => setFormatRatings((current) => ({ ...current, [code]: value }))} type="radio" />{value === 'SI' ? 'Sí' : 'No'}</label>)}</div></div>)}</section>}<section className="review-matrix"><h3>Observaciones de fondo <b>*</b></h3>{(selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PRIVADO' ? privateDefenseCriteria : backgroundCriteria).map(([code, label]) => <div className="matrix-row" key={code}><span>{label}</span><div>{(['MALO', 'REGULAR', 'BUENO'] as const).map((value) => <label key={value}><input checked={backgroundRatings[code] === value} disabled={isSubmitting} name={`tutor-background-${code}`} onChange={() => setBackgroundRatings((current) => ({ ...current, [code]: value }))} type="radio" />{value[0]}{value.slice(1).toLowerCase()}</label>)}</div></div>)}</section></>}
            <label className="form-field"><span>Observaciones</span><textarea disabled={isSubmitting} onChange={(event) => setEvaluationObservations(event.target.value)} placeholder="Una observación por línea si devuelves el documento." rows={4} value={evaluationObservations} /></label>
            <label className="form-field"><span>Comentario general</span><textarea disabled={isSubmitting} onChange={(event) => setEvaluationComment(event.target.value)} rows={3} value={evaluationComment} /></label>
            <ReviewAttachmentField disabled={isSubmitting} key={selectedEvaluation.projectId} onChange={setEvaluationAttachment} />
            <div className="reviewer-decision-actions"><button className="secondary-button" disabled={isSubmitting} onClick={() => void submitEvaluation(selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? (publicRatification === 'SI' ? 'APROBADO' : 'OBSERVADO') : 'APROBADO')} type="button"><Icon name="check" />{selectedEvaluation.reviewDocumentType === 'DOCUMENTO_PUBLICO' ? 'Guardar ratificación' : 'Aprobar sin observaciones'}</button>{selectedEvaluation.reviewDocumentType !== 'DOCUMENTO_PUBLICO' && <button className="primary-button reviewer-observe-button" disabled={isSubmitting} onClick={() => void submitEvaluation('OBSERVADO')} type="button">Devolver con observaciones <Icon name="arrow" /></button>}</div>
          </section>
        </section>}

        {!selectedEvaluation && view === 'home' && <>
          <section className="tutor-stats"><div><small>Invitaciones pendientes</small><strong>{data.invitations.length}</strong></div><div><small>Proyectos asignados</small><strong>{data.projects.length}</strong></div></section>
          {data.invitations.length > 0 ? <section className="tutor-section"><div className="tutor-section-heading"><div><h2>Invitaciones pendientes</h2></div><button className="text-button" onClick={() => setView('invitations')} type="button">Ver todas</button></div><div className="tutor-cards">{data.invitations.slice(0, 2).map(invitationCard)}</div></section> : <section className="tutor-empty"><Icon name="check" /><strong>No tienes invitaciones pendientes.</strong></section>}
          {data.projects.length > 0 && <section className="tutor-section"><div className="tutor-section-heading"><div><h2>Proyectos que acompañas</h2></div><button className="text-button" onClick={() => setView('projects')} type="button">Ver todos</button></div><div className="tutor-cards">{data.projects.slice(0, 2).map(projectCard)}</div></section>}
        </>}

        {view === 'invitations' && (data.invitations.length > 0 ? <div className="tutor-cards">{data.invitations.map(invitationCard)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>Ya respondiste todas las invitaciones.</strong></section>)}
        {view === 'projects' && (data.projects.length > 0 ? <div className="tutor-cards">{data.projects.map(projectCard)}</div> : <section className="tutor-empty"><Icon name="clipboard" /><strong>Aún no tienes proyectos confirmados.</strong></section>)}
        {view === 'reviewed' && (reviewedProjects.length > 0 ? <div className="tutor-cards">{reviewedProjects.map(projectCard)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>Aún no hay proyectos revisados.</strong></section>)}
        {view === 'defenses' && <><div className="defense-tabs"><button className={defenseType === 'PRIVATE' ? 'is-active' : ''} onClick={() => setDefenseType('PRIVATE')} type="button">Defensa privada</button><button className={defenseType === 'PUBLIC' ? 'is-active' : ''} onClick={() => setDefenseType('PUBLIC')} type="button">Defensa pública</button></div>{defenseProjects.length > 0 ? <div className="tutor-cards">{defenseProjects.map(projectCard)}</div> : <section className="tutor-empty"><Icon name="file" /><strong>No tienes documentos para esta defensa.</strong></section>}</>}
      </div>
    </section>
  </main>
}

function ReviewerPortal({ data, onNotificationClick, onLogout, onRefresh, sessionActions, navigationTarget, onNavigationHandled, mode = 'REVISOR' }: { mode?: 'REVISOR' | 'DAAP'; data: ReviewerDashboard; onNotificationClick: (notification: AppNotification) => Promise<void>; onLogout: () => Promise<void>; onRefresh: () => Promise<void>; sessionActions: ReactNode; navigationTarget: NotificationTarget | null; onNavigationHandled: () => void }) {
  const [view, setView] = useState<'home' | 'pending' | 'completed' | 'defenses'>('home')
  const [defenseType, setDefenseType] = useState<'PRIVATE' | 'PUBLIC'>('PRIVATE')
  const [selectedReview, setSelectedReview] = useState<ReviewerReview | null>(null)
  const [generalComment, setGeneralComment] = useState('')
  const [attachment, setAttachment] = useState<File | null>(null)
  const [observationDrafts, setObservationDrafts] = useState<string[]>([''])
  const [formatRatings, setFormatRatings] = useState<Record<string, string>>({})
  const [backgroundRatings, setBackgroundRatings] = useState<Record<string, string>>({})
  const [publicRatification, setPublicRatification] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(null)
  const isDaap = mode === 'DAAP'
  const homePath = isDaap ? '/daap' : '/revisor'

  useEffect(() => {
    if (!navigationTarget) return
    const { destination, projectId } = navigationTarget
    setFocusedProjectId(projectId)
    if (destination === `${homePath}/pendientes` || destination === homePath) {
      const pending = data.pendingReviews.find((item) => item.projectId === projectId && item.canSubmit)
      const completed = data.completedReviews.some((item) => item.projectId === projectId)
      if (pending) openReview(pending)
      else closeReview()
      setView(pending ? 'pending' : completed ? 'completed' : destination === homePath ? 'home' : 'pending')
      onNavigationHandled()
    }
    if (destination === (isDaap ? '/daap/revisados' : '/revisor/completados')) {
      closeReview()
      setView('completed')
      onNavigationHandled()
    }
    if (!isDaap && (destination === '/revisor/defensas-privada' || destination === '/revisor/defensas-publica')) {
      closeReview()
      setDefenseType(destination === '/revisor/defensas-privada' ? 'PRIVATE' : 'PUBLIC')
      setView('defenses')
      onNavigationHandled()
    }
  }, [navigationTarget, onNavigationHandled])

  useEffect(() => {
    if (!focusedProjectId || selectedReview) return
    if (view === 'pending' || view === 'completed' || view === 'defenses') document.getElementById(`reviewer-project-${focusedProjectId}`)?.scrollIntoView({ block: 'center' })
  }, [focusedProjectId, selectedReview, view, defenseType])

  useEffect(() => {
    if (selectedReview) document.querySelector('.reviewer-page .reviewer-workspace')?.scrollIntoView({ block: 'start' })
  }, [selectedReview])

  function openReview(review: ReviewerReview) {
    setSelectedReview(review)
    setGeneralComment('')
    setAttachment(null)
    setObservationDrafts([''])
    setFormatRatings({})
    setBackgroundRatings({})
    setPublicRatification('')
    setMessage('')
  }

  function closeReview() {
    setSelectedReview(null)
    setGeneralComment('')
    setAttachment(null)
    setObservationDrafts([''])
    setFormatRatings({})
    setBackgroundRatings({})
    setPublicRatification('')
  }

  function updateObservation(index: number, value: string) {
    setObservationDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? value : item))
  }

  function removeObservation(index: number) {
    setObservationDrafts((current) => current.length === 1 ? [''] : current.filter((_item, itemIndex) => itemIndex !== index))
  }

  async function submitDecision(decision: 'APROBADO' | 'OBSERVADO') {
    if (!selectedReview) return
    const observations = observationDrafts.map((item) => item.trim()).filter(Boolean)
    const isPrivateDefense = !isDaap && selectedReview.profile.type === 'DOCUMENTO_PRIVADO'
    const isPublicDefense = !isDaap && selectedReview.profile.type === 'DOCUMENTO_PUBLICO'
    const selectedFormat = isPrivateDefense || isPublicDefense ? [] : formatCriteria.map(([code]) => ({ code, value: formatRatings[code] ?? '' }))
    const selectedBackground = isPublicDefense ? [] : (isPrivateDefense ? privateDefenseCriteria : backgroundCriteria).map(([code]) => ({ code, value: backgroundRatings[code] ?? '' }))
    if (selectedFormat.some((item) => !item.value) || selectedBackground.some((item) => !item.value) || (isPublicDefense && !publicRatification)) {
      setMessage(isPublicDefense ? 'Selecciona la ratificación para defensa pública.' : 'Completa todos los criterios de formato y de fondo antes de emitir el dictamen.')
      return
    }
    if (decision === 'OBSERVADO' && observations.length === 0) {
      setMessage(isDaap ? 'Registra al menos una observación antes de rechazar el documento.' : 'Registra al menos una observación antes de devolver el perfil.')
      return
    }
    if (attachment && attachment.size > 4 * 1024 * 1024) {
      setMessage(attachmentLimitMessage)
      return
    }
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/${isDaap ? 'daap' : 'reviewer'}/reviews/${selectedReview.id}/decision`, reviewDecisionInit({ decision, generalComment: generalComment.trim(), observations, formatCriteria: selectedFormat, backgroundCriteria: selectedBackground, publicRatification }, attachment))
      await onRefresh()
      closeReview()
      setView('completed')
      setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible registrar el dictamen.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function documentHref(review: ReviewerReview) {
    const query = `version=${review.profile.versionId}`
    return isDaap ? `/api/projects/${review.projectId}/documents/${review.profile.documentId}/download?${query}` : `/api/reviewer/documents/${review.profile.documentId}/download?${query}`
  }

  function decisionLabel(decision: ReviewerReview['decision']) {
    if (decision === 'APROBADO') return 'Aprobado'
    if (decision === 'OBSERVADO') return isDaap ? 'Rechazado' : 'Con observaciones'
    if (decision === 'RECHAZADO') return 'Rechazado'
    return 'Pendiente'
  }

  function reviewCard(review: ReviewerReview, showAction = true) {
    const isObserved = review.decision === 'OBSERVADO'
    return <article className={`reviewer-card${focusedProjectId === review.projectId ? ' is-notification-target' : ''}`} id={`reviewer-project-${review.projectId}`} key={review.id}>
      <div className="reviewer-card-top"><div><span className="tutor-code">{review.code}</span><span className="reviewer-round">Ronda {review.roundNumber} · {reviewerRoleLabel(review.assignmentType)}</span></div><span className={`reviewer-decision decision-${review.decision.toLowerCase()}`}>{decisionLabel(review.decision)}</span></div>
      <h2>{review.title}</h2>
      <p className="tutor-card-description">{review.description}</p>
      <ReviewProgress reviews={review.teamReviews} />
      <div className="tutor-project-meta"><span><Icon name="user" />{review.students}</span><span><Icon name="clipboard" />{review.modality}</span><span><Icon name="check" />{review.phase} · {review.status}</span></div>
      <DefensesCard defenses={review.defenses} />
      <DefenseScheduleStatus defenses={review.defenses} />
      <ProjectPhaseTimeline inCard phaseCode={review.phaseCode} statusCode={review.statusCode} defenses={review.defenses} />
      <div className="reviewer-card-info"><div><small>Revisión habilitada</small><strong>{formatDate(review.requestedAt)}</strong></div><div><small>{reviewDocumentLabel(review.profile.type)} asignado</small>{review.assignmentActive ? <a className="document-download reviewer-document-link" href={documentHref(review)}><Icon name="download" />V{review.profile.version} · Descargar</a> : <span>V{review.profile.version}</span>}</div></div>
      <VersionHistory key={`${review.projectId}-${review.decision}-${review.teamReviews.map((item) => item.decision).join()}`} lazy projectId={review.projectId} />
      {review.decision !== 'PENDIENTE' && <div className={isObserved ? 'reviewer-result is-observed' : 'reviewer-result'}><strong>{isObserved ? `${review.observations.length} observación${review.observations.length === 1 ? '' : 'es'} registrada${review.observations.length === 1 ? '' : 's'}` : 'Dictamen emitido sin observaciones'}</strong>{isObserved && review.observations.length > 0 && <ol className="reviewer-result-observations">{review.observations.map((observation) => <li key={observation.number}>{observation.detail}</li>)}</ol>}{review.generalComment && <p>{isObserved ? 'Comentario: ' : ''}{review.generalComment}</p>}</div>}
      {showAction && !review.canSubmit && review.decision === 'PENDIENTE' && review.formAvailableFrom && <div className="tutor-actions"><button className="primary-button" disabled type="button"><Icon name="clipboard" />Disponible desde {formatDate(review.formAvailableFrom)}</button></div>}
      {showAction && review.canSubmit && <div className="tutor-actions"><button className="primary-button" onClick={() => openReview(review)} type="button"><Icon name="clipboard" />{isDaap ? 'Revisar documento privado' : review.profile.type === 'DOCUMENTO_PUBLICO' ? 'Evaluar defensa pública' : review.profile.type === 'DOCUMENTO_PRIVADO' ? 'Evaluar defensa privada' : 'Revisar perfil'}</button></div>}
    </article>
  }

  function defenseProjectCard(project: ReviewerDashboard['defenseProjects'][number]) {
    return <article className={`reviewer-card reviewer-defense-card${focusedProjectId === project.projectId ? ' is-notification-target' : ''}`} id={`reviewer-project-${project.projectId}`} key={project.projectId}>
      <div className="reviewer-card-top"><span className="tutor-code">{project.code}</span><span className="reviewer-decision decision-pendiente">Defensa</span></div>
      <h2>{project.title}</h2>
      <div className="tutor-project-meta"><span><Icon name="user" />{project.students}</span><span><Icon name="check" />{project.phase} · {project.status}</span></div>
      <DefensesCard defenses={project.defenses} />
      <DefenseScheduleStatus defenses={project.defenses} />
      <ProjectPhaseTimeline inCard phaseCode={project.phaseCode} statusCode={project.statusCode} defenses={project.defenses} />
    </article>
  }

  const defenseReviews = [...data.pendingReviews, ...data.completedReviews].filter((review) => defenseType === 'PRIVATE' ? review.profile.type === 'DOCUMENTO_PRIVADO' : review.profile.type === 'DOCUMENTO_PUBLICO')
  const scheduleProjects = data.defenseProjects.filter((project) => defenseType === 'PRIVATE' ? project.defenses.private.available : project.defenses.public.available)
  const reviewedProjectIds = new Set(defenseReviews.map((review) => review.projectId))
  const scheduleOnlyProjects = scheduleProjects.filter((project) => !reviewedProjectIds.has(project.projectId))
  const isPrivateForm = !isDaap && selectedReview?.profile.type === 'DOCUMENTO_PRIVADO'
  const heading = selectedReview ? 'Emitir dictamen' : view === 'home' ? 'Inicio' : view === 'pending' ? 'Revisiones pendientes' : view === 'completed' ? 'Proyectos revisados' : view === 'defenses' ? 'Defensas' : 'Notificaciones'

  return <main className="student-page reviewer-page">
    <PortalSidebar className="reviewer-sidebar">
      <div>
        <PortalBrand />
        <nav aria-label={isDaap ? 'Navegación del DAAP' : 'Navegación del revisor'} className="student-nav">
          <button className={!selectedReview && view === 'home' ? 'is-active' : ''} onClick={() => { closeReview(); setView('home') }} type="button"><Icon name="dashboard" /><span>Inicio</span></button>
          <button className={!selectedReview && view === 'pending' ? 'is-active' : ''} onClick={() => { closeReview(); setView('pending') }} type="button"><Icon name="clipboard" /><span>Por revisar</span>{data.summary.pending > 0 && <b className="nav-count">{data.summary.pending}</b>}</button>
          <button className={!selectedReview && view === 'completed' ? 'is-active' : ''} onClick={() => { closeReview(); setView('completed') }} type="button"><Icon name="check" /><span>Proyectos revisados</span></button>
          {!isDaap && <button className={!selectedReview && view === 'defenses' ? 'is-active' : ''} onClick={() => { closeReview(); setView('defenses') }} type="button"><Icon name="file" /><span>Defensas</span></button>}
        </nav>
      </div>
      <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
    </PortalSidebar>

    <section className="student-content">
      <header className="student-header tutor-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
      <div className="student-main reviewer-main" key={selectedReview ? `review-${selectedReview.id}` : view}>
        <div className="student-title-row tutor-title"><div><h1>{heading}</h1></div></div>
        {message && <p className="student-message is-visible tutor-message">{message}</p>}

        {selectedReview && <section className="reviewer-workspace">
          <button className="text-button reviewer-back" onClick={closeReview} type="button">← Volver a revisiones pendientes</button>
          <div className="reviewer-workspace-heading"><div><span className="tutor-code">{selectedReview.code}</span><h2>{selectedReview.title}</h2><p>{selectedReview.description}</p></div><span className="reviewer-decision decision-pendiente">Ronda {selectedReview.roundNumber}</span></div>
          <section className="reviewer-project-context"><div><small>Estudiante(s)</small><strong>{selectedReview.students}</strong><span>{selectedReview.registrations}</span></div><div><small>Objetivo general</small><p>{selectedReview.generalObjective}</p></div><div><small>Revisión habilitada</small><strong>{formatDate(selectedReview.requestedAt)}</strong></div></section>
          <section className="reviewer-document-panel"><div><Icon name="file" /><div><small>Documento para revisar</small><strong>{selectedReview.profile.filename}</strong><span>Versión {selectedReview.profile.version} subida el {formatDate(selectedReview.profile.uploadedAt)}</span></div></div><a className="primary-button" href={documentHref(selectedReview)}><Icon name="download" />Descargar {reviewDocumentLabel(selectedReview.profile.type).toLowerCase()}</a></section>
          <section className="reviewer-form-card"><div className="admin-operation-heading"><Icon name="file" /><div><h2>Historial de versiones</h2></div></div><VersionHistory projectId={selectedReview.projectId} /></section>
          <section className="reviewer-form-card review-matrix-card"><div className="admin-operation-heading"><Icon name="clipboard" /><div><p>{isPrivateForm ? 'Formulario 3' : 'Formulario 2'}</p><h2>{isPrivateForm ? 'Revisión antes de defensa privada' : 'Formato, forma y fondo'}</h2></div></div>{!isPrivateForm && <section className="review-matrix"><h3>Formato y forma <b>*</b></h3>{formatCriteria.map(([code, label]) => <div className="matrix-row" key={code}><span>{label}</span><div>{(['SI', 'NO'] as const).map((value) => <label key={value}><input checked={formatRatings[code] === value} disabled={isSubmitting} name={`format-${code}`} onChange={() => setFormatRatings((current) => ({ ...current, [code]: value }))} type="radio" value={value} />{value === 'SI' ? 'Sí' : 'No'}</label>)}</div></div>)}</section>}<section className="review-matrix"><h3>Observaciones de fondo <b>*</b></h3>{(isPrivateForm ? privateDefenseCriteria : backgroundCriteria).map(([code, label]) => <div className="matrix-row" key={code}><span>{label}</span><div>{(['MALO', 'REGULAR', 'BUENO'] as const).map((value) => <label key={value}><input checked={backgroundRatings[code] === value} disabled={isSubmitting} name={`background-${code}`} onChange={() => setBackgroundRatings((current) => ({ ...current, [code]: value }))} type="radio" value={value} />{value[0]}{value.slice(1).toLowerCase()}</label>)}</div></div>)}</section></section>
          <section className="reviewer-form-card"><div className="admin-operation-heading"><Icon name="clipboard" /><div><h2>Dictamen</h2></div></div><p>{isDaap ? 'Tu dictamen cierra la ronda y no podrá modificarse después de guardarlo.' : 'Tu dictamen no podrá modificarse después de guardarlo. La ronda se cerrará cuando ambos revisores hayan respondido.'}</p><label className="form-field"><span>Comentario general</span><textarea disabled={isSubmitting} onChange={(event) => setGeneralComment(event.target.value)} rows={3} value={generalComment} /></label>{selectedReview.profile.type !== 'DOCUMENTO_PUBLICO' && <ReviewAttachmentField disabled={isSubmitting} key={selectedReview.id} onChange={setAttachment} />}<div className="reviewer-observations"><div><strong>Observaciones puntuales</strong><small>{isDaap ? 'Son obligatorias solo si rechazas el documento.' : 'Son obligatorias solo si devuelves el documento.'}</small></div>{observationDrafts.map((observation, index) => <div className="reviewer-observation-row" key={index}><span>{index + 1}</span><textarea aria-label={`Observación ${index + 1}`} disabled={isSubmitting} onChange={(event) => updateObservation(index, event.target.value)} rows={2} value={observation} />{observationDrafts.length > 1 && <button aria-label={`Eliminar observación ${index + 1}`} className="icon-button" disabled={isSubmitting} onClick={() => removeObservation(index)} type="button"><Icon name="trash" /></button>}</div>)}<button className="text-button" disabled={isSubmitting || observationDrafts.length >= 20} onClick={() => setObservationDrafts((current) => [...current, ''])} type="button"><Icon name="plus" />Añadir observación</button></div><div className="reviewer-decision-actions"><button className="secondary-button" disabled={isSubmitting} onClick={() => void submitDecision('APROBADO')} type="button">{isSubmitting ? 'Guardando…' : <><Icon name="check" />Aprobar {reviewDocumentLabel(selectedReview.profile.type).toLowerCase()}</>}</button><button className="primary-button reviewer-observe-button" disabled={isSubmitting} onClick={() => void submitDecision('OBSERVADO')} type="button">{isSubmitting ? 'Guardando…' : isDaap ? 'Rechazar' : 'Devolver con observaciones'} <Icon name="arrow" /></button></div></section>
        </section>}

        {selectedReview?.profile.type === 'DOCUMENTO_PUBLICO' && <section className="reviewer-form-card public-defense-ratification"><div className="admin-operation-heading"><Icon name="clipboard" /><div><p>Formulario 4</p><h2>Ratificación para defensa pública</h2></div></div><p>Habiéndose verificado las correcciones sugeridas en la defensa privada, indica si el postulante está facultado para ingresar a defensa pública.</p><div className="review-matrix"><h3>Ratificación <b>*</b></h3><div className="matrix-row"><span>Dictamen</span><div>{(['SI', 'NO', 'PARCIALMENTE'] as const).map((value) => <label key={value}><input checked={publicRatification === value} disabled={isSubmitting} name="reviewer-public-ratification" onChange={() => setPublicRatification(value)} type="radio" />{value === 'SI' ? 'Sí' : value === 'NO' ? 'No' : 'Parcialmente'}</label>)}</div></div></div><label className="form-field"><span>Observación de devolución</span><textarea disabled={isSubmitting} onChange={(event) => updateObservation(0, event.target.value)} placeholder="Obligatoria si marcas No o Parcialmente." rows={3} value={observationDrafts[0] ?? ''} /></label><ReviewAttachmentField disabled={isSubmitting} key={selectedReview.id} onChange={setAttachment} /><button className="primary-button" disabled={isSubmitting} onClick={() => void submitDecision(publicRatification === 'SI' ? 'APROBADO' : 'OBSERVADO')} type="button">{isSubmitting ? 'Guardando…' : 'Guardar ratificación'} <Icon name="arrow" /></button></section>}
        {!selectedReview && view === 'home' && <>
          <section className="tutor-stats reviewer-stats"><div><small>Revisiones pendientes</small><strong>{data.summary.pending}</strong></div><div><small>Dictámenes emitidos</small><strong>{data.summary.completed}</strong></div></section>
          {data.pendingReviews.length > 0 ? <section className="tutor-section"><div className="tutor-section-heading"><div><h2>Revisiones pendientes</h2></div><button className="text-button" onClick={() => setView('pending')} type="button">Ver todas</button></div><div className="tutor-cards">{data.pendingReviews.slice(0, 2).map((review) => reviewCard(review))}</div></section> : <section className="tutor-empty"><Icon name="check" /><strong>No tienes revisiones pendientes.</strong></section>}
        </>}
        {!selectedReview && view === 'pending' && (data.pendingReviews.length > 0 ? <div className="tutor-cards">{data.pendingReviews.map((review) => reviewCard(review))}</div> : <section className="tutor-empty"><Icon name="check" /><strong>No tienes revisiones pendientes.</strong></section>)}
        {!selectedReview && view === 'completed' && (data.completedReviews.length > 0 ? <div className="tutor-cards">{data.completedReviews.map((review) => reviewCard(review, false))}</div> : <section className="tutor-empty"><Icon name="clipboard" /><strong>Aún no emitiste dictámenes.</strong></section>)}
        {!selectedReview && view === 'defenses' && <><div className="defense-tabs"><button className={defenseType === 'PRIVATE' ? 'is-active' : ''} onClick={() => setDefenseType('PRIVATE')} type="button">Defensa privada</button><button className={defenseType === 'PUBLIC' ? 'is-active' : ''} onClick={() => setDefenseType('PUBLIC')} type="button">Defensa pública</button></div>{scheduleOnlyProjects.length > 0 && <div className="tutor-cards">{scheduleOnlyProjects.map(defenseProjectCard)}</div>}{defenseReviews.length > 0 ? <div className="tutor-cards">{defenseReviews.map((review) => reviewCard(review, review.canSubmit))}</div> : scheduleOnlyProjects.length === 0 && <section className="tutor-empty"><Icon name="file" /><strong>No tienes proyectos en esta defensa.</strong></section>}</>}
      </div>
    </section>
  </main>
}

function AdminProjectWorkspace({ projectId, user, onBack, onLogout, onRefresh, sessionActions }: { projectId: string; user: AdministratorUser; onBack: () => void; onLogout: () => Promise<void>; onRefresh: () => Promise<void>; sessionActions: ReactNode }) {
  const [detail, setDetail] = useState<AdminProjectDetail | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [tutorId, setTutorId] = useState('')
  const [reviewer1Id, setReviewer1Id] = useState('')
  const [reviewer2Id, setReviewer2Id] = useState('')
  const [daapId, setDaapId] = useState('')
  const [profileVersionId, setProfileVersionId] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [confirming, setConfirming] = useState<'close' | 'cancel' | null>(null)
  const [cancelDetail, setCancelDetail] = useState('')

  async function loadDetail() {
    setIsLoading(true)
    try {
      const payload = await api<AdminProjectDetail>(`/api/admin/projects/${projectId}`)
      setDetail(payload)
      setTutorId(payload.assignments.find((item) => item.type === 'TUTOR')?.teacherId ?? '')
      setReviewer1Id(payload.assignments.find((item) => item.type === 'REVISOR_1')?.teacherId ?? '')
      setReviewer2Id(payload.assignments.find((item) => item.type === 'REVISOR_2')?.teacherId ?? '')
      setDaapId(payload.assignments.find((item) => item.type === 'DAAP' && item.active)?.teacherId ?? '')
      setProfileVersionId(payload.profiles[0]?.versionId ?? '')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible cargar el proyecto.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { void loadDetail() }, [projectId])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [projectId])

  async function submitTutor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${projectId}/assignments`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tutorId }) })
      setMessage(result.message)
      await onRefresh()
      await loadDetail()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible enviar la invitación al tutor.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function submitAssignments(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${projectId}/reviewers`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reviewer1Id, reviewer2Id }) })
      setMessage(result.message)
      await onRefresh()
      await loadDetail()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible actualizar los responsables.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function submitDaap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${projectId}/daap`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ daapId }) })
      setMessage(result.message)
      await onRefresh()
      await loadDetail()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible asignar el DAAP.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function startReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${projectId}/review-rounds`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionId: profileVersionId }) })
      setMessage(result.message)
      await onRefresh()
      await loadDetail()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible iniciar la revisión.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function cancelProject() {
    setConfirming(null)
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${projectId}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: cancelReason, detail: cancelDetail }) })
      setMessage(result.message)
      await onRefresh()
      await loadDetail()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible anular el proyecto.')
    } finally {
      setIsSubmitting(false)
    }
  }

  async function closeProject() {
    setConfirming(null)
    setIsSubmitting(true)
    setMessage('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${projectId}/close`, { method: 'POST' })
      setMessage(result.message)
      await onRefresh()
      await loadDetail()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible cerrar el proyecto.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const tutors = detail?.staff.filter((item) => item.roles.includes('TUTOR')) ?? []
  const reviewers = detail?.staff.filter((item) => item.roles.includes('REVISOR')) ?? []
  const currentDaap = detail?.assignments.find((item) => item.type === 'DAAP' && item.active)
  const engagedTeacherIds = new Set(detail?.assignments.filter((item) => item.type !== 'DAAP' && (item.type === 'TUTOR' ? !item.finishedAt : item.active)).map((item) => item.teacherId))
  const daapCandidates = detail?.staff.filter((item) => item.roles.includes('DAAP') && !engagedTeacherIds.has(item.id)) ?? []
  const isCancelled = detail?.project.statusCode === 'ANULADO'
  const isFinalized = detail?.project.statusCode === 'FINALIZADO'
  const tutorAssignment = detail?.assignments.find((item) => item.type === 'TUTOR')
  const pendingTutorReplacement = detail?.assignments.find((item) => item.type === 'TUTOR' && !item.active && !item.finishedAt)
  const tutorConfirmed = Boolean(tutorAssignment?.active && tutorAssignment.respondedAt && !tutorAssignment.finishedAt)
  const assignedReviewers = detail?.assignments.filter((item) => item.type === 'REVISOR_1' || item.type === 'REVISOR_2').filter((item) => item.active && !item.finishedAt) ?? []
  const hasOpenRound = Boolean(detail?.rounds.some((round) => !round.closedAt && !round.isDaap))
  const firstReviewReady = Boolean(tutorConfirmed && assignedReviewers.length === 2 && !hasOpenRound && detail?.rounds.length === 0)
  const isClosed = isCancelled || isFinalized

  return <main className="student-page admin-page">
    <PortalSidebar className="admin-sidebar"><div><PortalBrand /><nav aria-label="Navegación de Administración" className="student-nav"><button className="is-active" onClick={onBack} type="button"><Icon name="clipboard" /><span>Proyectos</span></button></nav></div><div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div></PortalSidebar>
    <section className="student-content"><header className="student-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header><div className="student-main admin-main admin-workspace">
      <button className="text-button admin-back" onClick={onBack} type="button">← Volver a proyectos</button>
      {isLoading && <section className="documents-loading">Cargando…</section>}
      {!isLoading && !detail && <section className="tutor-empty"><Icon name="clipboard" /><strong>No fue posible cargar el proyecto.</strong><span>{message || 'Intenta nuevamente desde el listado.'}</span></section>}
      {!isLoading && detail && <>
        <div className="breadcrumb">Administración <span>/</span> Proyectos <span>/</span> {detail.project.code}</div>
        <div className="student-title-row admin-title"><div><h1>{detail.project.title}</h1><p>{detail.project.code} · {detail.project.management} · {detail.project.modality}</p></div><span className={`admin-status status-${detail.project.statusCode.toLocaleLowerCase()}`}>{detail.project.phase} · {detail.project.status}</span></div>
        <ProjectPhaseTimeline phaseCode={detail.project.phaseCode} statusCode={detail.project.statusCode} defenses={detail.project.defenses} tutorInvitationPending={detail.assignments.some((item) => item.type === 'TUTOR' && !item.active && !item.finishedAt)} />
        {message && <p className="student-message is-visible tutor-message">{message}</p>}
        <section className="admin-project-context"><div><small>Estudiante{detail.students.length === 1 ? '' : 's'}</small><strong>{detail.students.map((item) => item.name).join(', ') || 'Sin estudiante asignado'}</strong><span>{detail.students.map((item) => item.registration).join(', ')}</span></div><div><small>Objetivo general</small><p>{detail.project.generalObjective}</p></div></section>
        <DefensesCard defenses={detail.project.defenses} />
        <section className="admin-operation-card admin-project-proposal"><div className="admin-operation-heading"><Icon name="file" /><div><h2>Formulario 1</h2></div></div><p>Solo lectura: Administración no puede modificar estos datos.</p><div className="admin-proposal-data"><div><small>Descripción de la propuesta</small><p>{detail.project.description}</p></div></div><div className="admin-profile-downloads"><div><small>Perfil del proyecto</small><strong>{detail.profiles.length > 0 ? `${detail.profiles.length} versión${detail.profiles.length === 1 ? '' : 'es'} registrada${detail.profiles.length === 1 ? '' : 's'}` : 'Sin perfil adjunto'}</strong></div>{detail.profiles.map((profile) => <a className="document-download admin-document-link" href={`/api/admin/documents/${profile.documentId}/download?versionId=${profile.versionId}`} key={profile.versionId}><Icon name="download" />Perfil V{profile.version}</a>)}</div></section>

        {!isClosed && <div className="admin-operation-grid">
          <form className="admin-operation-card" onSubmit={(event) => void submitTutor(event)}><div className="admin-operation-heading"><Icon name="user" /><div><p>Paso 1</p><h2>Tutor propuesto</h2></div></div><p>Durante una ronda abierta, el tutor actual conserva su evaluación pendiente hasta que el reemplazo acepte.</p><label className="form-field"><span>Tutor <b>*</b></span><select disabled={isSubmitting} onChange={(event) => setTutorId(event.target.value)} value={tutorId}><option value="">Selecciona un tutor</option>{tutors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><p className={tutorConfirmed ? 'admin-assignment-state is-confirmed' : 'admin-assignment-state'}>{pendingTutorReplacement ? `${pendingTutorReplacement.teacher} debe aceptar el reemplazo; ${tutorAssignment?.teacher} conserva la ronda actual.` : tutorConfirmed ? `Tutor confirmado: ${tutorAssignment?.teacher}` : tutorAssignment ? `Esperando respuesta de ${tutorAssignment.teacher}.` : 'Aún no se propuso un tutor.'}</p><button className="secondary-button" disabled={isSubmitting || !tutorId} type="submit">{hasOpenRound && tutorAssignment ? 'Proponer reemplazo del tutor' : tutorAssignment ? 'Cambiar tutor propuesto' : 'Enviar invitación al tutor'}</button></form>
          <form className="admin-operation-card" onSubmit={(event) => void submitAssignments(event)}><div className="admin-operation-heading"><Icon name="clipboard" /><div><p>Paso 2</p><h2>Asignar revisores</h2></div></div><p>{hasOpenRound ? 'La ronda está en curso. Si reemplazas a un revisor que aún no emitió dictamen, su evaluación pendiente se transferirá al nuevo revisor.' : tutorConfirmed ? 'El tutor aceptó la invitación. Define Revisor 1 y Revisor 2; el tutor recibirá una notificación cuando el equipo quede asignado.' : 'La asignación se habilitará cuando el tutor propuesto acepte la invitación.'}</p><label className="form-field"><span>Revisor 1 <b>*</b></span><select disabled={isSubmitting || !tutorConfirmed} onChange={(event) => setReviewer1Id(event.target.value)} value={reviewer1Id}><option value="">Selecciona al Revisor 1</option>{reviewers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="form-field"><span>Revisor 2 <b>*</b></span><select disabled={isSubmitting || !tutorConfirmed} onChange={(event) => setReviewer2Id(event.target.value)} value={reviewer2Id}><option value="">Selecciona al Revisor 2</option>{reviewers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="primary-button" disabled={isSubmitting || !tutorConfirmed || !reviewer1Id || !reviewer2Id} type="submit">{hasOpenRound ? 'Guardar cambios y reasignar pendientes' : 'Guardar equipo evaluador'}</button></form>
          <form className="admin-operation-card" onSubmit={(event) => void submitDaap(event)}><div className="admin-operation-heading"><Icon name="user" /><div><h2>DAAP del proyecto</h2></div></div><p>Aprueba el documento privado antes de la defensa. No puede ser tutor ni revisor del mismo proyecto.</p>{!currentDaap && detail.project.defenses.private.daapStatus === 'PENDIENTE' &&<p className="admin-assignment-state">Falta asignar DAAP</p>}<label className="form-field"><span>DAAP <b>*</b></span><select disabled={isSubmitting} onChange={(event) => setDaapId(event.target.value)} value={daapId}><option value="">Selecciona al DAAP</option>{daapCandidates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><p className={currentDaap ? 'admin-assignment-state is-confirmed' : 'admin-assignment-state'}>{currentDaap ? `DAAP actual: ${currentDaap.teacher}` : 'Aún no se asignó un DAAP.'}</p><button className="secondary-button" disabled={isSubmitting || !daapId || daapId === currentDaap?.teacherId} type="submit">{currentDaap ? 'Cambiar DAAP' : 'Asignar DAAP'}</button></form>
          {detail.rounds.length === 0 && <form className="admin-operation-card" onSubmit={(event) => void startReview(event)}><div className="admin-operation-heading"><Icon name="file" /><div><p>Paso 3</p><h2>Habilitar primera revisión</h2></div></div><p>{firstReviewReady ? 'Selecciona la versión del perfil para habilitarla al tutor y a los dos revisores. Si siguen pendientes, recibirán recordatorios desde el segundo día.' : 'Esta acción se habilita cuando el tutor haya aceptado, estén asignados los dos revisores y no exista una ronda abierta.'}</p><label className="form-field"><span>Versión del perfil <b>*</b></span><select disabled={isSubmitting || detail.profiles.length === 0} onChange={(event) => setProfileVersionId(event.target.value)} value={profileVersionId}><option value="">Selecciona una versión</option>{detail.profiles.map((item) => <option key={item.versionId} value={item.versionId}>V{item.version} · {item.filename}</option>)}</select></label><button className="primary-button" disabled={isSubmitting || !firstReviewReady || detail.profiles.length === 0 || !profileVersionId} type="submit">Habilitar revisión</button></form>}
        </div>}


        <section className="admin-operation-card"><div className="admin-operation-heading"><Icon name="file" /><div><h2>Historial de versiones</h2></div></div><VersionHistory key={`${projectId}-${detail.rounds.length}-${detail.rounds.map((round) => round.closedAt ?? 'open').join()}`} projectId={projectId} /></section>

        <section className="admin-operation-card admin-round-history"><div className="admin-operation-heading"><Icon name="clipboard" /><div><h2>Rondas de revisión</h2></div></div>{detail.rounds.length === 0 ? <p className="admin-empty-copy">Sin rondas</p> : <div className="admin-round-list">{detail.rounds.map((round) => <article className={round.closedAt ? 'admin-round is-closed' : 'admin-round'} key={round.id}><div><strong>Ronda {round.number} · {reviewRoundDocumentLabel(round.documentType)} V{round.version}</strong><span>Habilitada: {formatDate(round.requestedAt)}</span></div><div className="admin-reviewers">{round.reviews.map((review) => <span key={review.id}><b>{review.assignmentType === 'TUTOR' ? 'T' : review.assignmentType === 'REVISOR_1' ? 'R1' : review.assignmentType === 'DAAP' ? 'DAAP' : 'R2'}</b>{review.reviewer}: {review.assignmentType === 'DAAP' && review.decision === 'OBSERVADO' ? 'Rechazado' : review.assignmentType === 'DAAP' && review.decision === 'APROBADO' ? 'Aprobado' : review.decision}{review.openObservations > 0 ? ` · ${review.openObservations} observación(es)` : ''}</span>)}</div></article>)}</div>}</section>

        {!isClosed && <section className="admin-operation-card admin-close-card"><div className="admin-operation-heading"><Icon name="check" /><div><h2>Cerrar proyecto</h2></div></div><p>{detail.closure.eligible ? `La ronda pública ${detail.closure.roundNumber ?? ''} fue aprobada por tutor, Revisor 1 y Revisor 2. El proyecto está listo para finalizar.` : detail.closure.reason}</p><button className="primary-button" disabled={isSubmitting || !detail.closure.eligible} onClick={() => setConfirming('close')} type="button">Cerrar proyecto</button></section>}

        {isFinalized ? <section className="admin-cancellation admin-finalization"><Icon name="check" /><div><h2>Proyecto finalizado</h2><p>La defensa pública fue aprobada y Administración cerró el proceso académico.</p></div></section> : isCancelled ? <section className="admin-cancellation"><Icon name="trash" /><div><h2>Proyecto anulado</h2><p><strong>{detail.cancellation?.reason}</strong> · {detail.cancellation?.detail}</p><small>{detail.cancellation?.cancelledAt && formatDate(detail.cancellation.cancelledAt)}</small></div></section> : <div className="admin-operation-grid admin-secondary-grid admin-cancel-only"><form className="admin-operation-card admin-cancel-card" onSubmit={(event) => { event.preventDefault(); if (cancelReason.trim().length < 5 || cancelDetail.trim().length < 10) { setMessage('Indica un motivo (mínimo 5 caracteres) y un detalle de al menos 10 caracteres para anular el proyecto.'); return } setConfirming('cancel') }}><div className="admin-operation-heading"><Icon name="trash" /><div><h2>Anular proyecto</h2></div></div><p>Esta acción cierra asignaciones y rondas abiertas, y conserva el registro de anulación.</p><label className="form-field"><span>Motivo <b>*</b></span><input disabled={isSubmitting} onChange={(event) => setCancelReason(event.target.value)} placeholder="Ej.: Abandono del proyecto" value={cancelReason} /></label><label className="form-field"><span>Detalle <b>*</b></span><textarea disabled={isSubmitting} onChange={(event) => setCancelDetail(event.target.value)} placeholder="Explica la situación para el historial académico." rows={3} value={cancelDetail} /></label><button className="danger-button" disabled={isSubmitting} type="submit">Anular proyecto</button></form></div>}
      </>}
      {confirming && <Modal className="notification-history-dialog" label={confirming === 'close' ? 'Confirmar cierre' : 'Confirmar anulación'} onClose={() => setConfirming(null)}>
        <h2>{confirming === 'close' ? 'Cerrar proyecto' : 'Anular proyecto'}</h2>
        <p>{confirming === 'close' ? 'Se finalizará el proceso de titulación de este proyecto. Esta acción no se puede deshacer.' : 'Se cerrarán las asignaciones y rondas abiertas del proyecto. Esta acción no se puede deshacer.'}</p>
        <div className="tutor-actions"><button className="secondary-button" onClick={() => setConfirming(null)} type="button">Cancelar</button><button className="danger-button" onClick={() => void (confirming === 'close' ? closeProject() : cancelProject())} type="button">{confirming === 'close' ? 'Cerrar proyecto' : 'Anular proyecto'}</button></div>
      </Modal>}
    </div></section>
  </main>
}

function AdminDefensesPanel({ kind, onRefresh }: { kind: 'PRIVATE' | 'PUBLIC'; onRefresh: () => Promise<void> }) {
  const [projects, setProjects] = useState<AdminDefenseProject[]>([])
  const [filter, setFilter] = useState<'ALL' | 'SCHEDULED' | 'PENDING'>('ALL')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [form, setForm] = useState({ date: '', time: '', location: '' })
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [formError, setFormError] = useState('')
  const defenseLabel = kind === 'PRIVATE' ? 'privada' : 'pública'

  async function loadDefenses() {
    setIsLoading(true)
    try {
      const payload = await api<AdminDefensesResponse>(`/api/admin/defenses/${kind}`)
      setProjects(payload.projects)
      setSelectedProjectId((current) => payload.projects.some((item) => item.projectId === current) ? current : '')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible cargar las defensas.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { void loadDefenses() }, [kind])

  const selected = projects.find((project) => project.projectId === selectedProjectId) ?? null
  useEffect(() => { setFormError('') }, [selectedProjectId])
  useEffect(() => {
    if (!selected) return
    const parts = defenseInputParts(selected.scheduledAt)
    setForm({ ...parts, location: selected.location ?? '' })
  }, [selected?.projectId, selected?.scheduledAt, selected?.location])

  useEffect(() => {
    if (!selected) return
    const previousOverflow = document.body.style.overflow
    const closeWithEscape = (event: KeyboardEvent) => {
      // Con el aviso de choque abierto, Escape solo cierra el aviso y el formulario conserva sus datos.
      if (event.key === 'Escape' && !isSubmitting) setSelectedProjectId('')
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeWithEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeWithEscape)
    }
  }, [selected, isSubmitting])

  const visibleProjects = projects.filter((project) => filter === 'ALL' || (filter === 'SCHEDULED' ? Boolean(project.scheduledAt) : !project.scheduledAt))

  async function saveSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    setIsSubmitting(true)
    setMessage('')
    setFormError('')
    try {
      const result = await api<{ message: string }>(`/api/admin/projects/${selected.projectId}/defense-schedules/${kind}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      })
      setMessage(result.message)
      await Promise.all([loadDefenses(), onRefresh()])
      setSelectedProjectId('')
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'No fue posible guardar la programación de la defensa.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return <>
        {message && <p className="student-message is-visible tutor-message">{message}</p>}
    <section className="admin-defense-filters" aria-label={`Filtros de defensas ${defenseLabel}s`}>
      <button className={filter === 'ALL' ? 'is-active' : ''} onClick={() => setFilter('ALL')} type="button">Todas <b>{projects.length}</b></button>
      <button className={filter === 'SCHEDULED' ? 'is-active' : ''} onClick={() => setFilter('SCHEDULED')} type="button">Con fecha establecida <b>{projects.filter((project) => project.scheduledAt).length}</b></button>
      <button className={filter === 'PENDING' ? 'is-active' : ''} onClick={() => setFilter('PENDING')} type="button">Sin fecha establecida <b>{projects.filter((project) => !project.scheduledAt).length}</b></button>
    </section>
    {isLoading ? <section className="documents-loading">Cargando…</section> : visibleProjects.length > 0 ? <div className="admin-defense-list">{visibleProjects.map((project) => <article className={project.scheduledAt ? 'admin-defense-card is-scheduled' : 'admin-defense-card is-pending'} key={project.projectId}>
      <div className="admin-defense-card-main"><div className="admin-project-top"><span className="tutor-code">{project.code}</span><span className="admin-defense-indicator">{project.scheduledAt ? 'Fecha establecida' : project.documentUploaded ? 'Fecha pendiente' : 'Documento pendiente'}</span></div><h2>{project.title}</h2><p>{project.students}</p><div className="admin-defense-meta"><span>{project.phase}</span><span>{project.status}</span></div>{project.scheduledAt ? <div className="admin-defense-date"><strong>{formatDate(project.scheduledAt)}</strong><span>{project.location}</span></div> : null}{!project.documentUploaded && <p className="admin-defense-missing-document" id={`defense-missing-${project.projectId}`}>Falta que el estudiante suba el documento. Para programar la defensa, el estudiante debe enviar su documento de defensa {defenseLabel}.</p>}</div>
      {(() => { const awaitingDaap = kind === 'PRIVATE' && !project.scheduledAt && project.documentUploaded && !['APROBADO', 'NO_APLICA'].includes(project.daapStatus ?? ''); return <button aria-describedby={project.documentUploaded ? undefined : `defense-missing-${project.projectId}`} className="secondary-button" disabled={!project.documentUploaded || awaitingDaap} onClick={() => setSelectedProjectId(project.projectId)} type="button">{awaitingDaap ? (project.daapStatus === 'OBSERVADO' ? 'Rechazado por el DAAP; el estudiante debe subir una versión corregida.' : 'Pendiente de aprobación DAAP') : project.scheduledAt ? 'Gestionar programación' : 'Programar defensa'}</button> })()}
    </article>)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>No hay defensas en este filtro.</strong></section>}
    {selected && <div className="admin-defense-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !isSubmitting) setSelectedProjectId('') }}>
      <form aria-labelledby="defense-schedule-dialog-title" aria-modal="true" className="admin-operation-card admin-defense-editor admin-defense-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => void saveSchedule(event)} role="dialog">
        <div className="admin-defense-modal-heading">
          <div className="admin-operation-heading"><Icon name="file" /><div><p>PROGRAMACIÓN DE DEFENSA {kind === 'PRIVATE' ? 'PRIVADA' : 'PÚBLICA'}</p><h2 id="defense-schedule-dialog-title">{selected.title}</h2></div></div>
          <button aria-label="Cerrar programación" className="admin-defense-modal-close" disabled={isSubmitting} onClick={() => setSelectedProjectId('')} type="button">×</button>
        </div>
        <p>{selected.scheduledAt ? `Programada actualmente para ${formatDate(selected.scheduledAt)} en ${selected.location}.` : `Registra la convocatoria y se notificará al estudiante, tutor, revisores${kind === 'PRIVATE' ? ' y DAAP' : ''} activos.`}</p>
        <div className="admin-defense-form-fields"><label className="form-field"><span>Fecha <b>*</b></span><input disabled={isSubmitting || selected.isClosed} min={defenseInputParts(new Date().toISOString()).date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} required type="date" value={form.date} /></label><label className="form-field"><span>Hora <b>*</b></span><input disabled={isSubmitting || selected.isClosed} onChange={(event) => setForm((current) => ({ ...current, time: event.target.value }))} required type="time" value={form.time} /></label><label className="form-field"><span>Lugar <b>*</b></span><input disabled={isSubmitting || selected.isClosed} maxLength={500} minLength={3} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} placeholder="Ej.: Auditorio del bloque A" required value={form.location} /></label></div>
        {formError && <p className="admin-defense-form-error" role="alert">{formError}</p>}
        {selected.isClosed ? <p className="admin-empty-copy">El proyecto está cerrado; la programación se conserva solo como consulta.</p> : <div className="tutor-actions"><button className="secondary-button" disabled={isSubmitting} onClick={() => setSelectedProjectId('')} type="button">Cancelar</button><button className="primary-button" disabled={isSubmitting} type="submit">{selected.scheduledAt ? 'Guardar cambios' : `Programar defensa ${defenseLabel}`}</button></div>}
      </form>
    </div>}
  </>
}

function AdminDefenseCalendar({ month, onMonthChange, onOpenProject, endpoint = '/api/admin/defense-calendar' }: { endpoint?: string; month: string; onMonthChange: (month: string) => void; onOpenProject: (projectId: string) => void }) {
  const [defenses, setDefenses] = useState<AdminCalendarDefense[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [year, monthNumber] = month.split('-').map(Number)
  const firstDay = Date.UTC(year, monthNumber - 1, 1)
  const gridStart = firstDay - ((new Date(firstDay).getUTCDay() + 6) % 7) * 86400000
  const days = Array.from({ length: 42 }, (_, index) => new Date(gridStart + index * 86400000))
  const dayKey = (date: Date) => date.toISOString().slice(0, 10)
  const from = dayKey(days[0])
  const to = dayKey(days[41])
  const today = defenseInputParts(new Date().toISOString()).date

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError('')
    api<{ defenses: AdminCalendarDefense[] }>(`${endpoint}?from=${from}&to=${to}`)
      .then((result) => { if (!cancelled) setDefenses(result.defenses) })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : 'No fue posible cargar el calendario.') })
      .finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [endpoint, from, to])

  const byDay = new Map<string, AdminCalendarDefense[]>()
  for (const defense of defenses) {
    const key = defenseInputParts(defense.scheduledAt).date
    byDay.set(key, [...(byDay.get(key) ?? []), defense])
  }
  const shiftMonth = (delta: number) => { const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1)); onMonthChange(dayKey(next).slice(0, 7)) }
  const title = new Intl.DateTimeFormat('es-BO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(firstDay).replace(' de ', ' ')
  const hasDefensesThisMonth = defenses.some((defense) => defenseInputParts(defense.scheduledAt).date.startsWith(month))
  const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

  return <section className="admin-calendar" aria-label="Calendario de defensas">
    <div className="admin-calendar-toolbar">
      <div className="admin-calendar-nav">
        <button aria-label="Mes anterior" className="secondary-button" onClick={() => shiftMonth(-1)} type="button">‹</button>
        <button aria-label="Mes siguiente" className="secondary-button" onClick={() => shiftMonth(1)} type="button">›</button>
        <button aria-label="Ir al mes de hoy" className="secondary-button" onClick={() => onMonthChange(today.slice(0, 7))} type="button">Hoy</button>
      </div>
      <h2 aria-live="polite">{title.charAt(0).toLocaleUpperCase('es-BO') + title.slice(1)}</h2>
      <ul className="admin-calendar-legend" aria-label="Leyenda">
        <li><i className="is-private" aria-hidden="true" />Privada pendiente</li>
        <li><i className="is-public" aria-hidden="true" />Pública pendiente</li>
        <li><i className="is-done" aria-hidden="true" />Concluida</li>
      </ul>
    </div>
    {error ? <p className="student-message is-visible tutor-message" role="alert">{error}</p> : null}
    {isLoading ? <section className="documents-loading">Cargando…</section> : <>
      <div className="admin-calendar-weekdays" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
      <ol className="admin-calendar-grid">
        {days.map((date) => {
          const key = dayKey(date)
          const items = byDay.get(key) ?? []
          const outside = !key.startsWith(month)
          const full = new Intl.DateTimeFormat('es-BO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date).replace(',', '')
          return <li aria-current={key === today ? 'date' : undefined} className={`${outside ? 'is-outside' : ''}${key === today ? ' is-today' : ''}${items.length === 0 ? ' is-empty' : ''}`.trim()} key={key}>
            <span className="admin-calendar-day"><b>{date.getUTCDate()}</b><span>{full.charAt(0).toLocaleUpperCase('es-BO') + full.slice(1)}</span></span>
            {items.map((defense) => {
              const time = defenseInputParts(defense.scheduledAt).time
              const typeLabel = defense.type === 'PRIVADA' ? 'privada' : 'pública'
              return <button aria-label={`Defensa ${typeLabel} ${defense.concluded ? 'concluida' : 'pendiente'}, ${time}, ${defense.code}, ${defense.title}`} className={`admin-calendar-defense ${defense.concluded ? 'is-done' : defense.type === 'PRIVADA' ? 'is-private' : 'is-public'}`} key={`${defense.projectId}-${defense.type}`} onClick={() => onOpenProject(defense.projectId)} type="button"><strong>{time} · {defense.code}</strong><small>Defensa {typeLabel}{defense.concluded ? ' · concluida' : ''}</small></button>
            })}
          </li>
        })}
      </ol>
      {!hasDefensesThisMonth && !error && <p className="admin-calendar-empty">No hay defensas programadas este mes.</p>}
    </>}
  </section>
}

type AdminUserInput = {
  firstName: string
  lastName: string
  email: string
  phone: string
  password: string
  roles: RoleCode[]
  active: boolean
  careerId: string
  teacherCode: string
  specialty: string
}

function AdminUserForm({ user, roles, careers, onCancel, onSave }: { user: AdminUser | null; roles: { code: RoleCode; name: string }[]; careers: { id: string; code: string; name: string }[]; onCancel: () => void; onSave: (payload: AdminUserInput) => Promise<void> }) {
  const [form, setForm] = useState<AdminUserInput>({
    firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', email: user?.email ?? '', phone: user?.phone ?? '', password: '',
    roles: user?.roles ?? ['ESTUDIANTE'], active: user?.active ?? true, careerId: user?.careerId ?? '', teacherCode: user?.teacherCode ?? '', specialty: user?.specialty ?? '',
  })
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const needsStudent = form.roles.includes('ESTUDIANTE')

  function toggleRole(role: RoleCode) {
    setForm((current) => {
      if (current.roles.includes(role)) return { ...current, roles: current.roles.filter((item) => item !== role) }
      const roles = [...current.roles, role]
      if (role === 'SECRETARIA') return { ...current, roles: ['SECRETARIA'] }
      if (role === 'ESTUDIANTE') return { ...current, roles: roles.filter((item) => item !== 'TUTOR' && item !== 'REVISOR' && item !== 'DAAP' && item !== 'SECRETARIA') }
      if (role === 'TUTOR' || role === 'REVISOR' || role === 'DAAP') return { ...current, roles: roles.filter((item) => item !== 'ESTUDIANTE' && item !== 'SECRETARIA') }
      return { ...current, roles: roles.filter((item) => item !== 'SECRETARIA') }
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    const email = form.email.trim().toLowerCase()
    if (!user || email !== user.email.toLowerCase() || form.roles.some((role) => !user.roles.includes(role))) {
      const isStudentEmail = /^[^\s@]+@est\.univalle\.edu$/i.test(email)
      const isStaffEmail = /^[^\s@]+@univalle\.edu$/i.test(email)
      if (needsStudent && !isStudentEmail) { setMessage('El correo de un estudiante debe terminar en @est.univalle.edu.'); return }
      if (!needsStudent && !isStaffEmail) { setMessage('El correo de Tutor, Revisor, DAAP, Secretaría o Administrador debe terminar en @univalle.edu.'); return }
    }
    setIsSubmitting(true)
    try {
      await onSave(form)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible guardar el usuario.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return <form className="admin-operation-card admin-user-form" onSubmit={(event) => void submit(event)}>
    <div className="admin-operation-heading"><Icon name="user" /><div><h2>{user ? user.fullName : 'Nuevo usuario'}</h2></div></div>
    <div className="admin-user-form-grid">
      <label className="form-field"><span>Nombres <b>*</b></span><input disabled={isSubmitting} minLength={2} onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))} required value={form.firstName} /></label>
      <label className="form-field"><span>Apellidos <b>*</b></span><input disabled={isSubmitting} minLength={2} onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))} required value={form.lastName} /></label>
      <label className="form-field"><span>Correo institucional <b>*</b></span><input disabled={isSubmitting} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} placeholder="nombre@univalle.edu" required type="email" value={form.email} /></label>
      <label className="form-field"><span>Teléfono</span><input disabled={isSubmitting} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} value={form.phone} /></label>
      <label className="form-field"><span>{user ? 'Nueva contraseña' : 'Contraseña'} {!user && <b>*</b>}</span><input autoComplete="new-password" disabled={isSubmitting} minLength={user ? undefined : 8} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} placeholder={user ? 'Déjala vacía para conservarla' : 'Mínimo 8 caracteres'} required={!user} type="password" value={form.password} /></label>
      <label className="form-field admin-toggle-field"><span>Estado</span><span className="admin-switch"><input checked={form.active} disabled={isSubmitting || user?.id === undefined} onChange={(event) => setForm((current) => ({ ...current, active: event.target.checked }))} type="checkbox" />{form.active ? 'Activo' : 'Inactivo'}</span></label>
    </div>
    <fieldset className="admin-role-fields"><legend>Roles <b>*</b></legend><div>{roles.map((role) => <label className={`admin-role-check role-${role.code.toLowerCase()}`} key={role.code}><input checked={form.roles.includes(role.code)} disabled={isSubmitting} onChange={() => toggleRole(role.code)} type="checkbox" /><span>{role.name}</span></label>)}</div><small>Estudiante puede combinarse con Administrador. Tutor, Revisor, DAAP y Administrador pueden combinarse entre sí. Secretaría no se combina con otros roles.</small></fieldset>
    {needsStudent && <label className="form-field"><span>Carrera <b>*</b></span><select disabled={isSubmitting} onChange={(event) => setForm((current) => ({ ...current, careerId: event.target.value }))} required value={form.careerId}><option value="">Selecciona una carrera</option>{careers.map((career) => <option key={career.id} value={career.id}>{career.name}</option>)}</select></label>}
    {message && <p className="student-message is-visible tutor-message">{message}</p>}
    <div className="tutor-actions"><button className="secondary-button" disabled={isSubmitting} onClick={onCancel} type="button">Cancelar</button><button className="primary-button" disabled={isSubmitting || form.roles.length === 0} type="submit">{isSubmitting ? 'Guardando…' : user ? 'Guardar cambios' : 'Crear usuario'}</button></div>
  </form>
}

function PendingTeacherRoleForm({ teacher, onCancel, onSave }: { teacher: PendingTeacher; onCancel: () => void; onSave: (payload: { roles: ('TUTOR' | 'REVISOR' | 'DAAP' | 'ADMINISTRADOR' | 'SECRETARIA')[] }) => Promise<void> }) {
  const [roles, setRoles] = useState<('TUTOR' | 'REVISOR' | 'DAAP' | 'ADMINISTRADOR' | 'SECRETARIA')[]>([])
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  function toggleRole(role: 'TUTOR' | 'REVISOR' | 'DAAP' | 'ADMINISTRADOR' | 'SECRETARIA') {
    setRoles((current) => current.includes(role) ? current.filter((item) => item !== role) : role === 'SECRETARIA' ? ['SECRETARIA'] : [...current.filter((item) => item !== 'SECRETARIA'), role])
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!roles.some((role) => role === 'TUTOR' || role === 'REVISOR' || role === 'DAAP') && !(roles.length === 1 && roles[0] === 'SECRETARIA')) {
      setMessage('Selecciona Tutor, Revisor, DAAP o Secretaría.')
      return
    }
    setMessage('')
    setIsSubmitting(true)
    try {
      await onSave({ roles })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible asignar los roles docentes.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return <form className="admin-operation-card admin-pending-teacher-form" onSubmit={(event) => void submit(event)}>
    <div className="admin-operation-heading"><Icon name="user" /><div><p>Asignar roles</p><h2>{teacher.fullName}</h2></div></div>
    <p><strong>{teacher.email}</strong> · Selecciona los roles que habilitarán su acceso.</p>
    <fieldset className="admin-role-fields"><legend>Roles <b>*</b></legend><div><label className="admin-role-check role-tutor"><input checked={roles.includes('TUTOR')} disabled={isSubmitting} onChange={() => toggleRole('TUTOR')} type="checkbox" /><span>Tutor</span></label><label className="admin-role-check role-revisor"><input checked={roles.includes('REVISOR')} disabled={isSubmitting} onChange={() => toggleRole('REVISOR')} type="checkbox" /><span>Revisor</span></label><label className="admin-role-check role-daap"><input checked={roles.includes('DAAP')} disabled={isSubmitting} onChange={() => toggleRole('DAAP')} type="checkbox" /><span>DAAP</span></label><label className="admin-role-check role-administrador"><input checked={roles.includes('ADMINISTRADOR')} disabled={isSubmitting} onChange={() => toggleRole('ADMINISTRADOR')} type="checkbox" /><span>Administrador</span></label><label className="admin-role-check role-secretaria"><input checked={roles.includes('SECRETARIA')} disabled={isSubmitting} onChange={() => toggleRole('SECRETARIA')} type="checkbox" /><span>Secretaría</span></label></div></fieldset>
    {message && <p className="student-message is-visible tutor-message">{message}</p>}
    <div className="tutor-actions"><button className="secondary-button" disabled={isSubmitting} onClick={onCancel} type="button">Cancelar</button><button className="primary-button" disabled={isSubmitting} type="submit">{isSubmitting ? 'Asignando…' : 'Asignar roles y habilitar acceso'}</button></div>
  </form>
}

function AdminProjectCreateForm({ catalog, onCancel, onSave }: { catalog: ProjectCatalog; onCancel: () => void; onSave: (body: FormData) => Promise<void> }) {
  const [studentId, setStudentId] = useState('')
  const [managementId, setManagementId] = useState('')
  const [modalityId, setModalityId] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [generalObjective, setGeneralObjective] = useState('')
  const [objectives, setObjectives] = useState([''])
  const [profile, setProfile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const student = catalog.students.find((item) => item.id === studentId)
  const managements = catalog.managements.filter((item) => item.careerId === student?.careerId)
  const modalities = catalog.modalities.filter((item) => item.careerId === student?.careerId)

  function chooseStudent(value: string) {
    setStudentId(value)
    setManagementId('')
    setModalityId('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile) {
      setMessage('Adjunta el perfil inicial en formato Word para crear el proyecto.')
      return
    }
    setMessage('')
    setIsSubmitting(true)
    try {
      const body = new FormData()
      body.append('studentId', studentId)
      body.append('managementId', managementId)
      body.append('modalityId', modalityId)
      body.append('title', title)
      body.append('description', description)
      body.append('generalObjective', generalObjective)
      body.append('objectives', JSON.stringify(objectives))
      body.append('profile', profile)
      await onSave(body)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible registrar el proyecto.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return <form className="admin-operation-card admin-project-create" onSubmit={(event) => void submit(event)}>
    <div className="admin-operation-heading"><Icon name="plus" /><div><h2>Nuevo proyecto</h2></div></div>
    <p>Luego asigna tutor y revisores desde su ficha.</p>
    <label className="form-field"><span>Estudiante principal <b>*</b></span><select disabled={isSubmitting} onChange={(event) => chooseStudent(event.target.value)} required value={studentId}><option value="">Selecciona un estudiante sin proyecto activo</option>{catalog.students.map((item) => <option key={item.id} value={item.id}>{[item.name, item.registration, item.career].filter(Boolean).join(' · ')}</option>)}</select></label>
    <div className="admin-user-form-grid"><label className="form-field"><span>Gestión <b>*</b></span><select disabled={isSubmitting || !student} onChange={(event) => setManagementId(event.target.value)} required value={managementId}><option value="">Selecciona una gestión</option>{managements.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="form-field"><span>Modalidad <b>*</b></span><select disabled={isSubmitting || !student} onChange={(event) => setModalityId(event.target.value)} required value={modalityId}><option value="">Selecciona una modalidad</option>{modalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
    <label className="form-field"><span>Título tentativo <b>*</b></span><input disabled={isSubmitting} minLength={10} onChange={(event) => setTitle(event.target.value)} required value={title} /></label>
    <label className="form-field"><span>Descripción <b>*</b></span><textarea disabled={isSubmitting} minLength={20} onChange={(event) => setDescription(event.target.value)} required rows={3} value={description} /></label>
    <label className="form-field"><span>Objetivo general <b>*</b></span><textarea disabled={isSubmitting} minLength={10} onChange={(event) => setGeneralObjective(event.target.value)} required rows={3} value={generalObjective} /></label>
    <div className="admin-objectives"><strong>Objetivos específicos <b>*</b></strong>{objectives.map((objective, index) => <div key={index}><textarea aria-label={`Objetivo específico ${index + 1}`} disabled={isSubmitting} minLength={10} onChange={(event) => setObjectives((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} required rows={2} value={objective} />{objectives.length > 1 && <button aria-label={`Eliminar objetivo ${index + 1}`} className="icon-button" disabled={isSubmitting} onClick={() => setObjectives((current) => current.filter((_item, itemIndex) => itemIndex !== index))} type="button"><Icon name="trash" /></button>}</div>)}<button className="text-button" disabled={isSubmitting || objectives.length >= 10} onClick={() => setObjectives((current) => [...current, ''])} type="button"><Icon name="plus" />Añadir objetivo</button></div>
    <label className="form-field"><span>Perfil inicial Word (.doc o .docx) <b>*</b></span><input accept=".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={isSubmitting} onChange={(event) => setProfile(event.target.files?.[0] ?? null)} required type="file" /></label>
    {message && <p className="student-message is-visible tutor-message">{message}</p>}
    <div className="tutor-actions"><button className="secondary-button" disabled={isSubmitting} onClick={onCancel} type="button">Cancelar</button><button className="primary-button" disabled={isSubmitting} type="submit">{isSubmitting ? 'Registrando…' : 'Registrar proyecto'}</button></div>
  </form>
}

type RegistrationRequest = { id: string; fullName: string; email: string; requestedRole: 'ESTUDIANTE' | 'DOCENTE'; career: string | null; requestedAt: string }

function AdminRegistrationRequests({ onChanged, onMessage, onTeacherApproved }: { onChanged: () => Promise<void>; onMessage: (message: string) => void; onTeacherApproved: (teacher: PendingTeacher) => void }) {
  const [requests, setRequests] = useState<RegistrationRequest[] | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [rejecting, setRejecting] = useState<RegistrationRequest | null>(null)

  async function load() {
    setError('')
    try {
      setRequests((await api<{ requests: RegistrationRequest[] }>('/api/admin/registration-requests')).requests)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No fue posible cargar las solicitudes.')
    }
  }

  useEffect(() => { void load() }, [])

  async function resolve(request: RegistrationRequest, action: 'approve' | 'reject') {
    setBusyId(request.id)
    setRejecting(null)
    onMessage('')
    try {
      const result = await api<{ message: string; nextStep?: 'LOGIN' | 'ASSIGN_ROLES'; teacher?: { id: string; fullName: string; email: string } }>(`/api/admin/registration-requests/${request.id}/${action}`, { method: 'POST' })
      onMessage(result.message)
      await Promise.all([load(), onChanged()])
      if (result.nextStep === 'ASSIGN_ROLES' && result.teacher) onTeacherApproved({ ...result.teacher, firstName: '', lastName: '', createdAt: request.requestedAt, confirmedAt: new Date().toISOString() })
    } catch (actionError) {
      onMessage(actionError instanceof Error ? actionError.message : 'No fue posible resolver la solicitud.')
      await load()
    } finally {
      setBusyId('')
    }
  }

  if (error) return <section className="tutor-empty" role="alert"><Icon name="bell" /><strong>{error}</strong><button className="secondary-button" onClick={() => void load()} type="button">Reintentar</button></section>
  if (!requests) return <section className="documents-loading">Cargando…</section>
  return <>
    {requests.length > 0 ? <div className="admin-pending-teacher-list">{requests.map((request) => <article className="admin-pending-teacher" key={request.id}>
      <div><span className="admin-status status-observado">{request.requestedRole === 'ESTUDIANTE' ? 'Estudiante' : 'Docente'}</span><h2>{request.fullName}</h2><p>{request.email}</p><small>Carrera: {request.career ?? '—'} · Solicitado: {formatDate(request.requestedAt)}</small></div>
      <div className="tutor-actions"><button className="secondary-button" disabled={busyId === request.id} onClick={() => setRejecting(request)} type="button">Rechazar</button><button className="primary-button" disabled={busyId === request.id} onClick={() => void resolve(request, 'approve')} type="button">Aprobar</button></div>
    </article>)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>No hay solicitudes pendientes.</strong></section>}
    {rejecting && <Modal className="notification-history-dialog" label="Confirmar rechazo" onClose={() => setRejecting(null)}>
      <h2>Rechazar solicitud</h2>
      <p>Se rechazará el registro de <strong>{rejecting.fullName}</strong> ({rejecting.email}). La persona podrá volver a registrarse con el mismo correo.</p>
      <div className="tutor-actions"><button className="secondary-button" onClick={() => setRejecting(null)} type="button">Cancelar</button><button className="danger-button" onClick={() => void resolve(rejecting, 'reject')} type="button">Rechazar solicitud</button></div>
    </Modal>}
  </>
}

type MailSettingsResponse = {
  smtp: { host: string; port: number; secure: boolean; user: string; from: string; passwordConfigured: boolean; passwordReadable: boolean } | null
  source: 'DATABASE' | 'ENVIRONMENT' | 'NONE'
  emailAvailable: boolean
  notice?: string
  verifyAccountsByEmail: boolean
  notificationEmailsEnabled: boolean
  encryptionAvailable: boolean
  queue: { pending: number; error: number; sentLast24h: number }
}

const SMTP_AI_PROMPT = `Necesito configurar el envío de correos SMTP en una aplicación web (usa Nodemailer). La aplicación me pide estos campos:
- Servidor (host)
- Puerto
- Conexión segura (SSL/TLS): casilla que activa TLS directo; se marca con el puerto 465 y se deja desmarcada con el puerto 587 (STARTTLS)
- Usuario
- Remitente (formato: Nombre <correo@dominio>)
- Contraseña

Mi correo de envío es: [tu correo, por ejemplo no-reply@univalle.edu]
Mi proveedor de correo es: [Gmail / Google Workspace / Outlook / Microsoft 365 / otro / no sé]

Explícame paso a paso, para alguien sin experiencia técnica:
1. Cómo saber cuál es mi proveedor si no lo sé.
2. Qué valor exacto va en cada campo.
3. Si necesito una contraseña de aplicación o activar SMTP autenticado, y cómo hacerlo con los menús actuales de mi proveedor.
4. Qué hacer si al enviar el correo de prueba aparece un error de autenticación o de tiempo de espera.
No me pidas mi contraseña real.`

function SmtpHelp() {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const promptRef = useRef<HTMLTextAreaElement>(null)
  async function copy() {
    let ok = false
    try { await navigator.clipboard.writeText(SMTP_AI_PROMPT); ok = true } catch { /* fallback abajo */ }
    if (!ok) {
      promptRef.current?.select()
      try { ok = document.execCommand('copy') } catch { ok = false }
    }
    if (ok) { setCopied(true); window.setTimeout(() => setCopied(false), 2000) }
  }
  return <>
    <button className="secondary-button smtp-help-button" onClick={() => setOpen(true)} type="button">¿Cómo configurarlo?</button>
    {open && <Modal className="notification-history-dialog smtp-help-dialog" label="Cómo configurar el servidor SMTP" onClose={() => setOpen(false)}>
      <h2>Cómo configurar el servidor SMTP</h2>
      <p>Configurar el correo es opcional. Sin él, el sistema funciona igual: los registros nuevos se aprueban en Solicitudes de registro, los avisos llegan dentro de la app y como notificaciones push, y Administración cambia contraseñas desde Usuarios.</p>
      <h3>Qué necesitas</h3>
      <p>Una cuenta de correo que enviará los avisos (ideal una cuenta institucional dedicada, por ejemplo no-reply) y acceso a su configuración de seguridad.</p>
      <h3>Pasos</h3>
      <ol>
        <li>Consigue los datos SMTP de tu proveedor (tabla de abajo o usa el mensaje para IA).</li>
        <li>Si es Gmail o Google Workspace: activa la verificación en 2 pasos y crea una contraseña de aplicación en myaccount.google.com, Seguridad, Contraseñas de aplicaciones. Usa esa clave de 16 caracteres, no tu contraseña normal.</li>
        <li>Si es Outlook o Microsoft 365: el administrador debe tener habilitado "SMTP autenticado" para ese buzón. Si no, pide a TI de la universidad los datos SMTP.</li>
        <li>Llena los campos: Servidor, Puerto, Conexión segura, Usuario (correo completo), Remitente (formato <code>Nombre &lt;correo@dominio&gt;</code>, normalmente el mismo correo del usuario) y Contraseña.</li>
        <li>Pulsa Guardar.</li>
        <li>Pulsa "Enviar correo de prueba" y revisa la bandeja y el spam.</li>
        <li>Si llega, activa "Enviar correos de notificación" y/o "Comprobación de cuentas por correo" según necesites, y pulsa Guardar.</li>
      </ol>
      <h3>Valores comunes</h3>
      <div className="smtp-help-table"><table>
        <thead><tr><th>Proveedor</th><th>Servidor</th><th>Puerto</th><th>Conexión segura</th></tr></thead>
        <tbody>
          <tr><td>Gmail / Google Workspace</td><td>smtp.gmail.com</td><td>587</td><td>No marcar (o 465 marcado)</td></tr>
          <tr><td>Outlook / Microsoft 365</td><td>smtp.office365.com</td><td>587</td><td>No marcar</td></tr>
          <tr><td>Otro / servidor propio</td><td>Lo da TI o el proveedor</td><td>587 o 465</td><td>Marcar solo con 465</td></tr>
        </tbody>
      </table></div>
      <h3>Problemas frecuentes</h3>
      <ul>
        <li>"Autenticación fallida": revisa el usuario y la contraseña de aplicación.</li>
        <li>"Tiempo de espera": puerto o casilla SSL incorrectos (587 sin marcar, 465 marcado).</li>
        <li>El correo llega a spam: usa el mismo correo en Remitente y Usuario.</li>
      </ul>
      <h3>Pídele ayuda a una IA</h3>
      <p>Copia este mensaje y pégalo en ChatGPT, Claude o Gemini. Reemplaza lo que está entre corchetes.</p>
      <textarea aria-label="Mensaje para la IA" className="smtp-help-prompt" readOnly ref={promptRef} rows={12} value={SMTP_AI_PROMPT} />
      <div className="tutor-actions">
        <button className="secondary-button" onClick={() => void copy()} type="button">Copiar</button>
        <span aria-live="polite" role="status">{copied ? 'Copiado' : ''}</span>
        <button className="primary-button" onClick={() => setOpen(false)} type="button">Cerrar</button>
      </div>
    </Modal>}
  </>
}

function AdminMailSettings({ onMessage }: { onMessage: (message: string) => void }) {
  const [settings, setSettings] = useState<MailSettingsResponse | null>(null)
  const [loadError, setLoadError] = useState('')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('587')
  const [secure, setSecure] = useState(false)
  const [user, setUser] = useState('')
  const [from, setFrom] = useState('')
  const [password, setPassword] = useState('')
  const [verify, setVerify] = useState(true)
  const [notify, setNotify] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  function apply(payload: MailSettingsResponse) {
    setSettings(payload)
    setHost(payload.smtp?.host ?? '')
    setPort(String(payload.smtp?.port ?? 587))
    setSecure(payload.smtp?.secure ?? false)
    setUser(payload.smtp?.user ?? '')
    setFrom(payload.smtp?.from ?? '')
    setPassword('')
    setVerify(Boolean(payload.emailAvailable && payload.verifyAccountsByEmail))
    setNotify(Boolean(payload.emailAvailable && payload.notificationEmailsEnabled))
  }

  async function load() {
    setLoadError('')
    try {
      apply(await api<MailSettingsResponse>('/api/admin/settings/email'))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'No fue posible cargar la configuración.')
    }
  }

  useEffect(() => { void load() }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setStatus('')
    onMessage('')
    try {
      const smtp = host.trim() ? { host: host.trim(), port: Number(port), secure, user: user.trim(), from: from.trim(), ...(password ? { password } : {}) } : undefined
      const saved = await api<MailSettingsResponse>('/api/admin/settings/email', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ smtp, verifyAccountsByEmail: verify, notificationEmailsEnabled: notify }),
      })
      apply(saved)
      setStatus(saved.notice ? `Configuración guardada. ${saved.notice}` : 'Configuración guardada.')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No fue posible guardar la configuración.')
    } finally {
      setBusy(false)
    }
  }

  async function sendTest() {
    setBusy(true)
    setStatus('')
    try {
      const result = await api<{ message: string }>('/api/admin/settings/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testTo.trim() ? { to: testTo.trim() } : {}),
      })
      setStatus(result.message)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No fue posible enviar el correo de prueba.')
    } finally {
      setBusy(false)
    }
  }

  if (loadError) return <section className="tutor-empty" role="alert"><Icon name="bell" /><strong>{loadError}</strong><button className="secondary-button" onClick={() => void load()} type="button">Reintentar</button></section>
  if (!settings) return <section className="documents-loading">Cargando…</section>
  const sourceLabel = settings.source === 'DATABASE' ? 'Configuración guardada en el sistema' : settings.source === 'ENVIRONMENT' ? 'Variables de entorno del servidor' : 'Sin servidor configurado'
  return <form className="admin-operation-card" onSubmit={(event) => void save(event)}>
    <div className="admin-operation-heading"><Icon name="file" /><div><h2>Servidor SMTP</h2></div><SmtpHelp /></div>
    <p>Origen activo: <strong>{sourceLabel}</strong>. Cola de notificaciones: {settings.queue.pending} pendientes, {settings.queue.error} con error, {settings.queue.sentLast24h} enviados en 24 h.</p>
    {!settings.encryptionAvailable && <p className="student-message is-visible tutor-message">El servidor no tiene SETTINGS_ENCRYPTION_KEY: no se puede guardar una contraseña nueva.</p>}
    {settings.smtp?.passwordConfigured && !settings.smtp.passwordReadable && <p className="student-message is-visible tutor-message">La contraseña guardada no se puede leer. Vuelve a escribirla y guarda.</p>}
    <div className="admin-defense-form-fields">
      <label className="form-field" htmlFor="smtp-host"><span>Servidor (host)</span><input id="smtp-host" onChange={(event) => setHost(event.target.value)} value={host} /></label>
      <label className="form-field" htmlFor="smtp-port"><span>Puerto</span><input id="smtp-port" inputMode="numeric" onChange={(event) => setPort(event.target.value)} value={port} /></label>
      <label className="admin-role-check" htmlFor="smtp-secure"><input checked={secure} id="smtp-secure" onChange={(event) => setSecure(event.target.checked)} type="checkbox" /><span>Conexión segura (SSL/TLS)</span></label>
      <label className="form-field" htmlFor="smtp-user"><span>Usuario</span><input autoComplete="off" id="smtp-user" onChange={(event) => setUser(event.target.value)} value={user} /></label>
      <label className="form-field" htmlFor="smtp-from"><span>Remitente</span><input id="smtp-from" onChange={(event) => setFrom(event.target.value)} placeholder="STIT <no-reply@univalle.edu>" value={from} /></label>
      <label className="form-field" htmlFor="smtp-password"><span>Contraseña</span><input autoComplete="new-password" id="smtp-password" onChange={(event) => setPassword(event.target.value)} placeholder={settings.smtp?.passwordConfigured ? 'Configurada — deja vacío para no cambiarla' : ''} type="password" value={password} /></label>
    </div>
    <div className="admin-operation-heading"><Icon name="check" /><div><h2>Opciones</h2></div></div>
    <label className="admin-role-check" htmlFor="switch-verify"><input checked={verify && settings.emailAvailable} disabled={!settings.emailAvailable} id="switch-verify" onChange={(event) => setVerify(event.target.checked)} type="checkbox" /><span>Comprobación de cuentas por correo</span></label>
    <p>{verify && settings.emailAvailable ? 'Los nuevos usuarios confirman su cuenta desde el enlace enviado a su correo.' : 'Desactivada, todo autorregistro queda pendiente hasta que Administración lo apruebe en Solicitudes de registro.'}</p>
    <label className="admin-role-check" htmlFor="switch-notify"><input checked={notify && settings.emailAvailable} disabled={!settings.emailAvailable} id="switch-notify" onChange={(event) => setNotify(event.target.checked)} type="checkbox" /><span>Enviar correos de notificación</span></label>
    <p>Al activarlo se descartan los correos de notificación acumulados mientras estaba apagado.</p>
    {!settings.emailAvailable && <p><small>Requiere configurar el servidor SMTP. Mientras tanto, los registros nuevos esperan aprobación en Solicitudes de registro.</small></p>}
    {status && <p className="student-message is-visible tutor-message" role="status">{status}</p>}
    <div className="tutor-actions"><button className="primary-button" disabled={busy} type="submit">{busy ? 'Procesando…' : 'Guardar'}</button></div>
    <div className="admin-defense-form-fields">
      <label className="form-field" htmlFor="smtp-test-to"><span>Enviar correo de prueba a (opcional)</span><input id="smtp-test-to" onChange={(event) => setTestTo(event.target.value)} placeholder="Por defecto, tu correo" type="email" value={testTo} /></label>
    </div>
    <div className="tutor-actions"><button className="secondary-button" disabled={busy} onClick={() => void sendTest()} type="button">Enviar correo de prueba</button></div>
  </form>
}

type SecretaryDashboard = { user: SecretaryUser; summary: { projects: number; students: number; teachers: number }; notifications: AppNotification[]; unreadCount: number }
type SecretaryProject = {
  id: string; code: string; title: string; statusCode: string; status: string; phaseCode: string; phase: string
  registeredAt: string; firstReviewAt: string | null; lastReviewAt: string | null
  defenses: DefenseSchedules
  students: { name: string; email: string; registration: string | null; career: string | null }[]
  tutor: string | null; reviewers: string[]; daap: string | null
}
type SecretaryStudent = { studentId: string; name: string; email: string; registration: string | null; career: string | null; projectCode: string; projectTitle: string; statusCode: string; status: string; registeredAt: string }
type SecretaryTeacher = { teacherId: string; name: string; email: string; roles: ('TUTOR' | 'REVISOR' | 'DAAP')[]; tutorProjects: number; reviewerProjects: number; daapProjects: number }
// Búsqueda en el cliente: sin mayúsculas ni tildes, por subcadena.
const searchNorm = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es')
const searchMatches = (fields: (string | null | undefined)[], query: string) => { const q = searchNorm(query.trim()); return !q || fields.some((field) => searchNorm(field ?? '').includes(q)) }

function daapStatusLabel(status: string | null | undefined) {
  return ({ APROBADO: 'Aprobado', OBSERVADO: 'Rechazado', PENDIENTE: 'Pendiente', NO_APLICA: 'No aplica' } as Record<string, string>)[status ?? ''] ?? '—'
}

function SecretarySearch({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (value: string) => void }) {
  return <label className="form-field secretary-search"><span>Buscar</span><input maxLength={100} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} type="search" value={value} /></label>
}

function SecretaryProjectDetail({ projectId }: { projectId: string }) {
  const [detail, setDetail] = useState<AdminProjectDetail | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setDetail(null)
    setError('')
    api<AdminProjectDetail>(`/api/secretary/projects/${projectId}`)
      .then((result) => { if (active) setDetail(result) })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'No fue posible cargar el proyecto.') })
    return () => { active = false }
  }, [projectId])
  if (error) return <p className="student-message is-visible tutor-message" role="alert">{error}</p>
  if (!detail) return <section className="documents-loading">Cargando…</section>
  const current = (types: string[]) => detail.assignments.filter((item) => types.includes(item.type) && (item.active || (item.type === 'TUTOR' && !item.finishedAt))).map((item) => item.teacher)
  const { defenses } = detail.project
  return <>
    <div className="student-title-row admin-title"><div><h1>{detail.project.title}</h1><p>{detail.project.code} · {detail.project.management} · {detail.project.modality}</p></div><span className={`admin-status status-${detail.project.statusCode.toLocaleLowerCase()}`}>{detail.project.phase} · {detail.project.status}</span></div>
    <ProjectPhaseTimeline phaseCode={detail.project.phaseCode} statusCode={detail.project.statusCode} defenses={defenses} tutorInvitationPending={detail.assignments.some((item) => item.type === 'TUTOR' && !item.active && !item.finishedAt)} />
    <section className="admin-project-context"><div><small>Estudiante{detail.students.length === 1 ? '' : 's'}</small><strong>{detail.students.map((item) => item.name).join(', ') || 'Sin estudiante asignado'}</strong><span>{detail.students.map((item) => item.registration).join(', ')}</span></div><div><small>Objetivo general</small><p>{detail.project.generalObjective}</p></div></section>
    <section className="admin-operation-card"><div className="admin-operation-heading"><Icon name="user" /><div><h2>Responsables</h2></div></div>
      <div className="admin-user-details"><div><small>Tutor</small><strong>{current(['TUTOR']).join(', ') || 'Sin tutor asignado'}</strong></div><div><small>Revisores</small><strong>{current(['REVISOR_1', 'REVISOR_2']).join(', ') || 'Sin revisores asignados'}</strong></div><div><small>DAAP</small><strong>{current(['DAAP']).join(', ') || 'Sin DAAP asignado'}</strong><span>Estado DAAP: {daapStatusLabel(defenses.private.daapStatus)}</span></div></div>
    </section>
    <section className="admin-operation-card"><div className="admin-operation-heading"><Icon name="clipboard" /><div><h2>Defensas</h2></div></div>
      <div className="admin-user-details"><div><small>Defensa privada</small><strong>{defenses.private.scheduledAt ? formatDate(defenses.private.scheduledAt) : 'Sin programar'}</strong><span>{defenses.private.location ?? ''}</span></div><div><small>Defensa pública</small><strong>{defenses.public.scheduledAt ? formatDate(defenses.public.scheduledAt) : 'Sin programar'}</strong><span>{defenses.public.location ?? ''}</span></div></div>
    </section>
    <section className="admin-operation-card"><div className="admin-operation-heading"><Icon name="file" /><div><h2>Historial de versiones</h2></div></div><VersionHistory projectId={projectId} /></section>
  </>
}

function SecretaryPortal({ data, onLogout, sessionActions }: { data: SecretaryDashboard; onLogout: () => Promise<void>; sessionActions: ReactNode }) {
  const [view, setView] = useState<'projects' | 'students' | 'teachers' | 'calendar'>('projects')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [search, setSearch] = useState('')
  const [projects, setProjects] = useState<SecretaryProject[]>([])
  const [students, setStudents] = useState<SecretaryStudent[]>([])
  const [teachers, setTeachers] = useState<SecretaryTeacher[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [calendarMonth, setCalendarMonth] = useState(() => defenseInputParts(new Date().toISOString()).date.slice(0, 7))

  useEffect(() => {
    api<{ teachers: SecretaryTeacher[] }>('/api/secretary/teachers').then((result) => setTeachers(result.teachers)).catch((reason) => setError(reason instanceof Error ? reason.message : 'No fue posible cargar los docentes.'))
  }, [])

  useEffect(() => {
    if (view !== 'projects' && view !== 'students') return
    let active = true
    setIsLoading(true)
    setError('')
    const request = view === 'projects'
      ? api<{ projects: SecretaryProject[] }>('/api/secretary/projects').then((result) => { if (active) setProjects(result.projects) })
      : api<{ students: SecretaryStudent[] }>('/api/secretary/students').then((result) => { if (active) setStudents(result.students) })
    request.catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : 'No fue posible cargar la información.') }).finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [view])

  const [exporting, setExporting] = useState(false)
  const monthStart = `${calendarMonth}-01`
  const monthEnd = new Date(Date.UTC(Number(calendarMonth.slice(0, 4)), Number(calendarMonth.slice(5, 7)), 0)).toISOString().slice(0, 10)

  // fetch + blob: si el servidor responde 401/422 se muestra su mensaje en vez de descargar un archivo corrupto.
  async function downloadReport(report: string, query = '', rows?: unknown) {
    setExporting(true)
    setError('')
    try {
      const response = await fetch(`/api/secretary/export/${report}${query}`, rows === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows) })
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { message?: string } | null
        throw new Error(body?.message ?? 'No fue posible generar el informe.')
      }
      const disposition = response.headers.get('content-disposition') ?? ''
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `stit-${report}.xlsx`
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      URL.revokeObjectURL(url)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No fue posible generar el informe.')
    } finally {
      setExporting(false)
    }
  }

  const go = (next: typeof view) => { setSelectedProjectId(''); setSearch(''); setView(next) }
  const heading = view === 'projects' ? 'Proyectos' : view === 'students' ? 'Estudiantes' : view === 'teachers' ? 'Docentes' : 'Calendario de defensas'
  const visibleProjects = projects.filter((item) => searchMatches([item.code, item.title, item.tutor, item.daap, ...item.reviewers, ...item.students.flatMap((student) => [student.name, student.email])], search))
  const visibleStudents = students.filter((item) => searchMatches([item.name, item.email, item.registration, item.projectCode, item.projectTitle], search))
  const visibleTeachers = teachers.filter((item) => searchMatches([item.name, item.email], search))
  const visibleCount = view === 'projects' ? visibleProjects.length : view === 'students' ? visibleStudents.length : visibleTeachers.length
  // Exporta exactamente las filas que muestra la tabla (después del buscador); el calendario exporta las defensas del mes.
  const exportVisible = () => view === 'projects' ? downloadReport('proyectos', '', { ids: visibleProjects.map((item) => item.id) })
    : view === 'students' ? downloadReport('estudiantes', '', { rows: visibleStudents.map((item) => ({ studentId: item.studentId, projectCode: item.projectCode })) })
    : view === 'teachers' ? downloadReport('docentes', '', { ids: visibleTeachers.map((item) => item.teacherId) })
    : downloadReport('defensas', `?defensaDesde=${monthStart}&defensaHasta=${monthEnd}`)
  const searchPlaceholder = view === 'projects' ? 'Código o nombre del proyecto, estudiante, tutor…' : view === 'students' ? 'Nombre, correo, código o nombre del proyecto…' : 'Nombre o correo del docente…'
  const noResults = <section className="tutor-empty"><Icon name="clipboard" /><strong>Ningún resultado para «{search.trim()}».</strong></section>

  return <main className="student-page admin-page">
    <PortalSidebar className="admin-sidebar">
      <div>
        <PortalBrand />
        <nav aria-label="Navegación de Secretaría" className="student-nav">
          <button className={view === 'projects' ? 'is-active' : ''} onClick={() => go('projects')} type="button"><Icon name="clipboard" /><span>Proyectos</span></button>
          <button className={view === 'students' ? 'is-active' : ''} onClick={() => go('students')} type="button"><Icon name="user" /><span>Estudiantes</span></button>
          <button className={view === 'teachers' ? 'is-active' : ''} onClick={() => go('teachers')} type="button"><Icon name="user" /><span>Docentes</span></button>
          <button className={view === 'calendar' ? 'is-active' : ''} onClick={() => go('calendar')} type="button"><Icon name="file" /><span>Calendario</span></button>
        </nav>
      </div>
      <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
    </PortalSidebar>

    <section className="student-content">
      <header className="student-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
      <div className="student-main admin-main" key={selectedProjectId || view}>
        {selectedProjectId ? <>
          <button className="text-button admin-back" onClick={() => setSelectedProjectId('')} type="button">← Volver a {heading.toLocaleLowerCase('es')}</button>
          <SecretaryProjectDetail projectId={selectedProjectId} />
        </> : <>
          <div className="student-title-row admin-title"><div><h1>{heading}</h1><p>Consulta de solo lectura.</p></div></div>
          <section className="admin-stats secretary-stats"><div><small>Proyectos registrados</small><strong>{data.summary.projects}</strong></div><div><small>Estudiantes con proyecto</small><strong>{data.summary.students}</strong></div><div><small>Docentes</small><strong>{data.summary.teachers}</strong></div></section>
          {error && <p className="student-message is-visible tutor-message" role="alert">{error}</p>}
          <div className="secretary-toolbar">
            {view !== 'calendar' && <SecretarySearch onChange={setSearch} placeholder={searchPlaceholder} value={search} />}
            <button className="secondary-button" disabled={exporting || (view !== 'calendar' && visibleCount === 0)} onClick={() => void exportVisible()} type="button"><Icon name="download" />{exporting ? 'Generando…' : 'Exportar Excel'}</button>
          </div>
          {view === 'projects' && (isLoading ? <section className="documents-loading">Cargando…</section> : projects.length === 0 ? <section className="tutor-empty"><Icon name="clipboard" /><strong>No hay proyectos registrados.</strong></section> : visibleProjects.length === 0 ? noResults : <div className="secretary-table-wrap"><table className="secretary-table is-wide">
            <thead><tr><th>Proyecto</th><th>Estado</th><th>Registro</th><th>Revisiones</th><th>Defensas</th><th>Estudiantes</th><th>Tutor</th><th>Revisores</th><th>DAAP</th></tr></thead>
            <tbody>{visibleProjects.map((project) => <tr key={project.id}>
              <td><button className="text-button" onClick={() => setSelectedProjectId(project.id)} type="button">{project.code}</button><span>{project.title}</span></td>
              <td><span className={`admin-status status-${project.statusCode.toLocaleLowerCase()}`}>{project.status}</span><span>{project.phase}</span></td>
              <td>{formatDate(project.registeredAt)}</td>
              <td>{project.firstReviewAt ? <>Primera: {formatDate(project.firstReviewAt)}<span>Última: {formatDate(project.lastReviewAt ?? project.firstReviewAt)}</span></> : 'Sin revisiones'}</td>
              <td>Privada: {project.defenses.private.scheduledAt ? formatDate(project.defenses.private.scheduledAt) : 'sin programar'}<span>Pública: {project.defenses.public.scheduledAt ? formatDate(project.defenses.public.scheduledAt) : 'sin programar'}</span><span>DAAP: {daapStatusLabel(project.defenses.private.daapStatus)}</span></td>
              <td>{project.students.map((student) => <span key={student.email}>{student.name}{student.registration ? ` · ${student.registration}` : ''}{student.career ? ` · ${student.career}` : ''}</span>)}</td>
              <td>{project.tutor ?? '—'}</td>
              <td>{project.reviewers.length > 0 ? project.reviewers.map((name) => <span key={name}>{name}</span>) : '—'}</td>
              <td>{project.daap ?? '—'}</td>
            </tr>)}</tbody></table></div>)}
          {view === 'students' && (isLoading ? <section className="documents-loading">Cargando…</section> : students.length === 0 ? <section className="tutor-empty"><Icon name="user" /><strong>No hay estudiantes registrados.</strong></section> : visibleStudents.length === 0 ? noResults : <div className="secretary-table-wrap"><table className="secretary-table">
            <thead><tr><th>Estudiante</th><th>Matrícula</th><th>Carrera</th><th>Proyecto</th><th>Estado</th><th>Registro</th></tr></thead>
            <tbody>{visibleStudents.map((student) => <tr key={`${student.studentId}-${student.projectCode}`}><td>{student.name}<span>{student.email}</span></td><td>{student.registration ?? '—'}</td><td>{student.career ?? '—'}</td><td><b className="secretary-code">{student.projectCode}</b><span>{student.projectTitle}</span></td><td><span className={`admin-status status-${student.statusCode.toLocaleLowerCase()}`}>{student.status}</span></td><td>{formatDate(student.registeredAt)}</td></tr>)}</tbody></table></div>)}
          {view === 'teachers' && (teachers.length === 0 ? <section className="tutor-empty"><Icon name="user" /><strong>No hay docentes registrados.</strong></section> : visibleTeachers.length === 0 ? noResults : <div className="secretary-table-wrap"><table className="secretary-table">
            <thead><tr><th>Docente</th><th>Roles</th><th>Proyectos como tutor</th><th>Proyectos como revisor</th><th>Proyectos como DAAP</th></tr></thead>
            <tbody>{visibleTeachers.map((teacher) => <tr key={teacher.teacherId}><td>{teacher.name}<span>{teacher.email}</span></td><td>{teacher.roles.map((role) => roleLabel(role)).join(', ')}</td><td>{teacher.tutorProjects}</td><td>{teacher.reviewerProjects}</td><td>{teacher.daapProjects}</td></tr>)}</tbody></table></div>)}
          {view === 'calendar' && <AdminDefenseCalendar endpoint="/api/secretary/defense-calendar" month={calendarMonth} onMonthChange={setCalendarMonth} onOpenProject={setSelectedProjectId} />}
        </>}
      </div>
    </section>
  </main>
}

function AdminPortal({ data, onLogout, onRefresh, sessionActions, navigationTarget, onNavigationHandled }: { data: AdminDashboard; onLogout: () => Promise<void>; onRefresh: () => Promise<void>; sessionActions: ReactNode; navigationTarget: NotificationTarget | null; onNavigationHandled: () => void }) {
  const [view, setView] = useState<'home' | 'projects' | 'review-starts' | 'new-teachers' | 'registration-requests' | 'settings' | 'defenses-private' | 'defenses-public' | 'calendar' | 'users'>('home')
  const [calendarMonth, setCalendarMonth] = useState(() => defenseInputParts(new Date().toISOString()).date.slice(0, 7))
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [usersData, setUsersData] = useState<AdminUsersResponse | null>(null)
  const [isLoadingUsers, setIsLoadingUsers] = useState(false)
  const [usersLoadError, setUsersLoadError] = useState('')
  const [userSearch, setUserSearch] = useState('')
  const [userRole, setUserRole] = useState<RoleCode | ''>('')
  const [userStatus, setUserStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL')
  const [editingUser, setEditingUser] = useState<AdminUser | null | undefined>(undefined)
  const [assigningTeacher, setAssigningTeacher] = useState<PendingTeacher | null>(null)
  const [projectCatalog, setProjectCatalog] = useState<ProjectCatalog | null>(null)
  const [isCreatingProject, setIsCreatingProject] = useState(false)
  const [message, setMessage] = useState('')
  const normalizedSearch = search.trim().toLocaleLowerCase()
  const visibleProjects = data.projects.filter((project) => {
    const matchesSearch = !normalizedSearch || [project.code, project.title, project.students, project.tutor].some((value) => value.toLocaleLowerCase().includes(normalizedSearch))
    return matchesSearch && (!status || project.statusCode === status)
  })
  const normalizedUserSearch = userSearch.trim().toLocaleLowerCase()
  const visibleUsers = (usersData?.users ?? []).filter((user) => {
    const matchesSearch = !normalizedUserSearch || [user.fullName, user.email, user.registration ?? '', user.teacherCode ?? ''].some((value) => value.toLocaleLowerCase().includes(normalizedUserSearch))
    const matchesRole = !userRole || user.roles.includes(userRole)
    const matchesStatus = userStatus === 'ALL' || (userStatus === 'ACTIVE' ? user.active : !user.active)
    return matchesSearch && matchesRole && matchesStatus
  })
  const isDefenseView = view === 'defenses-private' || view === 'defenses-public'
  const heading = view === 'home' ? 'Inicio' : view === 'projects' ? 'Proyectos' : view === 'review-starts' ? 'Revisiones por iniciar' : view === 'new-teachers' ? 'Nuevos docentes' : view === 'defenses-private' ? 'Defensas privadas' : view === 'defenses-public' ? 'Defensas públicas' : view === 'calendar' ? 'Calendario' : view === 'registration-requests' ? 'Solicitudes de registro' : view === 'settings' ? 'Configuración' : 'Usuarios'

  useEffect(() => {
    if (!navigationTarget) return
    if (navigationTarget.projectId) {
      setSelectedProjectId(navigationTarget.projectId)
      setView('projects')
    } else if (navigationTarget.destination === '/admin/solicitudes-registro') {
      setSelectedProjectId('')
      setView('registration-requests')
    } else if (navigationTarget.destination === '/admin/configuracion') {
      setSelectedProjectId('')
      setView('settings')
    } else if (navigationTarget.destination === '/admin/nuevos-docentes') {
      setSelectedProjectId('')
      setView('new-teachers')
    } else if (navigationTarget.destination === '/admin/revisiones-por-iniciar' || navigationTarget.destination === '/admin/nuevos-proyectos') {
      setSelectedProjectId('')
      setView('review-starts')
    } else {
      setSelectedProjectId('')
      setView('home')
    }
    onNavigationHandled()
  }, [navigationTarget, onNavigationHandled])

  async function loadUsers() {
    setIsLoadingUsers(true)
    setUsersLoadError('')
    try {
      const payload = await api<AdminUsersResponse>('/api/admin/users')
      setUsersData(payload)
    } catch (error) {
      setUsersLoadError(error instanceof Error ? error.message : 'No fue posible cargar los usuarios.')
    } finally {
      setIsLoadingUsers(false)
    }
  }

  async function saveUser(payload: AdminUserInput) {
    if (editingUser === undefined) return
    const endpoint = editingUser ? `/api/admin/users/${editingUser.id}` : '/api/admin/users'
    const result = await api<{ message: string }>(endpoint, {
      method: editingUser ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    setMessage(result.message)
    setEditingUser(undefined)
    await loadUsers()
  }

  async function changeUserStatus(user: AdminUser, active: boolean) {
    try {
      const result = await api<{ message: string }>(`/api/admin/users/${user.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...user, password: '', active }),
      })
      setMessage(result.message)
      await loadUsers()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible actualizar el usuario.')
    }
  }

  async function openProjectCreate() {
    setMessage('')
    setIsCreatingProject(true)
    try {
      setProjectCatalog(await api<ProjectCatalog>('/api/admin/project-catalog'))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible cargar el formulario de proyecto.')
      setIsCreatingProject(false)
    }
  }

  async function createProject(body: FormData) {
    const result = await api<{ message: string; project: { id: string } }>('/api/admin/projects', { method: 'POST', body })
    setMessage(result.message)
    setIsCreatingProject(false)
    await onRefresh()
    setSelectedProjectId(result.project.id)
  }

  async function assignTeacherRoles(teacher: PendingTeacher, payload: { roles: ('TUTOR' | 'REVISOR' | 'DAAP' | 'ADMINISTRADOR' | 'SECRETARIA')[] }) {
    const result = await api<{ message: string }>(`/api/admin/pending-teachers/${teacher.id}/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    setMessage(result.message)
    setAssigningTeacher(null)
    await Promise.all([onRefresh(), loadUsers()])
  }

  useEffect(() => {
    if ((view === 'users' || view === 'new-teachers') && !usersData && !isLoadingUsers && !usersLoadError) void loadUsers()
  }, [view, usersData, isLoadingUsers, usersLoadError])

  useEffect(() => { setUsersLoadError('') }, [view])

  if (selectedProjectId) return <AdminProjectWorkspace onBack={() => setSelectedProjectId('')} onLogout={onLogout} onRefresh={onRefresh} projectId={selectedProjectId} sessionActions={sessionActions} user={data.user} />

  function projectCard(project: AdminProject) {
    const reviewLabel = project.reviewRoundCount === 0
      ? project.canStartInitialReview
        ? 'Equipo completo: habilita la primera revisión.'
        : project.tutorStatus !== 'CONFIRMADA'
          ? 'Pendiente de confirmación del tutor.'
          : `Falta asignar ${2 - project.reviewerCount} revisor${2 - project.reviewerCount === 1 ? '' : 'es'}.`
      : project.pendingReviews > 0
        ? `${project.pendingReviews} dictamen${project.pendingReviews === 1 ? '' : 'es'} pendiente${project.pendingReviews === 1 ? '' : 's'}`
        : 'Sin revisiones pendientes'
    const tutorLabel = project.tutorStatus === 'CONFIRMADA'
      ? 'Tutoría confirmada'
      : project.tutorStatus === 'PENDIENTE'
        ? 'Tutoría pendiente'
        : 'Sin tutor asignado'

    return <article className="admin-project-card" key={project.id}>
      <div className="admin-project-top"><span className="tutor-code">{project.code}</span><span className={`admin-status status-${project.statusCode.toLocaleLowerCase()}`}>{project.status}</span></div>
      <h2>{project.title}</h2>
      <div className="admin-project-meta"><span><Icon name="user" />{project.students}</span><span><Icon name="clipboard" />{project.modality}</span><span><Icon name="check" />{project.phase}</span></div>
      <div className="admin-project-details"><div><small>Tutor asignado</small><strong>{project.tutor}</strong><span>{tutorLabel}</span></div><div><small>Revisión</small><strong>{project.reviewRoundCount === 0 ? 'Primera ronda pendiente' : project.pendingReviews > 0 ? `${project.pendingReviews} pendiente${project.pendingReviews === 1 ? '' : 's'}` : 'Sin pendientes'}</strong><span>{reviewLabel}</span></div></div>
      <footer><span>{project.management}</span><span>Registrado: {formatDate(project.registeredAt)}</span><button className={project.canStartInitialReview ? 'primary-button' : 'text-button'} onClick={() => setSelectedProjectId(project.id)} type="button">{project.canStartInitialReview ? 'Habilitar revisión' : 'Gestionar'}</button></footer>
    </article>
  }

  return <main className="student-page admin-page">
    <PortalSidebar className="admin-sidebar">
      <div>
        <PortalBrand />
        <nav aria-label="Navegación de Administración" className="student-nav">
          <button className={view === 'home' ? 'is-active' : ''} onClick={() => setView('home')} type="button"><Icon name="dashboard" /><span>Inicio</span></button>
          <button className={view === 'review-starts' ? 'is-active' : ''} onClick={() => setView('review-starts')} type="button"><Icon name="bell" /><span>Por iniciar</span>{data.summary.pendingReviewStarts > 0 && <b className="nav-count">{data.summary.pendingReviewStarts}</b>}</button>
          <button className={view === 'new-teachers' ? 'is-active' : ''} onClick={() => setView('new-teachers')} type="button"><Icon name="user" /><span>Nuevos docentes</span>{data.summary.newTeachers > 0 && <b className="nav-count">{data.summary.newTeachers}</b>}</button>
          <button className={view === 'registration-requests' ? 'is-active' : ''} onClick={() => setView('registration-requests')} type="button"><Icon name="clipboard" /><span>Solicitudes de registro</span>{data.summary.pendingRegistrations > 0 && <b className="nav-count">{data.summary.pendingRegistrations}</b>}</button>
          <button className={view === 'projects' ? 'is-active' : ''} onClick={() => setView('projects')} type="button"><Icon name="clipboard" /><span>Proyectos</span></button>
          <button className={isDefenseView ? 'is-active' : ''} onClick={() => setView('defenses-private')} type="button"><Icon name="file" /><span>Defensas</span></button>
          <button className={view === 'calendar' ? 'is-active' : ''} onClick={() => setView('calendar')} type="button"><Icon name="clipboard" /><span>Calendario</span></button>
          <button className={view === 'users' ? 'is-active' : ''} onClick={() => setView('users')} type="button"><Icon name="user" /><span>Usuarios</span></button>
          <button className={view === 'settings' ? 'is-active' : ''} onClick={() => setView('settings')} type="button"><Icon name="file" /><span>Configuración</span></button>
        </nav>
      </div>
      <div className="sidebar-bottom"><button className="logout-button" onClick={() => void onLogout()} type="button"><Icon name="exit" />Cerrar sesión</button></div>
    </PortalSidebar>

    <section className="student-content">
      <header className="student-header"><div className="mobile-student-brand"><BrandLogo /></div>{sessionActions}</header>
      <div className="student-main admin-main" key={isDefenseView ? 'defenses' : view}>
        <div className="student-title-row admin-title"><div><h1>{heading}</h1></div>{view === 'projects' && <button className="primary-button admin-title-action" onClick={() => void openProjectCreate()} type="button"><Icon name="plus" />Nuevo proyecto</button>}{view === 'users' && <button className="primary-button admin-title-action" onClick={() => { setMessage(''); setEditingUser(null) }} type="button"><Icon name="plus" />Nuevo usuario</button>}</div>

        {view === 'registration-requests' || view === 'settings' || view === 'calendar' ? null : view === 'new-teachers' ? null : isDefenseView ? null : view !== 'users' ? <section className="admin-stats"><div><small>Proyectos registrados</small><strong>{data.summary.total}</strong></div><div className={data.summary.pendingReviewStarts > 0 ? 'requires-attention' : ''}><small>Por iniciar</small><strong>{data.summary.pendingReviewStarts}</strong></div><div><small>En revisión</small><strong>{data.summary.inReview}</strong></div><div><small>Observados</small><strong>{data.summary.observed}</strong></div></section> : <section className="admin-stats admin-user-stats"><div><small>Usuarios registrados</small><strong>{usersData?.summary.total ?? '—'}</strong><span>Hasta 250 resultados por consulta.</span></div><div><small>Accesos activos</small><strong>{usersData?.summary.active ?? '—'}</strong></div><div><small>Estudiantes</small><strong>{usersData?.summary.students ?? '—'}</strong></div><div><small>Docentes</small><strong>{usersData?.summary.staff ?? '—'}</strong></div></section>}

        {message && <p className="student-message is-visible tutor-message">{message}</p>}

        {isDefenseView && <nav aria-label="Tipos de defensa" className="admin-defense-tabs"><button className={view === 'defenses-private' ? 'is-active' : ''} onClick={() => setView('defenses-private')} type="button">Defensas privadas</button><button className={view === 'defenses-public' ? 'is-active' : ''} onClick={() => setView('defenses-public')} type="button">Defensas públicas</button></nav>}

        {view === 'home' && <>
          <section className="tutor-section admin-section"><div className="tutor-section-heading"><div><h2>Nuevos docentes</h2></div><button className="text-button" onClick={() => setView('new-teachers')} type="button">Ver docentes</button></div>{data.newTeachers.length > 0 ? <div className="admin-pending-teacher-list">{data.newTeachers.slice(0, 4).map((teacher) => <article className="admin-pending-teacher" key={teacher.id}><div><span className="admin-status status-observado">Roles pendientes</span><h3>{teacher.fullName}</h3><p>{teacher.email}</p></div><button className="secondary-button" onClick={() => { setMessage(''); setView('new-teachers'); setAssigningTeacher(teacher) }} type="button">Asignar roles</button></article>)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>No hay docentes pendientes.</strong></section>}</section>
          <section className="tutor-section admin-section"><div className="tutor-section-heading"><div><h2>Revisiones por iniciar</h2></div><button className="text-button" onClick={() => setView('review-starts')} type="button">Ver pendientes</button></div>{data.pendingReviewStarts.length > 0 ? <div className="admin-project-list">{data.pendingReviewStarts.slice(0, 4).map(projectCard)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>No hay primeras rondas pendientes.</strong></section>}</section>
          <section className="tutor-section admin-section"><div className="tutor-section-heading"><div><h2>Proyectos recientes</h2></div><button className="text-button" onClick={() => setView('projects')} type="button">Ver todos</button></div>{data.projects.length > 0 ? <div className="admin-project-list">{data.projects.slice(0, 4).map(projectCard)}</div> : <section className="tutor-empty"><Icon name="clipboard" /><strong>No hay proyectos registrados.</strong></section>}</section>
        </>}

        {view === 'review-starts' && <>{data.pendingReviewStarts.length > 0 ? <div className="admin-project-list">{data.pendingReviewStarts.map(projectCard)}</div> : <section className="tutor-empty"><Icon name="check" /><strong>No hay primeras rondas pendientes.</strong></section>}</>}

        {view === 'defenses-private' && <AdminDefensesPanel key="private" kind="PRIVATE" onRefresh={onRefresh} />}
        {view === 'defenses-public' && <AdminDefensesPanel key="public" kind="PUBLIC" onRefresh={onRefresh} />}
        {view === 'calendar' && <AdminDefenseCalendar month={calendarMonth} onMonthChange={setCalendarMonth} onOpenProject={(id) => setSelectedProjectId(id)} />}

        {usersLoadError && (view === 'users' || view === 'new-teachers') && <section className="tutor-empty" role="alert"><Icon name="bell" /><strong>{usersLoadError}</strong><button className="secondary-button" onClick={() => void loadUsers()} type="button">Reintentar</button></section>}
        {view === 'new-teachers' && <>
          {assigningTeacher && <PendingTeacherRoleForm onCancel={() => setAssigningTeacher(null)} onSave={(payload) => assignTeacherRoles(assigningTeacher, payload)} teacher={assigningTeacher} />}
          {data.newTeachers.some((teacher) => teacher.id !== assigningTeacher?.id) ? <div className="admin-pending-teacher-list">{data.newTeachers.filter((teacher) => teacher.id !== assigningTeacher?.id).map((teacher) => <article className="admin-pending-teacher" key={teacher.id}><div><span className="admin-status status-observado">Roles pendientes</span><h2>{teacher.fullName}</h2><p>{teacher.email}</p><small>Correo confirmado: {formatDate(teacher.confirmedAt)}</small></div><button className="primary-button" onClick={() => { setMessage(''); setAssigningTeacher(teacher) }} type="button">Asignar roles</button></article>)}</div> : !assigningTeacher && <section className="tutor-empty"><Icon name="check" /><strong>No hay docentes pendientes de roles.</strong></section>}
        </>}

        {view === 'registration-requests' && <AdminRegistrationRequests onChanged={onRefresh} onMessage={setMessage} onTeacherApproved={(teacher) => { setView('new-teachers'); setAssigningTeacher(teacher) }} />}
        {view === 'settings' && <AdminMailSettings onMessage={setMessage} />}

        {view === 'projects' && <>
          {isCreatingProject && (projectCatalog ? <AdminProjectCreateForm catalog={projectCatalog} onCancel={() => setIsCreatingProject(false)} onSave={createProject} /> : <section className="admin-operation-card"><p>Cargando…</p></section>)}
          <section className="admin-filters" aria-label="Filtros de proyectos"><label><span>Buscar proyecto</span><input onChange={(event) => setSearch(event.target.value)} placeholder="Código, título, estudiante o tutor" type="search" value={search} /></label><label><span>Estado</span><select onChange={(event) => setStatus(event.target.value)} value={status}><option value="">Todos los estados</option>{data.statuses.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label></section>
          <div className="admin-list-heading"><span>{visibleProjects.length} proyecto{visibleProjects.length === 1 ? '' : 's'} encontrado{visibleProjects.length === 1 ? '' : 's'}</span>{(search || status) && <button className="text-button" onClick={() => { setSearch(''); setStatus('') }} type="button">Limpiar filtros</button>}</div>
          {visibleProjects.length > 0 ? <div className="admin-project-list">{visibleProjects.map(projectCard)}</div> : <section className="tutor-empty"><Icon name="clipboard" /><strong>No encontramos proyectos con esos filtros.</strong></section>}
        </>}

        {view === 'users' && <>
          {editingUser !== undefined && <AdminUserForm careers={usersData?.careers ?? []} key={editingUser?.id ?? 'new'} onCancel={() => setEditingUser(undefined)} onSave={saveUser} roles={usersData?.roles ?? []} user={editingUser} />}
          <section className="admin-filters admin-user-filters" aria-label="Filtros de usuarios"><label><span>Buscar persona</span><input onChange={(event) => setUserSearch(event.target.value)} placeholder="Nombre, correo, matrícula o código docente" type="search" value={userSearch} /></label><label><span>Rol</span><select onChange={(event) => setUserRole(event.target.value as RoleCode | '')} value={userRole}><option value="">Todos los roles</option>{(usersData?.roles ?? []).map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label><label><span>Estado</span><select onChange={(event) => setUserStatus(event.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')} value={userStatus}><option value="ALL">Todos</option><option value="ACTIVE">Activos</option><option value="INACTIVE">Inactivos</option></select></label></section>
          <div className="admin-list-heading"><span>{isLoadingUsers ? 'Cargando…' : `${visibleUsers.length} usuario${visibleUsers.length === 1 ? '' : 's'} encontrado${visibleUsers.length === 1 ? '' : 's'}`}</span>{(userSearch || userRole || userStatus !== 'ALL') && <button className="text-button" onClick={() => { setUserSearch(''); setUserRole(''); setUserStatus('ALL') }} type="button">Limpiar filtros</button>}</div>
          {!isLoadingUsers && visibleUsers.length > 0 && <div className="admin-user-list">{visibleUsers.map((user) => <article className={user.active ? 'admin-user-card' : 'admin-user-card is-inactive'} key={user.id}><div className="admin-user-card-top"><div><span className={user.active ? 'admin-status status-registrado' : 'admin-status status-anulado'}>{user.active ? 'Activo' : 'Inactivo'}</span><h2>{user.fullName}</h2><p>{user.email}{user.phone ? ` · ${user.phone}` : ''}</p></div><div className="admin-user-actions"><button className="secondary-button" onClick={() => { setMessage(''); setEditingUser(user) }} type="button">Editar</button><button className={user.active ? 'danger-button' : 'primary-button'} disabled={user.id === data.user.id} onClick={() => void changeUserStatus(user, !user.active)} type="button">{user.active ? 'Desactivar' : 'Reactivar'}</button></div></div><div className="admin-role-badges">{user.roles.length > 0 ? user.roles.map((role) => <span className={`notification-role-badge role-${role.toLowerCase()}`} key={role}>{roleLabel(role)}</span>) : <span className="admin-empty-badge">Sin roles activos</span>}</div><div className="admin-user-details">{(user.studentId || user.careerId) && <div><small>Carrera</small><strong>{user.career}</strong></div>}{user.registration && <div><small>Matrícula</small><strong>{user.registration}</strong></div>}{user.teacherCode && <div><small>Código docente</small><strong>{user.teacherCode}</strong><span>{user.specialty || 'Sin especialidad registrada'}</span></div>}<div><small>Proyectos relacionados</small><strong>{user.relatedProjects}</strong></div><div><small>Último acceso</small><strong>{user.lastAccessAt ? formatDate(user.lastAccessAt) : 'Sin accesos registrados'}</strong></div></div></article>)}</div>}
          {!isLoadingUsers && usersData && visibleUsers.length === 0 && <section className="tutor-empty"><Icon name="user" /><strong>No encontramos usuarios con esos filtros.</strong></section>}
        </>}
      </div>
    </section>
  </main>
}

function App() {
  const [data, setData] = useState<Bootstrap | TutorDashboard | ReviewerDashboard | AdminDashboard | SecretaryDashboard | null>(null)
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [newCount, setNewCount] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [connectionError, setConnectionError] = useState('')
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const portalVersion = useRef(0)
  const lastAsOf = useRef<string | null>(null)
  const lastSeenPostAt = useRef(0)
  const [isSwitchingRole, setIsSwitchingRole] = useState(false)
  const [isPasswordResetFlow, setIsPasswordResetFlow] = useState(() => new URLSearchParams(window.location.search).has('resetToken'))
  const [view, setView] = useState<'home' | 'project' | 'documents'>('home')
  const [navigationTarget, setNavigationTarget] = useState<NotificationTarget | null>(null)
  const [pushNotice, setPushNotice] = useState<AppNotification | null>(null)
  const knownNotificationIds = useRef(new Set<string>())
  const notificationFeedReady = useRef(false)
  const [pendingPushNotification, setPendingPushNotification] = useState<{ id: string; open: boolean } | null>(() => {
    const notificationId = new URLSearchParams(window.location.search).get('notification')
    return notificationId ? { id: notificationId, open: true } : null
  })

  function updateNotifications(nextNotifications: AppNotification[]) {
    const newNotifications = notificationFeedReady.current
      ? nextNotifications.filter((notification) => !knownNotificationIds.current.has(notification.id))
      : []
    nextNotifications.forEach((notification) => knownNotificationIds.current.add(notification.id))
    notificationFeedReady.current = true
    setNotifications(nextNotifications)

    if (newNotifications.length > 0) {
      const newest = newNotifications[0]
      setPushNotice(newest)

    }
  }

  async function loadPortal() {
    const version = ++portalVersion.current
    const session = await api<SessionResponse>('/api/auth/session')
    const notificationsRequest = api<NotificationsResponse>('/api/notifications')
    if (session.user.role === 'ADMINISTRADOR') {
      const [dashboard, notificationData] = await Promise.all([api<AdminDashboard>('/api/admin/dashboard'), notificationsRequest])
      if (version !== portalVersion.current) return
      setConnectionError('')
      setData(dashboard)
      updateNotifications(notificationData.notifications); setUnreadCount(notificationData.unreadCount); setNewCount(notificationData.newCount); lastAsOf.current = notificationData.asOf
      return
    }
    if (session.user.role === 'SECRETARIA') {
      const [dashboard, notificationData] = await Promise.all([api<SecretaryDashboard>('/api/secretary/dashboard'), notificationsRequest])
      if (version !== portalVersion.current) return
      setConnectionError('')
      setData(dashboard)
      updateNotifications(notificationData.notifications); setUnreadCount(notificationData.unreadCount); setNewCount(notificationData.newCount); lastAsOf.current = notificationData.asOf
      return
    }
    if (session.user.role === 'TUTOR') {
      const [dashboard, notificationData] = await Promise.all([api<TutorDashboard>('/api/tutor/dashboard'), notificationsRequest])
      if (version !== portalVersion.current) return
      setConnectionError('')
      setData(dashboard)
      updateNotifications(notificationData.notifications); setUnreadCount(notificationData.unreadCount); setNewCount(notificationData.newCount); lastAsOf.current = notificationData.asOf
      return
    }
    if (session.user.role === 'REVISOR' || session.user.role === 'DAAP') {
      const [dashboard, notificationData] = await Promise.all([api<ReviewerDashboard>(session.user.role === 'DAAP' ? '/api/daap/dashboard' : '/api/reviewer/dashboard'), notificationsRequest])
      if (version !== portalVersion.current) return
      setConnectionError('')
      setData(dashboard)
      updateNotifications(notificationData.notifications); setUnreadCount(notificationData.unreadCount); setNewCount(notificationData.newCount); lastAsOf.current = notificationData.asOf
      return
    }
    const [bootstrap, notificationData] = await Promise.all([api<Bootstrap>('/api/student/bootstrap'), notificationsRequest])
    if (version !== portalVersion.current) return
    setConnectionError('')
    setData(bootstrap)
    updateNotifications(notificationData.notifications); setUnreadCount(notificationData.unreadCount); setNewCount(notificationData.newCount); lastAsOf.current = notificationData.asOf
  }

  function portalError(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      portalVersion.current += 1
      setData(null); setNotifications([]); setUnreadCount(0); setNewCount(0); setPushNotice(null); setConnectionError('')
      knownNotificationIds.current.clear(); notificationFeedReady.current = false
    } else if (error instanceof ApiError && error.status >= 400 && error.status < 500) setConnectionError(error.message)
    else setConnectionError('No pudimos conectar con el sistema. Tu sesión no se ha cerrado. Reintenta cuando tengas conexión.')
  }

  useEffect(() => {
    const restore = () => { void loadPortal().catch(portalError).finally(() => setIsLoading(false)) }
    restore()
    window.addEventListener('online', restore)
    return () => window.removeEventListener('online', restore)
  }, [])

  useEffect(() => {
    if (!data) return
    let cancelled = false
    const refreshNotifications = () => {
      if (document.visibilityState !== 'visible') return
      const startedAt = Date.now(); const version = portalVersion.current
      void api<NotificationsResponse>('/api/notifications').then((result) => {
        if (cancelled || version !== portalVersion.current) return
        setConnectionError(''); lastAsOf.current = result.asOf; updateNotifications(result.notifications); setUnreadCount(result.unreadCount)
        // Un "visto" posterior al inicio del fetch deja la respuesta desactualizada para newCount.
        if (lastSeenPostAt.current <= startedAt) setNewCount(result.newCount); lastAsOf.current = result.asOf
      }).catch(portalError)
    }
    const timer = window.setInterval(refreshNotifications, 30000)
    document.addEventListener('visibilitychange', refreshNotifications)
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', refreshNotifications) }
  }, [data?.user.id])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onServiceWorkerMessage = (event: MessageEvent<{ type?: string; notificationId?: string; userId?: string }>) => {
      const notificationId = event.data?.notificationId
      if (!data || event.data.userId !== data.user.id || !notificationId || (event.data?.type !== 'PUSH_NOTIFICATION' && event.data?.type !== 'PUSH_NOTIFICATION_CLICK')) return
      setPendingPushNotification({ id: notificationId, open: event.data.type === 'PUSH_NOTIFICATION_CLICK' })
    }
    navigator.serviceWorker.addEventListener('message', onServiceWorkerMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onServiceWorkerMessage)
  }, [data?.user.id])

  async function handleLogout() {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    setConnectionError('')
    const userId = data?.user.id
    try {
      let subscription: PushSubscription | null = null
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        // Block already queued messages before contacting the server.
        const registration = await navigator.serviceWorker.getRegistration()
        if (registration?.active) {
          subscription = await registration.pushManager.getSubscription()
          if (subscription) await devicePushState(null, false)
          else await devicePushState(null, false).catch(() => undefined)
        }
      }
      await api('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: subscription?.endpoint }) })
      await subscription?.unsubscribe().catch(() => false)
      if ('serviceWorker' in navigator) await devicePushState(null, false).catch(() => undefined)
      if (userId) {
        sessionStorage.removeItem(pushPromptKey(userId))
        localStorage.removeItem(`stit:local-alerts:${userId}`)
      }
      portalVersion.current += 1
      setData(null); setNotifications([]); setUnreadCount(0); setNewCount(0); knownNotificationIds.current.clear()
      notificationFeedReady.current = false
      setNavigationTarget(null); setPushNotice(null); setPendingPushNotification(null); setView('home')
      const url = new URL(window.location.href); url.searchParams.delete('notification'); window.history.replaceState({}, '', url)
    } catch {
      setConnectionError('No se pudo confirmar el cierre de sesión. Comprueba tu conexión y vuelve a pulsar Cerrar sesión.')
    } finally { setIsLoggingOut(false) }
  }

  async function handleRoleChange(role: RoleCode) {
    setIsSwitchingRole(true)
    try {
      await api<SessionResponse>('/api/auth/active-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      })
      await loadPortal()
      setView('home')
    } finally {
      setIsSwitchingRole(false)
    }
  }

  async function handleNotificationClick(notification: AppNotification) {
    try {
      const activeRole = data?.user.role ?? notification.role
      const targetRole = data?.user.roles.includes(notification.role) ? notification.role : activeRole
      if (!notification.readAt) await api(`/api/notifications/${notification.id}/read`, { method: 'POST' }).catch(portalError)
      const destination = notificationDestination(notification, targetRole)
      if (data && targetRole !== activeRole) await handleRoleChange(targetRole)
      else await loadPortal()
      if (destination === '/student' || destination === '/student/proponer-tutor') setView('home')
      if (destination === '/documentos') setView('documents')
      setNavigationTarget({ destination, projectId: notification.projectId, type: notification.type })
      const url = new URL(window.location.href); url.searchParams.delete('notification'); window.history.replaceState({}, '', url)
    } catch (error) { portalError(error) }
  }

  useEffect(() => {
    if (!data || !pendingPushNotification) return
    const pending = pendingPushNotification
    setPendingPushNotification(null)
    void api<AppNotification>(`/api/notifications/${pending.id}`).then((notification) => {
      setNotifications((current) => current.some((item) => item.id === notification.id) ? current : [notification, ...current].slice(0, 20))
      if (pending.open) {
        void handleNotificationClick(notification)
      } else {
        knownNotificationIds.current.add(notification.id)
        void loadPortal().catch(portalError)
      }
    }).catch(portalError)
  }, [data, pendingPushNotification])

  function markNotificationsSeen() {
    setNewCount(0); lastSeenPostAt.current = Date.now()
    // Si falla no se muestra error: el poll de 30 s restaura el valor del servidor.
    void api('/api/notifications/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ until: notifications[0]?.createdAt ?? lastAsOf.current }) }).catch(() => undefined)
  }

  async function markNotificationRead(id: string) {
    await api(`/api/notifications/${id}/read`, { method: 'POST' })
    const result = await api<NotificationsResponse>('/api/notifications')
    updateNotifications(result.notifications); setUnreadCount(result.unreadCount); setNewCount(result.newCount); lastAsOf.current = result.asOf
  }

  function sessionActions(user: User) {
    return <SessionActions onMarkRead={markNotificationRead} isSwitching={isSwitchingRole} notifications={notifications} unreadCount={unreadCount} newCount={newCount} onOpen={markNotificationsSeen} onNotificationClick={handleNotificationClick} onRoleChange={(role) => handleRoleChange(role).catch(portalError)} user={user} />
  }

  let content: ReactNode
  if (isLoading) content = <main className="app-loading">Cargando…</main>
  else if (!data && connectionError) content = <main className="app-loading"><div role="status"><p>{connectionError}</p><button className="primary-button" onClick={() => void loadPortal().catch(portalError)} type="button">Reintentar conexión</button></div></main>
  else if (!data || isPasswordResetFlow) content = <LoginView onAuthenticated={loadPortal} onPasswordReset={() => { setData(null); setNotifications([]); setIsPasswordResetFlow(false) }} />
  else if ('pendingReviews' in data) content = <ReviewerPortal mode={data.user.role === 'DAAP' ? 'DAAP' : 'REVISOR'} data={data} onNotificationClick={handleNotificationClick} navigationTarget={navigationTarget} onNavigationHandled={() => setNavigationTarget(null)} onLogout={handleLogout} onRefresh={loadPortal} sessionActions={sessionActions(data.user)} />
  else if (data.user.role === 'SECRETARIA') content = <SecretaryPortal data={data as SecretaryDashboard} onLogout={handleLogout} sessionActions={sessionActions(data.user)} />
  else if ('summary' in data) content = <AdminPortal data={data as AdminDashboard} navigationTarget={navigationTarget} onNavigationHandled={() => setNavigationTarget(null)} onLogout={handleLogout} onRefresh={loadPortal} sessionActions={sessionActions(data.user)} />
  else if ('invitations' in data) content = <TutorPortal data={data} onNotificationClick={handleNotificationClick} navigationTarget={navigationTarget} onNavigationHandled={() => setNavigationTarget(null)} onLogout={handleLogout} onRefresh={loadPortal} sessionActions={sessionActions(data.user)} />
  else content = view === 'home'
    ? <HomeView data={data} navigationTarget={navigationTarget} onDocuments={() => setView('documents')} onLogout={handleLogout} onProject={() => setView('project')} onRefresh={loadPortal} onNavigationHandled={() => setNavigationTarget(null)} sessionActions={sessionActions(data.user)} />
    : view === 'documents'
      ? <DocumentsView data={data} onRefresh={loadPortal} navigationTarget={navigationTarget} onNavigationHandled={() => setNavigationTarget(null)} onHome={() => setView('home')} onLogout={handleLogout} onProject={() => setView('project')} sessionActions={sessionActions(data.user)} />
      : <StudentForm data={data} onDocuments={() => setView('documents')} onHome={() => setView('home')} onLogout={handleLogout} onRegistered={loadPortal} sessionActions={sessionActions(data.user)} />

  return <>{content}{data && connectionError && <div className="connection-status" role="alert">{connectionError}<button onClick={() => void loadPortal().catch(portalError)} type="button">Reintentar</button></div>}{isLoggingOut && <div className="connection-status" role="status">Cerrando sesión…</div>}{pushNotice && data && !isPasswordResetFlow && <PushToast notification={pushNotice} onClose={() => setPushNotice(null)} onOpen={() => { const notification = pushNotice; setPushNotice(null); void handleNotificationClick(notification) }} />}</>
}

export default App
