#!/usr/bin/env node
/**
 * 模拟 DeepSeek API 服务器 —— 用来在没有真 key 的情况下验证参考实现。
 *
 * 严格按官方规范构造响应（字段名与格式来自 api-docs.deepseek.com，2026-11-02 核实）：
 *   - SSE: `data: {...}\n\n`，以 `data: [DONE]` 结束
 *   - stream_options.include_usage: true → 每个 chunk 都带 usage（除最后一个外都是 null）
 *   - 最后一个内容 chunk 同时带 finish_reason 和 usage（不单独发 usage-only chunk）
 *   - usage: prompt_tokens = prompt_cache_hit_tokens + prompt_cache_miss_tokens
 *   - tool_calls[].function.arguments 是【字符串】
 *   - finish_reason 取值: stop | length | content_filter | tool_calls | insufficient_system_resource | aborted
 *
 * 用法：
 *   node mock-server.mjs                 # 默认 39001 端口
 *   DEEPSEEK_BASE_URL=http://127.0.0.1:39001 node --env-file=.env 02-stream.ts
 *
 * 故意设置的难点（用来压力测试解析器）：
 *   ★ 会把一个 SSE 事件【从中间劈开】分两次 write —— 真实的 TCP 分包就是这样
 *   ★ 会插入跨包的多字节 UTF-8 字符
 */

import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PORT = Number(process.env.MOCK_PORT ?? 39001)

// 版本指纹 —— 用来识别「你连的是不是最新的 mock」。
// 改过这个文件，指纹就会变；如果启动后指纹没变，说明你跑的还是旧的。
const VERSION = (() => {
  const self = readFileSync(fileURLToPath(import.meta.url))
  let h = 0
  for (const b of self) h = (h * 31 + b) >>> 0
  return h.toString(16).padStart(8, '0')
})()


/** 把文本切成小块，模拟 token 流 */
function chunkText(text, size = 6) {
  const out = []
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size))
  return out
}

/**
 * 根据收到的消息条数构造回复 —— 让「追问 6（不带历史）」能被观察到。
 * 真实模型也是这个道理：它只能看到你发给它的东西。
 */
function mockReply(body, reactMode = false) {
  const msgs = body.messages ?? []
  if (reactMode) {
    // ReAct 文本协议：模型用自然语言输出 Thought / Action / Action Input，
    // 或者 Thought / Final Answer。响应里没有 tool_calls，全靠你解析文本。
    const hasObservation = msgs.some((m) => typeof m.content === 'string' && m.content.startsWith('Observation:'))
    if (!hasObservation) {
      return 'Thought: 我需要知道当地天气，先调用 get_weather。\n' +
             'Action: get_weather\n' +
             'Action Input: {"city": "Ada"}'
    }
    return 'Thought: 我已经拿到工具结果了，可以回答了。\n' +
           'Final Answer: Ada 今天晴，22°C，适合出门。'
  }
  const nonSystem = msgs.filter((m) => m.role !== 'system')
  if (nonSystem.length <= 1) {
    const last = nonSystem[0]?.content ?? ''
    return `【我只收到 1 条消息】你说的是「${String(last).slice(0, 20)}」。` +
           `我看不到之前的任何对话，所以如果这句是追问，我无法知道你在问什么。`
  }
  return `【我收到 ${nonSystem.length} 条消息】` +
         `我看到了完整对话，包括最前面那句「${String(nonSystem[0].content ?? '').slice(0, 20)}」。` +
         `所以我能理解你的追问。`
}

/**
 * 用【客户端声明的第一个工具】造一个 tool_call。
 *
 * 为什么这么做：学习者会被要求定义「自己的」工具，写死 greet 就跑不通了。
 * arguments 按该工具 schema 里 required 的字段生成占位值。
 */
let callSeq = 0
function pickToolCall(body, vary = false) {
  const fn = body.tools?.[0]?.function ?? { name: 'unknown', parameters: { properties: {} } }
  const required = fn.parameters?.required ?? Object.keys(fn.parameters?.properties ?? {})
  const args = {}
  callSeq++
  for (const k of required) {
    const type = fn.parameters?.properties?.[k]?.type ?? 'string'
    // vary=true 时字符串参数每次都不一样，用来测「最大步数」（不会触发重复检测）
    args[k] = type === 'number' || type === 'integer' ? 42 : type === 'boolean' ? true : vary ? `Ada${callSeq}` : 'Ada'
  }
  return {
    id: 'call_' + Math.random().toString(36).slice(2, 10),
    type: 'function',
    function: { name: fn.name, arguments: JSON.stringify(args) },
  }
}

