'use client'

import { useLocale, useNow, useTimeZone, useTranslations } from 'next-intl'
import { useTheme } from 'next-themes'
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { toast } from 'sonner'
import { saveLocale } from '@/components/i18n/language-switch'
import { OptionPicker } from '@/components/issue/pickers'
import { SelectField } from '@/components/ui/custom/select-field'
import { getErrorMessage, languages } from '@/data/i18n/config'
import { listTimeZones } from '@/lib/time-zone'
import { locations as timeZoneCities } from '@/server/api/v1/timezones'
import { useRouter } from '@/hooks/use-router'
import { COMMENT_SUBMIT_KEYS, useCommentSubmitKey } from '@/hooks/use-stored-choice'
import { updateAccountPreferencesAction } from '@/server/web/actions/account'
import { THEMES } from '@/data/themes'
import type { Locale } from '@/types/i18n/schema'

const THEME_OPTIONS = [...THEMES.map(theme => theme.name), 'system'] as const
const noSubscribe = () => () => {}

/** "UTC+07:00" for a zone at a moment. */
function offsetOf(timeZone: string, at: Date) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find(item => item.type === 'timeZoneName')?.value
  return !part || part === 'GMT' ? 'UTC+00:00' : part.replace('GMT', 'UTC')
}

function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3'>
      <div className='min-w-0 flex-1 space-y-0.5'>
        <p className='text-sm font-medium'>{label}</p>
        <p className='text-xs text-muted-foreground'>{hint}</p>
      </div>
      <div className='w-full max-w-72 sm:w-auto sm:min-w-48'>{children}</div>
    </div>
  )
}

/** Preferences tab: theme and comment shortcut (this browser), time zone and language (the account). */
export function PreferencesTab() {
  const t = useTranslations('accountSettings.preferences')
  const te = useTranslations('errors')
  const router = useRouter()
  const locale = useLocale() as Locale
  const timeZone = useTimeZone() ?? 'UTC'
  const now = useNow()
  const { theme, setTheme } = useTheme()
  const [submitWith, setSubmitWith] = useCommentSubmitKey()
  const [saving, setSaving] = useState(false)
  // next-themes only knows the stored theme in the browser.
  const hydrated = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  )
  const zones = useMemo(() => {
    // City names of the account time zone list ("Hanoi" for Asia/Ho_Chi_Minh), so people can search by them.
    const cities: Record<string, string[]> = {}
    for (const [city, zone] of timeZoneCities) (cities[zone] ??= []).push(city)
    const supported = Intl.supportedValuesOf('timeZone')
    // The saved zone must be in the list even when the runtime does not report it.
    const all = supported.includes(timeZone) ? supported : [...supported, timeZone]
    return listTimeZones(all, cities)
      .map(({ zone, names }) => ({ zone, names, offset: offsetOf(zone, now) }))
      .sort((a, b) => a.offset.localeCompare(b.offset) || a.zone.localeCompare(b.zone))
      .map(({ zone, names, offset }) => ({
        value: zone,
        label: `(${offset}) ${zone.replace(/_/g, ' ')}`,
        keywords: [zone, ...names]
      }))
  }, [now, timeZone])

  async function save(patch: { timeZone?: string; language?: Locale }) {
    setSaving(true)
    const result = await updateAccountPreferencesAction(patch)
    setSaving(false)
    if (!result.ok) return toast.error(getErrorMessage(te, result.error))
    if (patch.language) saveLocale(patch.language)
    toast.success(t('saved'))
    router.refresh({ showProgress: false })
  }

  return (
    <div className='space-y-6'>
      <div className='space-y-1'>
        <h2 className='text-lg font-semibold'>{t('title')}</h2>
        <p className='text-sm text-muted-foreground'>{t('description')}</p>
      </div>
      <div className='divide-y'>
        <Row label={t('theme')} hint={t('themeHint')}>
          <SelectField
            aria-label={t('theme')}
            items={THEME_OPTIONS.map(value => ({ value, label: t(`themes.${value}`) }))}
            value={hydrated ? (theme ?? 'light') : 'light'}
            onValueChange={setTheme}
          />
        </Row>
        <Row label={t('commentShortcut')} hint={t('commentShortcutHint')}>
          <SelectField
            aria-label={t('commentShortcut')}
            items={COMMENT_SUBMIT_KEYS.map(value => ({ value, label: t(`commentKeys.${value}`) }))}
            value={submitWith}
            onValueChange={value => setSubmitWith(value as (typeof COMMENT_SUBMIT_KEYS)[number])}
          />
        </Row>
      </div>
      <h3 className='pt-2 text-base font-semibold'>{t('languageAndTime')}</h3>
      <div className='divide-y'>
        <Row label={t('timeZone')} hint={t('timeZoneHint')}>
          <OptionPicker
            appearance='field'
            disabled={saving}
            label={t('timeZone')}
            searchPlaceholder={t('searchTimeZone')}
            contentClassName='w-96'
            matching='contains'
            align='end'
            selected={[timeZone]}
            items={zones}
            onChange={([next]) => next && next !== timeZone && void save({ timeZone: next })}
            trigger={<span className='truncate'>{zones.find(zone => zone.value === timeZone)?.label ?? timeZone}</span>}
          />
        </Row>
        <Row label={t('language')} hint={t('languageHint')}>
          <SelectField
            aria-label={t('language')}
            disabled={saving}
            items={(Object.keys(languages) as Locale[]).map(code => ({ value: code, label: languages[code] }))}
            value={locale}
            onValueChange={value => value !== locale && void save({ language: value as Locale })}
          />
        </Row>
      </div>
    </div>
  )
}
