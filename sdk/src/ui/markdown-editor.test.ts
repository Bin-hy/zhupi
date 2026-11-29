import { afterEach, describe, expect, it } from 'vitest'
import { messages } from '../i18n'
import { MarkdownEditor } from './markdown-editor'

function setup() {
  const host = document.createElement('div')
  const container = document.createElement('div')
  const textarea = document.createElement('textarea')
  container.appendChild(textarea)
  host.appendChild(container)
  document.body.appendChild(host)
  const editor = new MarkdownEditor(textarea, container)
  editor.setMessages(messages('zh-CN'))
  return { editor, textarea, container }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('MarkdownEditor', () => {
  it('renders a toolbar with labelled actions', () => {
    const { container } = setup()
    expect(container.querySelectorAll('[data-md-action]')).toHaveLength(13)
    expect(container.querySelector('[data-md-action="bold"]')?.getAttribute('aria-label')).toBe('加粗')
    expect(container.querySelector('[data-md-toggle]')?.textContent).toBe('预览')
  })

  it('wraps the current selection', () => {
    const { container, textarea } = setup()
    textarea.value = 'hello'
    textarea.setSelectionRange(0, 5)
    container.querySelector<HTMLButtonElement>('[data-md-action="bold"]')!.click()
    expect(textarea.value).toBe('**hello**')
    expect(textarea.selectionStart).toBe(2)
    expect(textarea.selectionEnd).toBe(7)
  })

  it('prefixes and toggles list lines', () => {
    const { container, textarea } = setup()
    textarea.value = 'a\nb'
    textarea.setSelectionRange(0, 3)
    container.querySelector<HTMLButtonElement>('[data-md-action="ul"]')!.click()
    expect(textarea.value).toBe('- a\n- b')
    container.querySelector<HTMLButtonElement>('[data-md-action="ul"]')!.click()
    expect(textarea.value).toBe('a\nb')
  })

  it('inserts table and code fence templates', () => {
    const { container, textarea } = setup()
    container.querySelector<HTMLButtonElement>('[data-md-action="table"]')!.click()
    expect(textarea.value).toContain('| 列 1 | 列 2 |')
    textarea.value = 'x'
    textarea.setSelectionRange(0, 1)
    container.querySelector<HTMLButtonElement>('[data-md-action="fence"]')!.click()
    expect(textarea.value).toContain('```\nx\n```')
  })

  it('toggles a rendered preview without changing the source', () => {
    const { container, textarea } = setup()
    textarea.value = '# 标题\n\n- a\n- b'
    container.querySelector<HTMLButtonElement>('[data-md-toggle]')!.click()
    const preview = container.querySelector<HTMLElement>('.md-preview')!
    expect(textarea.hidden).toBe(true)
    expect(preview.hidden).toBe(false)
    expect(preview.innerHTML).toContain('<h1>标题</h1>')
    expect(preview.innerHTML).toContain('<ul class="md-list">')
    expect(textarea.value).toBe('# 标题\n\n- a\n- b')
  })

  it('applies keyboard shortcuts', () => {
    const { textarea } = setup()
    textarea.value = 'hi'
    textarea.setSelectionRange(0, 2)
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', metaKey: true, bubbles: true }))
    expect(textarea.value).toBe('**hi**')
  })

  it('disables actions while publishing', () => {
    const { editor, container, textarea } = setup()
    textarea.value = 'x'
    editor.setDisabled(true)
    expect(container.querySelector<HTMLButtonElement>('[data-md-action="bold"]')!.disabled).toBe(true)
    container.querySelector<HTMLButtonElement>('[data-md-action="bold"]')!.click()
    expect(textarea.value).toBe('x')
  })
})
