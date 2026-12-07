/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  聊天面板 —— 第 0017 节的作品                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 *   # 终端 1（在 lab/ 下）
 *   npm run mock
 *   # 终端 2（在 lab/web/ 下）
 *   npm run dev        → http://localhost:5273
 *
 * 现在这个版本只做了「文字流式」这一条最基础的路。你的任务是把它补成
 * 一个真的 Agent 面板，三处 TODO：
 *
 *   TODO A  把 tool_call 显示成一张卡片（名字、参数、状态）
 *   TODO B  接上审批闸门：危险工具停下来等用户点按钮
 *   TODO C  停止按钮：把 AbortController 接到 UI 上
 *
 * 每个 TODO 的验收标准在下面注释里。做完之后这个页面就可以放进简历。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { streamChat, ToolCallAssembler, type AssembledToolCall } from './stream'
import { ApprovalGate, riskOf, type PendingCall } from './approval'

/** 一条消息。tool 卡片单独存，不塞进 content 字符串里（那样没法渲染按钮） */
type Msg =
  | { id: string; role: 'user'; content: string }
  | { id: string; role: 'assistant'; content: string; calls: AssembledToolCall[]; streaming: boolean }

const newId = () => Math.random().toString(36).slice(2, 9)

/** 给模型的工具说明书。TODO B 里把它一起发上去，模型才会返回 tool_calls */
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: '查询指定城市的天气',
      parameters: {
        type: 'object',
        properties: { city: { type: 'string', description: '城市名' } },
        required: ['city'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_file',
      description: '删除一个文件。危险，需要用户确认',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '文件路径' } },
        required: ['path'],
      },
    },
  },
]

/** 真的执行工具（假数据，不联网）。TODO B 执行完用它的返回值回灌给模型 */
function executeTool(name: string, args: Record<string, unknown>): string {
  if (name === 'get_weather') return `${String(args.city ?? '未知')}：晴，22°C`
  if (name === 'delete_file') return `已删除 ${String(args.path ?? '?')}`
  return `未知工具：${name}`
}

