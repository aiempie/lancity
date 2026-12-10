/**
 * Current IANA names for the zones that `Intl.supportedValuesOf('timeZone')` still lists under an older name
 * (V8 reports `Asia/Saigon`, `Asia/Calcutta`, `Europe/Kiev`, ...). Account settings store the current name, so a
 * picker built from the raw list never shows the saved value and cannot find it by the name people type.
 * Both names are accepted by `Intl.DateTimeFormat`.
 */
const CURRENT_NAME: Readonly<Record<string, string>> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Coral_Harbour': 'America/Atikokan',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk'
}

export type TimeZoneEntry = { zone: string; names: string[] }

/** The zones of the runtime under their current names, each with every name it is known by (for search). */
export function listTimeZones(supported: readonly string[], extraNames: Readonly<Record<string, string[]>> = {}) {
  const entries = new Map<string, TimeZoneEntry>()
  for (const raw of supported) {
    const zone = CURRENT_NAME[raw] ?? raw
    const entry = entries.get(zone) ?? { zone, names: [] }
    if (raw !== zone) entry.names.push(raw)
    entries.set(zone, entry)
  }
  for (const [zone, names] of Object.entries(extraNames)) entries.get(CURRENT_NAME[zone] ?? zone)?.names.push(...names)
  return [...entries.values()]
}
