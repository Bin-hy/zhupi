import type { Annotation } from '../events'

type Frame = {
  id: number
  el: HTMLElement
  box: HTMLElement
  pin: HTMLButtonElement
}

/**
 * 元素批注的可视层：在 Shadow DOM 里绘制固定定位的虚框和编号图钉。
 * 位置全部使用视口坐标，滚动 / 缩放 / 目标尺寸变化时按 rAF 节流重排。
 */
export class ElementOverlay {
  private layer: HTMLElement
  private frames = new Map<number, Frame>()
  private order = new Map<number, number>()
  private raf = 0
  private observer: ResizeObserver | null = null
  private listeners: Array<() => void> = []
  private activeTimer = 0
  private disposed = false

  constructor(
    parent: ParentNode,
    private onPick: (id: number) => void,
  ) {
    this.layer = document.createElement('div')
    this.layer.className = 'annot-overlay'
    this.layer.hidden = true
    parent.appendChild(this.layer)

    const refresh = (): void => this.schedule()
    window.addEventListener('scroll', refresh, true)
    window.addEventListener('resize', refresh)
    this.listeners.push(
      () => window.removeEventListener('scroll', refresh, true),
      () => window.removeEventListener('resize', refresh),
    )
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(refresh)
      this.observer.observe(document.documentElement)
    }
  }

  sync(targets: Map<number, HTMLElement>, list: Annotation[], pinLabel: string): void {
    if (this.disposed) return
    this.order.clear()
    list.forEach((annotation, index) => this.order.set(annotation.id, index + 1))

    for (const [id, frame] of this.frames) {
      if (targets.has(id)) continue
      this.observer?.unobserve(frame.el)
      frame.box.remove()
      frame.pin.remove()
      this.frames.delete(id)
    }

    const byId = new Map(list.map((annotation) => [annotation.id, annotation]))
    for (const [id, el] of targets) {
      let frame = this.frames.get(id)
      if (!frame) {
        const box = document.createElement('div')
        box.className = 'annot-overlay-box'
        box.dataset.annotationId = String(id)
        const pin = document.createElement('button')
        pin.type = 'button'
        pin.className = 'annot-overlay-pin'
        pin.dataset.annotationId = String(id)
        pin.title = pinLabel
        pin.setAttribute('aria-label', pinLabel)
        pin.addEventListener('click', (event) => {
          event.preventDefault()
          event.stopPropagation()
          this.onPick(id)
        })
        this.layer.append(box, pin)
        frame = { id, el, box, pin }
        this.frames.set(id, frame)
        this.observer?.observe(el)
      } else if (frame.el !== el) {
        this.observer?.unobserve(frame.el)
        this.observer?.observe(el)
        frame.el = el
      }

      const ordinal = this.order.get(id) ?? 0
      frame.pin.textContent = ordinal > 99 ? '99+' : String(ordinal || id)
      frame.pin.dataset.ordinal = String(ordinal)
      if (ordinal) frame.pin.setAttribute('aria-label', `${pinLabel} ${ordinal}`)
      const kind = byId.get(id)?.kind || 'note'
      frame.box.dataset.kind = kind
      frame.pin.dataset.kind = kind
    }

    this.layer.hidden = this.frames.size === 0
    this.schedule()
  }

  focus(id: number, scroll = true): boolean {
    const frame = this.frames.get(id)
    if (!frame) return false
    if (scroll) {
      try {
        frame.el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      } catch {
        frame.el.scrollIntoView()
      }
    }
    this.schedule()
    for (const other of this.frames.values()) other.box.classList.toggle('is-active', other.id === id)
    window.clearTimeout(this.activeTimer)
    this.activeTimer = window.setTimeout(() => {
      for (const other of this.frames.values()) other.box.classList.remove('is-active')
    }, 1600)
    return true
  }

  private schedule = (): void => {
    if (this.disposed || this.raf) return
    this.raf = window.requestAnimationFrame(() => {
      this.raf = 0
      this.layout()
    })
  }

  private layout(): void {
    const width = window.innerWidth
    const height = window.innerHeight
    const placements = Array.from(this.frames.values()).map((frame) => {
      if (!frame.el.isConnected) return { frame, visible: false as const }
      const rect = frame.el.getBoundingClientRect()
      const outside =
        rect.width < 1 ||
        rect.height < 1 ||
        rect.bottom < 0 ||
        rect.top > height ||
        rect.right < 0 ||
        rect.left > width
      if (outside) return { frame, visible: false as const }
      return {
        frame,
        visible: true as const,
        left: rect.left,
        top: rect.top,
        boxWidth: rect.width,
        boxHeight: rect.height,
        pinLeft: Math.min(Math.max(rect.right - 13, 8), width - 26),
        pinTop: Math.min(Math.max(rect.top - 13, 8), height - 26),
      }
    })
    for (const placement of placements) {
      const { frame } = placement
      if (!placement.visible) {
        frame.box.style.display = 'none'
        frame.pin.style.display = 'none'
        continue
      }
      frame.box.style.display = ''
      frame.pin.style.display = ''
      frame.box.style.transform = `translate(${placement.left}px, ${placement.top}px)`
      frame.box.style.width = `${placement.boxWidth}px`
      frame.box.style.height = `${placement.boxHeight}px`
      frame.pin.style.transform = `translate(${placement.pinLeft}px, ${placement.pinTop}px)`
    }
  }

  destroy(): void {
    this.disposed = true
    if (this.raf) window.cancelAnimationFrame(this.raf)
    window.clearTimeout(this.activeTimer)
    this.observer?.disconnect()
    for (const off of this.listeners) off()
    this.layer.remove()
    this.frames.clear()
  }
}
