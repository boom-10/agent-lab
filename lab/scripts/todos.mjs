#!/usr/bin/env node
/**
 * 列出所有练习里还没写的地方。
 *
 *   npm run todos          全部
 *   npm run todos 05       只看第 05 组（文件名含 "05" 的）
 *
 * 为什么要有这个：脚手架的 TODO 说明通常是一大段注释，
 * 真正要你改的那行（throw new Error('还没写') / ← 你写）单独看很难找。
 * 这个脚本把它们按文件排好，标出行号。
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const filter = process.argv[2] ?? ''

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

/**
 * 真正“要你填”的标记。
 * allowComment: 这个标记本来就写在注释里（占位块），不要过滤掉。
 */
const MARKERS = [
  { re: /throw new Error\(['"]还没写['"]\)/, tag: '空实现' },
  { re: /←\s*你写/, tag: '留空', allowComment: true },
  { re: /TODO [A-C] ·/, tag: '占位块', allowComment: true },
]

const rows = []
for (const file of walk(join(ROOT, 'exercises')).concat(walk(join(ROOT, 'web', 'src')))) {
  const rel = relative(ROOT, file)
  if (filter && !rel.includes(filter)) continue
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, i) => {
    const code = line.trim()
    const isComment = code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')
    for (const m of MARKERS) {
      if (!m.re.test(code)) continue
      // 注释里的说明文字不是待写项；带 allowComment 的占位块才算
      if (isComment && !m.allowComment) break
      rows.push({ file: rel, line: i + 1, tag: m.tag, text: code.slice(0, 72) })
      break
    }
  })
}

if (rows.length === 0) {
  console.log('\n  没有待写的空实现 —— 都写完了。\n')
  process.exit(0)
}

console.log()
let cur = ''
for (const r of rows) {
  if (r.file !== cur) {
    cur = r.file
    console.log(`  ${cur}`)
  }
  console.log(`    ${String(r.line).padStart(4)}  [${r.tag}]  ${r.text}`)
}
console.log(`\n  共 ${rows.length} 处。改完跑对应的 npm run ex:xxx 验证。\n`)
