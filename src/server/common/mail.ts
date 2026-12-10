import { getEnv, type InfraEnv } from '@/server/common/env'

export type MailInput = {
  to: string | string[]
  subject: string
  html?: string
  text?: string
  replyTo?: string
}

type MailEnv = Pick<InfraEnv, 'GOOGLE_MAIL_USER' | 'GOOGLE_MAIL_PASSWORD' | 'MAIL_FROM'>

/** The only SMTP server `sendMail` talks to; the admin Email page shows it when nothing else is configured. */
export const SMTP_HOST = 'smtp.gmail.com'

/**
 * An IPv4 address of the SMTP host. nodemailer resolves both address families, but in the Workers runtime
 * the socket only tries the address it is given, so a network without IPv6 fails with ENETUNREACH. TLS still
 * checks the certificate against `SMTP_HOST`. Falls back to the host name when the lookup fails.
 */
async function smtpAddress(): Promise<string> {
  try {
    const { resolve4 } = await import('node:dns/promises')
    return (await resolve4(SMTP_HOST))[0] ?? SMTP_HOST
  } catch {
    return SMTP_HOST
  }
}

/** True when Gmail SMTP credentials are configured. */
export function isMailConfigured(env: MailEnv = getEnv()): boolean {
  return Boolean(env.GOOGLE_MAIL_USER && env.GOOGLE_MAIL_PASSWORD)
}

/**
 * Send one email through Gmail SMTP (an IPv4 address of smtp.gmail.com, port 587 with STARTTLS) with nodemailer.
 * Needs the `nodejs_compat` flag because nodemailer uses node:net and node:tls.
 * When credentials are missing the message is logged and skipped, so local dev works without SMTP.
 */
export async function sendMail(input: MailInput, env: MailEnv = getEnv()): Promise<{ sent: boolean; messageId?: string }> {
  if (!input.html && !input.text) throw new Error('sendMail requires html or text')
  if (!isMailConfigured(env)) {
    console.warn(JSON.stringify({ level: 'warn', label: 'mail', message: 'SMTP not configured, email skipped', subject: input.subject }))
    return { sent: false }
  }
  const { createTransport } = await import('nodemailer')
  const transport = createTransport({
    host: await smtpAddress(),
    // STARTTLS on 587: the runtime checks an implicit-TLS (465) certificate against the IP address and
    // refuses the connection, while the STARTTLS upgrade checks it against `tls.servername`.
    port: 587,
    secure: false,
    requireTLS: true,
    tls: { servername: SMTP_HOST },
    auth: { user: env.GOOGLE_MAIL_USER, pass: env.GOOGLE_MAIL_PASSWORD }
  })
  try {
    const info = await transport.sendMail({
      from: env.MAIL_FROM || env.GOOGLE_MAIL_USER,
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
