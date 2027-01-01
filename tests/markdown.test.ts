import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown, safeLink, splitImage } from '@shared/markdown'

describe('markdown релиза', () => {
  it('разбирает заголовки, списки и код', () => {
    const blocks = parseMarkdown('## Новое\r\n- раз\r\n  - два\r\n\r\n```\r\nnpm i\r\n```\r\nтекст')
    expect(blocks.map((block) => block.type)).toEqual(['heading', 'list', 'code', 'paragraph'])
  })

  it('делает ссылки из Markdown и голых адресов', () => {
    const nodes = parseInline('[сайт](https://example.com/) и https://github.com/openflp/music-tag-editor/pull/12.')
    expect(nodes.map((node) => node.type)).toEqual(['link', 'text', 'link', 'text'])
    expect(nodes[2]).toEqual({ type: 'link', href: 'https://github.com/openflp/music-tag-editor/pull/12', children: [{ type: 'text', text: '#12' }] })
  })

  it('не открывает ничего, кроме https', () => {
    expect(safeLink('javascript:alert(1)')).toBeNull()
    expect(safeLink('file:///etc/passwd')).toBeNull()
    expect(safeLink('https://user:pass@example.com/')).toBeNull()
    expect(parseInline('[x](javascript:alert)')).toEqual([{ type: 'text', text: 'x' }])
  })

  it('не принимает подчёркивания в именах за курсив', () => {
    expect(parseInline('a_b_c и snake_case_name')).toEqual([{ type: 'text', text: 'a_b_c и snake_case_name' }])
  })

  it('берёт картинку только с GitHub', () => {
    const own = splitImage('a <img width="5" src="https://github.com/user-attachments/assets/1"> b')
    expect(own.image).toBe('https://github.com/user-attachments/assets/1')
    expect(own.text).toBe('a  b')
    expect(splitImage('![x](https://evil.example/p.png)').image).toBeNull()
  })
})
