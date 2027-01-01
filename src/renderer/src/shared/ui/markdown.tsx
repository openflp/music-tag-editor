import { useMemo, type ReactNode } from 'react'
import { parseMarkdown, type Block, type Inline } from '@shared/markdown'

function inline(nodes: Inline[], open: (href: string) => void): ReactNode[] {
  return nodes.map((node, index) => {
    if (node.type === 'text') return node.text
    if (node.type === 'code') return <code key={index}>{node.text}</code>
    if (node.type === 'link') {
      return (
        <a
          key={index}
          href={node.href}
          onClick={(event) => {
            event.preventDefault()
            open(node.href)
          }}
        >
          {inline(node.children, open)}
        </a>
      )
    }
    const Tag = node.type
    return <Tag key={index}>{inline(node.children, open)}</Tag>
  })
}

function block(node: Block, index: number, open: (href: string) => void): ReactNode {
  if (node.type === 'rule') return <hr key={index} />
  if (node.type === 'code') return <pre key={index}>{node.text}</pre>
  if (node.type === 'list') {
    return (
      <ul key={index}>
        {node.items.map((item, at) => (
          <li key={at} data-depth={item.depth} data-marker={item.marker}>{inline(item.children, open)}</li>
        ))}
      </ul>
    )
  }
  if (node.type === 'heading') return <h3 key={index} data-level={node.level}>{inline(node.children, open)}</h3>
  if (node.type === 'quote') return <blockquote key={index}>{inline(node.children, open)}</blockquote>
  return <p key={index}>{inline(node.children, open)}</p>
}

/** Markdown без dangerouslySetInnerHTML. Ссылки открывает вызывающий: окно само никуда не переходит. */
export function Markdown({ source, onOpenLink }: { source: string; onOpenLink: (href: string) => void }) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return <>{blocks.map((node, index) => block(node, index, onOpenLink))}</>
}
