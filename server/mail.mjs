import crypto from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import nodemailer from 'nodemailer'

const AAD = Buffer.from('titulacion.smtp.v1')
const MAX_ATTEMPTS = 5

function keyFrom(keyB64) {
  const key = Buffer.from(String(keyB64 ?? ''), 'base64')
  if (key.length !== 32) throw new Error('SETTINGS_ENCRYPTION_KEY inválida: debe ser 32 bytes en base64.')
  return key
}

export function encryptSecret(plain, keyB64) {
  const key = keyFrom(keyB64)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(AAD)
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join(':')
}

export function decryptSecret(payload, keyB64) {
  const key = keyFrom(keyB64)
  const parts = String(payload ?? '').split(':')
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Formato de secreto no válido.')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'base64url'))
  decipher.setAAD(AAD)
  decipher.setAuthTag(Buffer.from(parts[2], 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8')
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// Devuelve la contraseña SMTP guardada o null si no existe o no se puede descifrar.
export function readSmtpPassword(smtp, keyB64) {
  if (!smtp?.passwordEncrypted) return null
  try {
    return decryptSecret(smtp.passwordEncrypted, keyB64)
  } catch {
    console.error('[mail] La contraseña SMTP guardada no se pudo descifrar; se usará la configuración de entorno.')
    return null
  }
}

export function resolveSmtpOptions(settings, env) {
  if (env.MAIL_TRANSPORT === 'capture' && !env.VERCEL && env.NODE_ENV !== 'production') {
    return { source: 'CAPTURE', options: { jsonTransport: true }, from: env.SMTP_FROM || 'STIT QA <qa@stit.local>' }
  }
  const smtp = settings?.smtp
  if (smtp?.host && smtp.port && smtp.user && smtp.from) {
    const pass = readSmtpPassword(smtp, env.SETTINGS_ENCRYPTION_KEY)
    if (pass) {
      return {
        source: 'DATABASE',
        options: { host: smtp.host, port: Number(smtp.port), secure: Boolean(smtp.secure), auth: { user: smtp.user, pass } },
        from: smtp.from,
      }
    }
  }
  const host = env.SMTP_HOST?.trim()
  const user = env.SMTP_USER?.trim()
  const port = Number(env.SMTP_PORT ?? 587)
  const from = env.SMTP_FROM?.trim() || user
  if (host && user && env.SMTP_PASSWORD && from) {
    return {
      source: 'ENVIRONMENT',
      options: { host, port, secure: env.SMTP_SECURE === 'true' || port === 465, auth: { user, pass: env.SMTP_PASSWORD } },
      from,
    }
  }
  return null
}

// Devuelve { sendMail, from, source } o null. En captura agrega una línea JSON por envío.
export function createMailTransport(resolved, env) {
  if (!resolved) return null
  const transport = nodemailer.createTransport({
    ...resolved.options,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  })
  const captureFile = resolved.source === 'CAPTURE' ? path.resolve(env.MAIL_CAPTURE_FILE || '.qa-mail/outbox.jsonl') : null
  return {
    from: resolved.from,
    source: resolved.source,
    async sendMail(message) {
      const info = await transport.sendMail({ from: resolved.from, ...message })
      if (captureFile) {
        await mkdir(path.dirname(captureFile), { recursive: true })
        await appendFile(captureFile, JSON.stringify({ to: message.to, subject: message.subject, text: message.text, at: new Date().toISOString() }) + '\n')
      }
      return info
    },
  }
}

// Entrega at-least-once: si la función se corta entre el envío y el UPDATE a ENVIADO, la fila se reintenta y el correo puede duplicarse.
export async function deliverPendingEmails({ pool, mailer, appBaseUrl, limit = 10, recipientFilter = null, budgetMs = 45000 }) {
  const result = { sent: 0, failed: 0, cancelled: 0 }
  if (!mailer) return result
  const deadline = Date.now() + budgetMs
  let remaining = Math.min(Math.max(limit, 1), 100)

  // Se reclama por lotes de 10 y no se reclama más pasado el presupuesto de tiempo.
  while (remaining > 0 && Date.now() < deadline) {
    const claimed = await pool.query(`
      WITH candidates AS (
        SELECT q.id, u.activo AS usuario_activo
        FROM titulacion.cola_correos_notificacion q
        JOIN titulacion.notificaciones n ON n.id = q.notificacion_id
        JOIN titulacion.usuarios u ON u.id = n.usuario_id
        WHERE q.estado = 'PENDIENTE'
          AND ($2::text IS NULL OR q.destinatario ILIKE $2)
          AND (q.ultimo_intento_en IS NULL
               OR q.ultimo_intento_en < now() - interval '1 minute' * power(2, LEAST(q.intentos, 6)))
        ORDER BY q.creado_en LIMIT $1
        FOR UPDATE OF q SKIP LOCKED
      )
      UPDATE titulacion.cola_correos_notificacion q
      SET intentos = q.intentos + 1, ultimo_intento_en = now()
      FROM candidates c WHERE q.id = c.id
      RETURNING q.id, q.notificacion_id, q.destinatario, q.asunto, q.cuerpo, q.intentos, c.usuario_activo`,
    [Math.min(remaining, 10), recipientFilter])
    if (claimed.rows.length === 0) break
    remaining -= claimed.rows.length

    for (const job of claimed.rows) {
      if (!job.usuario_activo) {
        await pool.query(`UPDATE titulacion.cola_correos_notificacion SET estado = 'CANCELADO', error_ultimo_intento = 'Destinatario inactivo.' WHERE id = $1`, [job.id])
        result.cancelled += 1
        continue
      }
      const body = `${job.cuerpo}\n\nAbrir en el sistema: ${appBaseUrl}/?notification=${job.notificacion_id}`
      try {
        await mailer.sendMail({
          to: job.destinatario,
          subject: job.asunto,
          text: body,
          html: `<p>${escapeHtml(body).replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>')}</p>`,
        })
        await pool.query(`UPDATE titulacion.cola_correos_notificacion SET estado = 'ENVIADO', enviado_en = now(), error_ultimo_intento = NULL WHERE id = $1`, [job.id])
        result.sent += 1
      } catch (error) {
        const detail = `${error?.code ?? 'ERROR'}: ${String(error?.message ?? '').replace(/\s+/g, ' ').slice(0, 300)}`
        await pool.query(
          `UPDATE titulacion.cola_correos_notificacion
           SET estado = CASE WHEN intentos >= ${MAX_ATTEMPTS} THEN 'ERROR' ELSE 'PENDIENTE' END, error_ultimo_intento = $2
           WHERE id = $1`,
          [job.id, detail],
        )
        result.failed += 1
      }
    }
  }
  return result
}
