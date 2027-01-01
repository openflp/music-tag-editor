// Разбор Markdown из описания релиза в дерево блоков. HTML из текста не исполняется:
// дерево рисуется обычными React-элементами, а ссылки разрешены только https.

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] }

export interface ListItem {
  depth: number
  marker: string
  children: Inline[]
}

export type Block =
  | { type: 'heading'; level: number; children: Inline[] }
  | { type: 'paragraph' | 'quote'; children: Inline[] }
  | { type: 'list'; items: ListItem[] }
  | { type: 'code'; text: string }
  | { type: 'rule' }

/** Адрес, который можно отдать в браузер: только https и без логина в адресе. */
export function safeLink(value: string): string | null {
  if (value.length > 2000) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

const IMAGE_HOSTS = /^(?:github\.com|[a-z0-9-]+\.githubusercontent\.com)$/

/** Картинка из описания: только с GitHub, эти же адреса разрешены в CSP. */
export function releaseImage(value: string): string | null {
  const url = safeLink(value)
  return url && IMAGE_HOSTS.test(new URL(url).hostname) ? url : null
}

const IMAGE = /!\[[^\]\n]*\]\(\s*([^)\s]+)[^)\n]*\)|<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi

/** Первая картинка описания идёт в шапку окна и из текста убирается. */
export function splitImage(markdown: string): { image: string | null; text: string } {
  for (const match of markdown.matchAll(IMAGE)) {
    const image = releaseImage(match[1] ?? match[2] ?? '')
    if (!image) continue
    return { image, text: markdown.slice(0, match.index) + markdown.slice(match.index + match[0].length) }
  }
  return { image: null, text: markdown }
}

/** Остальные картинки становятся ссылками, прочий HTML убирается. */
function clean(markdown: string): string {
  return markdown
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(IMAGE, (_all, first: string | undefined, second: string | undefined) => `<${first ?? second}>`)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?=[\s/>])[^>\n]*>/g, '')
}

const TOKEN = /`([^`\n]+)`|\[((?:[^\[\]\n]|\[[^\]\n]*\])*)\]\(\s*([^)\s]+)[^)\n]*\)|<(https:\/\/[^\s<>]+)>|(https:\/\/[^\s<>()\[\]"'`]+[^\s<>()\[\]"'`.,:;!?*_~])|(\*\*|__)(?=\S)([\s\S]*?\S)\6|~~(?=\S)([\s\S]*?\S)~~|(?<![\p{L}\p{N}*_])([*_])(?=[^\s*_])([^\n]*?[^\s*_])\9(?![\p{L}\p{N}*_])/gu

/** Длинные адреса GitHub показывает коротко: #12 и v0.1.2...v0.1.3. */
function linkLabel(href: string): string {
  const short = /^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:(?:pull|issues)\/(\d+)|compare\/([^?#]+))$/.exec(href)
  if (short?.[1]) return `#${short[1]}`
  return short?.[2] ?? href
}

export function parseInline(source: string, depth = 0): Inline[] {
  if (depth > 4) return [{ type: 'text', text: source }]
  const out: Inline[] = []
  const push = (text: string) => {
    if (!text) return
    const last = out[out.length - 1]
    if (last?.type === 'text') last.text += text
    else out.push({ type: 'text', text })
  }
  let from = 0
  for (const match of source.matchAll(TOKEN)) {
    push(source.slice(from, match.index))
    from = match.index + match[0].length
    const [all, code, label, target, angle, bare, , strong, del, , em] = match
    if (code !== undefined) out.push({ type: 'code', text: code })
    else if (target !== undefined) {
      const href = safeLink(target)
      const children = parseInline(label || target, depth + 1)
      if (href) out.push({ type: 'link', href, children })
      else out.push(...children)
    } else if (angle !== undefined || bare !== undefined) {
      const raw = angle ?? bare ?? ''
      const href = safeLink(raw)
      if (href) out.push({ type: 'link', href, children: [{ type: 'text', text: linkLabel(raw) }] })
      else push(all)
    } else if (strong !== undefined) out.push({ type: 'strong', children: parseInline(strong, depth + 1) })
    else if (del !== undefined) out.push({ type: 'del', children: parseInline(del, depth + 1) })
    else out.push({ type: 'em', children: parseInline(em ?? '', depth + 1) })
  }
  push(source.slice(from))
  return out
}

export function parseMarkdown(markdown: string): Block[] {
  const blocks: Block[] = []
  let text: string[] = []
  let quote: string[] = []
  let items: { depth: number; marker: string; text: string }[] = []
  let code: string[] | null = null

  const flush = () => {
    if (text.length) blocks.push({ type: 'paragraph', children: parseInline(text.join('\n')) })
    if (quote.length) blocks.push({ type: 'quote', children: parseInline(quote.join('\n')) })
    if (items.length) blocks.push({ type: 'list', items: items.map((item) => ({ depth: item.depth, marker: item.marker, children: parseInline(item.text) })) })
    text = []
    quote = []
    items = []
  }

  for (const line of clean(markdown).split('\n')) {
    if (/^\s*```/.test(line)) {
      if (code) {
        blocks.push({ type: 'code', text: code.join('\n') })
        code = null
      } else {
        flush()
        code = []
      }
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    const heading = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(line)
    const item = /^([ \t]*)([-*+]|\d{1,3}[.)])[ \t]+(.*)$/.exec(line)
    const quoted = /^ {0,3}>[ \t]?(.*)$/.exec(line)
    if (!line.trim()) flush()
    else if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) {
      flush()
      blocks.push({ type: 'rule' })
    } else if (heading) {
      flush()
      blocks.push({ type: 'heading', level: heading[1]!.length, children: parseInline(heading[2]!.trim()) })
    } else if (item) {
      if (text.length || quote.length) flush()
      const marker = /\d/.test(item[2]!) ? item[2]! : '•'
      items.push({ depth: Math.min(3, Math.floor(item[1]!.length / 2)), marker, text: item[3]! })
    } else if (quoted) {
      if (text.length || items.length) flush()
      quote.push(quoted[1]!)
    } else if (items.length && /^[ \t]/.test(line)) items[items.length - 1]!.text += `\n${line.trim()}`
    else {
      if (items.length || quote.length) flush()
      text.push(line)
    }
  }
  if (code) blocks.push({ type: 'code', text: code.join('\n') })
  flush()
  return blocks
}
