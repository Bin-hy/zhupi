/**
 * 键盘元素导航的焦点框：在 Shadow DOM 内固定定位，不修改宿主元素。
 */
export class ElementFocusRing {
  private readonly layer: HTMLElement
  private target: HTMLElement | null = null
  private raf = 0
  private observer: ResizeObserver | null = null
  private listeners: Array<() => void> = []
  private disposed = false

  constructor(parent: ParentNode) {
    this.layer = document.createElement('div')
    this.layer.className = 'annot-element-focus'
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
    }
  }

  show(el: HTMLElement): void {
    if (this.disposed) return
    if (this.target !== el) {
      if (this.target) this.observer?.unobserve(this.target)
      this.observer?.observe(el)
      this.target = el
    }
    this.layer.hidden = false
    this.schedule()
  }

  hide(): void {
    if (this.target) {
      this.observer?.unobserve(this.target)
      this.target = null
    }
    this.layer.hidden = true
  }

  private schedule = (): void => {
    if (this.disposed || this.raf) return
    this.raf = window.requestAnimationFrame(() => {
      this.raf = 0
      this.layout()
    })
  }

  private layout(): void {
    const el = this.target
    if (!el || !el.isConnected) {
      this.hide()
      return
    }
    const rect = el.getBoundingClientRect()
    const width = window.innerWidth
    const height = window.innerHeight
    const outside =
      rect.width < 1 ||
      rect.height < 1 ||
      rect.bottom < 0 ||
      rect.top > height ||
      rect.right < 0 ||
      rect.left > width
    if (outside) {
      this.layer.hidden = true
      return
    }
    this.layer.hidden = false
    this.layer.style.transform = `translate(${rect.left}px, ${rect.top}px)`
    this.layer.style.width = `${rect.width}px`
    this.layer.style.height = `${rect.height}px`
  }

  destroy(): void {
    this.disposed = true
    if (this.raf) window.cancelAnimationFrame(this.raf)
    this.observer?.disconnect()
    for (const off of this.listeners) off()
    this.layer.remove()
    this.target = null
  }
}
