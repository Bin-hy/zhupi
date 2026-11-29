import { describe, expect, it } from 'vitest'
import {
  annotatableElements,
  classifySelection,
  describeElement,
  describeSelection,
  elementFromTarget,
  highlightAnnotations,
  resolveElement,
  resolveElementAnnotations,
} from './anchor'
import type { Annotation, Anchor, TextAnchor } from './events'
import { isElementAnchor, isTextAnchor } from './events'

function textAnchor(anchor: Anchor | null): TextAnchor {
  if (!anchor || !isTextAnchor(anchor)) throw new Error('expected a text anchor')
  return anchor
}

function makeAnnotation(id: number, anchor: Annotation['anchor']): Annotation {
  const quoteExact = isTextAnchor(anchor)
    ? anchor.quote.exact
    : isElementAnchor(anchor)
      ? anchor.selector.label
      : ''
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

describe('anchor', () => {
  it('describes a selection and restores highlight', async () => {
    document.body.innerHTML = '<main><p>这是第一段可划线的正文，用于锚点测试。</p></main>'
    const root = document.querySelector('main') as HTMLElement
    const paragraph = root.querySelector('p') as HTMLElement
    const textNode = paragraph.firstChild as Text

    const range = document.createRange()
    range.setStart(textNode, 0)
    range.setEnd(textNode, 10)

    const anchor = textAnchor(await describeSelection(range, root))
    expect(anchor.quote.exact).toBe(textNode.data.slice(0, 10))
    expect(anchor.section).toBe('')

    const annotation = makeAnnotation(1, anchor)

    const orphans: number[] = []
    const cleanup = await highlightAnnotations(root, [annotation], (id) => orphans.push(id))
    expect(orphans).toEqual([])
    expect(root.querySelector('mark.annot-mark')?.textContent).toBe(anchor.quote.exact)
    expect(root.querySelector<HTMLElement>('mark.annot-mark')?.dataset.kind).toBe('note')

    cleanup()
    expect(root.querySelector('mark.annot-mark')).toBeNull()
  })

  it('describes and restores a selection inside one code block', async () => {
    document.body.innerHTML =
      '<main><pre><code class="language-ts">const a = 1;\nconst b = 2;\n</code></pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const codeText = (root.querySelector('code') as HTMLElement).firstChild as Text

    const range = document.createRange()
    range.setStart(codeText, 0)
    range.setEnd(codeText, 'const a = 1;'.length)

    const target = classifySelection(range, root)
    expect(target?.kind).toBe('code')

    const anchor = textAnchor(await describeSelection(range, root))
    expect(anchor.type).toBe('text')
    expect(anchor.quote.exact).toBe('const a = 1;')
    expect(anchor.code?.blockIndex).toBe(0)
    expect(anchor.code?.language).toBe('ts')
    expect(anchor.code?.lineStart).toBe(1)
    expect(anchor.code?.lineEnd).toBe(1)
    expect(anchor.code?.blockHash).toMatch(/^[0-9a-f]+$/)

    const orphans: number[] = []
    const cleanup = await highlightAnnotations(
      root,
      [makeAnnotation(2, anchor)],
      (id) => orphans.push(id),
    )
    expect(orphans).toEqual([])
    expect(root.querySelector('pre mark.annot-mark')?.textContent).toBe('const a = 1;')
    cleanup()
    expect(root.querySelector('mark.annot-mark')).toBeNull()
  })

  it('records line ranges for multi-line code selections', async () => {
    document.body.innerHTML =
      '<main><pre><code class="language-ts">const a = 1;\nconst b = 2;\nconst c = 3;\n</code></pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const codeText = (root.querySelector('code') as HTMLElement).firstChild as Text

    const range = document.createRange()
    range.setStart(codeText, 'const a = 1;\n'.length)
    range.setEnd(codeText, 'const a = 1;\nconst b = 2;\nconst c = 3;'.length)

    const anchor = textAnchor(await describeSelection(range, root))
    expect(anchor.code?.lineStart).toBe(2)
    expect(anchor.code?.lineEnd).toBe(3)
  })

  it('does not count a trailing newline as an extra line', async () => {
    document.body.innerHTML =
      '<main><pre><code class="language-ts">const a = 1;\nconst b = 2;\n</code></pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const codeText = (root.querySelector('code') as HTMLElement).firstChild as Text

    const range = document.createRange()
    range.setStart(codeText, 0)
    range.setEnd(codeText, 'const a = 1;\n'.length)

    const anchor = textAnchor(await describeSelection(range, root))
    expect(anchor.code?.lineStart).toBe(1)
    expect(anchor.code?.lineEnd).toBe(1)
  })

  it('uses the block hash when the block index moves', async () => {
    document.body.innerHTML =
      '<main><pre>old</pre><pre><code class="language-ts">const a = 1;</code></pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const target = root.querySelectorAll('pre')[1]
    const codeText = (target.querySelector('code') as HTMLElement).firstChild as Text

    const range = document.createRange()
    range.setStart(codeText, 0)
    range.setEnd(codeText, 'const a = 1;'.length)
    const anchor = textAnchor(await describeSelection(range, root))
    const moved = { ...anchor, code: { ...anchor.code!, blockIndex: 0 } }

    const orphans: number[] = []
    const cleanup = await highlightAnnotations(root, [makeAnnotation(4, moved)], (id) =>
      orphans.push(id),
    )
    expect(orphans).toEqual([])
    expect(target.querySelector('mark.annot-mark')?.textContent).toBe('const a = 1;')
    cleanup()
  })

  it('rejects selections spanning text and code', () => {
    document.body.innerHTML = '<main><p>正文</p><pre>const a = 1</pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const pText = (root.querySelector('p') as HTMLElement).firstChild as Text
    const preText = (root.querySelector('pre') as HTMLElement).firstChild as Text

    const range = document.createRange()
    range.setStart(pText, 0)
    range.setEnd(preText, 3)
    expect(classifySelection(range, root)).toBeNull()
  })

  it('rejects selections spanning two code blocks', () => {
    document.body.innerHTML = '<main><pre>one</pre><pre>two</pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const [first, second] = Array.from(root.querySelectorAll('pre')).map(
      (pre) => pre.firstChild as Text,
    )

    const range = document.createRange()
    range.setStart(first, 0)
    range.setEnd(second, 3)
    expect(classifySelection(range, root)).toBeNull()
  })

  it('highlights old anchors without type or code', async () => {
    document.body.innerHTML = '<main><p>旧数据仍然可以恢复高亮</p></main>'
    const root = document.querySelector('main') as HTMLElement
    const text = (root.querySelector('p') as HTMLElement).firstChild as Text

    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 3)

    const anchor = textAnchor(await describeSelection(range, root))
    const legacy = { quote: anchor.quote }
    const orphans: number[] = []
    const cleanup = await highlightAnnotations(
      root,
      [makeAnnotation(3, legacy as Annotation['anchor'])],
      (id) => orphans.push(id),
    )
    expect(orphans).toEqual([])
    expect(root.querySelector('mark.annot-mark')?.textContent).toBe('旧数据')
    cleanup()
  })

  it('describes a figure and resolves it after the page shifts', () => {
    document.body.innerHTML =
      '<main><h2>架构</h2><figure><img src="/a.png" alt="架构图"><figcaption>系统架构</figcaption></figure></main>'
    const root = document.querySelector('main') as HTMLElement
    const figure = root.querySelector('figure') as HTMLElement

    const target = elementFromTarget(figure.querySelector('img'), root)
    expect(target).toBe(figure)

    const anchor = describeElement(target!, root)!
    expect(anchor.type).toBe('element')
    expect(anchor.selector.tag).toBe('figure')
    expect(anchor.selector.label).toBe('系统架构')
    expect(anchor.selector.src).toBe('/a.png')
    expect(anchor.selector.alt).toBe('架构图')
    expect(anchor.section).toBe('架构')
    expect(resolveElement(root, anchor.selector)).toBe(figure)

    root.innerHTML =
      '<p>新增内容</p><figure><img src="/a.png" alt="架构图"><figcaption>系统架构</figcaption></figure>'
    const moved = root.querySelector('figure') as HTMLElement
    expect(moved).not.toBe(figure)
    expect(resolveElement(root, anchor.selector)).toBe(moved)
  })

  it('picks the best-scoring candidate when src and alt change', () => {
    document.body.innerHTML = `
      <main>
        <figure><img src="/a.png" alt="A"><figcaption>甲图</figcaption></figure>
        <figure><img src="/b.png" alt="B"><figcaption>乙图</figcaption></figure>
      </main>`
    const root = document.querySelector('main') as HTMLElement
    const second = root.querySelectorAll('figure')[1] as HTMLElement
    const anchor = describeElement(second, root)!

    // 内容与位置不变，但图片地址和 alt 被替换；decoy 抢占了同样的标签。
    root.innerHTML = `
      <main>
        <figure><img src="/x.png" alt="X"><figcaption>丙图</figcaption></figure>
        <figure><img src="/c.png" alt="C"><figcaption>乙图</figcaption></figure>
      </main>`
    const restored = root.querySelectorAll('figure')[1] as HTMLElement
    expect(restored).not.toBe(second)
    expect(resolveElement(root, anchor.selector)).toBe(restored)
  })

  it('enumerates annotatable elements once in document order', () => {
    document.body.innerHTML = `
      <main>
        <a href="#"><img src="/linked.png" alt="入口"></a>
        <figure><img src="/a.png" alt="架构"><figcaption>系统架构</figcaption></figure>
        <table><caption>数据表</caption></table>
        <pre>const a = 1</pre>
      </main>`
    const root = document.querySelector('main') as HTMLElement
    const list = annotatableElements(root)
    expect(list.map((el) => el.tagName.toLowerCase())).toEqual(['figure', 'table', 'pre'])
  })

  it('ignores elements inside links and reports unresolvable element anchors', () => {    document.body.innerHTML =
      '<main><a href="#"><img src="/a.png" alt="入口"></a><img src="/b.png" alt="配图"></main>'
    const root = document.querySelector('main') as HTMLElement
    const [linked, plain] = Array.from(root.querySelectorAll('img'))

    expect(elementFromTarget(linked, root)).toBeNull()
    const target = elementFromTarget(plain, root)
    expect(target).toBe(plain)

    const annotations: Annotation[] = [
      makeAnnotation(1, describeElement(plain, root)!),
      makeAnnotation(2, {
        type: 'element',
        selector: { css: '', tag: 'img', fingerprint: 'deadbeef', label: '缺失图片' },
      }),
    ]
    const orphans: number[] = []
    const targets = resolveElementAnnotations(root, annotations, (id) => orphans.push(id))
    expect(Array.from(targets.keys())).toEqual([1])
    expect(targets.get(1)).toBe(plain)
    expect(orphans).toEqual([2])
  })

  it('does not wrap element anchors in mark tags', async () => {
    document.body.innerHTML = '<main><img src="/a.png" alt="配图"></main>'
    const root = document.querySelector('main') as HTMLElement
    const img = root.querySelector('img') as HTMLElement
    const orphans: number[] = []

    const cleanup = await highlightAnnotations(
      root,
      [makeAnnotation(8, describeElement(img, root)!)],
      (id) => orphans.push(id),
    )
    expect(orphans).toEqual([])
    expect(root.querySelector('mark')).toBeNull()
    cleanup()
  })

  it('counts lines with CRLF and tabs', async () => {
    document.body.innerHTML = '<main><pre></pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const pre = root.querySelector('pre') as HTMLElement
    pre.textContent = 'const a = 1;\r\n\tconst b = 2;\r\n'
    const text = pre.firstChild as Text

    const range = document.createRange()
    const start = text.data.indexOf('const b')
    range.setStart(text, start)
    range.setEnd(text, start + 'const b = 2;'.length)

    const anchor = textAnchor(await describeSelection(range, root))
    expect(anchor.code?.lineStart).toBe(2)
    expect(anchor.code?.lineEnd).toBe(2)
    expect(anchor.quote.exact).toBe('const b = 2;')
  })

  it('restores the intended repeated fragment', async () => {
    document.body.innerHTML = '<main><p>重复的句子。</p><p>重复的句子。</p></main>'
    const root = document.querySelector('main') as HTMLElement
    const second = root.querySelectorAll('p')[1]
    const text = second.firstChild as Text

    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 3)

    const anchor = textAnchor(await describeSelection(range, root))
    const orphans: number[] = []
    const cleanup = await highlightAnnotations(root, [makeAnnotation(6, anchor)], (id) => orphans.push(id))
    expect(orphans).toEqual([])
    const marks = Array.from(root.querySelectorAll('mark.annot-mark'))
    expect(marks).toHaveLength(1)
    expect(marks[0].closest('p')).toBe(second)
    cleanup()
  })

  it('restores a duplicate code block at the recorded index', async () => {
    document.body.innerHTML = '<main><pre>const a = 1;</pre><pre>const a = 1;</pre></main>'
    const root = document.querySelector('main') as HTMLElement
    const blocks = Array.from(root.querySelectorAll('pre'))
    const text = blocks[1].firstChild as Text

    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 'const a = 1;'.length)

    const anchor = textAnchor(await describeSelection(range, root))
    expect(anchor.code?.blockIndex).toBe(1)

    const orphans: number[] = []
    const cleanup = await highlightAnnotations(root, [makeAnnotation(9, anchor)], (id) =>
      orphans.push(id),
    )
    expect(orphans).toEqual([])
    expect(blocks[1].querySelector('mark.annot-mark')?.textContent).toBe('const a = 1;')
    expect(blocks[0].querySelector('mark.annot-mark')).toBeNull()
    cleanup()
  })
})
