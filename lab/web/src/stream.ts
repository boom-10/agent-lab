/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  SSE 解析 + tool_call 拼装                                                ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * 这一页是第 0015 节的全部内容。两个 TODO，都是纯函数，可以单独测。
 *
 *   TODO 1  parseSSELines()      把一块文本切成若干完整事件
 *   TODO 2  ToolCallAssembler.push()  把分片的 tool_call 拼回完整的一条
 *
 * 为什么不用 EventSource？
 *   EventSource 只能发 GET，而 /chat/completions 是 POST，还要带 body。
 *   所以浏览器里只能 fetch + 自己读 ReadableStream。
 *
 * ── 你会怎么用它 ──
 *
 *   const res = await fetch('/api/chat/completions', { method:'POST', body: ... })
 *   for await (const delta of streamChat(res)) {
 *     if (delta.type === 'text') setText(t => t + delta.text)
 *     if (delta.type === 'tool_call') asm.push(delta)
 *   }
 *   const calls = asm.list()   // [{ index:0, id:'call_abc', name:'get_weather', argsRaw:'{"city":"Ada"}' }]
 */

/* ══════════════════════════════════════════════════════════════════════════
 *  TODO 1 · 把一块文本切成完整事件
 * ══════════════════════════════════════════════════════════════════════════
 *
 * SSE 的规则：**一个事件 = 若干行，以空行结束**，内容行以 "data: " 开头。
 * 网络是乱序切块的，所以你拿到的 buffer 可能：
 *   · 含 1 个完整事件
 *   · 含 3 个完整事件
 *   · 只有半个事件（剩下的下次再拼）
 *   · 完整事件 + 半个事件
 *
 * 输入输出（三个真实例子）：
 *
 *   ① buffer = 'data: {"a":1}\n\ndata: {"a":2}\n\n'
 *      → { events: ['{"a":1}', '{"a":2}'], rest: '' }
 *
 *   ② buffer = 'data: {"a":1}\n\ndata: {"a":2}'
 *      → { events: ['{"a":1}'], rest: 'data: {"a":2}' }     ← 半个留在 rest
 *
 *   ③ buffer = 'data: {"a":1}\n\ndata: [DONE]\n\n'
 *      → { events: ['{"a":1}'], rest: '' }                   ← [DONE] 不要收进 events
 *
 * 规则：
 *   · **先把 '\r\n' 统一成 '\n'**，再按 '\n\n' 切
 *     ★ 这一步不能省：'\r\n\r\n' 里面根本没有 '\n\n' 这个子串，
 *       不先统一就一个事件都切不出来（我的第一版就错在这里，被自检抓出来了）
 *   · 切完最后一段是 rest（可能不完整）
 *   · 每段 trim，空段丢弃
 *   · 去掉 "data:" 前缀（注意是 5 个字符，不是 6）
 *   · 结果等于 '[DONE]' 的**丢弃**（它不是 JSON）
 *
 * ★ 最容易错的一点：split 出来的**最后一段可能是半截**。
 *
 *   'data: {"a":1}\n\ndata: {"a":2}'.split('\n\n')
 *     → ['data: {"a":1}', 'data: {"a":2}']
 *                          ↑ 这一段还没收到结尾的空行，是半截
 *
 *   如果你遍历所有段（包括最后一段），这一段的 JSON 会**同时**出现在
 *   events 和 rest 里：
 *     · 界面上同一句话重复出现
 *     · 半截 JSON 解析失败（会被 streamChat 静默跳过）
 *
 *   正确做法：**先把最后一段 pop 出来当 rest**，只遍历剩下的完整段。
 *
 *     const rest = parts.pop() ?? ''
 *     for (const raw of parts) { ... }        ← 只遍历确定完整的
 *
 *   自检第 3 项（"半个事件留在 rest"）就是抓这个的。
 *
 * 还没写时请 throw new Error('还没写')。
 */
