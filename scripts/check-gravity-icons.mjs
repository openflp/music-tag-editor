// Проверяет, что все иконки, импортируемые в shared/ui/icons.tsx, есть в @gravity-ui/icons.
// Запуск: node scripts/check-gravity-icons.mjs
import { readFileSync } from 'node:fs'
import * as gravity from '@gravity-ui/icons'

const src = readFileSync(new URL('../src/renderer/src/shared/ui/icons.tsx', import.meta.url), 'utf8')
const block = src.match(/import \{([^}]+)\} from '@gravity-ui\/icons'/)?.[1] ?? ''
const used = block.split(',').map((s) => s.trim()).filter(Boolean)
const all = Object.keys(gravity)

const missing = used.filter((name) => !(name in gravity))
if (!missing.length) {
  console.log(`OK: все ${used.length} иконок найдены`)
  process.exit(0)
}
console.log(`Не найдено ${missing.length} из ${used.length}:\n`)
for (const name of missing) {
  const words = name.match(/[A-Z][a-z0-9]+/g) ?? [name]
  const near = all.filter((n) => words.some((w) => n.includes(w))).slice(0, 8)
  console.log(`  ${name}  →  похожие: ${near.join(', ') || '—'}`)
}
process.exit(1)
