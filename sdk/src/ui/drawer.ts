import type { Annotation, AnnotationKind, CodeContext } from '../events'
import { isElementAnchor, isTextAnchor } from '../events'
import type { Messages } from '../i18n'
import type { Filter, SDKState } from '../state'
import { searchAnnotations, sortForDisplay } from '../state'
import { absoluteTime, relativeTime } from '../utils/format'
import { escapeAttr, escapeHtml } from '../utils/html'
import { renderRichText } from '../utils/rich'
import { avatar, renderAccount } from './account'
import { MarkdownEditor } from './markdown-editor'

const FILTERS: Filter[] = ['all', 'mine', 'resolved', 'pending']
const KINDS: AnnotationKind[] = ['note', 'question', 'suggestion', 'correction', 'praise']

function kindOf(kind: string | undefined): AnnotationKind {
  return KINDS.includes(kind as AnnotationKind) ? (kind as AnnotationKind) : 'note'
}

function kindLabel(kind: AnnotationKind, msg: Messages): string {
  switch (kind) {
    case 'question':
      return msg.kindQuestion
    case 'suggestion':
      return msg.kindSuggestion
    case 'correction':
      return msg.kindCorrection
    case 'praise':
      return msg.kindPraise
    default:
      return msg.kindNote
  }
}

function codeLabel(code: CodeContext | undefined, msg: Messages): string {
  if (!code) return ''
  const start = code.lineStart || 0
  const end = code.lineEnd || 0
  const lines = start > 0 ? `L${start}${end > start ? `–L${end}` : ''}` : ''
  const text = [code.language || '', lines].filter(Boolean).join(' · ')
  return text || msg.codeBlock
}

export class Drawer {
  readonly el: HTMLElement
  private readonly body: HTMLElement
  private readonly countEl: HTMLElement
  private readonly titleEl: HTMLElement
  private readonly accountBtn: HTMLButtonElement
  private readonly tools: HTMLElement
  private readonly searchInput: HTMLInputElement
  private readonly sortSelect: HTMLSelectElement
  private readonly kindSelect: HTMLSelectElement
  private readonly tagSelect: HTMLSelectElement
  private readonly tabsEl: HTMLElement
  private readonly navEl: HTMLElement
  private readonly navPos: HTMLElement
  private readonly prevBtn: HTMLButtonElement
  private readonly nextBtn: HTMLButtonElement
  private state: SDKState | null = null
  private editors: MarkdownEditor[] = []

  constructor(root: ShadowRoot) {
    this.el = document.createElement('aside')
    this.el.className = 'drawer'
    this.el.hidden = true
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-label', 'Annotations')
    this.el.innerHTML = `
      <header>
        <strong class="drawer-title"></strong>
        <span class="pill drawer-count">0</span>
        <div class="drawer-nav">
          <button class="icon-btn nav-btn" data-action="prev-annotation" type="button">‹</button>
          <span class="nav-pos"></span>
          <button class="icon-btn nav-btn" data-action="next-annotation" type="button">›</button>
        </div>
        <button class="btn link account-btn" data-action="account" type="button"></button>
        <button class="icon-btn close-btn" data-action="close-drawer" type="button" aria-label="close">×</button>
      </header>
      <div class="drawer-tools">
        <div class="search-row">
          <input class="search-input" data-role="search" type="search" autocomplete="off" />
          <select class="sort-select" data-role="sort">
            <option value="position"></option>
            <option value="newest"></option>
          </select>
          <select class="sort-select kind-select" data-role="kind"></select>
          <select class="sort-select kind-select tag-select" data-role="tag" hidden></select>
        </div>
        <div class="tabs" role="tablist"></div>
      </div>
      <div class="drawer-body"></div>
    `
    root.appendChild(this.el)
    this.body = this.el.querySelector('.drawer-body')!
    this.countEl = this.el.querySelector('.drawer-count')!
    this.titleEl = this.el.querySelector('.drawer-title')!
    this.accountBtn = this.el.querySelector('.account-btn')!
    this.tools = this.el.querySelector('.drawer-tools')!
    this.searchInput = this.el.querySelector('.search-input')!
    this.sortSelect = this.el.querySelector('.sort-select')!
    this.kindSelect = this.el.querySelector('.kind-select[data-role="kind"]')!
    this.tagSelect = this.el.querySelector('.kind-select[data-role="tag"]')!
    this.tabsEl = this.el.querySelector('.tabs')!
    this.navEl = this.el.querySelector('.drawer-nav')!
    this.navPos = this.el.querySelector('.nav-pos')!
    this.prevBtn = this.el.querySelector('[data-action="prev-annotation"]')!
    this.nextBtn = this.el.querySelector('[data-action="next-annotation"]')!
  }

