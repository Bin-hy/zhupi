import type { Messages } from '../i18n'
import { renderRichText } from '../utils/rich'

export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  | 'heading'
  | 'quote'
  | 'ul'
  | 'ol'
  | 'task'
  | 'fence'
  | 'table'
  | 'hr'

const BUTTONS: Array<{ action: MarkdownAction; text: string; key: keyof Messages }> = [
  { action: 'bold', text: 'B', key: 'mdBold' },
  { action: 'italic', text: 'I', key: 'mdItalic' },
  { action: 'strike', text: 'S', key: 'mdStrike' },
  { action: 'code', text: '<>', key: 'mdCode' },
  { action: 'link', text: '[]', key: 'mdLink' },
  { action: 'heading', text: 'H', key: 'mdHeading' },
  { action: 'quote', text: '>', key: 'mdQuote' },
  { action: 'ul', text: '•', key: 'mdUl' },
  { action: 'ol', text: '1.', key: 'mdOl' },
  { action: 'task', text: '☐', key: 'mdTask' },
  { action: 'fence', text: '```', key: 'mdFence' },
  { action: 'table', text: '▦', key: 'mdTable' },
  { action: 'hr', text: '—', key: 'mdHr' },
]

export class MarkdownEditor {
  private readonly textarea: HTMLTextAreaElement
  private readonly container: HTMLElement
  private readonly toolbar: HTMLDivElement
  private readonly preview: HTMLDivElement
  private readonly toggle: HTMLButtonElement
  private readonly buttons: HTMLButtonElement[] = []
  private msg: Messages | null = null
  private previewing = false
  private disabled = false

