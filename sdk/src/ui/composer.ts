import type { AnnotationKind } from '../events'
import type { Messages } from '../i18n'
import { MarkdownEditor } from './markdown-editor'

const KINDS: AnnotationKind[] = ['note', 'question', 'suggestion', 'correction', 'praise']

export class Composer {
  readonly el: HTMLDivElement
  private readonly quoteEl: HTMLElement
  private readonly textarea: HTMLTextAreaElement
  private readonly errorEl: HTMLParagraphElement
  private readonly publishBtn: HTMLButtonElement
  private readonly cancelBtn: HTMLButtonElement
  private readonly titleEl: HTMLElement
  private readonly countEl: HTMLElement
  private readonly hintEl: HTMLElement
  private readonly kindRow: HTMLElement
  private readonly tagRow: HTMLElement
  private readonly editor: MarkdownEditor
  private readonly kindButtons: HTMLButtonElement[] = []
  private readonly kindButtonsByKind = new Map<AnnotationKind, HTMLButtonElement>()
  private availableKinds: AnnotationKind[] = [...KINDS]
  private availableTags: string[] = []
  private tagButtons: HTMLButtonElement[] = []
  private selectedTags = new Set<string>()
  private currentKind: AnnotationKind = 'note'
  private publishing = false
  private msg: Messages | null = null
  private draftKey = ''

