/** Card for configuring the invisible visual helper used by image-bearing turns. */

import { useEffect, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { SecretField, ToggleField, ValueField } from './fields.tsx'
import { PluginCard } from './PluginCard.tsx'
import type { VisionAssistCardFace, VisionRouteConfig } from './vision-assist-card-controller.ts'
import type {} from './slot-contract.ts'
import css from './fields.module.css'

/** Read the staged route-list JSON into rows; a draft the spec rejects renders as no rows. */
function parseRoutes(text: string): VisionRouteConfig[] {
  try {
    const parsed: unknown = JSON.parse(text)
    if (Array.isArray(parsed)) {
      const out: VisionRouteConfig[] = []
      for (const entry of parsed) {
        if (typeof entry !== 'object' || entry === null) continue
        const row = entry as Record<string, unknown>
        if (typeof row.provider === 'string' && typeof row.model === 'string') {
          out.push({ provider: row.provider, model: row.model })
        }
      }
      return out
    }
  } catch {
    // The field spec blocks a save for this draft; rendering no rows is the preview.
  }
  return []
}

export type VisionAssistCardProps =
  PropsRuntime<'settings.plugin.item'>
  & PropsLocale<'settings.plugins'>
  & InjectFace<VisionAssistCardFace>

export function VisionAssistCard(props: VisionAssistCardProps) {
  const { t } = props
  const state = props.useVisionAssistCard(snapshot => snapshot)
  const disabled = !state.writable
  const [routesDraft, setRoutesDraft] = useState<VisionRouteConfig[]>(() => parseRoutes(state.routes.text))
  useEffect(() => {
    setRoutesDraft((current) => {
      const next = parseRoutes(state.routes.text)
      return JSON.stringify(current) === JSON.stringify(next) ? current : next
    })
  }, [state.routes.text])
  const commitRoutes = (next: VisionRouteConfig[]): void => {
    setRoutesDraft(next)
    props.edit('routes', JSON.stringify(next))
  }
  const updateRoute = (index: number, key: 'provider' | 'model', value: string): void => {
    commitRoutes(routesDraft.map((route, i) => (i === index ? { ...route, [key]: value } : route)))
  }
  const addRoute = (): void => { commitRoutes([...routesDraft, { provider: '', model: '' }]) }
  const removeRoute = (index: number): void => {
    commitRoutes(routesDraft.filter((_, i) => i !== index))
  }
  return (
    <PluginCard
      t={t}
      titleKey="visionAssistTitle"
      descriptionKey="visionAssistDescription"
      state={state}
      onSave={props.save}
      onDiscard={props.discard}
    >
      <ToggleField
        label={t('visionAssistEnabled')}
        hint={t('visionAssistEnabledHint')}
        checked={state.enabled.text === 'true'}
        overridden={state.enabled.overridden}
        resetLabel={t('reset')}
        disabled={disabled}
        onChange={(checked) => { props.edit('enabled', checked ? 'true' : 'false') }}
        onReset={() => { props.resetField('enabled') }}
      />
      <ValueField
        id="plugin-config-vision-provider"
        label={t('visionAssistProvider')}
        hint={t('visionAssistProviderHint')}
        overriddenLabel={t('overridden')}
        resetLabel={t('reset')}
        invalidLabel={t('invalidNumber')}
        disabled={disabled}
        {...state.provider}
        onEdit={(text) => { props.edit('provider', text) }}
        onReset={() => { props.resetField('provider') }}
      />
      <ValueField
        id="plugin-config-vision-model"
        label={t('visionAssistModel')}
        hint={t('visionAssistModelHint')}
        overriddenLabel={t('overridden')}
        resetLabel={t('reset')}
        invalidLabel={t('invalidNumber')}
        disabled={disabled}
        {...state.model}
        onEdit={(text) => { props.edit('model', text) }}
        onReset={() => { props.resetField('model') }}
      />
      <div className={css.field}>
        <div className={css.head}>
          <label className={css.label}>{t('visionAssistRoutes')}</label>
        </div>
        {routesDraft.map((route, index) => (
          <div key={index} className={css.routeRow}>
            <input
              className={css.routeInput}
              aria-label={`${t('visionAssistRouteProviderPlaceholder')} ${index + 1}`}
              value={route.provider}
              placeholder={t('visionAssistRouteProviderPlaceholder')}
              disabled={disabled}
              onChange={(event) => { updateRoute(index, 'provider', event.target.value) }}
            />
            <input
              className={css.routeInput}
              aria-label={`${t('visionAssistRouteModelPlaceholder')} ${index + 1}`}
              value={route.model}
              placeholder={t('visionAssistRouteModelPlaceholder')}
              disabled={disabled}
              onChange={(event) => { updateRoute(index, 'model', event.target.value) }}
            />
            <button
              type="button"
              className={css.routeRemove}
              disabled={disabled}
              onClick={() => { removeRoute(index) }}
            >
              {t('visionAssistRemoveRoute')}
            </button>
          </div>
        ))}
        <button type="button" className={css.routeAdd} disabled={disabled} onClick={addRoute}>
          {t('visionAssistAddRoute')}
        </button>
        <p className={css.hint}>{t('visionAssistRoutesHint')}</p>
      </div>
      <ValueField
        id="plugin-config-vision-max-tokens"
        label={t('visionAssistMaxTokens')}
        hint={t('visionAssistMaxTokensHint')}
        overriddenLabel={t('overridden')}
        resetLabel={t('reset')}
        invalidLabel={t('invalidNumber')}
        numeric
        disabled={disabled}
        {...state.maxTokens}
        onEdit={(text) => { props.edit('maxTokens', text) }}
        onReset={() => { props.resetField('maxTokens') }}
      />
      <SecretField
        id="plugin-config-vision-api-key"
        label={t('visionAssistApiKey')}
        hint={t('visionAssistApiKeyHint')}
        disabled={!state.apiKeyWritable}
        text={state.apiKey.text}
        configured={state.apiKeyConfigured}
        stateLabel={state.apiKeyConfigured ? t('visionAssistApiKeySet') : t('visionAssistApiKeyUnset')}
        onEdit={(text) => { props.edit('apiKey', text) }}
      />
    </PluginCard>
  )
}