  constructor(
    textarea: HTMLTextAreaElement,
    container: HTMLElement,
    options: { compact?: boolean } = {},
  ) {
    this.textarea = textarea
    this.container = container
    this.toolbar = document.createElement('div')
    this.toolbar.className = 'md-toolbar'
    this.toolbar.setAttribute('role', 'toolbar')
    this.preview = document.createElement('div')
    this.preview.className = 'md-preview md-body'
    this.preview.hidden = true

    for (const item of BUTTONS) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'md-btn'
      button.dataset.mdAction = item.action
      button.textContent = item.text
      button.addEventListener('mousedown', (event) => event.preventDefault())
      button.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        this.apply(item.action)
      })
      this.toolbar.appendChild(button)
      this.buttons.push(button)
    }

    this.toggle = document.createElement('button')
    this.toggle.type = 'button'
    this.toggle.className = 'md-btn md-toggle'
    this.toggle.dataset.mdToggle = '1'
    this.toggle.setAttribute('aria-pressed', 'false')
    this.toggle.addEventListener('mousedown', (event) => event.preventDefault())
    this.toggle.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.togglePreview()
    })
    this.toolbar.appendChild(this.toggle)

    container.insertBefore(this.toolbar, textarea)
    textarea.after(this.preview)
    if (options.compact) container.classList.add('md-compact')

    textarea.addEventListener('input', this.onInput)
    textarea.addEventListener('keydown', this.onKeydown)
  }

  setMessages(msg: Messages): void {
    this.msg = msg
    this.toolbar.setAttribute('aria-label', msg.mdToolbar)
    for (let index = 0; index < BUTTONS.length; index += 1) {
      const item = BUTTONS[index]
      const label = msg[item.key]
      const button = this.buttons[index]
      button.setAttribute('aria-label', label)
      button.title = label
    }
    this.updateToggle()
  }

  setDisabled(disabled: boolean): void {
    this.disabled = disabled
    for (const button of this.buttons) button.disabled = disabled
    this.toggle.disabled = disabled
  }

  refreshPreview(): void {
    if (!this.previewing) return
    this.renderPreview()
  }

  showEdit(): void {
    if (!this.previewing) return
    this.previewing = false
    this.preview.hidden = true
    this.textarea.hidden = false
    this.updateToggle()
  }

  destroy(): void {
    this.textarea.removeEventListener('input', this.onInput)
    this.textarea.removeEventListener('keydown', this.onKeydown)
    this.toolbar.remove()
    this.preview.remove()
    this.textarea.hidden = false
    this.container.classList.remove('md-compact')
  }

  private onInput = (): void => {
    if (this.previewing) this.renderPreview()
  }

  private onKeydown = (event: KeyboardEvent): void => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return
    const key = event.key.toLowerCase()
    if (key === 'b' || key === 'i' || key === 'k' || event.key === '`') {
      event.preventDefault()
      this.apply(key === 'b' ? 'bold' : key === 'i' ? 'italic' : key === 'k' ? 'link' : 'code')
    }
  }

  private togglePreview(): void {
    if (this.disabled) return
    this.previewing = !this.previewing
    if (this.previewing) {
      this.renderPreview()
      this.preview.hidden = false
      this.textarea.hidden = true
    } else {
      this.preview.hidden = true
      this.textarea.hidden = false
      this.textarea.focus()
    }
    this.updateToggle()
  }

  private updateToggle(): void {
    const msg = this.msg
    const label = this.previewing ? msg?.mdEdit ?? 'Edit' : msg?.mdPreview ?? 'Preview'
    this.toggle.textContent = label
    this.toggle.setAttribute('aria-label', label)
    this.toggle.title = label
    this.toggle.setAttribute('aria-pressed', String(this.previewing))
  }

  private renderPreview(): void {
    const value = this.textarea.value.trim()
    if (!value) {
      this.preview.textContent = this.msg?.mdPreviewEmpty ?? ''
      this.preview.classList.add('md-empty')
      return
    }
    this.preview.classList.remove('md-empty')
    this.preview.innerHTML = renderRichText(value)
  }

  private apply(action: MarkdownAction): void {
    if (this.disabled) return
    if (this.previewing) this.showEdit()
    switch (action) {
      case 'bold':
        this.wrap('**', '**', '粗体')
        break
      case 'italic':
        this.wrap('*', '*', '斜体')
        break
      case 'strike':
        this.wrap('~~', '~~', '删除线')
        break
      case 'code':
        this.wrap('`', '`', 'code')
        break
      case 'link':
        this.link()
        break
      case 'heading':
        this.prefix('heading')
        break
      case 'quote':
        this.prefix('quote')
        break
      case 'ul':
        this.prefix('ul')
        break
      case 'ol':
        this.prefix('ol')
        break
      case 'task':
        this.prefix('task')
        break
      case 'fence':
        this.wrap('```\n', '\n```', '代码')
        break
      case 'table':
        this.insert('\n| 列 1 | 列 2 |\n| --- | --- |\n|  |  |\n')
        break
      case 'hr':
        this.insert('\n---\n')
        break
    }
  }

  private wrap(before: string, after: string, placeholder: string): void {
    const start = this.textarea.selectionStart
    const end = this.textarea.selectionEnd
    const value = this.textarea.value
    const selected = value.slice(start, end) || placeholder
    this.replace(start, end, `${before}${selected}${after}`, start + before.length, start + before.length + selected.length)
  }

  private link(): void {
    const start = this.textarea.selectionStart
    const end = this.textarea.selectionEnd
    const value = this.textarea.value
    const selected = value.slice(start, end) || '链接文本'
    const inserted = `[${selected}](https://)`
    this.replace(
      start,
      end,
      inserted,
      start + selected.length + 3,
      start + inserted.length - 1,
    )
  }

  private prefix(kind: 'heading' | 'quote' | 'ul' | 'ol' | 'task'): void {
    const value = this.textarea.value
    const start = this.textarea.selectionStart
    const end = this.textarea.selectionEnd
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1
    const lineEndRaw = value.indexOf('\n', end)
    const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw
    const block = value.slice(lineStart, lineEnd)
    const lines = block.split('\n')
    const strip = (line: string): string =>
      line.replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
    let next: string
    if (kind === 'heading') {
      const allHeading = lines.every((line) => /^\s*#{1,6}\s+/.test(line))
      next = lines
        .map((line) => (allHeading ? strip(line) : `## ${strip(line)}`))
        .join('\n')
    } else if (kind === 'quote') {
      const allQuote = lines.every((line) => /^\s*>\s?/.test(line))
      next = lines.map((line) => (allQuote ? strip(line) : `> ${strip(line)}`)).join('\n')
    } else {
      const allPrefixed = lines.every((line) => {
        if (kind === 'task') return /^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)
        if (kind === 'ul') return /^\s*[-*+]\s+/.test(line)
        return /^\s*\d+[.)]\s+/.test(line)
      })
      next = lines
        .map((line, index) => {
          const body = strip(line)
          if (allPrefixed) return body
          if (kind === 'ul') return `- ${body}`
          if (kind === 'task') return `- [ ] ${body}`
          return `${index + 1}. ${body}`
        })
        .join('\n')
    }
    this.replace(lineStart, lineEnd, next, lineStart, lineStart + next.length)
  }

  private insert(text: string): void {
    const start = this.textarea.selectionStart
    const end = this.textarea.selectionEnd
    this.replace(start, end, text, start + text.length, start + text.length)
  }

  private replace(start: number, end: number, text: string, selStart: number, selEnd: number): void {
    this.textarea.setRangeText(text, start, end, 'end')
    this.textarea.setSelectionRange(selStart, selEnd)
    this.textarea.focus()
    this.textarea.dispatchEvent(new Event('input', { bubbles: true }))
  }
}
