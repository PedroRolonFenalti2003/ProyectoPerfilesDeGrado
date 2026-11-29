export type DefenseSchedule = { available: boolean; scheduledAt: string | null; location: string | null; documentUploaded: boolean; daapStatus?: 'PENDIENTE' | 'OBSERVADO' | 'APROBADO' | 'NO_APLICA' | null; daapAssigned?: boolean }
export type DefenseSchedules = { private: DefenseSchedule; public: DefenseSchedule }
export type TimelineTone = 'waiting' | 'rejected' | 'ready' | 'default'

export const timelineSteps: { label: string; detail: string }[] = [
  { label: 'Perfil', detail: 'Registro' },
  { label: 'Perfil', detail: 'Revisión' },
  { label: 'Documento privado', detail: 'Lo sube el estudiante' },
  { label: 'Aprobación DAAP', detail: 'Documento privado' },
  { label: 'Defensa privada', detail: 'Dictamen' },
  { label: 'Documento final', detail: 'Lo sube el estudiante' },
  { label: 'Defensa pública', detail: 'Ratificación' },
  { label: 'Cierre', detail: 'Titulación' },
]

export const timelineToneLabels: Record<Exclude<TimelineTone, 'default'>, string> = {
  waiting: 'En espera de aprobación',
  rejected: 'Rechazado: requiere corrección',
  ready: 'Listo para la defensa',
}

type State = { current: number; tone: TimelineTone }

// Defensa con documento subido: sin fecha = normal, fecha futura = lista, fecha vencida = espera el dictamen.
function defenseState(current: number, statusCode: string | undefined, scheduledAt: string | null, now: number): State {
  if (statusCode === 'OBSERVADO') return { current, tone: 'rejected' }
  if (!scheduledAt) return { current, tone: 'default' }
  return { current, tone: Date.parse(scheduledAt) > now ? 'ready' : 'waiting' }
}

export function projectTimelineState({ phaseCode, statusCode, defenses, tutorInvitationPending = false, now = Date.now() }: { phaseCode: string | null | undefined; statusCode: string | undefined; defenses: DefenseSchedules; tutorInvitationPending?: boolean; now?: number }): State {
  if (statusCode === 'FINALIZADO') return { current: 8, tone: 'default' }
  if (statusCode === 'ANULADO') return { current: -1, tone: 'default' }
  const rejected = statusCode === 'OBSERVADO'
  if (phaseCode === 'REGISTRO' || phaseCode === 'REVISION_PERFIL') {
    if (phaseCode === 'REGISTRO' && statusCode === 'REGISTRADO' && tutorInvitationPending) return { current: 0, tone: 'waiting' }
    const tone = rejected ? 'rejected' : statusCode === 'EN_REVISION' || statusCode === 'PENDIENTE_APROBACION' ? 'waiting' : 'default'
    return { current: phaseCode === 'REGISTRO' && tone === 'default' ? 0 : 1, tone }
  }
  if (phaseCode === 'DOCUMENTO_PRIVADO') {
    const { documentUploaded, daapStatus, scheduledAt } = defenses.private
    if (!documentUploaded) return { current: 2, tone: rejected ? 'rejected' : 'default' }
    if (daapStatus === 'OBSERVADO') return { current: 3, tone: 'rejected' }
    if (daapStatus === 'PENDIENTE' || statusCode === 'PENDIENTE_APROBACION_DAAP') return { current: 3, tone: rejected ? 'rejected' : 'waiting' }
    return defenseState(4, statusCode, scheduledAt, now)
  }
  if (phaseCode === 'DOCUMENTO_PUBLICO') {
    if (statusCode === 'APROBADO_INSTITUCIONAL') return { current: 7, tone: 'default' }
    const { documentUploaded, scheduledAt } = defenses.public
    return documentUploaded ? defenseState(6, statusCode, scheduledAt, now) : { current: 5, tone: rejected ? 'rejected' : 'default' }
  }
  if (phaseCode === 'CIERRE') return { current: 7, tone: 'default' }
  return { current: -1, tone: 'default' }
}
