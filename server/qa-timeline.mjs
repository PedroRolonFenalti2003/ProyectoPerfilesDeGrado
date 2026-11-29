import assert from 'node:assert/strict'
import { projectTimelineState } from '../src/timeline.ts'

const now = Date.parse('2026-12-01T12:00:00Z')
const future = '2026-12-01T13:00:00Z'
const past = '2026-12-01T11:00:00Z'
const sched = (documentUploaded = false, scheduledAt = null, daapStatus = null) => ({ available: true, scheduledAt, location: null, documentUploaded, daapStatus })
const empty = sched()
const cases = [
  ['REGISTRO', 'REGISTRADO', empty, empty, 0, 'default'],
  ['REGISTRO', 'OBSERVADO', empty, empty, 1, 'rejected'],
  ['REVISION_PERFIL', 'EN_REVISION', empty, empty, 1, 'waiting'],
  ['REVISION_PERFIL', 'REGISTRADO', empty, empty, 1, 'default'],
  ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', sched(false), empty, 2, 'default'],
  ['DOCUMENTO_PRIVADO', 'PENDIENTE_APROBACION_DAAP', sched(true, null, 'PENDIENTE'), empty, 3, 'waiting'],
  ['DOCUMENTO_PRIVADO', 'OBSERVADO', sched(true, null, 'OBSERVADO'), empty, 3, 'rejected'],
  ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', sched(true, null, 'APROBADO'), empty, 4, 'default'],
  ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', sched(true, future, 'APROBADO'), empty, 4, 'ready'],
  ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', sched(true, past, 'APROBADO'), empty, 4, 'waiting'],
  ['DOCUMENTO_PRIVADO', 'OBSERVADO', sched(true, past, 'APROBADO'), empty, 4, 'rejected'],
  ['DOCUMENTO_PRIVADO', 'EN_DOCUMENTO_PRIVADO', sched(true, future, 'NO_APLICA'), empty, 4, 'ready'],
  ['DOCUMENTO_PUBLICO', 'EN_DOCUMENTO_PUBLICO', empty, sched(false), 5, 'default'],
  ['DOCUMENTO_PUBLICO', 'EN_DOCUMENTO_PUBLICO', empty, sched(true), 6, 'default'],
  ['DOCUMENTO_PUBLICO', 'EN_DOCUMENTO_PUBLICO', empty, sched(true, future), 6, 'ready'],
  ['DOCUMENTO_PUBLICO', 'EN_DOCUMENTO_PUBLICO', empty, sched(true, past), 6, 'waiting'],
  ['DOCUMENTO_PUBLICO', 'OBSERVADO', empty, sched(true, past), 6, 'rejected'],
  ['DOCUMENTO_PUBLICO', 'APROBADO_INSTITUCIONAL', empty, sched(true, past), 7, 'default'],
  ['CIERRE', 'FINALIZADO', empty, empty, 8, 'default'],
  ['DOCUMENTO_PRIVADO', 'ANULADO', empty, empty, -1, 'default'],
  ['REGISTRO', 'REGISTRADO', empty, empty, 0, 'waiting', true],
  ['REGISTRO', 'REGISTRADO', empty, empty, 0, 'default', false],
  // Rechazado y ya subió la corrección: pendiente de revisión DAAP = amarillo.
  ['DOCUMENTO_PRIVADO', 'PENDIENTE_APROBACION_DAAP', sched(true, null, 'PENDIENTE'), empty, 3, 'waiting'],
]
cases.forEach(([phaseCode, statusCode, priv, pub, current, tone, tutorInvitationPending], i) => {
  assert.deepEqual(projectTimelineState({ phaseCode, statusCode, defenses: { private: priv, public: pub }, tutorInvitationPending, now }), { current, tone }, `caso ${i + 1}`)
})
console.log(`Línea de tiempo: ${cases.length}/${cases.length} casos`)
