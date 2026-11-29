import { describe, expect, it } from 'vitest'
import { renderRichText } from './rich'

describe('renderRichText', () => {
  it('escapes raw html', () => {
    expect(renderRichText('<img src=x onerror=alert(1)>')).toBe(
      '<p class="md-p">&lt;img src=x onerror=alert(1)&gt;</p>',
    )
  })

  it('renders inline code, bold, italic and strikethrough', () => {
    expect(renderRichText('**重点** 与 `code` 以及 *斜体* ~~删除~~')).toBe(
      '<p class="md-p"><strong>重点</strong> 与 <code>code</code> 以及 <em>斜体</em> <del>删除</del></p>',
    )
  })

  it('renders markdown and bare links safely', () => {
    const html = renderRichText('见 [文档](https://example.com/a?b=1) 或 https://example.com/x。')
    expect(html).toContain('<a href="https://example.com/a?b=1" target="_blank" rel="noopener noreferrer">文档</a>')
    expect(html).toContain('<a href="https://example.com/x" target="_blank" rel="noopener noreferrer">https://example.com/x</a>')
    expect(html).toContain('。')
  })

  it('does not link non-http schemes', () => {
    const html = renderRichText('[x](javascript:alert(1))')
    expect(html).not.toContain('<a')
    expect(html).toContain('x')
  })

  it('keeps query ampersands intact in links', () => {
    const html = renderRichText('https://example.com/a?b=1&c=2')
    expect(html).toContain('href="https://example.com/a?b=1&amp;c=2"')
  })

  it('keeps link labels escaped', () => {
    expect(renderRichText('[<b>x</b>](https://example.com)')).toContain('&lt;b&gt;x&lt;/b&gt;')
  })

  it('converts newlines to br inside a paragraph', () => {
    expect(renderRichText('a\nb')).toBe('<p class="md-p">a<br>b</p>')
  })

  it('does not format inside code spans', () => {
    expect(renderRichText('`**not bold**`')).toBe('<p class="md-p"><code>**not bold**</code></p>')
  })

  it('renders headings and horizontal rules', () => {
    const html = renderRichText('# 一级\n\n### 三级 ###\n\n---')
    expect(html).toContain('<h1>一级</h1>')
    expect(html).toContain('<h3>三级</h3>')
    expect(html).toContain('<hr class="md-hr">')
  })

  it('renders nested unordered and ordered lists', () => {
    const html = renderRichText('- 一级\n  - 二级\n    - 三级\n- 另一个\n\n3. 三\n4. 四')
    expect(html).toContain('<ul class="md-list"><li>一级<ul class="md-list"><li>二级<ul class="md-list"><li>三级</li></ul></li></ul></li><li>另一个</li></ul>')
    expect(html).toContain('<ol class="md-list" start="3"><li>三</li><li>四</li></ol>')
  })

  it('renders task lists', () => {
    const html = renderRichText('- [ ] 未完成\n- [x] 完成')
    expect(html).toContain('<li class="md-task"><span class="md-check" aria-hidden="true">☐</span> 未完成</li>')
    expect(html).toContain('<span class="md-check" aria-hidden="true">☑</span> 完成')
  })

  it('renders blockquotes with nested blocks', () => {
    const html = renderRichText('> 引用\n> - 项目')
    expect(html).toContain('<blockquote class="md-quote">')
    expect(html).toContain('<ul class="md-list"><li>项目</li></ul>')
  })

  it('renders tables with alignment and escaped pipes', () => {
    const html = renderRichText('| 名称 | 值 \\| 备注 |\n| :--- | ---: |\n| A | 1 |')
    expect(html).toContain('<table class="md-table">')
    expect(html).toContain('<th class="align-left">名称</th>')
    expect(html).toContain('<th class="align-right">值 | 备注</th>')
    expect(html).toContain('<td class="align-left">A</td>')
    expect(html).toContain('<td class="align-right">1</td>')
  })

  it('escapes html inside tables and code blocks', () => {
    expect(renderRichText('| <b> |\n| --- |\n| <script> |')).toContain('&lt;b&gt;')
    expect(renderRichText('```\n<script>alert(1)</script>\n```')).toBe(
      '<pre class="annot-code"><code>&lt;script&gt;alert(1)&lt;/script&gt;\n</code></pre>',
    )
  })

  it('does not render images and keeps alt text only', () => {
    const html = renderRichText('![追踪图](https://tracker.example/x.png)')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('tracker.example')
    expect(html).toContain('追踪图')
  })

  it('renders fenced code without inline formatting', () => {
    const html = renderRichText('```ts\nconst a = "**x**"\n```')
    expect(html).toBe(
      '<pre class="annot-code"><code class="language-ts">const a = &quot;**x**&quot;\n</code></pre>',
    )
    expect(html).not.toContain('<strong>')
  })

  it('sanitizes fenced code language', () => {
    expect(renderRichText('```ts"><img\nx\n```')).toContain('<code class="language-tsimg">')
  })

  it('keeps unclosed fences as text', () => {
    const html = renderRichText('```ts\nconst a = 1')
    expect(html).not.toContain('<pre')
    expect(html).toContain('```ts')
  })
})
