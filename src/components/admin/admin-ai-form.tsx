'use client'

import { useTranslations } from 'next-intl'
import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { SaveButton, SecretField } from '@/components/admin/admin-fields'
import { SelectField } from '@/components/ui/custom/select-field'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/hooks/use-router'
import { useServerAction } from '@/hooks/use-server-action'
import { updateAdminConfigurationAction } from '@/server/web/actions/instance'
import type { AdminAiSettings } from '@/types/instance/schema'

/** AI page (upstream `apps/admin` AI form): LLM provider, model and API key. Models are the provider's supported list. */
export function AdminAiForm({ settings }: { settings: AdminAiSettings }) {
  const t = useTranslations('admin.ai')
  const router = useRouter()
  const { pending, run } = useServerAction()
  const [provider, setProvider] = useState(settings.provider)
  const [model, setModel] = useState(settings.model)
  const [apiKey, setApiKey] = useState('')
  const providerId = useId()
  const modelId = useId()
  const current = settings.providers.find(item => item.value === provider) ?? settings.providers[0]
  const dirty = provider !== settings.provider || model !== settings.model || Boolean(apiKey)

  function save(event: FormEvent) {
    event.preventDefault()
    run(
      () =>
        updateAdminConfigurationAction({
          LLM_PROVIDER: provider,
          LLM_MODEL: model,
          ...(apiKey && { LLM_API_KEY: apiKey })
        }),
      () => {
        setApiKey('')
        toast.success(t('saved'))
        router.refresh()
      }
    )
  }

  return (
    <form className='space-y-8' onSubmit={save}>
      <fieldset disabled={pending} className='grid gap-4 md:grid-cols-2'>
        <div className='space-y-1.5'>
          <Label htmlFor={providerId}>{t('provider')}</Label>
          <SelectField
            id={providerId}
            value={provider}
            items={settings.providers.map(({ value, label }) => ({ value, label }))}
            onValueChange={value => {
              setProvider(value)
              // A model belongs to one provider; switching provider starts from its default model.
              setModel(settings.providers.find(item => item.value === value)?.defaultModel ?? '')
            }}
          />
        </div>
        <div className='space-y-1.5'>
          <Label htmlFor={modelId}>{t('model')}</Label>
          <SelectField
            id={modelId}
            value={model}
            items={current.models.map(value => ({ value, label: value }))}
            onValueChange={setModel}
          />
        </div>
        <div className='md:col-span-2'>
          <SecretField
            label={t('apiKey')}
            hint={t('apiKeyHint', { provider: current.label })}
            value={apiKey}
            onChange={setApiKey}
            isSet={settings.apiKeySet}
          />
        </div>
      </fieldset>
      <SaveButton pending={pending} disabled={!dirty} />
    </form>
  )
}
