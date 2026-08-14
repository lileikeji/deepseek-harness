/** Settings controller for the auxiliary visual-analysis route. */

import type { IApiClient } from '@deepseek-ai/dsh-client-connection/client'
import type { SettingsScope, SnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import {
  CardForm, booleanField, numberField, textField,
  type CardActions, type CardFieldState, type CardShell,
} from './card-form.ts'

/** User-settings namespace owned by the vision-assist Host plugin. */
export const VISION_ASSIST_NS = 'vision-assist'
/** Credential reference used by the configured SiliconFlow route. */
export const VISION_ASSIST_API_KEY_REF = 'SILICONFLOW_MIMO_VISION_API_KEY'

export interface VisionAssistSettings {
  enabled?: boolean
  provider?: string
  model?: string
  maxTokens?: number
}

interface CredentialState {
  configured: boolean
  writable: boolean
}

export interface VisionAssistCardState extends CardShell {
  enabled: CardFieldState
  provider: CardFieldState
  model: CardFieldState
  maxTokens: CardFieldState
  apiKey: CardFieldState
  apiKeyConfigured: boolean
  apiKeyWritable: boolean
}

export interface VisionAssistCardFace extends CardActions {
  hooks: {
    visionAssistCard: SnapshotStore<VisionAssistCardState>
  }
}

/** Staged vision settings plus the write-only route credential. */
export class VisionAssistCardController {
  private readonly form: CardForm<VisionAssistSettings>
  private readonly store: SnapshotStore<VisionAssistCardState>
  private credential: CredentialState = { configured: false, writable: true }

  constructor(
    scope: SettingsScope<VisionAssistSettings>,
    private readonly api: Pick<IApiClient, 'credentials'>,
  ) {
    this.form = new CardForm(
      scope,
      [booleanField('enabled'), textField('provider'), textField('model'), numberField('maxTokens')],
      [{ field: 'apiKey', write: value => this.writeKey(value) }],
    )
    this.store = this.form.bind(() => this.projection())
    scope.subscribe(() => { void this.readCredential() })
    void this.readCredential()
  }

  private projection(): VisionAssistCardState {
    return {
      ...this.form.shell(),
      enabled: this.form.field('enabled'),
      provider: this.form.field('provider'),
      model: this.form.field('model'),
      maxTokens: this.form.field('maxTokens'),
      apiKey: this.form.field('apiKey'),
      apiKeyConfigured: this.credential.configured,
      apiKeyWritable: this.credential.writable,
    }
  }

  private async readCredential(): Promise<void> {
    try {
      const response = await this.api.credentials.describe({ refs: [VISION_ASSIST_API_KEY_REF] })
      if (!response.result.ok) return
      const entry = response.result.value.credentials[VISION_ASSIST_API_KEY_REF]
      const next = { configured: entry?.configured ?? false, writable: entry?.writable ?? true }
      if (next.configured === this.credential.configured && next.writable === this.credential.writable) return
      this.credential = next
      this.store.set(this.projection())
    } catch (_error) {
      // A missing credential service does not make the settings card unusable.
    }
  }

  refreshCredential(ref: string): void {
    if (ref === VISION_ASSIST_API_KEY_REF) void this.readCredential()
  }

  inject(): VisionAssistCardFace {
    return { hooks: { visionAssistCard: this.store }, ...this.form.actions() }
  }

  private async writeKey(value: string): Promise<boolean> {
    try {
      await this.api.credentials.set({ ref: VISION_ASSIST_API_KEY_REF, value })
    } catch (_error) {
      // The read-back below is the source of truth for the status badge.
    }
    await this.readCredential()
    return this.credential.configured
  }
}
