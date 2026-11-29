import { escapeAttr, escapeHtml } from './html'

const TOKEN = '\u0000'
const CHECKED = '☑'
const UNCHECKED = '☐'

type ListItem = {
  text: string[]
  task: boolean | null
  children: ListGroup[]
}

type ListGroup = {
  ordered: boolean
  start: number
  items: ListItem[]
}

type Alignment = 'left' | 'center' | 'right' | null

export function renderRichText(raw: string): string {
  const input = String(raw)
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
  return parseBlocks(input.split('\n')).join('\n')
}

function parseBlocks(lines: string[]): string[] {
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i += 1
      continue
    }

    const fence = line.match(/^ {0,3}```(.*)$/)
    if (fence && !fence[1].includes('`')) {
      const close = findFenceEnd(lines, i + 1)
      if (close !== -1) {
        out.push(renderCodeBlock(fence[1], lines.slice(i + 1, close).join('\n') + '\n'))
        i = close + 1
        continue
      }
    }

    const heading = line.match(/^ {0,3}(#{1,6})\s+(.*)$/)
    if (heading) {
      const text = heading[2].replace(/\s+#+\s*$/, '').trim()
      out.push(`<h${heading[1].length}>${renderInline(text)}</h${heading[1].length}>`)
      i += 1
      continue
    }

    if (isHr(line)) {
      out.push('<hr class="md-hr">')
      i += 1
      continue
    }

    if (/^ {0,3}>/.test(line)) {
      const quote: string[] = []
      while (i < lines.length) {
        const match = lines[i].match(/^ {0,3}> ?(.*)$/)
        if (!match) break
        quote.push(match[1])
        i += 1
      }
      const body = parseBlocks(quote).join('\n')
      out.push(`<blockquote class="md-quote">${body || '<p class="md-p"></p>'}</blockquote>`)
      continue
    }

    const align = i + 1 < lines.length ? tableAlignment(lines[i + 1]) : null
    if (align && line.includes('|')) {
      const header = normalizeCells(splitTableRow(line), align.length)
      const rows: string[][] = []
      i += 2
      while (i < lines.length) {
        const row = lines[i]
        if (!row.trim() || !row.includes('|')) break
        rows.push(normalizeCells(splitTableRow(row), align.length))
        i += 1
      }
      out.push(renderTable(header, rows, align))
      continue
    }

    if (matchListItem(line)) {
      const parsed = parseList(lines, i, matchListItem(line)!.indent)
      out.push(parsed.html)
      i = parsed.next
      continue
    }

    const paragraph: string[] = [line]
    i += 1
    while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines, i)) {
      paragraph.push(lines[i])
      i += 1
    }
    out.push(`<p class="md-p">${renderInline(paragraph.join('\n'))}</p>`)
  }
  return out
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index]
  if (/^ {0,3}```/.test(line)) return true
  if (/^ {0,3}#{1,6}\s+/.test(line)) return true
  if (isHr(line)) return true
  if (/^ {0,3}>/.test(line)) return true
  if (matchListItem(line)) return true
  if (index + 1 < lines.length && line.includes('|') && tableAlignment(lines[index + 1])) return true
  return false
}

function findFenceEnd(lines: string[], start: number): number {
  for (let i = start; i < lines.length; i += 1) {
    if (/^ {0,3}```+\s*$/.test(lines[i])) return i
  }
  return -1
}

function isHr(line: string): boolean {
  const stripped = line.trim()
  return /^(?:-\s*){3,}$/.test(stripped) || /^(?:\*\s*){3,}$/.test(stripped) || /^(?:_\s*){3,}$/.test(stripped)
}