  render(state: SDKState, msg: Messages, devLogin: boolean): void {
    this.state = state
    this.titleEl.textContent = state.accountOpen ? msg.account : msg.panelTitle
    this.countEl.textContent = String(state.total)
    this.countEl.hidden = state.accountOpen
    this.accountBtn.textContent = state.accountOpen ? msg.close : msg.account
    this.accountBtn.dataset.action = state.accountOpen ? 'close-account' : 'account'
    this.tools.hidden = state.accountOpen
    this.navEl.hidden = state.accountOpen

    if (state.accountOpen) {
      this.destroyEditors()
      this.body.innerHTML = renderAccount(state, msg, devLogin)
      return
    }

    this.searchInput.placeholder = msg.searchPlaceholder
    this.searchInput.setAttribute('aria-label', msg.searchPlaceholder)
    if (this.searchInput.value !== state.search) this.searchInput.value = state.search
    this.sortSelect.setAttribute('aria-label', msg.sortLabel)
    this.sortSelect.options[0].textContent = msg.sortPosition
    this.sortSelect.options[1].textContent = msg.sortNewest
    this.sortSelect.value = state.sort
    this.kindSelect.setAttribute('aria-label', msg.kindLabel)
    const availableKinds = state.siteConfig?.capabilities?.kinds?.length
      ? state.siteConfig.capabilities.kinds
      : KINDS
    const kindOptions = [`<option value="all">${msg.kindAll}</option>`]
      .concat(availableKinds.map((kind) => `<option value="${kind}">${kindLabel(kind, msg)}</option>`))
      .join('')
    if (this.kindSelect.innerHTML !== kindOptions) this.kindSelect.innerHTML = kindOptions
    this.kindSelect.value =
      state.kindFilter === 'all' || availableKinds.includes(state.kindFilter)
        ? state.kindFilter
        : 'all'
    const availableTags = state.siteConfig?.capabilities?.tags ?? []
    this.tagSelect.setAttribute('aria-label', msg.tagLabel)
    this.tagSelect.hidden = availableTags.length === 0
    if (availableTags.length === 0) {
      this.tagSelect.innerHTML = ''
    } else {
      const tagOptions = [`<option value="">${msg.tagAll}</option>`]
        .concat(
          availableTags.map(
            (tag) => `<option value="${escapeAttr(tag)}">${escapeHtml(tag)}</option>`,
          ),
        )
        .join('')
      if (this.tagSelect.innerHTML !== tagOptions) this.tagSelect.innerHTML = tagOptions
      this.tagSelect.value = availableTags.includes(state.tagFilter) ? state.tagFilter : ''
    }

    this.tabsEl.innerHTML = FILTERS.map((filter) => {
      const label =
        filter === 'all'
          ? msg.filterAll
          : filter === 'mine'
            ? msg.filterMine
            : filter === 'resolved'
              ? msg.filterResolved
              : msg.filterPending
      const count = state.counts[filter] ?? 0
      return `<button class="tab${state.filter === filter ? ' active' : ''}" role="tab" aria-selected="${state.filter === filter}" data-action="filter" data-filter="${filter}" type="button">${label}<span class="tab-count">${count}</span></button>`
    }).join('')

    const list = this.visible(state)
    const index = list.findIndex((a) => a.id === state.activeId)
    this.prevBtn.disabled = list.length === 0
    this.nextBtn.disabled = list.length === 0
    this.prevBtn.setAttribute('aria-label', msg.prevAnnotation)
    this.nextBtn.setAttribute('aria-label', msg.nextAnnotation)
    this.navPos.textContent = list.length ? `${index >= 0 ? index + 1 : 0}/${list.length}` : ''

    this.destroyEditors()
    this.body.innerHTML = this.renderList(state, msg, list)
    this.mountReplyEditors(msg)
  }

