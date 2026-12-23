import { connect as connectTcp, isIP } from 'node:net'
import { connect as connectTls } from 'node:tls'
import { getDb } from '@/db/client'
import { getEnv, type InfraEnv } from '@/server/common/env'
import { getEmailConfiguration, isMailConfigured } from '@/server/instance/instance-value'
import type { MailInput, SmtpSettings } from '@/types/mail/schema'

/** Send using the current instance settings, including for mail dispatched by a queue. */
export async function sendMail(input: MailInput, env: InfraEnv = getEnv()) {
  return sendConfiguredMail(input, await getEmailConfiguration(getDb(env.DB), env))
}

export async function sendConfiguredMail(
  input: MailInput,
  settings: SmtpSettings
): Promise<{ sent: boolean; messageId?: string }> {
  if (!input.html && !input.text) throw new Error('sendMail requires html or text')
  if (!isMailConfigured(settings)) {
    console.warn(
      JSON.stringify({ level: 'warn', label: 'mail', message: 'SMTP disabled or not configured, email skipped' })
    )
    return { sent: false }
  }
  const { createTransport } = await import('nodemailer')
  const { host, port, security, user, password, from } = settings
  const secure = security === 'ssl'
  const tls = { servername: isIP(host) ? undefined : host, rejectUnauthorized: true }
  const transport = createTransport({
    host,
    port,
    secure,
    requireTLS: security === 'tls',
    ignoreTLS: security === 'none',
    tls,
    getSocket(_options, callback) {
      // Let Workers resolve the hostname and keep it available for TLS certificate verification.
      const connection = secure ? connectTls({ host, port, ...tls }) : connectTcp({ host, port })
      callback(null, { connection, secured: secure })
    },
    auth: user ? { user, pass: password } : undefined
  })
  try {
    const info = await transport.sendMail({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo: input.replyTo
    })
    return { sent: true, messageId: info.messageId }
  } finally {
    transport.close()
  }
}
