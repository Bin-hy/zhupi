import { escapeAttr, escapeHtml } from './html'

const TOKEN = '\u0000'
const FENCE = /```([^\n`]*)\n([\s\S]*?)```/g

/**
 * 渲染批注/评论的轻量富文本：支持围栏代码块、行内代码、粗体、斜体、删除线、链接与换行。
 * 先转义全部 HTML，再只放行白名单语法，因此不会执行用户输入的标签或脚本。
 */
export function renderRichText(raw: string): string {
  const tokens: string[] = []
  const stash = (html: string): string => `${TOKEN}${tokens.push(html) - 1}${TOKEN}`

  const input = String(raw).replace(/\u0000/g, '')
  let text = ''
  let last = 0
  FENCE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = FENCE.exec(input))) {
    text += input.slice(last, match.index)
    text += stash(renderCodeBlock(match[1], match[2]))
    last = match.index + match[0].length
  }
  text += input.slice(last)
  text = escapeHtml(text)

  text = text.replace(/`([^`\n]+)`/g, (_, code: string) => stash(`<code>${code}</code>`))

  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) =>
    stash(link(url, label)),
  )

  text = text.replace(/\bhttps?:\/\/[^\s<>"']+/g, (rawUrl: string) => {
    const trailing = rawUrl.match(/[.,;:!?)\]}，。；：！？、】》」』]+$/)?.[0] ?? ''
    const url = trailing ? rawUrl.slice(0, -trailing.length) : rawUrl
    return `${stash(link(url, url))}${trailing}`
  })

  text = text
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>')

  return text.replace(/\u0000(\d+)\u0000/g, (_, index: string) => tokens[Number(index)] ?? '')
}

function renderCodeBlock(rawLang: string, code: string): string {
  const lang = rawLang.trim().toLowerCase().replace(/[^a-z0-9+#.-]/g, '').slice(0, 20)
  const cls = lang ? ` class="language-${escapeAttr(lang)}"` : ''
  return `<pre class="annot-code"><code${cls}>${escapeHtml(code)}</code></pre>`
}

function link(url: string, label: string): string {
  const decoded = decodeEntities(url)
  const safe = /^https?:\/\//i.test(decoded) ? decoded : '#'
  return `<a href="${escapeAttr(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`
}

/** 文本先整体转义过，构造 href 前需要还原实体，避免 & 被二次转义。 */
function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}
