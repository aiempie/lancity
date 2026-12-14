import { linkto } from '@/data/linkto'
import { renderEmail, type MailContent } from '@/server/common/mail-templates'
import { linkSlackMessage, type SlackMessage } from '@/server/notification/slack'

/** Path of the page that lets an invited user accept or decline a project invitation. */
export const PROJECT_INVITATION_PATH = linkto.invitations

/** Upstream `project_invitation` task: the email carries a link to the invitation page. */
export function projectInvitationEmail(input: {
  inviter: string
  projectName: string
  /** Instance name shown in place of the product name. */
  instanceName: string
  origin: string
  slug: string
  projectId: number
  invitationId: number
  email: string
  token: string
}): MailContent {
  const query = new URLSearchParams({
    invitation_id: String(input.invitationId),
    email: input.email,
    token: input.token,
    slug: input.slug,
    project_id: String(input.projectId)
  })
  return renderEmail({
    subject: `${input.inviter} invited you to join ${input.projectName} on ${input.instanceName}`,
    heading: `Join ${input.projectName}`,
    paragraphs: [`${input.inviter} invited you to join the project ${input.projectName} on ${input.instanceName}.`],
    action: { label: 'View invitation', url: `${input.origin}${PROJECT_INVITATION_PATH}?${query}` }
  })
}

type ProjectAddition = { inviter: string; projectName: string; workspaceName: string; projectUrl: string }

/** Upstream `project_add_user_email` task: tells a user that an admin added them to a project. */
export function projectAdditionEmail(input: ProjectAddition): MailContent {
  return renderEmail({
    subject: 'You have been added to a Lancity project',
    heading: `You were added to ${input.projectName}`,
    paragraphs: [`${input.inviter} added you to the project ${input.projectName} in ${input.workspaceName}.`],
    action: { label: 'Open project', url: input.projectUrl }
  })
}

/** Slack version of `projectAdditionEmail`. */
export const projectAdditionSlack = (input: ProjectAddition): SlackMessage =>
  linkSlackMessage(
    `You were added to ${input.projectName}`,
    `${input.inviter} added you to the project ${input.projectName} in ${input.workspaceName}.`,
    'Open project',
    input.projectUrl
  )
