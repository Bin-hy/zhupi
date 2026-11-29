import type {
  Anchor,
  Annotation,
  CodeContext,
  ElementAnchor,
  ElementSelector,
  TextAnchor,
} from './events'
import { isElementAnchor } from './events'

const EXCLUDE_SELECTOR = 'svg, .mermaid, .katex, .zhupi-host, script, style'

function closestExcluded(node: Node | null): Element | null {
  if (!node) return null
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  return el ? el.closest(EXCLUDE_SELECTOR) : null
}

export function selectionAllowed(range: Range, scope: HTMLElement): boolean {
  if (!scope.contains(range.commonAncestorContainer)) return false
  if (closestExcluded(range.startContainer) || closestExcluded(range.endContainer)) return false
  try {
    const holder = document.createElement('div')
    holder.appendChild(range.cloneContents())
    if (holder.querySelector(EXCLUDE_SELECTOR)) return false
  } catch {
    return false
  }
  return true
}

function collectTextNodes(scope: HTMLElement): Text[] {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const parent = (current as Text).parentElement
    if (!parent || !parent.closest('script, style')) nodes.push(current as Text)
    current = walker.nextNode()
  }
  return nodes
}

function positionOfRange(range: Range, scope: HTMLElement): { start: number; end: number } | undefined {
  if (range.startContainer.nodeType !== Node.TEXT_NODE || range.endContainer.nodeType !== Node.TEXT_NODE) {
    return undefined
  }
  let start = -1
  let end = -1
  let offset = 0
  for (const node of collectTextNodes(scope)) {
    if (node === range.startContainer) start = offset + range.startOffset
    if (node === range.endContainer) end = offset + range.endOffset
    offset += node.data.length
    if (start >= 0 && end >= 0) break
  }
  if (start < 0 || end < 0) return undefined
  return { start, end }
}

function findSection(scope: HTMLElement, node: Node): string {
  const headings = Array.from(scope.querySelectorAll<HTMLElement>('h1, h2, h3, h4'))
  let label = ''
  for (const heading of headings) {
    const relation = heading.compareDocumentPosition(node)
    if (relation & Node.DOCUMENT_POSITION_FOLLOWING) label = (heading.textContent || '').trim()
    else break
  }
  return label.slice(0, 200)
}

export type SelectionTarget =
  | { kind: 'text' }
  | { kind: 'code'; block: HTMLPreElement; blockIndex: number }

function closestCodeBlock(node: Node | null): HTMLPreElement | null {
  if (!node) return null
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  return (el?.closest('pre') as HTMLPreElement | null) ?? null
}

function preBlocks(scope: HTMLElement): HTMLPreElement[] {
  return Array.from(scope.querySelectorAll<HTMLPreElement>('pre'))
}

/**
 * 把选区归类为普通文本或单个代码块。
 * 跨代码块、正文与代码混合、包含排除节点时返回 null。
 */
export function classifySelection(range: Range, scope: HTMLElement): SelectionTarget | null {
  if (!scope.contains(range.commonAncestorContainer)) return null
  const startBlock = closestCodeBlock(range.startContainer)
  const endBlock = closestCodeBlock(range.endContainer)

  if (startBlock || endBlock) {
    if (!startBlock || !endBlock || startBlock !== endBlock) return null
    if (!scope.contains(startBlock)) return null
    if (!selectionAllowed(range, scope)) return null
    return { kind: 'code', block: startBlock, blockIndex: preBlocks(scope).indexOf(startBlock) }
  }

  if (!selectionAllowed(range, scope)) return null
  // 正文选区跨过代码块时，单一 TextQuoteSelector 无法表达两段上下文。
  try {
    const holder = document.createElement('div')
    holder.appendChild(range.cloneContents())
    if (holder.querySelector('pre')) return null
  } catch {
    return null
  }
  return { kind: 'text' }
}

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, '\n')
}

function hashText(value: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16)
}

function countNewlines(value: string): number {
  let count = 0
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) === 10) count += 1
  }
  return count
}

