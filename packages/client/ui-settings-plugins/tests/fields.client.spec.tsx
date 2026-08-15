// @vitest-environment jsdom
/**
 * Field-control behavior: what a control renders for a staged draft, how an
 * overridden field offers its reset, and that a control never writes on its own.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SecretField, ValueField } from '../src/client/fields.tsx'
import { VisionAssistCard, type VisionAssistCardProps } from '../src/client/VisionAssistCard.tsx'
import { en, type PluginsSettingsLocaleKey } from '../src/client/locales.ts'
import type { VisionAssistCardState } from '../src/client/vision-assist-card-controller.ts'

afterEach(cleanup)

const frame = {
  id: 'field',
  label: 'Command timeout',
  hint: 'How long one command may run.',
  overriddenLabel: 'Overridden',
  resetLabel: 'Reset to default',
  invalidLabel: 'Enter a number.',
  disabled: false,
  overridden: false,
  invalid: false,
}

describe('ValueField', () => {
  it('stages every keystroke without writing', () => {
    const onEdit = vi.fn()
    render(<ValueField {...frame} text="60000" onEdit={onEdit} onReset={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Command timeout'), { target: { value: '9000' } })

    expect(onEdit).toHaveBeenCalledWith('9000')
  })

  it('renders the staged text it is given rather than a draft of its own', () => {
    const { rerender } = render(<ValueField {...frame} text="60000" onEdit={vi.fn()} onReset={vi.fn()} />)
    expect(screen.getByLabelText('Command timeout')).toHaveProperty('value', '60000')

    rerender(<ValueField {...frame} text="9000" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getByLabelText('Command timeout')).toHaveProperty('value', '9000')
  })

  it('offers the reset only while an override would stand', () => {
    const onReset = vi.fn()
    const { rerender } = render(<ValueField {...frame} text="9000" onEdit={vi.fn()} onReset={onReset} />)
    expect(screen.queryByRole('button', { name: 'Reset to default' })).toBeNull()

    rerender(<ValueField {...frame} overridden text="9000" onEdit={vi.fn()} onReset={onReset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }))

    expect(screen.getByText('Overridden')).toBeTruthy()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('replaces the hint with the reason an invalid draft cannot be saved', () => {
    render(<ValueField {...frame} invalid text="soon" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getByText('Enter a number.')).toBeTruthy()
    expect(screen.queryByText('How long one command may run.')).toBeNull()
    expect(screen.getByLabelText('Command timeout').getAttribute('aria-invalid')).toBe('true')
  })

  it('hints a numeric keypad and renders a placeholder when asked', () => {
    render(
      <ValueField
        {...frame}
        numeric
        placeholder="https://api.deepseek.com"
        text=""
        onEdit={vi.fn()}
        onReset={vi.fn()}
      />,
    )
    const input = screen.getByLabelText('Command timeout')

    expect(input.getAttribute('inputmode')).toBe('numeric')
    expect(input).toHaveProperty('placeholder', 'https://api.deepseek.com')
  })

  it('disables the control and its reset while the document is read-only', () => {
    render(<ValueField {...frame} disabled overridden text="9000" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getByLabelText('Command timeout')).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Reset to default' })).toHaveProperty('disabled', true)
  })
})

describe('SecretField', () => {
  const secret = {
    id: 'key',
    label: 'API key',
    hint: 'Stored outside the settings file.',
    disabled: false,
  }

  it('stages the draft and never renders it', () => {
    const onEdit = vi.fn()
    render(
      <SecretField
        {...secret}
        text=""
        configured={false}
        stateLabel="No key is configured."
        onEdit={onEdit}
      />,
    )
    const input = screen.getByLabelText('API key')

    fireEvent.change(input, { target: { value: 'ds-secret' } })

    expect(onEdit).toHaveBeenCalledWith('ds-secret')
    expect(input).toHaveProperty('type', 'password')
  })

  it('reports the configured state the Host holds', () => {
    const { rerender } = render(
      <SecretField
        {...secret}
        text=""
        configured={false}
        stateLabel="No key is configured."
        onEdit={vi.fn()}
      />,
    )
    expect(screen.getByText('No key is configured.')).toBeTruthy()

    rerender(
      <SecretField
        {...secret}
        text="ds-secret"
        configured
        stateLabel="A key is configured."
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByText('A key is configured.')).toBeTruthy()
    expect(screen.getByLabelText('API key')).toHaveProperty('value', 'ds-secret')
  })

  it('disables the control when it is told to', () => {
    render(
      <SecretField
        {...secret}
        disabled
        text=""
        configured
        stateLabel="A key is configured."
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('API key')).toHaveProperty('disabled', true)
  })
})

describe('VisionAssistCard', () => {
  function card(routesText = '[]') {
    const state = {
      available: true,
      writable: true,
      dirty: false,
      invalid: false,
      saving: false,
      failed: false,
      enabled: { text: 'true', overridden: false, invalid: false },
      routes: { text: routesText, overridden: routesText !== '[]', invalid: false },
      provider: { text: '', overridden: false, invalid: false },
      model: { text: '', overridden: false, invalid: false },
      maxTokens: { text: '1200', overridden: false, invalid: false },
      apiKey: { text: '', overridden: false, invalid: false },
      apiKeyConfigured: false,
      apiKeyWritable: true,
    } as VisionAssistCardState
    const edit = vi.fn()
    const props = {
      t: (key: PluginsSettingsLocaleKey) => en[key],
      save: vi.fn(),
      discard: vi.fn(),
      edit,
      resetField: vi.fn(),
      useVisionAssistCard: <T,>(selector: (s: VisionAssistCardState) => T) => selector(state),
    } as unknown as VisionAssistCardProps
    render(<VisionAssistCard {...props} />)
    // The card renders its controls only once its header is expanded.
    fireEvent.click(screen.getByRole('button', { name: 'Show settings: Visual assistance' }))
    return { edit }
  }

  it('adds a route row and stages the JSON list', () => {
    const { edit } = card()

    fireEvent.click(screen.getByRole('button', { name: 'Add vision route' }))

    expect(screen.getByLabelText('Provider route 1')).toBeTruthy()
    expect(edit).toHaveBeenCalledWith('routes', '[{"provider":"","model":""}]')
  })

  it('edits a row into the staged list', () => {
    const { edit } = card('[{"provider":"a","model":"m1"}]')

    fireEvent.change(screen.getByLabelText('Provider route 1'), { target: { value: 'b' } })

    expect(edit).toHaveBeenCalledWith('routes', '[{"provider":"b","model":"m1"}]')
  })

  it('removes a row from the staged list', () => {
    const { edit } = card('[{"provider":"a","model":"m1"},{"provider":"c","model":"m3"}]')

    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]!)

    expect(edit).toHaveBeenCalledWith('routes', '[{"provider":"c","model":"m3"}]')
  })
})