function sseChunk(obj) {
  return `data: ${JSON.stringify(obj)}\n\n`
}

function base(id) {
  return { id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'deepseek-flash' }
}

const server = createServer(async (req, res) => {
  if (!req.url.includes('/chat/completions')) {
    res.writeHead(404).end('not found')
    return
  }

  // 读 body
  let raw = ''
  for await (const c of req) raw += c
  let body = {}
  try { body = JSON.parse(raw) } catch {}

  const auth = req.headers.authorization ?? ''
  console.log(`[mock] ${req.method} ${req.url}  stream=${!!body.stream}  tools=${body.tools?.length ?? 0}  msgs=${body.messages?.length ?? 0}`)

  // ─────────── 参数校验（复刻真实 API 的 400，用于练习「追问 7」）───────────
  const msgs = body.messages ?? []
  for (let i = 0; i < msgs.length; i++) {
    if (msgs[i].role !== 'tool') continue
    // 往前找最近的 assistant 消息，看它有没有 tool_calls
    const prev = msgs.slice(0, i).reverse().find((m) => m.role === 'assistant' && m.tool_calls?.length)
    if (!prev) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: {
        message: "Messages with role 'tool' must be a response to a preceding message with 'tool_calls' (request_id: mock)",
        type: 'invalid_request_error', param: null, code: 'invalid_request_error' } }))
      return
    }
    if (!prev.tool_calls.some((c) => c.id === msgs[i].tool_call_id)) {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: {
        message: `An assistant message with 'tool_calls' must be followed by tool messages responding to each 'tool_call_id', The following tool_call_ids did not have response messages: ${msgs[i].tool_call_id} (request_id: mock)`,
        type: 'invalid_request_error', param: null, code: 'invalid_request_error' } }))
      return
    }
  }

  const id = 'mock-' + Math.random().toString(36).slice(2, 10)
  const hasTools = Array.isArray(body.tools) && body.tools.length > 0
  // 第二轮：消息里已经有 role:"tool" 的结果 → 返回最终答案
  const hasToolResult = (body.messages ?? []).some((m) => m.role === 'tool')
  // ?loop=1 强制每一轮都返回 tool_calls，哪怕已经拿到了工具结果。
  // 用来复现「模型反复调同一个工具」的死循环，测最大步数和重复检测。
  const forceTool = new URL(req.url, 'http://127.0.0.1').searchParams.get('loop') === '1'
  // ?vary=1 让每次工具调用的参数都不同（配合 loop 测「最大步数」而不是「重复检测」）
  const varyTool = new URL(req.url, 'http://127.0.0.1').searchParams.get('vary') === '1'
  // ?react=1 让模型改用 ReAct 文本协议（Thought/Action/Observation），不返回 tool_calls
  const reactMode = new URL(req.url, 'http://127.0.0.1').searchParams.get('react') === '1'
  // ?delay=45 把每个 TCP 写之间的间隔从 8ms 改成 45ms。
  // 前端演示用：真实模型吐字要几秒，默认 8ms 太快，看不出「流式」的过程。
  const delayMs = Number(new URL(req.url, 'http://127.0.0.1').searchParams.get('delay') ?? 8)

  // ─────────── 非流式 ───────────
  if (!body.stream) {
    if (hasTools && (forceTool || !hasToolResult)) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        id, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'deepseek-flash',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [pickToolCall(body, varyTool)],
          },
          logprobs: null,
          finish_reason: 'tool_calls',
        }],
        usage: {
          prompt_tokens: 120, completion_tokens: 18, total_tokens: 138,
          prompt_tokens_details: { cached_tokens: 96 },
          prompt_cache_hit_tokens: 96, prompt_cache_miss_tokens: 24,
        },
        system_fingerprint: 'mock-fp',
      }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      id, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: 'deepseek-flash',
      choices: [{ index: 0, message: { role: 'assistant', content: mockReply(body, reactMode) }, logprobs: null, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 7, completion_tokens: 11, total_tokens: 18,
        prompt_tokens_details: { cached_tokens: 0 },
        prompt_cache_hit_tokens: 0, prompt_cache_miss_tokens: 7,
      },
      system_fingerprint: 'mock-fp',
    }))
    return
  }

  // ─────────── 流式 ───────────
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
  })

  const includeUsage = body.stream_options?.include_usage === true
  const pieces = []

  if (hasTools && (forceTool || !hasToolResult)) {
    // 工具调用流：先发一段文本，再发 tool_calls 增量
    pieces.push({ choices: [{ index: 0, delta: { role: 'assistant', content: '我来调用工具。' }, finish_reason: null }] })
    const tc = pickToolCall(body, varyTool)
    pieces.push({
      choices: [{
        index: 0,
        delta: { tool_calls: [{ index: 0, id: tc.id, type: 'function', function: { name: tc.function.name, arguments: '' } }] },
        finish_reason: null,
      }],
    })
    // arguments 分片下发（真实行为）—— 故意切碎，逼你把字符串拼接写对
    const argsStr = tc.function.arguments
    for (let i = 0; i < argsStr.length; i += 4) {
      const p = argsStr.slice(i, i + 4)
      pieces.push({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: p } }] }, finish_reason: null }] })
    }
  } else {
    const text = mockReply(body, reactMode)
    // ★ 首块只带 role、content 是空字符串 —— 真 API 就是这样（我实测过）。
    //   不这么做，学习者会在第一块就记 TTFT，养成错的习惯。
    pieces.push({ choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })
    for (const p of chunkText(text)) {
      pieces.push({ choices: [{ index: 0, delta: { content: p }, finish_reason: null }] })
    }
  }

  // 最后的内容 chunk：不带新内容 + 非 null finish_reason + usage
  const usage = {
    prompt_tokens: 120, completion_tokens: 24, total_tokens: 144,
    prompt_tokens_details: { cached_tokens: 96 },
    prompt_cache_hit_tokens: 96, prompt_cache_miss_tokens: 24,
  }
  pieces.push({
    choices: [{ index: 0, delta: {}, finish_reason: hasTools && (forceTool || !hasToolResult) ? 'tool_calls' : 'stop' }],
    usage,
  })

  // ★ 组装成一个完整字符串，然后【故意在事件中间劈开】分多次 write
  let payload = ''
  pieces.forEach((p, i) => {
    const withUsage = includeUsage ? { ...base(id), ...p, usage: i === pieces.length - 1 ? p.usage : null } : { ...base(id), ...p }
    payload += sseChunk(withUsage)
  })
  payload += 'data: [DONE]\n\n'

  // 切成不等长的小段，制造「事件跨 TCP 包」的情况
  const cuts = [37, 91, 150, 260, 400, 620, 900]
  let prev = 0
  const writes = []
  for (const c of cuts) { if (c < payload.length) { writes.push(payload.slice(prev, c)); prev = c } }
  writes.push(payload.slice(prev))

  for (const w of writes) {
    res.write(w)
    await new Promise((r) => setTimeout(r, delayMs))   // 模拟网络间隔（?delay= 可调）
  }
  res.end()
})

