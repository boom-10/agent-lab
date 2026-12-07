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
  let events: string[] = [];
  let rest = "";
  let bufferList = buffer.split("\n\n");
  bufferList.forEach((line) => {
    line = line.trim();
    if (!line) {
      return;
    }
    if (line.startsWith("data: ")) {
      let data = line.slice(6);
      if (data === "[DONE]") {
        return;
      }
      events.push(data);
    }
    if (!buffer.endsWith("\n\n")) {
      rest = bufferList[bufferList.length - 1];
    }
  });
  return { events, rest };
}

/* ══════════════════════════════════════════════════════════════════════════
 *  TODO 2 · 把分片的 tool_call 拼回完整的一条
 * ══════════════════════════════════════════════════════════════════════════
 *
 * ★ 这是这一节最容易写错的地方，先看清楚「分片长什么样」。
 *
 * 我们让 mock 真的流式返回一次工具调用，抓到的 7 个 chunk（原样）：
 *
 *   #1  delta = { role:'assistant', content:'我来调用工具。' }        finish=null
 *   #2  delta = { tool_calls:[{ index:0, id:'call_jkcakevp',
 *                              type:'function',
 *                              function:{ name:'get_weather', arguments:'' } }] }   finish=null
 *   #3  delta = { tool_calls:[{ index:0, function:{ arguments:'{"ci' } }] }   finish=null
 *   #4  delta = { tool_calls:[{ index:0, function:{ arguments:'ty":' } }] }   finish=null
 *   #5  delta = { tool_calls:[{ index:0, function:{ arguments:'"Ada' } }] }   finish=null
 *   #6  delta = { tool_calls:[{ index:0, function:{ arguments:'"}' } }] }     finish=null
 *   #7  delta = {}                                                    finish='tool_calls'
 *
 * 三个必须看出来的点：
 *
 *   ① id 和 name **只出现在第一个分片**（#2）。后面的分片只有 arguments。
 *   ② arguments 是 4 个字符一段**切开来的**，必须按顺序拼起来才是合法的 JSON：
 *        '' + '{"ci' + 'ty":' + '"Ada' + '"}'  =  '{"city":"Ada"}'
 *   ③ index 用来区分**同时调多个工具**。两个工具交错到来时，
 *      靠 index 分别累加，不能靠「第几个出现的」。
 *
 * 所以 push() 要做的事：按 index 找到对应的累积器，缺就新建，
 * 然后：id 有就存、name 有就存、argsFragment 有就**追加**到 argsRaw 后面。
 *
 * 输入（Delta 的 tool_call 分支）：
 *   { type:'tool_call', index:0, id:'call_jkcakevp', name:'get_weather', argsFragment:'' }
 *   { type:'tool_call', index:0, argsFragment:'{"ci' }
 *
 * 输出（list() 交给你的）：
 *   [{ index:0, id:'call_jkcakevp', name:'get_weather', argsRaw:'{"city":"Ada"}' }]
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