function detectLanguage(block: HTMLElement): string {
  const candidates: Array<Element | null> = [block.querySelector('code'), block]
  for (const el of candidates) {
    if (!el) continue
    const match = (el.className || '').match(/(?:language|lang)-([\w+#.-]+)/i)
    if (match) return match[1].toLowerCase()
    const data = el.getAttribute('data-language') || el.getAttribute('data-lang')
    if (data) return data.trim().toLowerCase().slice(0, 32)
  }
  return ''
}

const ELEMENT_SELECTOR = 'img, figure, table, pre, .mermaid, .katex'
const ELEMENT_EXCLUDE = '.zhupi-host, script, style, svg, .annot-mark'

function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function elementImage(el: HTMLElement): HTMLImageElement | null {
  if (el.tagName === 'IMG') return el as HTMLImageElement
  return el.querySelector('img')
}

function imageSrc(el: HTMLElement): string {
  const img = elementImage(el)
  if (!img) return ''
  return (img.getAttribute('src') || '').trim().slice(0, 1000)
}

function imageAlt(el: HTMLElement): string {
  const img = elementImage(el)
  if (!img) return ''
  return normalizeSpace(img.getAttribute('alt') || '').slice(0, 1000)
}

function textLabel(el: HTMLElement, max = 120): string {
  return normalizeSpace(el.textContent || '').slice(0, max)
}

/**
 * 元素的可读标签：优先使用图片 alt、图注、表格标题等稳定文本。
 * 返回值不超过 120 字符，供锚点指纹和批注列表展示复用。
 */
export function elementLabel(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase()
  if (tag === 'figure') {
    const caption = el.querySelector('figcaption')
    if (caption) return textLabel(caption)
  }
  if (tag === 'table') {
    const caption = el.querySelector('caption')
    if (caption) return textLabel(caption)
  }
  if (tag === 'img' || el.querySelector(':scope > img')) {
    const alt = imageAlt(el)
    if (alt) return alt
  }
  if (tag === 'img') {
    return imageSrc(el).split(/[?#]/)[0].split('/').pop()?.slice(0, 120) || ''
  }
  if (tag === 'pre') {
    const language = detectLanguage(el)
    const firstLine = normalizeSpace((el.textContent || '').split('\n')[0] || '')
    return [language, firstLine].filter(Boolean).join(' · ').slice(0, 120)
  }
  return textLabel(el)
}

function cssIdent(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value)
  return value.replace(/[^a-zA-Z0-9_-]/g, (ch) => `\\${ch}`)
}

function cssPath(el: Element, scope: HTMLElement): string {
  const parts: string[] = []
  let current: Element | null = el
  while (current && current !== scope && parts.length < 8) {
    if (current.id) {
      const id = `#${cssIdent(current.id)}`
      try {
        if (scope.querySelectorAll(id).length === 1) {
          parts.unshift(id)
          break
        }
      } catch {
        /* ignore invalid selector */
      }
    }
    const parent: Element | null = current.parentElement
    if (!parent) break
    const tag = current.tagName.toLowerCase()
    const siblings = Array.from(parent.children).filter((child) => child.tagName === current!.tagName)
    parts.unshift(`${tag}:nth-of-type(${siblings.indexOf(current) + 1})`)
    current = parent
  }
  return parts.join(' > ')
}

function elementFingerprint(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase()
  const payload = [tag, imageSrc(el), imageAlt(el), textLabel(el, 500)].join('\n')
  return hashText(payload)
}

/** 把点击目标收敛为可批注的块级元素；链接内的元素交给链接处理。 */
export function elementFromTarget(target: EventTarget | Node | null, scope: HTMLElement): HTMLElement | null {
  const node = target as Node | null
  if (!node) return null
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  if (!el || !scope.contains(el)) return null
  if (el.closest('a')) return null
  const match = el.closest(ELEMENT_SELECTOR) as HTMLElement | null
  if (!match || !scope.contains(match)) return null
  // 图片放在 figure 里时，优先把整个图注块当作批注目标。
  const figure = match.tagName === 'IMG' ? match.closest('figure') : null
  const block = figure && scope.contains(figure) ? figure : match
  if (block.closest(ELEMENT_EXCLUDE)) return null
  return block
}

/** 按 DOM 顺序列出可与鼠标路径一致批注的元素，figure 内的 img 归并到 figure。 */
export function annotatableElements(scope: HTMLElement): HTMLElement[] {
  const seen = new Set<HTMLElement>()
  const out: HTMLElement[] = []
  scope.querySelectorAll<HTMLElement>(ELEMENT_SELECTOR).forEach((candidate) => {
    const target = elementFromTarget(candidate, scope)
    if (!target || seen.has(target)) return
    seen.add(target)
    out.push(target)
  })
  return out
}

export function describeElement(
  el: HTMLElement,
  scope: HTMLElement,
  fallbackLabel = '',
): ElementAnchor | null {
  if (!scope.contains(el)) return null
  if (el.closest(ELEMENT_EXCLUDE)) return null
  const label = elementLabel(el) || fallbackLabel.trim() || el.tagName.toLowerCase()
  const selector: ElementSelector = {
    css: cssPath(el, scope),
    tag: el.tagName.toLowerCase(),
    fingerprint: elementFingerprint(el),
    label: label.slice(0, 200),
  }
  const src = imageSrc(el)
  const alt = imageAlt(el)
  if (src) selector.src = src
  if (alt) selector.alt = alt
  return {
    type: 'element',
    selector,
    section: findSection(scope, el),
  }
}

function matchesCss(scope: HTMLElement, el: Element, css: string): boolean {
  if (!css) return false
  try {
    return scope.querySelector(css) === el
  } catch {
    return false
  }
}

/**
 * 按 css / 指纹 / 图片属性 / 标签打分恢复元素。
 * 取最高分且 ≥3 分；CSS 路径或指纹单独命中即可恢复，其余信号用于消歧。
 */
export function resolveElement(scope: HTMLElement, selector: ElementSelector): HTMLElement | null {
  const tag = (selector.tag || '').trim().toLowerCase()
  let candidates: HTMLElement[]
  if (tag) {
    try {
      candidates = Array.from(scope.querySelectorAll<HTMLElement>(tag))
    } catch {
      candidates = Array.from(scope.querySelectorAll<HTMLElement>(ELEMENT_SELECTOR))
    }
  } else {
    candidates = Array.from(scope.querySelectorAll<HTMLElement>(ELEMENT_SELECTOR))
  }
  let best: HTMLElement | null = null
  let bestScore = 0
  for (const el of candidates) {
    if (!scope.contains(el) || el.closest(ELEMENT_EXCLUDE)) continue
    let score = 0
    if (matchesCss(scope, el, selector.css)) score += 3
    if (selector.fingerprint && elementFingerprint(el) === selector.fingerprint) score += 4
    if (selector.src && imageSrc(el) === selector.src) score += 2
    if (selector.alt && imageAlt(el) === selector.alt) score += 2
    if (selector.label && elementLabel(el) === selector.label) score += 1
    if (score > bestScore) {
      best = el
      bestScore = score
    }
  }
  return bestScore >= 3 ? best : null
}

export function resolveElementAnnotations(
  scope: HTMLElement,
  list: Annotation[],
  onOrphan: (id: number) => void,
): Map<number, HTMLElement> {
  const targets = new Map<number, HTMLElement>()
  for (const annotation of list) {
    if (!isElementAnchor(annotation.anchor)) continue
    const el = resolveElement(scope, annotation.anchor.selector)
    if (el) targets.set(annotation.id, el)
    else onOrphan(annotation.id)
  }
  return targets
}

export async function describeSelection(range: Range, scope: HTMLElement): Promise<Anchor | null> {
  const target = classifySelection(range, scope)
  if (!target) return null
  const dq: any = await import('dom-anchor-text-quote')
  const root = target.kind === 'code' ? target.block : scope
  let quote: { exact: string; prefix?: string; suffix?: string }
  try {
    quote = dq.fromRange(root, range)
  } catch {
    return null
  }
  if (!quote?.exact) return null
  const anchor: Anchor = {
    type: 'text',
    quote: {
      type: 'TextQuoteSelector',
      exact: quote.exact,
      prefix: quote.prefix || '',
      suffix: quote.suffix || '',
    },
    position: positionOfRange(range, root),
    section: findSection(scope, range.startContainer),
  }
  if (target.kind === 'code') {
    const rawText = target.block.textContent || ''
    const text = normalizeNewlines(rawText)
    const code: CodeContext = {
      blockIndex: target.blockIndex,
      language: detectLanguage(target.block),
      blockHash: hashText(text),
    }
    if (anchor.position) {
      const end = anchor.position.end
      const endsAtLineStart = rawText.slice(0, end).endsWith('\n')
      const lineEndOffset = endsAtLineStart ? Math.max(anchor.position.start, end - 1) : end
      code.lineStart = 1 + countNewlines(rawText.slice(0, anchor.position.start))
      code.lineEnd = 1 + countNewlines(rawText.slice(0, lineEndOffset))
    }
    anchor.code = code
  }
  return anchor
}

function resolveCodeBlock(scope: HTMLElement, code: CodeContext): HTMLElement | null {
  const blocks = preBlocks(scope)
  if (blocks.length === 0) return null
  const index = code.blockIndex
  if (code.blockHash) {
    const matches: number[] = []
    blocks.forEach((block, blockIndex) => {
      if (hashText(normalizeNewlines(block.textContent || '')) === code.blockHash) {
        matches.push(blockIndex)
      }
    })
    if (matches.length > 0) {
      // 相同内容的块哈希一致，只能靠记录的块下标消歧。
      if (matches.includes(index)) return blocks[index]
      if (Number.isInteger(index) && index >= 0) {
        let best = matches[0]
        for (const candidate of matches) {
          if (Math.abs(candidate - index) < Math.abs(best - index)) best = candidate
        }
        return blocks[best]
      }
      return blocks[matches[0]]
    }
  }
  if (Number.isInteger(index) && index >= 0 && index < blocks.length) return blocks[index]
  return null
}

function lastTextNode(node: Node): Text | null {
  if (node.nodeType === Node.TEXT_NODE) return node as Text
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  let last: Text | null = null
  let current = walker.nextNode()
  while (current) {
    last = current as Text
    current = walker.nextNode()
  }
  return last
}

/**
 * dom-anchor-text-position 在引用恰好结束于 root 文本末尾时，会把 end 落到迭代器
 * 之外并抛错。这里临时补一个零宽文本节点让定位完成，再把 end 收回到真实节点。
 */
function toRangeSafe(
  dq: any,
  root: HTMLElement,
  selector: Record<string, string>,
): Range | null {
  try {
    return dq.toRange(root, selector)
  } catch {
    /* fall through to sentinel retry */
  }
  const sentinel = document.createTextNode('\u200b')
  root.appendChild(sentinel)
  try {
    const range = dq.toRange(root, selector) as Range | null
    if (range && range.endContainer === sentinel) {
      const last = lastTextNode(sentinel.previousSibling ?? root)
      if (last) range.setEnd(last, last.length)
      else range.setEndBefore(sentinel)
    }
    return range
  } catch {
    return null
  } finally {
    sentinel.remove()
  }
}

export async function highlightAnnotations(
  scope: HTMLElement,
  list: Annotation[],
  onOrphan: (id: number) => void,
): Promise<() => void> {
  const cleanups: Array<() => void> = []
  if (list.length === 0) return () => {}

  const [{ highlightText }, dq]: any[] = await Promise.all([
    import('@apache-annotator/dom'),
    import('dom-anchor-text-quote'),
  ])

  for (const annotation of list) {
    if (isElementAnchor(annotation.anchor)) continue
    const quote = annotation.anchor?.quote
    if (!quote?.exact) {
      onOrphan(annotation.id)
      continue
    }
    const selector: Record<string, string> = { exact: quote.exact }
    if (quote.prefix) selector.prefix = quote.prefix
    if (quote.suffix) selector.suffix = quote.suffix

    const code = annotation.anchor?.code
    const root = code ? resolveCodeBlock(scope, code) : scope
    if (!root) {
      onOrphan(annotation.id)
      continue
    }

    let range: Range | null = null
    try {
      range = toRangeSafe(dq, root, selector)
    } catch (err) {
      console.warn('[zhupi] anchor match failed', annotation.id, err)
    }
    if (!range) {
      onOrphan(annotation.id)
      continue
    }
    try {
      cleanups.push(
        highlightText(range, 'mark', {
          class: 'annot-mark',
          'data-annotation-id': String(annotation.id),
          'data-kind': annotation.kind || 'note',
        }),
      )
    } catch (err) {
      console.warn('[zhupi] highlight failed', annotation.id, err)
      onOrphan(annotation.id)
    }
  }

  return () => {
    for (const cleanup of cleanups) {
      try {
        cleanup()
      } catch {
        /* ignore */
      }
    }
    try {
      scope.normalize()
    } catch {
      /* ignore */
    }
  }
}

export function sortByDocumentOrder(
  scope: HTMLElement,
  list: Annotation[],
  elementTargets?: Map<number, HTMLElement>,
): Annotation[] {
  const nodes = new Map<number, Node>()
  scope.querySelectorAll<HTMLElement>('mark.annot-mark').forEach((mark) => {
    const id = Number(mark.dataset.annotationId)
    if (id && !nodes.has(id)) nodes.set(id, mark)
  })
  if (elementTargets) {
    for (const [id, el] of elementTargets) {
      if (!nodes.has(id)) nodes.set(id, el)
    }
  }
  return [...list].sort((a, b) => {
    const an = nodes.get(a.id)
    const bn = nodes.get(b.id)
    if (!an && !bn) return a.id - b.id
    if (!an) return 1
    if (!bn) return -1
    if (an === bn) return a.id - b.id
    const relation = an.compareDocumentPosition(bn)
    if (relation & Node.DOCUMENT_POSITION_FOLLOWING) return -1
    if (relation & Node.DOCUMENT_POSITION_PRECEDING) return 1
    return a.id - b.id
  })
}