export function App() {
  const [input, setInput] = useState('北京今天天气怎么样？')
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [pending, setPending] = useState<PendingCall[]>([])
  // 是否把 tools 发给模型。默认关：这样先能看清「纯文字流式」，
  // 做 TODO A/B 时再打开。
  const [useTools, setUseTools] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const gateRef = useRef(new ApprovalGate())
  const listRef = useRef<HTMLDivElement>(null)

  // 新消息/新内容时滚到底
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [msgs])

  /** 审批闸门的状态同步到 React（闸门本身不是 React 状态，要手动搬） */
  const syncPending = useCallback(() => {
    setPending([...gateRef.current.pending.values()])
  }, [])

  const send = useCallback(async () => {
    const q = input.trim()
    if (!q || busy) return

    setErr('')
    setBusy(true)
    setInput('')

    const userMsg: Msg = { id: newId(), role: 'user', content: q }
    const asstId = newId()
    setMsgs((m) => [
      ...m,
      userMsg,
      { id: asstId, role: 'assistant', content: '', calls: [], streaming: true },
    ])

    const ac = new AbortController()
    abortRef.current = ac

    /** 局部更新这条 assistant 消息 */
    const patch = (fn: (m: Extract<Msg, { role: 'assistant' }>) => Partial<Msg>) =>
      setMsgs((prev) =>
        prev.map((m) => (m.id === asstId && m.role === 'assistant' ? { ...m, ...fn(m) } : m)),
      )

    try {
      // delay=45：让 mock 每块之间停 45ms，这样你能看到流式渲染的过程。
      // 真实 API 不用这个参数（它的速度由模型决定）。
      const res = await fetch('/api/chat/completions?delay=45', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ac.signal,
        body: JSON.stringify({
          model: 'deepseek-flash',
          stream: true,
          stream_options: { include_usage: true },
          messages: [{ role: 'user', content: q }],
          // 开关打开才传 tools；不传时模型只会回文字
          ...(useTools ? { tools: TOOLS } : {}),
        }),
      })

      const asm = new ToolCallAssembler()

      for await (const d of streamChat(res)) {
        if (d.type === 'text') {
          // ★ 每个 chunk 都 setState 一次会很卡。真实项目要用 requestAnimationFrame
          //   或缓冲累积；这里为了看清过程先直接拼。
          patch((m) => ({ content: m.content + d.text }))
        }

        if (d.type === 'tool_call') {
          asm.push(d)
          // 先把已拼出的调用显示出来（参数会边流边长）
          patch(() => ({ calls: asm.list() }))
        }

        if (d.type === 'done') {
          const calls = asm.list()
          patch(() => ({ calls, streaming: false }))

          if (d.finishReason === 'tool_calls' && calls.length > 0) {
            // ────────────────────────────────────────────────────────────
            //  TODO B · 审批 + 执行
            // ────────────────────────────────────────────────────────────
            //  验收标准：
            //   1. 每个 call 先过闸门：
            //        const decision = await gateRef.current.request({
            //          id: call.id, tool: call.name, args, risk: riskOf(call.name),
            //        })
            //        await 之前要 syncPending()，await 之后也要 syncPending()
            //   2. 只读工具不问用户（闸门内部已处理）
            //   3. 拒绝的话在界面上显示「已拒绝」，不要静默
            //   4. 允许的话真的执行工具，把结果作为下一条消息的输入再发一次请求
            //      （提示：第 3 章那个循环，消息形状换成 ReAct 或原生都行）
            //
            //  只做「显示 + 拒绝」，不做「执行回灌」也算及格；
            //  做完整的执行回灌才是这个作品的价值。
          }
        }

        if (d.type === 'error') setErr(d.message)
      }
    } catch (e) {
      // 用户主动取消：不算错误
      if ((e as Error).name === 'AbortError') {
        patch(() => ({ streaming: false }))
      } else {
        const m = String((e as Error)?.message ?? e)
        setErr(
          m === '还没写'
            ? '还没实现 —— 先完成 src/stream.ts 的 TODO 1、TODO 2，再来这个页面。'
            : m,
        )
        patch(() => ({ streaming: false }))
      }
    } finally {
      // 闸门可能还没实现（0016 的 TODO）。它不该让整个流程崩掉。
      try {
        gateRef.current.cancelAll()
      } catch {
        /* 还没写，忽略 */
      }
      syncPending()
      setBusy(false)
      abortRef.current = null
    }
  }, [input, busy, syncPending])

  /** TODO C · 停止按钮 */
  const stop = useCallback(() => {
    try {
      gateRef.current.cancelAll()
    } catch {
      /* 还没写，忽略 */
    }
    // 验收标准：
    //   1. 调 abortRef.current?.abort()
    //   2. 正在等审批的那些也要结束（gateRef.current.cancelAll()）
    //   3. 已收到的内容要保留，不要清空（第 0009 节讲过为什么）
    //   4. 界面上标记「已停止」，并且输入框恢复可用
  }, [])

  return (
    <div className="app">
      <div className="head">
        <h1>Agent 聊天面板</h1>
        <span className="tag">第 0017 节 · 作品</span>
      </div>
      <p className="hint">
        先跑 <code>npm run mock</code>（在 lab/ 下），再用这个页面。
        {busy ? ' 正在生成…' : ''}
      </p>

      <div ref={listRef} style={{ maxHeight: '62vh', overflowY: 'auto' }}>
        {msgs.length === 0 && <div className="empty">输入一个问题，回车发送</div>}

        {msgs.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            <div className="who">{m.role === 'user' ? '你' : '助手'}</div>
            <div className="bubble">
              {m.content}
              {m.role === 'assistant' && m.streaming && <span className="caret" />}
            </div>

            {/* ─────────────────────────────────────────────────────────────
             *  TODO A · 这里是工具卡片的插槽
             * ─────────────────────────────────────────────────────────────
             *  m.calls 是已经拼好的 tool_calls（结构见 stream.ts 的 AssembledToolCall）
             *  验收标准：
             *   1. 显示工具名 + 参数（参数是字符串，可以 JSON.parse 美化）
             *   2. 三种状态用不同颜色：等审批 / 已允许 / 已拒绝
             *   3. 参数还在流式增长时，卡片要跟着变（现在是边流边 patch 的）
             */}
          </div>
        ))}
      </div>

      {err && <div className="err">{err}</div>}

      <div className="composer">
        <div className="composer-inner">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void send()
              }
            }}
            placeholder="试试：北京今天天气怎么样？"
          />
          <label className="switch" title="打开后模型会返回 tool_calls（需要完成 TODO A/B）">
            <input type="checkbox" checked={useTools} onChange={(e) => setUseTools(e.target.checked)} />
            工具
          </label>
          {busy ? (
            <button onClick={stop} className="ghost">
              停止
            </button>
          ) : (
            <button onClick={() => void send()} className="primary">
              发送
            </button>
          )}
        </div>
        {pending.length > 0 && (
          <div className="todo">
            有 {pending.length} 个工具调用在等审批 —— 这是 TODO B 要渲染的地方
          </div>
        )}
      </div>
    </div>
  )
}
