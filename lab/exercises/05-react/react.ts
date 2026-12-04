#!/usr/bin/env node
/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  练习 07 · ReAct：用文本协议让模型「边想边做」                            ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * 对应课程：第 0013–0014 节
 *
 *   # 终端 1
 *   npm run mock
 *   # 终端 2
 *   npm run ex:react
 *
 * ── 字段速查 ──
 *
 * 这一节没有 tool_calls。模型返回的是一段**普通文本**，你要自己从里面抠出字段：
 *
 *   需要工具时：
 *     Thought: 我需要查询天气
 *     Action: get_weather
 *     Action Input: {"city": "Ada"}
 *
 *   可以回答时：
 *     Thought: 我已经拿到结果了
 *     Final Answer: Ada 今天晴，22°C
 *
 * 三个关键差异（和原生 tool_calls 比）：
 *
 *   ① 工具调用藏在**文本**里 → 必须解析，模型写歪一行你就解析不出来
 *   ② 工具结果塞回去时，role 是 'user'，内容以 "Observation: " 开头
 *      （原生是 role: 'tool' + tool_call_id）
 *   ③ 没有结构化校验 → 模型可以「假装」调用了工具，你无法区分
 *
 * ── 要写什么 ──
 *   TODO 1  parseReAct()  从文本里抠出 Thought / Action / Action Input / Final Answer
 *   TODO 2  runReAct()    循环：问 → 解析 → 执行 → 把 Observation 塞回去 → 再问
 *
 * ── 怎么调试 ──
 * 先单独调 parseReAct 试三种输入（要工具、给答案、写坏），再跑循环。
 *
 * ── 常见错误对照 ──
 *   解析结果永远是 error        → 正则没考虑换行（模型输出里是 \n 分隔）
 *   第二轮模型还是调工具        → Observation 没以 "Observation: " 开头
 *   Action Input 解析不出来     → 值是 JSON 字符串，别忘了 JSON.parse
 *   循环停不下来                → 没判断 kind === 'final'
 */

const BASE = process.env.MOCK_BASE ?? "http://127.0.0.1:39001";

export type StopReason = "done" | "max-steps" | "repeated";

export type ReactResult = {
  answer: string;
  steps: number;
  toolCalls: number;
  stopReason: StopReason;
};

/** 解析结果：要么是「要调工具」，要么是「给答案」，要么是「解析失败」 */
export type Parsed =
  | {
      kind: "action";
      thought: string;
      action: string;
      input: Record<string, unknown>;
    }
  | { kind: "final"; thought: string; answer: string }
  | { kind: "error"; reason: string };

/** 工具定义 + 真实执行（和练习 06 一样，不联网） */
function executeTool(name: string, args: Record<string, unknown>): string {
  if (name === "get_weather") return `${String(args.city ?? "未知")}：晴，22°C`;
  return `未知工具：${name}`;
}

// ══════════════════════════════════════════════════════════════════════════
//  TODO 1 · 从文本里抠字段
// ══════════════════════════════════════════════════════════════════════════
//
// 输入是模型的整段 content，形如：
//
//   "Thought: 我需要查询天气\nAction: get_weather\nAction Input: {\"city\": \"Ada\"}"
//   "Thought: 已经拿到结果了\nFinal Answer: Ada 今天晴，22°C"
//
// ★ thought 是什么：就是 "Thought:" 后面那一整句（模型自己的推理），去掉前缀和首尾空格。
//
//     "Thought: 我需要查天气"                    → thought = "我需要查天气"
//     "Thought: 我已经拿到工具结果了，可以回答了。" → thought = "我已经拿到工具结果了，可以回答了。"
//
//   它不参与判断，但**要收进来**：自检会验它（"解析出 Thought" 那项），
//   而且真实场景要靠它显示「模型在想什么」。
//
// 四个字段各从哪来（同一份输入看一遍就清楚了）：
//
//   模型原文：                             解析结果：
//   Thought: 我需要查天气                  thought = "我需要查天气"
//   Action: get_weather                    action  = "get_weather"
//   Action Input: {"city": "Ada"}          input   = { city: "Ada" }   ← JSON.parse 后
//
//   模型原文：                             解析结果：
//   Thought: 我已经拿到工具结果了…          thought = "我已经拿到工具结果了…"
//   Final Answer: Ada 今天晴，22°C         answer  = "Ada 今天晴，22°C"
//
// 要求：
//   · 找到 Final Answer → { kind: 'final', thought, answer }
//   · 找到 Action + Action Input → { kind: 'action', thought, action, input }
//     input 要 JSON.parse；解析失败就走 error 分支
//   · 两个都没有 → { kind: 'error', reason: '没说清楚要做什么' }
//   · 只有 Action 没有 Action Input → 也算 error（没法执行）
//
// 提示：按行切比正则更稳。先 split('\n')，再逐行看前缀。
//
// 还没写时请 throw new Error('还没写')，不要返回 undefined。

