/** Built-in chat commands; a skill with the same command name is not offered. */
export const CHAT_COMMANDS = ['compact'] as const

/** The `/command` a skill runs as: its name in lowercase ASCII with dashes ("Viết báo cáo" → "viet-bao-cao"). */
export function skillCommand(name: string) {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** `/name rest` split into the command and the rest, or null when the text is not a command. */
export function parseCommandText(text: string) {
  const match = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(text.trim())
  return match ? { name: match[1], args: (match[2] ?? '').trim() } : null
}

/** Skills that can run as a command: the first of each command name, none named like a built-in command. */
export function skillCommands<T extends { name: string }>(skills: T[]) {
  const seen = new Set<string>(CHAT_COMMANDS)
  return skills.flatMap(skill => {
    const command = skillCommand(skill.name)
    if (!command || seen.has(command)) return []
    seen.add(command)
    return [{ ...skill, command }]
  })
}
