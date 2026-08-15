/** Settings controller for the auxiliary visual-analysis route. */

import type { IApiClient } from '@deepseek-ai/dsh-client-connection/client'
import type { SettingsScope, SnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import {
  CardForm, booleanField, numberField, routesField, textField,
  type CardActions, type CardFieldState, type CardShell,
} from './card-form.ts'

/** User-settings namespace owned by the vision-assist Host plugin. */
export const VISION_ASSIST_NS = 'vision-assist'
/** Credential reference used by the configured SiliconFlow route. */
export const VISION_ASSIST_API_KEY_REF = 'SILICONFLOW_MIMO_VISION_API_KEY'

/** One explicit visual model route the card edits. */
export interface VisionRouteConfig {
  /** Provider route key that owns the model. */
  provider: string
  /** Model id to call. */
  model: string
}

/** Settings shape for the auxiliary visual-analysis route. */
export interface VisionAssistSettings {
  enabled?: boolean
  /** Explicit vision routes, tried in order until one answers. */
  routes?: VisionRouteConfig[]
  provider?: string
  model?: string
  maxTokens?: number
}

interface CredentialState {
  configured: boolean
  writable: boolean
}

/** Form-backed card state for the vision-assist settings card. */
export interface VisionAssistCardState extends CardShell {
  enabled: CardFieldState
  routes: CardFieldState
  provider: CardFieldState
  model: CardFieldState
  maxTokens: CardFieldState
  apiKey: CardFieldState
  apiKeyConfigured: boolean
  apiKeyWritable: boolean
}

/** Inject face exposing the vision-assist card store hook. */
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
      [booleanField('enabled'), routesField('routes'), textField('provider'), textField('model'), numberField('maxTokens')],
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
      routes: this.form.field('routes'),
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

  /**
   * Re-read the credential state when its reference was refreshed.
   * @param ref - the credential reference that changed.
   */
  refreshCredential(ref: string): void {
    if (ref === VISION_ASSIST_API_KEY_REF) void this.readCredential()
  }

  /**
   * Assemble the card's inject face.
   * @returns the hooks and card actions for the vision-assist card.
   */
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