export function parseReAct(text: string): Parsed {
  let item = text.split("\n");
  let action = "";
  let thought = "";
  let answer = "";
  let input = {};

  for (let i = 0; i < item.length; i++) {
    if (item[i]?.startsWith("Thought:")) {
      thought = item[i]?.slice("Thought:".length).trim() || "";
    }
    if (item[i]?.startsWith("Action:")) {
      action = item[i]?.slice("Action:".length).trim() || "";
    }
    if (item[i]?.startsWith("Action Input:")) {
      try {
        input = JSON.parse(item[i]?.slice("Action Input:".length).trim() || "");
      } catch (e) {
        throw new Error("还没写");
      }
    }
    if (item[i]?.startsWith("Final Answer:")) {
      answer = item[i]?.slice("Final Answer:".length).trim() || "";
      break;
    }
  }

  if (answer) {
    return {
      kind: "final",
      thought,
      answer,
    };
  }

  if (action && input) {
    return {
      kind: "action",
      thought,
      action,
      input,
    };
  }

  throw new Error("还没写");
}

// ══════════════════════════════════════════════════════════════════════════
//  TODO 2 · ReAct 循环
// ══════════════════════════════════════════════════════════════════════════
//
// ── 你会怎么调用它 ──
//
//   const r = await runReAct('Ada 今天天气怎么样？')
//
// ── 它必须返回什么（ReactResult，四个字段都要填）──
//
//   {
//     answer: 'Ada 今天晴，22°C，适合出门。',   // 最终答案，来自 Final Answer
//     steps: 2,                                 // 调了几次模型
//     toolCalls: 1,                             // 执行了几次工具
//     stopReason: 'done'                        // 为什么停
//   }
//
// ══════════════════════════════════════════════════════════════════════════
//
// ── 完整跑一遍（下面是 mock 真实返回，不是我编的）──
//
// 【开始】
//   messages = [
//     { role: 'user', content: 'Ada 今天天气怎么样？' }
//   ]
//   → 目前 1 条
//
// 【第 1 轮】steps 从 0 变成 1
//
//   发出请求：
//     POST ${BASE}/chat/completions?react=1     ← 注意带 ?react=1
//     body: { model: 'deepseek-flash', messages, thinking: { type: 'disabled' } }
//                                            ↑ 1 条                  ↑ 不传 tools
//
//   收到响应（要解两层：res.json() 之后才拿得到 choices）：
//     const data = await res.json()
//     const content = data.choices[0].message.content
//
//   content 是一整段带换行的文本，实际内容（打印出来是这样）：
//     Thought: 我需要知道当地天气，先调用 get_weather。
//     Action: get_weather
//     Action Input: {"city": "Ada"}
//
//   parseReAct(content) 返回：
//     { kind: 'action',
//       thought: '我需要知道当地天气，先调用 get_weather。',
//       action: 'get_weather',
//       input: { city: 'Ada' } }
//
//   kind === 'action'，所以：
//     ① 护栏：key = `get_weather:{"city":"Ada"}`，和 lastKey 不同 → 通过
//     ② 执行：executeTool('get_weather', { city: 'Ada' })
//              返回 'Ada：晴，22°C'
//     ③ 往 messages 里 push 两条（顺序不能反）：
//          { role: 'assistant', content: content }      ← content 是模型原文，整段
//          { role: 'user', content: 'Observation: ' + 工具结果 }
//     ④ toolCalls 从 0 变成 1
//
//   现在 messages 有 3 条：
//     [
//       { role: 'user',      content: 'Ada 今天天气怎么样？' },
//       { role: 'assistant', content: 'Thought: 我需要知道当地天气…\nAction: get_weather\n…' },
//       { role: 'user',      content: 'Observation: Ada：晴，22°C' }
//     ]
//
// 【第 2 轮】steps 从 1 变成 2
//
//   发出请求：还是同一个 url，messages 现在是 3 条
//
//   content 实际内容：
//     Thought: 我已经拿到工具结果了，可以回答了。
//     Final Answer: Ada 今天晴，22°C，适合出门。
//
//   parseReAct(content) 返回：
//     { kind: 'final',
//       thought: '我已经拿到工具结果了，可以回答了。',
//       answer: 'Ada 今天晴，22°C，适合出门。' }
//
//   kind === 'final'，所以直接 return（不要再 push，不要再发请求）：
//     return { answer: 'Ada 今天晴，22°C，适合出门。', steps: 2, toolCalls: 1, stopReason: 'done' }
//
// ══════════════════════════════════════════════════════════════════════════
//
// ── 三个分支各返回什么 ──
//
//   kind === 'final'  → return { answer: parsed.answer, steps, toolCalls, stopReason: 'done' }
//
//   kind === 'error'  → return { answer: '', steps, toolCalls, stopReason: 'done' }
//                        （脚手架就这么写；真实项目该加一个 'bad-format' 的 stopReason）
//
//   kind === 'action' → 不 return，继续循环：
//                        护栏不通过 → return { answer: '', steps, toolCalls, stopReason: 'repeated' }
//                        步数用完了 → return { answer: '', steps, toolCalls, stopReason: 'max-steps' }
//                        否则 → push 两条、toolCalls++、继续下一轮
//
// ══════════════════════════════════════════════════════════════════════════
//
// ── 护栏怎么写（和练习 06 一样，只是 key 的来源不同）──
//
//   练习 06（原生）：  const key = `${call.function.name}:${call.function.arguments}`
//   这一节（ReAct）：   const key = `${parsed.action}:${JSON.stringify(parsed.input)}`
//
//   一样就 return stopReason: 'repeated'，不一样就 lastKey = key 继续。
//
// ══════════════════════════════════════════════════════════════════════════
//
// ── 代码骨架（结构给好了，逻辑你填）──
//
//   while (steps < maxSteps) {
//     steps++
//     const res = await fetch(url, { ... })
//     const data = await res.json()
//     const content = data.choices[0].message.content ?? ''
//
//     const parsed = parseReAct(content)        // ← 用 TODO 1
//
//     // 从这里往下：三个分支，你写
//   }
//
// 还没写的时候请 throw new Error('还没写')，自检会给你友好提示。

