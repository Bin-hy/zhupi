import { describe, expect, it } from 'vitest'
import { messages } from '../i18n'
import { Toolbar } from './toolbar'

describe('Toolbar', () => {
  it('shows element copy and hides quote copy for element targets', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' })
    const toolbar = new Toolbar(root)
    const msg = messages('zh-CN')
    toolbar.show({ left: 10, top: 20, width: 100, height: 40 }, true, msg, 'element')
    expect(root.querySelector('[data-action="annotate"]')?.textContent).toBe(msg.annotateElement)
    expect((root.querySelector('[data-action="copy-quote"]') as HTMLElement).hidden).toBe(true)

    toolbar.show({ left: 10, top: 20, width: 100, height: 40 }, true, msg)
    expect(root.querySelector('[data-action="annotate"]')?.textContent).toBe(msg.annotate)
    expect((root.querySelector('[data-action="copy-quote"]') as HTMLElement).hidden).toBe(false)
    toolbar.destroy()
  })
})
