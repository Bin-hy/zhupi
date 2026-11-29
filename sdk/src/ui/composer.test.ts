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

describe('Composer capabilities', () => {
  it('restricts kinds to capabilities and defaults to the first enabled', () => {
    const { root, composer } = setup()
    composer.setKinds(['question', 'praise'])
    composer.open('引用原文', messages('zh-CN'))

    expect(composer.kind()).toBe('question')
    expect(root.querySelector<HTMLElement>('[data-kind="note"]')!.hidden).toBe(true)
    expect(root.querySelector<HTMLElement>('[data-kind="question"]')!.hidden).toBe(false)
  })

  it('selects up to five preset tags', () => {
    const { root, composer } = setup()
    composer.setTags(['a', 'b', 'c', 'd', 'e', 'f'])
    composer.open('引用原文', messages('zh-CN'))
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-tag]'))
    expect(buttons).toHaveLength(6)

    for (const btn of buttons.slice(0, 5)) btn.click()
    expect(composer.tags()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(buttons[5].disabled).toBe(true)
    buttons[5].click()
    expect(composer.tags()).toEqual(['a', 'b', 'c', 'd', 'e'])

    buttons[0].click()
    expect(composer.tags()).toEqual(['b', 'c', 'd', 'e'])
  })

  it('clears selected tags on reopen and hides the row without presets', () => {
    const { root, composer } = setup()
    composer.setTags(['a'])
    composer.open('引用原文', messages('zh-CN'))
    root.querySelector<HTMLButtonElement>('[data-tag="a"]')!.click()
    expect(composer.tags()).toEqual(['a'])

    composer.open('另一段原文', messages('zh-CN'))
    expect(composer.tags()).toEqual([])

    composer.setTags([])
    expect(root.querySelector<HTMLElement>('.tag-row')!.hidden).toBe(true)
  })

  it('provides a markdown toolbar and preview in the composer', () => {
    const { root, composer } = setup()
    const textarea = root.querySelector('textarea')!
    textarea.value = 'hi'
    textarea.setSelectionRange(0, 2)
    root.querySelector<HTMLButtonElement>('[data-md-action="bold"]')!.click()
    expect(composer.value()).toBe('**hi**')

    root.querySelector<HTMLButtonElement>('[data-md-toggle]')!.click()
    const preview = root.querySelector<HTMLElement>('.md-preview')!
    expect(preview.innerHTML).toContain('<strong>hi</strong>')
    expect(textarea.value).toBe('**hi**')
  })
})
