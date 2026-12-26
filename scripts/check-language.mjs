// Проверка языкового пакета: node scripts/check-language.mjs <эталон.json> <перевод.json>
// Эталон — шаблон пакета, выгруженный из приложения (на ru или en).
import { readFileSync } from 'node:fs'

const [refFile, packFile] = process.argv.slice(2)
if (!refFile || !packFile) {
  console.error('Использование: node scripts/check-language.mjs <эталон.json> <перевод.json>')
  process.exit(2)
}
const load = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).strings
const ref = load(refFile)
const own = load(packFile)
const keys = Object.keys(ref).filter((key) => ref[key].trim())
const marks = (text) => (text.match(/\{\w+\}|%\w+%/g) ?? []).sort().join(' ')

const report = { 'Нет перевода': [], 'Совпадает с эталоном': [], 'Отличаются подстановки': [], 'Длиннее 800 знаков': [], 'Лишние ключи': [] }
let done = 0
for (const key of keys) {
  const text = typeof own[key] === 'string' ? own[key].trim() : ''
  if (!text) report['Нет перевода'].push(key)
  else if (text.length > 800) report['Длиннее 800 знаков'].push(key)
  else if (marks(text) !== marks(ref[key])) report['Отличаются подстановки'].push(key)
  else if (text === ref[key].trim()) report['Совпадает с эталоном'].push(key)
  else done += 1
}
report['Лишние ключи'] = Object.keys(own).filter((key) => !(key in ref))

for (const [title, list] of Object.entries(report)) {
  if (list.length) console.log(`\n${title} (${list.length}):\n  ${list.join('\n  ')}`)
}
console.log(`\nЗаполнено и прошло проверку: ${done} из ${keys.length} (${keys.length ? Math.floor((done / keys.length) * 100) : 0}%)`)