export async function runReAct(
  question: string,
  opts: { maxSteps?: number; url?: string } = {},
): Promise<ReactResult> {
  const maxSteps = opts.maxSteps ?? 6;
  const url = opts.url ?? `${BASE}/chat/completions?react=1`;

  const messages: Array<Record<string, unknown>> = [
    { role: "user", content: question },
  ];
  let steps = 0;
  let toolCalls = 0;
  let lastKey = "";

  while (steps < maxSteps) {
    steps++;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-flash",
        messages,
        thinking: { type: "disabled" },
      }),
    });
    const data = (await res.json()) as {
      choices: [{ finish_reason: string; message: { content: string | null } }];
    };
    const text = data.choices[0].message.content ?? "";

    // ← 你写：解析 text，按 kind 分支处理
    //   提示：action 分支里要做 ① 重复检测 ② 执行工具 ③ push 两条消息 ④ toolCalls++
  }

  return { answer: "", steps, toolCalls, stopReason: "max-steps" };
}

// ══════════════════════════════════════════════════════════════════════════
//  自检 —— 不用改
// ══════════════════════════════════════════════════════════════════════════

const checks: { name: string; pass: boolean; detail: string }[] = [];
const ok = (name: string, pass: boolean, detail: string) =>
  checks.push({ name, pass, detail });

// 还没写的话，给个友好提示而不是崩一堆栈
try {
  parseReAct("Thought: 试探\nFinal Answer: ok");
} catch {
  console.log("\n  ⏳ 还没开始写 —— parseReAct() 还抛「还没写」。");
  console.log("     写完再跑 npm run ex:react。\n");
  process.exit(0);
}

const ACT =
  'Thought: 我需要查天气\nAction: get_weather\nAction Input: {"city": "Ada"}';
const FIN = "Thought: 已经拿到结果\nFinal Answer: Ada 今天晴，22°C";
const BAD = "我想想啊……好像应该查一下天气？";

// ① 解析「要工具」
try {
  const p = parseReAct(ACT);
  ok(
    "解析出 Action",
    p.kind === "action" && p.action === "get_weather",
    JSON.stringify(p).slice(0, 80),
  );
  ok(
    "解析出 Thought",
    p.kind === "action" && p.thought.includes("查天气"),
    p.kind === "action" ? p.thought : "-",
  );
  ok(
    "Action Input 变成对象",
    p.kind === "action" && p.input.city === "Ada",
    p.kind === "action" ? JSON.stringify(p.input) : "-",
  );
} catch (e) {
  ok("解析出 Action", false, String((e as Error).message));
}

// ② 解析「给答案」
try {
  const p = parseReAct(FIN);
  ok(
    "解析出 Final Answer",
    p.kind === "final" && p.answer.includes("晴"),
    p.kind === "final" ? p.answer : "-",
  );
} catch (e) {
  ok("解析出 Final Answer", false, String((e as Error).message));
}

// ③ 写坏了要能报错，而不是瞎猜
try {
  const p = parseReAct(BAD);
  ok("说胡话时归为 error", p.kind === "error", `kind=${p.kind}`);
} catch (e) {
  ok("说胡话时归为 error", false, String((e as Error).message));
}

// ④ 完整循环
try {
  const r = await runReAct("Ada 今天天气怎么样？");
  ok(
    "ReAct 循环两步结束",
    r.steps === 2 && r.stopReason === "done",
    `steps=${r.steps} stopReason=${r.stopReason}`,
  );
  ok("拿到答案", r.answer.includes("晴"), r.answer.slice(0, 40));
  ok("执行了 1 次工具", r.toolCalls === 1, `toolCalls=${r.toolCalls}`);
} catch (e) {
  ok("ReAct 循环两步结束", false, String((e as Error).message));
}

console.log("\n  ─────────── 自检 ───────────\n");
for (const c of checks)
  console.log(`  ${c.pass ? "✅" : "❌"} ${c.name}  —  ${c.detail}`);
const failed = checks.filter((c) => !c.pass).length;
console.log();
if (failed === 0) {
  console.log(
    "  🎉 全部通过。现在你已经手写过两种协议了——下一节把它们摆在一起比。\n",
  );
  process.exit(0);
}
console.log(`  ${failed} 项没过。对照文件开头的「常见错误对照」排查。\n`);
process.exit(1);
