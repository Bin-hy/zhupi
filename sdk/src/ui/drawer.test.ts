import { afterEach, describe, expect, it } from 'vitest'
import type { Anchor, Annotation, SiteConfig } from '../events'
import { messages } from '../i18n'
import { initialState, mergeState } from '../state'
import { Drawer } from './drawer'

function annotation(id: number, anchor: Anchor, quoteExact: string, tags?: string[]): Annotation {
  return {
    id,
    pageKey: '/doc',
    pageTitle: '',
    anchor,
    quoteExact,
    section: '',
    kind: 'note',
    tags,
    status: 'open',
    moderation: 'approved',
    visibility: 'visible',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    author: { id: 1, name: 'alice', avatarUrl: '' },
    comments: [],
  }
}

const codeAnchor: Anchor = {
  type: 'text',
  quote: { type: 'TextQuoteSelector', exact: 'const a = 1', prefix: '', suffix: '' },
  code: { blockIndex: 0, language: 'ts', lineStart: 1, lineEnd: 1, blockHash: '8f3c2a1d' },
}

const textAnchor: Anchor = {
  type: 'text',
  quote: { type: 'TextQuoteSelector', exact: '引用原文', prefix: '', suffix: '' },
}

const elementAnchor: Anchor = {
  type: 'element',
  selector: { css: 'main > img', tag: 'img', fingerprint: '8f3c2a1d', label: '配图' },
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('Drawer copy actions', () => {
  it('renders exactly one copy control per card with the matching label', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    const drawer = new Drawer(root)
    const msg = messages('zh-CN')
    const state = mergeState(initialState(), {
      annotations: [
        annotation(1, codeAnchor, 'const a = 1'),
        annotation(2, textAnchor, '引用原文'),
        annotation(3, elementAnchor, '配图'),
      ],
      total: 3,
      counts: { all: 3, mine: 0, resolved: 0, pending: 0 },
    })

    drawer.render(state, msg, false)

    const codeCard = root.querySelector('.card[data-card="1"]')!
    const codeCopies = codeCard.querySelectorAll(
      '[data-action="copy-code"], [data-action="copy-quote-text"]',
    )
    expect(codeCopies).toHaveLength(1)
    expect(codeCopies[0].textContent).toBe(msg.copyCode)
    expect(codeCard.querySelector('[data-action="copy-code"]')).toBeNull()

    for (const id of [2, 3]) {
      const card = root.querySelector(`.card[data-card="${id}"]`)!
      const copies = card.querySelectorAll(
        '[data-action="copy-code"], [data-action="copy-quote-text"]',
      )
      expect(copies).toHaveLength(1)
      expect(copies[0].textContent).toBe(msg.copyQuote)
    }

    drawer.destroy()
  })
})

describe('Drawer tags and capabilities', () => {
  it('shows tags and limits kind/tag filters to site capabilities', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    const drawer = new Drawer(root)
    const msg = messages('zh-CN')
    const siteConfig: SiteConfig = {
      siteKey: 'demo',
      displayName: 'Demo',
      themeColor: '#087f5b',
      locale: 'zh-CN',
      moderationMode: 'post',
      providers: [],
      capabilities: { kinds: ['note', 'question'], tags: ['bug', '教程'] },
    }
    const state = mergeState(initialState(), {
      siteConfig,
      annotations: [
        annotation(1, textAnchor, '引用原文', ['bug']),
        annotation(2, textAnchor, '另一段', ['教程']),
      ],
      total: 2,
      counts: { all: 2, mine: 0, resolved: 0, pending: 0 },
    })

    drawer.render(state, msg, false)

    const tags = root.querySelectorAll('.card[data-card="1"] .badge.tag')
    expect(tags).toHaveLength(1)
    expect(tags[0].textContent).toBe('bug')

    const kindSelect = root.querySelector<HTMLSelectElement>('[data-role="kind"]')!
    expect(Array.from(kindSelect.options).map((option) => option.value)).toEqual([
      'all',
      'note',
      'question',
    ])
    const tagSelect = root.querySelector<HTMLSelectElement>('[data-role="tag"]')!
    expect(tagSelect.hidden).toBe(false)
    expect(Array.from(tagSelect.options).map((option) => option.value)).toEqual([
      '',
      'bug',
      '教程',
    ])

    drawer.render(
      mergeState(state, { kindFilter: 'question', tagFilter: 'bug' }),
      msg,
      false,
    )
    expect(kindSelect.value).toBe('question')
    expect(tagSelect.value).toBe('bug')

    drawer.destroy()
  })

  it('keeps removed preset tags visible but not filterable and escapes tag text', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    const drawer = new Drawer(root)
    const msg = messages('zh-CN')
    const siteConfig: SiteConfig = {
      siteKey: 'demo',
      displayName: 'Demo',
      themeColor: '#087f5b',
      locale: 'zh-CN',
      moderationMode: 'post',
      providers: [],
      capabilities: { tags: ['bug'] },
    }
    const state = mergeState(initialState(), {
      siteConfig,
      annotations: [annotation(1, textAnchor, '引用原文', ['legacy', '<b>x</b>'])],
      total: 1,
      counts: { all: 1, mine: 0, resolved: 0, pending: 0 },
    })

    drawer.render(state, msg, false)

    const badges = root.querySelectorAll('.card[data-card="1"] .badge.tag')
    expect(Array.from(badges).map((item) => item.textContent)).toEqual(['legacy', '<b>x</b>'])
    expect(badges[1].querySelector('b')).toBeNull()

    const tagSelect = root.querySelector<HTMLSelectElement>('[data-role="tag"]')!
    expect(Array.from(tagSelect.options).map((option) => option.value)).toEqual(['', 'bug'])

    drawer.destroy()
  })

  it('mounts a compact markdown editor for replies', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    const drawer = new Drawer(root)
    const msg = messages('zh-CN')
    const state = mergeState(initialState(), {
      user: { id: 1, displayName: 'alice', avatarUrl: '', isSuperadmin: false },
      annotations: [annotation(1, textAnchor, '引用原文')],
      total: 1,
      counts: { all: 1, mine: 0, resolved: 0, pending: 0 },
    })

    drawer.render(state, msg, false)

    const reply = root.querySelector<HTMLElement>('.reply-editor')!
    expect(reply.querySelector('.md-toolbar')).not.toBeNull()
    const textarea = reply.querySelector('textarea')!
    textarea.value = 'hi'
    textarea.setSelectionRange(0, 2)
    reply.querySelector<HTMLButtonElement>('[data-md-action="bold"]')!.click()
    expect(textarea.value).toBe('**hi**')

    drawer.destroy()
  })
})
