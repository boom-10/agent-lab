/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  审批闸门：让 Agent 在危险操作前停下来等人                            ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * 第 0016 节。一个 TODO。
 *
 * ── 为什么需要它 ──
 *
 * 模型决定「调用 delete_repo」，你的循环就会真的去执行。
 * 前端要能插一句话：「这一下要用户点头。」
 *
 * 做法是用 Promise 把循环挂起：
 *
 *   const decision = await gate.request(call)   // ← 循环停在这里
 *   if (decision === 'allow') executeTool(call)
 *
 * 用户点按钮时调 gate.resolve(id, 'allow')，这个 await 才继续。
 *
 * ── 三档风险，只有后两档要审批 ──
 *
 *   'read'       只读，直接放行          例：get_weather、search
 *   'write'      可逆写，要人点头        例：改文件、提交表单
 *   'irreversible' 不可逆，要人点头      例：删除、付款、对外发消息
 *
 * 按「可逆性」分级，不按「重要性」——重要性 Agent 判断不了，可逆性是客观的。
 *
 * ── 一次完整的真实交互 ──
 *
 *   gate.request({ id:'call_1', tool:'delete_file', args:{ path:'a.txt' }, risk:'irreversible' })
 *     → 返回一个 pending 的 Promise，同时 gate.pending 里出现这一条
 *     → React 渲染出「删除 a.txt？[允许] [拒绝]」
 *     → 用户点「允许」→ gate.resolve('call_1', 'allow')
 *     → 上面那个 await 得到 'allow'，循环继续执行
 *
 * ── 还没写时请 throw new Error('还没写') ──
 */

export type ToolRisk = 'read' | 'write' | 'irreversible'

export type Decision = 'allow' | 'deny' | 'always-allow'

export type PendingCall = {
  id: string
  tool: string
  args: Record<string, unknown>
  risk: ToolRisk
}

/* ══════════════════════════════════════════════════════════════════════════
 *  TODO · 实现这个闸门
 * ══════════════════════════════════════════════════════════════════════════
 *
 * 要满足的四条：
 *
 *   ① risk === 'read' → 立刻 resolve('allow')，不进 pending，不打扰用户
 *      （看一眼就知道该放行，问一句只会让人烦）
 *
 *   ② 其余 → 进 this.pending，返回一个**挂起**的 Promise
 *
 *   ③ resolve(id, decision)：
 *        · decision === 'always-allow' → 把这个工具的 tool 名记进
 *          this.alwaysAllowed（Set），**并且**放行当前这个
 *        · 从 pending 里删掉，然后再 resolve 对应 Promise
 *        · 找不到这个 id 就什么都不做（用户可能连点两次）
 *
 *   ④ cancelAll()：把所有挂起的都按 'deny' 结束
 *      （用户点了「停止」，正在等审批的那些不能永远挂着——那会内存泄漏）
 *
 * 实现提示：用 Map<string, (d: Decision) => void> 存 resolver。
 * 注意 ③ 里「先从 pending 删掉再 resolve」，反过来会在 React 里闪一下。
 */

export class ApprovalGate {
  /** 当前在等用户点按钮的调用（UI 读它来渲染按钮） */
  readonly pending = new Map<string, PendingCall>()
  /** 用户勾过「以后都允许」的工具名 */
  readonly alwaysAllowed = new Set<string>()

  private resolvers = new Map<string, (d: Decision) => void>()

  /**
   * 请求执行许可。返回的 Promise 在用户做决定前一直挂着。
   * risk === 'read' 时立刻返回 'allow'。
   */
  request(call: PendingCall): Promise<Decision> {
    throw new Error('还没写')
  }

  /** 用户点了按钮。找不到 id 就静默忽略。 */
  resolve(id: string, decision: Decision): void {
    throw new Error('还没写')
  }

  /** 用户点了「停止」：所有等审批的一律拒绝 */
  cancelAll(): void {
    throw new Error('还没写')
  }
}

/** 按工具名判断风险等级（这份已实现，UI 和闸门都读它） */
export function riskOf(tool: string): ToolRisk {
  const irreversible = ['delete_file', 'send_email', 'pay', 'publish', 'delete_repo']
  const write = ['write_file', 'edit_file', 'create_file', 'submit']
  if (irreversible.includes(tool)) return 'irreversible'
  if (write.includes(tool)) return 'write'
  return 'read'
}
