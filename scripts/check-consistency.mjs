// Согласованность файлов проекта перед релизом: npm run lint:consistency
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const read = (file) => readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
const errors = []

const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
const root = lock.packages['']

// 1. package-lock.json соответствует package.json
if (lock.version !== pkg.version || root.version !== pkg.version) errors.push(`package-lock.json: версия ${lock.version}, в package.json ${pkg.version}`)
for (const section of ['dependencies', 'devDependencies']) {
  const own = pkg[section] ?? {}
  const locked = root[section] ?? {}
  for (const name of new Set([...Object.keys(own), ...Object.keys(locked)])) {
    if (own[name] !== locked[name]) errors.push(`package-lock.json: ${name} — ${locked[name] ?? 'нет'}, в package.json ${own[name] ?? 'нет'}`)
  }
}

// 2. Оба changelog описывают одни и те же версии, верхняя — текущая
const versions = (file) => [...read(file).matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\S+)/gm)].map((match) => `${match[1]} ${match[2]}`)
const en = versions('CHANGELOG.md')
const ru = versions('CHANGELOG.ru.md')
if (en.join() !== ru.join()) errors.push('CHANGELOG.md и CHANGELOG.ru.md: различаются версии или даты')
for (const [file, list] of [['CHANGELOG.md', en], ['CHANGELOG.ru.md', ru]]) {
  if (list[0]?.split(' ')[0] !== pkg.version) errors.push(`${file}: нет записи о версии ${pkg.version} в начале списка`)
}

// 3. Каждый файл стилей подключён в styles.css
const app = join('src', 'renderer', 'src', 'app')
const entry = read(join(app, 'styles.css'))
for (const file of readdirSync(join(app, 'styles'))) {
  if (file.endsWith('.css') && !entry.includes(`./styles/${basename(file)}`)) errors.push(`styles/${file}: не подключён в styles.css`)
}

// 4. У каждого документа с русской версией есть английская
for (const dir of ['.', 'docs']) {
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.ru.md')) continue
    const pair = join(dir, file.replace(/\.ru\.md$/, '.md'))
    // эти документы ведутся только на русском
    if (['auto-update-plan.ru.md', 'logic-chains.ru.md', 'release-checklist.ru.md'].includes(file)) continue
    if (!existsSync(pair)) errors.push(`${join(dir, file)}: нет английской версии ${pair}`)
  }
}

if (errors.length) {
  console.error(errors.map((error) => `✖ ${error}`).join('\n'))
  console.error(`\nНесоответствий: ${errors.length}`)
  process.exit(1)
}
console.log('✓ Несоответствий нет')
