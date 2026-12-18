import { z } from 'zod'

export const SMTP_CONFIGURATION_KEYS = [
  'ENABLE_SMTP',
  'EMAIL_HOST',
  'EMAIL_PORT',
  'EMAIL_USE_TLS',
  'EMAIL_USE_SSL',
  'EMAIL_HOST_USER',
  'EMAIL_HOST_PASSWORD',
  'EMAIL_FROM'
] as const

export type SmtpConfigurationValues = Partial<Record<(typeof SMTP_CONFIGURATION_KEYS)[number], string | null>>

export const smtpHostSchema = z.union([z.hostname(), z.ipv4(), z.ipv6()])
export const smtpPortSchema = z.number().int().min(1).max(65535)
export const smtpSecuritySchema = z.enum(['ssl', 'tls', 'none'])
export type SmtpSecurity = z.infer<typeof smtpSecuritySchema>

export type SmtpSettings = {
  enabled: boolean
  host: string
  port: number
  security: SmtpSecurity
  user: string
  password: string
  from: string
}

export type MailInput = {
  to: string | string[]
  subject: string
  html?: string
  text?: string
  replyTo?: string
}