  constructor(root: ShadowRoot, onSubmit: () => void) {
    this.el = document.createElement('div')
    this.el.className = 'composer'
    this.el.hidden = true
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-modal', 'true')
    this.el.innerHTML = `
      <div class="row">
        <strong class="composer-title"></strong>
        <button class="icon-btn" data-action="cancel" type="button" aria-label="close">×</button>
      </div>
      <blockquote class="quote"></blockquote>
      <div class="kind-row" role="radiogroup"></div>
      <div class="kind-row tag-row" role="group" hidden></div>
      <textarea rows="4" maxlength="4000"></textarea>
      <div class="row count-row"><span class="composer-hint"></span><span class="count"></span></div>
      <div class="row end">
        <button class="btn cancel" data-action="cancel" type="button"></button>
        <button class="btn primary publish" data-action="publish" type="button"></button>
      </div>
      <p class="error" hidden></p>
    `
    root.appendChild(this.el)
    this.quoteEl = this.el.querySelector('.quote')!
    this.textarea = this.el.querySelector('textarea')!
    this.errorEl = this.el.querySelector('.error')!
    this.publishBtn = this.el.querySelector('.publish')!
    this.cancelBtn = this.el.querySelector('.cancel')!
    this.titleEl = this.el.querySelector('.composer-title')!
    this.countEl = this.el.querySelector('.count')!
    this.hintEl = this.el.querySelector('.composer-hint')!
    this.kindRow = this.el.querySelector('.kind-row')!
    this.tagRow = this.el.querySelector('.tag-row')!
    this.editor = new MarkdownEditor(this.textarea, this.el)

    for (const kind of KINDS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'kind-btn'
      btn.dataset.kind = kind
      btn.setAttribute('role', 'radio')
      btn.addEventListener('click', () => this.setKind(kind))
      this.kindRow.appendChild(btn)
      this.kindButtons.push(btn)
      this.kindButtonsByKind.set(kind, btn)
    }
    this.kindRow.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      const index = this.availableKinds.indexOf(this.currentKind)
      const delta = event.key === 'ArrowRight' ? 1 : -1
      const next = this.availableKinds[(index + delta + this.availableKinds.length) % this.availableKinds.length]
      this.setKind(next)
      this.kindButtonsByKind.get(next)?.focus()
    })
    this.setKind('note')

    this.textarea.addEventListener('input', () => {
      this.updateCount()
      this.saveDraft()
    })
    this.textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        if (!this.publishing) onSubmit()
      }
    })
  }

  setMessages(msg: Messages): void {
    this.msg = msg
    this.titleEl.textContent = msg.composerTitle
    this.textarea.placeholder = msg.composerPlaceholder
    this.cancelBtn.textContent = msg.cancel
    this.publishBtn.textContent = this.publishing ? msg.publishing : msg.publish
    this.hintEl.textContent = msg.composerHint
    this.kindRow.setAttribute('aria-label', msg.kindLabel)
    const labels: Record<AnnotationKind, string> = {
      note: msg.kindNote,
      question: msg.kindQuestion,
      suggestion: msg.kindSuggestion,
      correction: msg.kindCorrection,
      praise: msg.kindPraise,
    }
    for (const btn of this.kindButtons) {
      const kind = (btn.dataset.kind || 'note') as AnnotationKind
      btn.textContent = labels[kind] || labels.note
      btn.setAttribute('aria-label', labels[kind] || labels.note)
    }
    this.tagRow.setAttribute('aria-label', msg.tagLabel)
    this.tagRow.title = msg.tagLimit
    for (const btn of this.tagButtons) {
      btn.setAttribute('aria-label', `${msg.tagLabel}: ${btn.dataset.tag || ''}`)
    }
    this.editor.setMessages(msg)
  }

  setDraftKey(key: string): void {
    this.draftKey = key
  }

  open(quote: string, msg: Messages): void {
    this.setMessages(msg)
    this.quoteEl.textContent = quote
    this.textarea.value = this.loadDraft()
    this.editor.showEdit()
    this.selectedTags.clear()
    this.syncTagButtons()
    this.setKind(this.availableKinds[0] ?? 'note')
    this.updateCount()
    this.setError('')
    this.setPending(false)
    this.el.hidden = false
    this.textarea.focus()
  }

  close(): void {
    this.el.hidden = true
    this.setPending(false)
  }

  clearDraft(): void {
    if (!this.draftKey) return
    try {
      localStorage.removeItem(this.draftKey)
    } catch {
      /* ignore */
    }
  }

  value(): string {
    return this.textarea.value.trim()
  }

  kind(): AnnotationKind {
    return this.currentKind
  }

  tags(): string[] {
    return this.availableTags.filter((tag) => this.selectedTags.has(tag))
  }

  setKinds(kinds?: AnnotationKind[]): void {
    const next = (kinds?.length ? kinds : KINDS).filter((kind) => KINDS.includes(kind))
    this.availableKinds = next.length ? next : [...KINDS]
    for (const [kind, btn] of this.kindButtonsByKind) {
      const enabled = this.availableKinds.includes(kind)
      btn.hidden = !enabled
      btn.disabled = this.publishing || !enabled
    }
    if (!this.availableKinds.includes(this.currentKind)) {
      this.setKind(this.availableKinds[0])
    } else {
      this.setKind(this.currentKind)
    }
  }

  setTags(tags: string[]): void {
    const next = Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean)))
    this.availableTags = next
    for (const btn of this.tagButtons) btn.remove()
    this.tagButtons = []
    this.selectedTags = new Set([...this.selectedTags].filter((tag) => next.includes(tag)))
    if (next.length === 0) {
      this.tagRow.hidden = true
      return
    }
    this.tagRow.hidden = false
    for (const tag of next) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'kind-btn tag-btn'
      btn.dataset.tag = tag
      btn.textContent = tag
      btn.setAttribute('aria-pressed', 'false')
      if (this.msg) btn.setAttribute('aria-label', `${this.msg.tagLabel}: ${tag}`)
      btn.addEventListener('click', () => this.toggleTag(tag))
      this.tagRow.appendChild(btn)
      this.tagButtons.push(btn)
    }
    this.syncTagButtons()
  }

  setKind(kind: AnnotationKind): void {
    this.currentKind = this.availableKinds.includes(kind) ? kind : this.availableKinds[0] ?? 'note'
    for (const btn of this.kindButtons) {
      const active = btn.dataset.kind === this.currentKind
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-checked', String(active))
      btn.tabIndex = active ? 0 : -1
    }
  }

  private toggleTag(tag: string): void {
    if (this.publishing) return
    if (this.selectedTags.has(tag)) {
      this.selectedTags.delete(tag)
    } else {
      if (this.selectedTags.size >= 5) return
      this.selectedTags.add(tag)
    }
    this.syncTagButtons()
  }

  private syncTagButtons(): void {
    for (const btn of this.tagButtons) {
      const tag = btn.dataset.tag || ''
      const active = this.selectedTags.has(tag)
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', String(active))
      btn.disabled = this.publishing || (!active && this.selectedTags.size >= 5)
    }
  }

  setPending(pending: boolean): void {
    this.publishing = pending
    this.publishBtn.disabled = pending
    this.textarea.disabled = pending
    for (const [kind, btn] of this.kindButtonsByKind) {
      btn.disabled = pending || !this.availableKinds.includes(kind)
    }
    this.syncTagButtons()
    this.editor.setDisabled(pending)
    this.publishBtn.textContent = pending
      ? this.msg?.publishing ?? '…'
      : this.msg?.publish ?? '✓'
  }

  setError(message: string): void {
    this.errorEl.textContent = message
    this.errorEl.hidden = !message
  }

  isOpen(): boolean {
    return !this.el.hidden
  }

  focus(): void {
    this.textarea.focus()
  }

  private updateCount(): void {
    this.countEl.textContent = `${this.textarea.value.length}/4000`
    this.publishBtn.disabled = this.publishing || this.textarea.value.trim().length === 0
  }

  private loadDraft(): string {
    if (!this.draftKey) return ''
    try {
      return localStorage.getItem(this.draftKey) || ''
    } catch {
      return ''
    }
  }

  private saveDraft(): void {
    if (!this.draftKey) return
    try {
      const value = this.textarea.value
      if (value) localStorage.setItem(this.draftKey, value)
      else localStorage.removeItem(this.draftKey)
    } catch {
      /* ignore */
    }
  }
}