  private destroyEditors(): void {
    for (const editor of this.editors) editor.destroy()
    this.editors = []
  }

  private mountReplyEditors(msg: Messages): void {
    for (const input of this.body.querySelectorAll<HTMLTextAreaElement>('textarea[data-reply]')) {
      const container = input.closest('.reply-editor') as HTMLElement | null
      if (!container) continue
      const editor = new MarkdownEditor(input, container, { compact: true })
      editor.setMessages(msg)
      this.editors.push(editor)
    }
  }

  setVisible(visible: boolean): void {
    this.el.hidden = !visible
  }

  isOpen(): boolean {
    return !this.el.hidden
  }

  focusCard(id: number): void {
    const card = this.el.querySelector<HTMLElement>(`.card[data-card="${id}"]`)
    if (!card) return
    card.scrollIntoView({ behavior: 'smooth', block: 'center' })
    card.classList.add('flash')
    window.setTimeout(() => card.classList.remove('flash'), 1600)
  }

  query<T extends Element = HTMLElement>(selector: string): T | null {
    return this.el.querySelector(selector) as T | null
  }

  focusSearch(): void {
    this.searchInput.focus()
    this.searchInput.select()
  }

  destroy(): void {
    this.destroyEditors()
    this.el.remove()
  }

  private visible(state: SDKState): Annotation[] {
    return searchAnnotations(sortForDisplay(state.annotations, state.sort), state.search)
  }

  private renderList(state: SDKState, msg: Messages, list: Annotation[]): string {
    if (state.loading && state.annotations.length === 0) {
      return `<div class="card skeleton"></div><div class="card skeleton"></div><div class="card skeleton"></div>`
    }
    if (state.error) {
      return `<div class="error-box"><p class="error">${escapeHtml(state.error)}</p><button class="btn" data-action="retry" type="button">${msg.retry}</button></div>`
    }
    if (list.length === 0) return this.renderEmpty(state, msg)

    const cards = list.map((a) => this.renderAnnotation(a, state, msg)).join('')
    const more = state.nextCursor
      ? `<button class="btn block" data-action="load-more" type="button" ${state.loadingMore ? 'disabled' : ''}>${state.loadingMore ? msg.loadingMore : msg.loadMore}</button>`
      : ''
    return cards + more
  }

  private renderEmpty(state: SDKState, msg: Messages): string {
    if (state.search.trim()) {
      const more = state.nextCursor
        ? `<button class="btn" data-action="load-more" type="button" ${state.loadingMore ? 'disabled' : ''}>${state.loadingMore ? msg.loadingMore : msg.loadMore}</button>`
        : ''
      return `<div class="empty-state">
        <p>${msg.searchEmpty}</p>
        <p class="muted">${msg.searchEmptyHint}</p>
        <button class="btn" data-action="clear-search" type="button">${msg.clearSearch}</button>
        ${more}
      </div>`
    }
    const text =
      state.filter === 'mine'
        ? msg.emptyMine
        : state.filter === 'resolved'
          ? msg.emptyResolved
          : state.filter === 'pending'
            ? msg.emptyPending
            : msg.empty
    return `<div class="empty-state"><p>${text}</p></div>`
  }