// 端口被占用时给人话，而不是 EADDRINUSE 堆栈。
// 这是这个 mock 最常被踩的坑：改了 mock 代码，旧进程还占着端口，
// 你以为在测新逻辑，其实测的是旧的。
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e
  console.error(`\n  ❌ 端口 ${PORT} 已经被占用了\n`)
  console.error(`     多半是你上一次 npm run mock 还在跑（同一个终端或另一个终端）。\n`)
  console.error(`     怎么办：`)
  console.error(`       ① 直接重跑 ${'`'}npm run mock${'`'} —— 它会先自动清掉旧进程`)
  console.error(`       ② 或者手动：${'`'}lsof -ti:${PORT} | xargs kill${'`'}\n`)
  console.error(`     ⚠️ 为什么必须重启：改了 mock-server.mjs 之后，`)
  console.error(`        旧进程用的还是旧代码，它不会自动重载。\n`)
  process.exit(1)
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[mock] 模拟 DeepSeek API 已启动: http://127.0.0.1:${PORT}`)
  console.log(`[mock] 版本指纹: ${VERSION}   ← 每次启动都会打印，改过代码后应该变`)
  console.log(`[mock] 用法: node run.mjs <文件>  （或 npm run ex:stream）`)
  console.log(`[mock] 按 Ctrl-C 退出`)
})