function renderCodeBlock(rawLang: string, code: string): string {
  const lang = rawLang.trim().toLowerCase().replace(/[^a-z0-9+#.-]/g, '').slice(0, 20)
  const cls = lang ? ` class="language-${escapeAttr(lang)}"` : ''
  return `<pre class="annot-code"><code${cls}>${escapeHtml(code)}</code></pre>`
}

function matchListItem(
  line: string,
): { indent: number; ordered: boolean; start: number; text: string } | null {
  const match = line.match(/^([ \t]*)(?:([-*+])|(\d+)([.)]))[ \t]+(.*)$/)
  if (!match) return null
  const indent = match[1].replace(/\t/g, '    ').length
  const ordered = !!match[3]
  return {
    indent,
    ordered,
    start: ordered ? Number(match[3]) : 1,
    text: match[5],
  }
}

function leadingIndent(line: string): number {
  return (line.match(/^[ \t]*/)?.[0] || '').replace(/\t/g, '    ').length
}

function parseList(
  lines: string[],
  start: number,
  baseIndent: number,
): { html: string; next: number } {
  const parsed = parseListGroups(lines, start, baseIndent)
  return { html: parsed.groups.map(renderListGroup).join(''), next: parsed.next }
}

function parseListGroups(
  lines: string[],
  start: number,
  baseIndent: number,
): { groups: ListGroup[]; next: number } {
  const groups: ListGroup[] = []
  let i = start
  while (i < lines.length) {
    const first = matchListItem(lines[i])
    if (!first || first.indent !== baseIndent) break
    const ordered = first.ordered
    const group: ListGroup = { ordered, start: first.start, items: [] }
    while (i < lines.length) {
      const item = matchListItem(lines[i])
      if (!item || item.indent !== baseIndent || item.ordered !== ordered) break
      let task: boolean | null = null
      let text = item.text
      const taskMatch = text.match(/^\[([ xX])\]\s+(.*)$/)
      if (taskMatch) {
        task = taskMatch[1].toLowerCase() === 'x'
        text = taskMatch[2]
      }
      const parts = [text]
      i += 1
      while (i < lines.length) {
        if (lines[i].trim() === '') break
        if (matchListItem(lines[i])) break
        if (leadingIndent(lines[i]) <= baseIndent) break
        parts.push(lines[i].trim())
        i += 1
      }
      let children: ListGroup[] = []
      if (i < lines.length) {
        const nested = matchListItem(lines[i])
        if (nested && nested.indent > baseIndent) {
          const parsed = parseListGroups(lines, i, nested.indent)
          children = parsed.groups
          i = parsed.next
        }
      }
      group.items.push({ text: parts, task, children })
    }
    groups.push(group)
  }
  return { groups, next: i }
}

function renderListGroup(group: ListGroup): string {
  const tag = group.ordered ? 'ol' : 'ul'
  const start = group.ordered && group.start !== 1 ? ` start="${group.start}"` : ''
  const items = group.items
    .map((item) => {
      const check =
        item.task === null
          ? ''
          : `<span class="md-check" aria-hidden="true">${item.task ? CHECKED : UNCHECKED}</span> `
      const body = item.text.map((line) => renderInline(line)).join('<br>')
      const children = item.children.map(renderListGroup).join('')
      const cls = item.task === null ? '' : ' class="md-task"'
      return `<li${cls}>${check}${body}${children}</li>`
    })
    .join('')
  return `<${tag} class="md-list"${start}>${items}</${tag}>`
}

function tableAlignment(line: string): Alignment[] | null {
  if (!line.includes('|')) return null
  const cells = splitTableRow(line)
  if (cells.length === 0) return null
  const align: Alignment[] = []
  for (const cell of cells) {
    const value = cell.trim()
    if (!/^:?-{3,}:?$/.test(value)) return null
    const left = value.startsWith(':')
    const right = value.endsWith(':')
    align.push(left && right ? 'center' : right ? 'right' : left ? 'left' : null)
  }
  return align
}

function splitTableRow(line: string): string[] {
  let text = line.trim()
  if (text.startsWith('|')) text = text.slice(1)
  if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1)
  const cells: string[] = []
  let current = ''
  let escaped = false
  for (const char of text) {
    if (escaped) {
      current += char === '|' ? '|' : `\\${char}`
      escaped = false
    } else if (char === '\\') {
      escaped = true
    } else if (char === '|') {
      cells.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  if (escaped) current += '\\'
  cells.push(current.trim())
  return cells
}

function normalizeCells(cells: string[], count: number): string[] {
  const out = cells.slice(0, count)
  while (out.length < count) out.push('')
  return out
}

function renderTable(header: string[], rows: string[][], align: Alignment[]): string {
  const cell = (tag: 'th' | 'td', value: string, index: number) => {
    const cls = align[index] ? ` class="align-${align[index]}"` : ''
    return `<${tag}${cls}>${renderInline(value)}</${tag}>`
  }
  const head = header.map((value, index) => cell('th', value, index)).join('')
  const body = rows
    .map((row) => `<tr>${row.map((value, index) => cell('td', value, index)).join('')}</tr>`)
    .join('')
  return `<table class="md-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
}

function renderInline(input: string): string {
  const tokens: string[] = []
  const stash = (html: string): string => `${TOKEN}${tokens.push(html) - 1}${TOKEN}`

  let text = input
  text = text.replace(/`([^`\n]+)`/g, (_, code: string) => stash(`<code>${escapeHtml(code)}</code>`))
  text = text.replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (_, alt: string) =>
    alt ? stash(escapeHtml(alt)) : '',
  )
  text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label: string, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      return stash(
        `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`,
      )
    }
    return stash(escapeHtml(label))
  })
  text = text.replace(/\bhttps?:\/\/[^\s<>"']+/g, (rawUrl: string) => {
    const trailing = rawUrl.match(/[.,;:!?)\]}，。；：！？、】》」』]+$/)?.[0] ?? ''
    const url = trailing ? rawUrl.slice(0, -trailing.length) : rawUrl
    const label = escapeHtml(url)
    return `${stash(`<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`)}${trailing}`
  })

  text = escapeHtml(text)
  text = text
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^_\n]+)_(?=[^\w]|$)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>')

  return text.replace(/\u0000(\d+)\u0000/g, (_, index: string) => tokens[Number(index)] ?? '')
}
