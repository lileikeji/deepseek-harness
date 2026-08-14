/** Card for configuring the invisible visual helper used by image-bearing turns. */

import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { SecretField, ToggleField, ValueField } from './fields.tsx'
import { PluginCard } from './PluginCard.tsx'
import type { VisionAssistCardFace } from './vision-assist-card-controller.ts'
import type {} from './slot-contract.ts'

export type VisionAssistCardProps =
  PropsRuntime<'settings.plugin.item'>
  & PropsLocale<'settings.plugins'>
  & InjectFace<VisionAssistCardFace>

export function VisionAssistCard(props: VisionAssistCardProps) {
  const { t } = props
  const state = props.useVisionAssistCard(snapshot => snapshot)
  const disabled = !state.writable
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
