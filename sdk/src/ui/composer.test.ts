import { describe, expect, it, vi } from 'vitest'
import { messages } from '../i18n'
import { Composer } from './composer'

function setup() {
  const root = document.createElement('div').attachShadow({ mode: 'open' })
  const onSubmit = vi.fn()
  const composer = new Composer(root, onSubmit)
  composer.open('引用原文', messages('zh-CN'))
  return { root, composer, onSubmit }
}

describe('Composer kind selector', () => {
  it('defaults to note', () => {
    const { composer } = setup()
    expect(composer.kind()).toBe('note')
  })

  it('selects a kind by click', () => {
    const { root, composer } = setup()
    const suggestion = root.querySelector<HTMLButtonElement>('[data-kind="suggestion"]')!
    suggestion.click()
    expect(composer.kind()).toBe('suggestion')
    expect(suggestion.getAttribute('aria-checked')).toBe('true')
    expect(root.querySelector('[data-kind="note"]')!.getAttribute('aria-checked')).toBe('false')
  })

  it('cycles kinds with arrow keys', () => {
    const { root, composer } = setup()
    const row = root.querySelector('.kind-row')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(composer.kind()).toBe('question')
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(composer.kind()).toBe('note')
  })

  it('resets to note on reopen and falls back for unknown kinds', () => {
    const { composer } = setup()
    composer.setKind('praise')
    composer.open('另一段原文', messages('zh-CN'))
    expect(composer.kind()).toBe('note')

    composer.setKind('unknown' as never)
    expect(composer.kind()).toBe('note')
  })
})