export function parseSSELines(buffer: string): {
  events: string[];
  rest: string;
} {
  buffer = buffer.replace(/\r\n/g, "\n");
  const parts = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = parts.pop() ?? ""; // ← 关键：最后一段摘出去，不进 events
  const events: string[] = [];

  for (const raw of parts) {
    // ← 只遍历确定完整的
    const line = raw.trim();
    if (!line || !line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    events.push(payload);
  }
  return { events, rest };
}

/* ══════════════════════════════════════════════════════════════════════════
 *  TODO 2 · ToolCallAssembler.push()  —— 拼接累加器
 * ══════════════════════════════════════════════════════════════════════════
 *
 * ── 先搞清楚这个类是干什么的 ──
 *
 * 它就是一张表（this.map，已经建好了）：**index → 一条调用**。
 *
 *   第 1 个工具调用存成 map[0]，第 2 个存成 map[1]，以此类推。
 *
 * 每个格子里装一个 AssembledToolCall：
 *
 *   { index: 0, id: '', name: '', argsRaw: '' }
 *     ↑要放进 key     ↑这些是一点一点填进来的
 *
 * push() 的活儿：拿到一个碎片，把该填的格子里该改的字段改掉。
 *
 * ── 每次 push 之后，map 应该长什么样（真实分片序列）──
 *
 *   初始 map = {}
 *
 *   ① push({ index:0, id:'call_jkca', name:'get_weather', argsFragment:'' })
 *      → { 0: { index:0, id:'call_jkca', name:'get_weather', argsRaw:'' } }
 *          ↑ 格子不存在，所以先新建一个空壳，再把 id/name 填进去
 *
 *   ② push({ index:0, argsFragment:'{"ci' })
 *      → { 0: { ..., argsRaw:'{"ci' } }
 *          ↑ 格子已存在，只追加 argsRaw；id/name 没传，保持原样
 *
 *   ③ push({ index:0, argsFragment:'ty":' })
 *      → { 0: { ..., argsRaw:'{"city":' } }
 *
 *   ④ push({ index:0, argsFragment:'"Ada' })
 *      → { 0: { ..., argsRaw:'{"city":"Ada' } }
 *
 *   ⑤ push({ index:0, argsFragment:'"}' })
 *      → { 0: { ..., argsRaw:'{"city":"Ada"}' } }
 *
 *   最后 list() 返回：
 *      [{ index:0, id:'call_jkca', name:'get_weather', argsRaw:'{"city":"Ada"}' }]
 *
 * ── 规律只有两条 ──
 *
 *   · id 和 name：**有就覆盖，没有就跳过**
 *     （它们只在第一块出现；后面块里没有，不能覆盖成 undefined）
 *
 *   · argsFragment：**有就追加到 argsRaw 后面**（+=），不是覆盖
 *     （每块只是一小段，覆盖的话最后只剩 '"}'）
 *
 * ── 所以代码就四步 ──
 *
 *   1. 按 fragment.index 从 this.map 里取；取不到就新建一个空壳塞回去
 *      （空壳：{ index: fragment.index, id: '', name: '', argsRaw: '' }）
 *   2. if (fragment.id)  当前.id = fragment.id
 *   3. if (fragment.name)  当前.name = fragment.name
 *   4. if (fragment.argsFragment)  当前.argsRaw += fragment.argsFragment
 *
 * 三个 if 都不能省。省了第 2、3 个，id 和 name 就是空字符串；
 * 省了 if 判断直接用 +=，会把 'undefined' 拼进字符串里。
 *
 * ── 自检会验什么 ──
 *
 *   "拼成 1 条调用"      → list().length === 1
 *   "id 只来一次也能记住" → list()[0].id === 'call_jkcakevp'
 *   "arguments 拼对了"    → list()[0].argsRaw === '{"city":"Ada"}'
 *   "两条交错也能分开"    → 上面这五步换成 index 0/1 交错，结果各归各的
 *
 * 还没写时请 throw new Error('还没写')。
 */

export type ToolCallFragment = {
  index: number;
  id?: string;
  name?: string;
  argsFragment?: string;
};

export type AssembledToolCall = {
  index: number;
  id: string;
  name: string;
  argsRaw: string;
};

export class ToolCallAssembler {
  private map = new Map<number, AssembledToolCall>();

  push(fragment: ToolCallFragment): void {
    throw new Error("还没写");
  }

  /** 按 index 排序返回全部累积结果（这份已实现，不用改） */
  list(): AssembledToolCall[] {
    return [...this.map.values()].sort((a, b) => a.index - b.index);
  }

  /** 把 argsRaw 解析成对象。JSON 坏了要返回 {ok:false}，不要抛（这份已实现） */
  parseArgs(
    index: number,
  ):
    | { ok: true; args: Record<string, unknown> }
    | { ok: false; error: string } {
    const call = this.map.get(index);
    if (!call) return { ok: false, error: `没有 index=${index} 的调用` };
    try {
      const v = JSON.parse(call.argsRaw);
      if (v === null || typeof v !== "object" || Array.isArray(v)) {
        return { ok: false, error: `不是对象：${call.argsRaw}` };
      }
      return { ok: true, args: v as Record<string, unknown> };
    } catch {
      return { ok: false, error: `不是合法 JSON：${call.argsRaw}` };
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 *  下面两个已实现 —— 它们把 TODO 1/2 接成了完整链路，读一遍理解就行
 * ══════════════════════════════════════════════════════════════════════════ */

export type Delta =
  | { type: "text"; text: string }
  | ({ type: "tool_call" } & ToolCallFragment)
  | { type: "done"; finishReason: string; usage?: Record<string, unknown> }
  | { type: "error"; message: string };

/**
 * 把一个 fetch 的 Response 变成事件流。
 *
 * 注意两处中文坑：
 *   ① dec.decode(piece, { stream: true }) —— 一个汉字占 3 字节，可能被切在两个 chunk 里
 *   ② buffer 要跨轮保留 —— split 之后最后一段是不完整的，留到下一轮再拼
 */
export async function* streamChat(res: Response): AsyncGenerator<Delta> {
  if (!res.ok) {
    let body = "";
    try {
      body = await res.text();
    } catch {
      /* 忽略 */
    }
    yield {
      type: "error",
      message: `HTTP ${res.status} ${body.slice(0, 300)}`,
    };
    return;
  }
  if (!res.body) {
    yield {
      type: "error",
      message: "响应没有 body（服务端可能返回了非流式内容）",
    };
    return;
  }

  const dec = new TextDecoder();
  let buffer = "";

  for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += dec.decode(piece, { stream: true });
    const { events, rest } = parseSSELines(buffer);
    buffer = rest;

    for (const raw of events) {
      let d: {
        choices?: Array<{
          delta?: {
            content?: string | null;
            tool_calls?: Array<{
              index: number;
              id?: string;
              type?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
          finish_reason?: string | null;
        }>;
        usage?: Record<string, unknown>;
      };
      try {
        d = JSON.parse(raw);
      } catch {
        continue; // 半块或坏 JSON，跳过
      }

      const ch = d.choices?.[0];
      const delta = ch?.delta;

      if (delta?.content) yield { type: "text", text: delta.content };

      for (const tc of delta?.tool_calls ?? []) {
        yield {
          type: "tool_call",
          index: tc.index,
          id: tc.id,
          name: tc.function?.name,
          argsFragment: tc.function?.arguments,
        };
      }

      // ★ 结束信号：finish_reason 不为 null。usage 也只在最后一块才有。
      if (ch?.finish_reason) {
        yield { type: "done", finishReason: ch.finish_reason, usage: d.usage };
      }
    }
  }
}
