#!/usr/bin/env node
/**
 * 自检 —— 不用改。
 *
 *   # 终端 1（在 lab/ 下）
 *   npm run mock
 *   # 终端 2（在 lab/web/ 下）
 *   npm run check
 *
 * 前 8 项是纯函数单测，不打网络；最后 2 项真的打本地 mock，验证整条链路。
 */

import { parseSSELines, ToolCallAssembler, streamChat } from './src/stream.ts'
import { ApprovalGate, riskOf } from './src/approval.ts'

const checks: { name: string; pass: boolean; detail: string }[] = []
const ok = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail })

// 还没写的友好提示
try {
  parseSSELines('data: {"a":1}\n\n')
} catch {
  console.log('\n  ⏳ 还没开始写 —— parseSSELines() 还抛「还没写」。')
  console.log('     写完再跑 npm run check。\n')
  process.exit(0)
}

/* ───── ① parseSSELines ───── */
try {
  const r = parseSSELines('data: {"a":1}\n\ndata: {"a":2}\n\n')
  ok('切出两个事件', r.events.length === 2, JSON.stringify(r.events))
  ok('没有残留', r.rest === '', JSON.stringify(r.rest))
} catch (e) {
  ok('切出两个事件', false, String((e as Error).message))
}

try {
  const r = parseSSELines('data: {"a":1}\n\ndata: {"a":2}')
  ok('半个事件留在 rest', r.events.length === 1 && r.rest === 'data: {"a":2}', JSON.stringify(r))
} catch (e) {
  ok('半个事件留在 rest', false, String((e as Error).message))
}

try {
  const r = parseSSELines('data: {"a":1}\n\ndata: [DONE]\n\n')
  ok('[DONE] 被丢掉', r.events.length === 1 && !r.events.includes('[DONE]'), JSON.stringify(r.events))
} catch (e) {
  ok('[DONE] 被丢掉', false, String((e as Error).message))
}

try {
  const r = parseSSELines('data: {"a":1}\r\n\r\ndata: {"a":2}\r\n\r\n')
  ok('能处理 \\r\\n', r.events.length === 2, JSON.stringify(r.events))
} catch (e) {
  ok('能处理 \\r\\n', false, String((e as Error).message))
}

/* ───── ② ToolCallAssembler ───── */
try {
  const asm = new ToolCallAssembler()
  // 真实分片，见 stream.ts 注释里的 7 个 chunk
  asm.push({ index: 0, id: 'call_jkcakevp', name: 'get_weather', argsFragment: '' })
  asm.push({ index: 0, argsFragment: '{"ci' })
  asm.push({ index: 0, argsFragment: 'ty":' })
  asm.push({ index: 0, argsFragment: '"Ada' })
  asm.push({ index: 0, argsFragment: '"}' })

  const list = asm.list()
  ok('拼成 1 条调用', list.length === 1, `length=${list.length}`)
  ok('id 只来一次也能记住', list[0]?.id === 'call_jkcakevp', String(list[0]?.id))
  ok('name 只来一次也能记住', list[0]?.name === 'get_weather', String(list[0]?.name))
  ok('arguments 拼对了', list[0]?.argsRaw === '{"city":"Ada"}', JSON.stringify(list[0]?.argsRaw))

  const p = asm.parseArgs(0)
  ok('拼出来的 JSON 能解析', p.ok ? p.args.city === 'Ada' : false, JSON.stringify(p))
} catch (e) {
  ok('拼成 1 条调用', false, String((e as Error).message))
}

try {
  // 两个工具交错到来，靠 index 分开
  const asm = new ToolCallAssembler()
  asm.push({ index: 0, id: 'a', name: 'get_weather', argsFragment: '{"ci' })
  asm.push({ index: 1, id: 'b', name: 'get_time', argsFragment: '{"z' })
  asm.push({ index: 0, argsFragment: 'ty":"Ada"}' })
  asm.push({ index: 1, argsFragment: 'one":"UTC"}' })
  const list = asm.list()
  ok('两条交错也能分开', list.length === 2, `length=${list.length}`)
  ok('index 0 拼对', list[0]?.argsRaw === '{"city":"Ada"}', JSON.stringify(list[0]?.argsRaw))
  ok('index 1 拼对', list[1]?.argsRaw === '{"zone":"UTC"}', JSON.stringify(list[1]?.argsRaw))
} catch (e) {
  ok('两条交错也能分开', false, String((e as Error).message))
}

/* ───── ③ 真的打 mock（整条链路）───── */
const BASE = process.env.LAB_API ?? 'http://127.0.0.1:39001'

