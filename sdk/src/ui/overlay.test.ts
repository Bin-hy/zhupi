import { afterEach, describe, expect, it } from 'vitest'
import type { Annotation } from '../events'
import { ElementOverlay } from './overlay'

function makeAnnotation(id: number, kind: Annotation['kind']): Annotation {
  return {
    id,
    pageKey: '/doc',
    pageTitle: '',
    anchor: {
      type: 'element',
      selector: { css: '', tag: 'img', fingerprint: 'abc', label: `image-${id}` },
    },
    quoteExact: `image-${id}`,
    section: '',
    kind,
    status: 'open',
    moderation: 'approved',
    visibility: 'visible',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    author: { id: 1, name: 'alice', avatarUrl: '' },
    comments: [],
  }
}

function frame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('ElementOverlay', () => {
  it('draws boxes and pins, forwards pin clicks, and removes stale targets', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const target = document.createElement('img')
    document.body.appendChild(target)
    target.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 50,
        right: 300,
        bottom: 150,
        width: 200,
        height: 100,
        x: 100,
        y: 50,
        toJSON: () => ({}),
      }) as DOMRect

    const picked: number[] = []
    const overlay = new ElementOverlay(container, (id) => picked.push(id))
    overlay.sync(new Map([[1, target]]), [makeAnnotation(1, 'question')], 'element annotation')
    await frame()

    const box = container.querySelector('.annot-overlay-box') as HTMLElement
    const pin = container.querySelector('.annot-overlay-pin') as HTMLButtonElement
    expect(box.dataset.kind).toBe('question')
    expect(box.style.transform).toBe('translate(100px, 50px)')
    expect(box.style.width).toBe('200px')
    expect(pin.textContent).toBe('1')
    expect(pin.getAttribute('aria-label')).toBe('element annotation 1')
    expect(pin.dataset.kind).toBe('question')

    pin.click()
    expect(picked).toEqual([1])

    expect(overlay.focus(1, false)).toBe(true)
    expect(box.classList.contains('is-active')).toBe(true)

    overlay.sync(new Map(), [makeAnnotation(1, 'question')], 'element annotation')
    expect(container.querySelector('.annot-overlay-box')).toBeNull()
    expect(container.querySelector('.annot-overlay-pin')).toBeNull()
    overlay.destroy()
    expect(container.querySelector('.annot-overlay')).toBeNull()
  })

  it('hides targets scrolled out of the viewport', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const target = document.createElement('figure')
    document.body.appendChild(target)
    target.getBoundingClientRect = () =>
      ({
        left: 10,
        top: -400,
        right: 110,
        bottom: -300,
        width: 100,
        height: 100,
        x: 10,
        y: -400,
        toJSON: () => ({}),
      }) as DOMRect

    const overlay = new ElementOverlay(container, () => {})
    overlay.sync(new Map([[2, target]]), [makeAnnotation(2, 'note')], 'element annotation')
    await frame()

    const pin = container.querySelector('.annot-overlay-pin') as HTMLElement
    expect(pin.style.display).toBe('none')
    overlay.destroy()
  })
})