  private renderAnnotation(a: Annotation, state: SDKState, msg: Messages): string {
    const user = state.user
    const canManage = !!user && (user.isSuperadmin || user.id === a.author.id)
    const kind = kindOf(a.kind)
    const code = isTextAnchor(a.anchor) ? a.anchor.code : undefined
    const tags = a.tags?.length
      ? `<div class="tag-list">${a.tags
          .map((tag) => `<span class="badge tag">${escapeHtml(tag)}</span>`)
          .join('')}</div>`
      : ''
    const copyAction = `<button class="btn" data-action="copy-quote-text" data-id="${a.id}" type="button">${code ? msg.copyCode : msg.copyQuote}</button>`
    const badges = [
      `<span class="badge kind kind-${kind}">${kindLabel(kind, msg)}</span>`,
      isElementAnchor(a.anchor) ? `<span class="badge element">${msg.elementBadge}</span>` : '',
      state.unreadIds.has(a.id) ? `<span class="badge new">${msg.newBadge}</span>` : '',
      a.moderation === 'pending' ? `<span class="badge warn">${msg.pending}</span>` : '',
      a.moderation === 'rejected' ? `<span class="badge danger">${msg.rejected}</span>` : '',
      a.status === 'resolved' ? `<span class="badge">${msg.resolved}</span>` : '',
      state.orphans.has(a.id) ? `<span class="badge warn">${msg.orphan}</span>` : '',
    ].join('')

    const comments = a.comments
      .map((c) => {
        const canDelete = !!user && (user.isSuperadmin || user.id === c.author.id)
        const moderation =
          c.moderation === 'pending'
            ? `<span class="badge warn">${msg.pending}</span>`
            : c.moderation === 'rejected'
              ? `<span class="badge danger">${msg.rejected}</span>`
              : ''
        return `<div class="comment">
          <div class="comment-head">
            ${avatar(c.author.name, c.author.avatarUrl)}
            <div class="comment-meta">
              <strong>${escapeHtml(c.author.name)}</strong>
              <span title="${escapeAttr(absoluteTime(c.createdAt, state.locale))}">${relativeTime(c.createdAt, state.locale)}</span>
              ${moderation}
            </div>
            <div class="comment-tools">
              ${user ? `<button class="btn link" data-action="reply-to" data-id="${a.id}" data-name="${escapeAttr(c.author.name)}" type="button">${msg.reply}</button>` : ''}
              ${canDelete ? `<button class="btn link" data-action="delete-comment" data-id="${c.id}" type="button">${msg.delete}</button>` : ''}
            </div>
          </div>
          <div class="comment-body md-body">${renderRichText(c.content)}</div>
        </div>`
      })
      .join('')

    const hint =
      a.moderation === 'pending'
        ? `<p class="notice">${msg.pendingHint}</p>`
        : a.moderation === 'rejected'
          ? `<p class="notice warn">${msg.rejectedHint}</p>`
          : ''

    return `<article class="card${a.id === state.activeId ? ' active' : ''}${a.status === 'resolved' ? ' resolved' : ''}" data-card="${a.id}">
      <div class="meta">
        ${avatar(a.author.name, a.author.avatarUrl)}
        <strong>${escapeHtml(a.author.name)}</strong>
        <span title="${escapeAttr(absoluteTime(a.createdAt, state.locale))}">${relativeTime(a.createdAt, state.locale)}</span>
        ${badges}
      </div>
      <blockquote class="quote" data-action="focus" data-id="${a.id}" title="${escapeAttr(msg.jumpToText)}">${code ? `<span class="code-meta">${escapeHtml(codeLabel(code, msg))}</span>` : ''}<span class="quote-text">${escapeHtml(a.quoteExact)}</span></blockquote>
      ${tags}
      ${hint}
      ${comments}
      ${
        user
          ? `<div class="reply">
              <div class="reply-editor">
                <textarea data-reply="${a.id}" rows="1" maxlength="4000" placeholder="${escapeAttr(msg.replyPlaceholder)}" aria-label="${escapeAttr(msg.reply)}"></textarea>
              </div>
              <button class="btn primary" data-action="reply" data-id="${a.id}" type="button">${msg.reply}</button>
            </div>`
          : ''
      }
      <div class="actions">
        ${
          user
            ? `<button class="btn" data-action="resolve" data-id="${a.id}" type="button">${a.status === 'resolved' ? msg.reopen : msg.resolve}</button>`
            : ''
        }
        ${state.orphans.has(a.id) && canManage ? `<button class="btn" data-action="relocate" data-id="${a.id}" type="button">${msg.relocate}</button>` : ''}
        ${copyAction}
        <button class="btn" data-action="copy-link" data-id="${a.id}" type="button">${msg.copyLink}</button>
        ${canManage ? `<button class="btn danger" data-action="delete" data-id="${a.id}" type="button">${msg.delete}</button>` : ''}
      </div>
    </article>`
  }
}

export { avatar, escapeAttr }