async function post(body: unknown): Promise<Response> {
  return fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

try {
  const res = await post({
    model: 'deepseek-flash',
    stream: true,
    stream_options: { include_usage: true },
    messages: [{ role: 'user', content: '你好' }],
  })
  let text = ''
  let finish = ''
  let hasUsage = false
  for await (const d of streamChat(res)) {
    if (d.type === 'text') text += d.text
    if (d.type === 'done') {
      finish = d.finishReason
      hasUsage = !!d.usage
    }
    if (d.type === 'error') throw new Error(d.message)
  }
  ok('流式文本非空', text.length > 0, `${text.length} 字`)
  ok('拿到 finish_reason', finish === 'stop', finish)
  ok('拿到 usage', hasUsage, String(hasUsage))
} catch (e) {
  ok('流式文本非空', false, String((e as Error).message))
}

try {
  const res = await post({
    model: 'deepseek-flash',
    stream: true,
    messages: [{ role: 'user', content: '北京天气' }],
    tools: [
      {
        type: 'function',
        function: {
          name: 'get_weather',
          description: '查天气',
          parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
        },
      },
    ],
  })
  const asm = new ToolCallAssembler()
  let finish = ''
  for await (const d of streamChat(res)) {
    if (d.type === 'tool_call') asm.push(d)
    if (d.type === 'done') finish = d.finishReason
    if (d.type === 'error') throw new Error(d.message)
  }
  const list = asm.list()
  ok('流里收到 tool_call', list.length === 1, `length=${list.length}`)
  ok('finish 是 tool_calls', finish === 'tool_calls', finish)
  ok('流式拼出的参数合法', asm.parseArgs(0).ok === true, JSON.stringify(list[0]?.argsRaw))
} catch (e) {
  ok('流里收到 tool_call', false, String((e as Error).message))
}

/* ───── ④ 审批闸门（0016）───── */
// 这一段单独包 try/catch：0016 还没写时，不能让整个自检崩掉，
// 否则你看不到前面 SSE 部分的结果。
try {
  const gate = new ApprovalGate()

  // ① 只读的直接放行，不进 pending
  const readDecision = await gate.request({ id: 'c0', tool: 'get_weather', args: { city: 'Ada' }, risk: 'read' })
  ok('只读操作直接放行', readDecision === 'allow', readDecision)
  ok('只读操作不打扰用户', gate.pending.size === 0, `pending=${gate.pending.size}`)

  // ② 危险操作要挂起
  const p1 = gate.request({ id: 'c1', tool: 'delete_file', args: { path: 'a.txt' }, risk: 'irreversible' })
  const settled = await Promise.race([p1.then(() => 'resolved'), new Promise<string>((r) => setTimeout(() => r('pending'), 50))])
  ok('不可逆操作会挂起等人', settled === 'pending', settled)
  ok('挂起的调用能显示在 UI 上', gate.pending.get('c1')?.tool === 'delete_file', String(gate.pending.get('c1')?.tool))

  // ③ 用户点「允许」
  gate.resolve('c1', 'allow')
  ok('点允许后 Promise 得到 allow', (await p1) === 'allow', 'allow')

  // ④ 用户点「以后都允许」
  const p2 = gate.request({ id: 'c2', tool: 'write_file', args: { path: 'b.txt' }, risk: 'write' })
  gate.resolve('c2', 'always-allow')
  ok('always-allow 放行当前这次', (await p2) === 'always-allow', 'always-allow')
  ok('always-allow 记住工具名', gate.alwaysAllowed.has('write_file'), [...gate.alwaysAllowed].join(','))

  // ⑤ 停止时，挂起的都要结束（否则内存泄漏）
  const p3 = gate.request({ id: 'c3', tool: 'pay', args: { amount: 1 }, risk: 'irreversible' })
  const p4 = gate.request({ id: 'c4', tool: 'send_email', args: {}, risk: 'irreversible' })
  ok('停止前有两个在等', gate.pending.size === 2, `pending=${gate.pending.size}`)
  gate.cancelAll()
  const [d3, d4] = await Promise.all([p3, p4])
  ok('cancelAll 把所有挂起的都拒绝', d3 === 'deny' && d4 === 'deny', `${d3}/${d4}`)
  ok('cancelAll 清空 pending', gate.pending.size === 0, `pending=${gate.pending.size}`)

  // ⑥ 找不到 id 不要崩
  let threw = false
  try {
    gate.resolve('no-such-id', 'allow')
  } catch {
    threw = true
  }
  ok('resolve 未知 id 不抛错', threw === false, threw ? '抛了' : 'ok')

  // ⑦ 风险分级
  ok('风险分级：只读', riskOf('get_weather') === 'read', riskOf('get_weather'))
  ok('风险分级：可逆写', riskOf('write_file') === 'write', riskOf('write_file'))
  ok('风险分级：不可逆', riskOf('delete_file') === 'irreversible', riskOf('delete_file'))
} catch (e) {
  // 闸门还没实现：只报一条，不刷屏
  const msg = String((e as Error)?.message ?? e)
  ok('审批闸门（0016）', false, msg === '还没写' ? '还没写 —— 完成 src/approval.ts 的 TODO' : msg)
}

console.log('\n  ─────────── 自检 ───────────\n')
for (const c of checks) console.log(`  ${c.pass ? '✅' : '❌'} ${c.name}  —  ${c.detail}`)
const failed = checks.filter((c) => !c.pass).length
console.log()
if (failed === 0) {
  console.log('  🎉 全部通过。接下来（0017）把这两个函数接进 React。\n')
  process.exit(0)
}
console.log(`  ${failed} 项没过。先看注释里那 7 个真实 chunk。\n`)
process.exit(1)
