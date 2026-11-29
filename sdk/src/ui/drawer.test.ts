import { afterEach, describe, expect, it } from 'vitest'
import type { Anchor, Annotation } from '../events'
import { messages } from '../i18n'
import { initialState, mergeState } from '../state'
import { Drawer } from './drawer'

function annotation(id: number, anchor: Anchor, quoteExact: string): Annotation {
  return {
    id,
    pageKey: '/doc',
    pageTitle: '',
    anchor,
    quoteExact,
    section: '',
    kind: 'note',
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
