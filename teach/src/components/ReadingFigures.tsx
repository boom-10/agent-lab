/**
 * 课外阅读用的插图。
 *
 * 为什么手写 SVG 而不是贴原推文的配图：
 *   1. 原图是别人文章的截图，版权和清晰度都不可控；
 *   2. 课程色板是固定的，手绘能跟正文一致、深浅色都不突兀；
 *   3. 每张图只保留一个「要你看的点」，比原始信息图更适合教学。
 *
 * 约定：所有图用 viewBox 自适应宽度，文字颜色一律取 CSS 变量，
 * 这样换主题不用改图。字号 11–13 是可读下限，不要再小。
 */

import type { ReactNode } from 'react'

/** 图 + 图注。图注写「该看什么」，不是写标题。 */
export function Figure({
  caption,
  children,
}: {
  caption?: ReactNode
  children: ReactNode
}) {
  return (
    <figure className="reading-figure">
      <div className="reading-figure-canvas">{children}</div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}

/* 复用的样式常量，避免每张图重复写 */
const ink = 'var(--color-ink)'
const soft = 'var(--color-ink-soft)'
const faint = 'var(--color-ink-faint)'
const line = 'var(--color-line)'
const accent = 'var(--color-accent)'
const accentSoft = 'var(--color-accent-soft)'
const accentLine = 'var(--color-accent-line)'
const mono = 'var(--font-mono)'

/** 图 1 · 信任阶梯：数量上不去，卡在「不敢信」而不是「不会开」 */
export function TrustLadder() {
  const steps = [
    { x: 36, h: 56, n: '1 个', below: '全程盯着，错了立刻纠' },
    { x: 206, h: 104, n: '3–5 个', below: '仍要逐个看结果' },
    { x: 376, h: 152, n: '10+ 个', below: '只抽查，看证据' },
    { x: 546, h: 200, n: '100 个', below: '只看异常和证据' },
  ]
  const base = 252

  return (
    <svg viewBox="0 0 720 300" role="img" aria-label="信任阶梯：从 1 个到 100 个智能体">
      {/* 卡住的位置 */}
      <line x1={196} y1={92} x2={196} y2={base} stroke={accentLine} strokeWidth={1.5} strokeDasharray="4 4" />
      <rect x={30} y={26} width={330} height={54} rx={8} fill={accentSoft} stroke={accentLine} />
      <text x={46} y={47} fontSize={13} fontWeight={700} fill={accent}>
        多数人卡在这一档
      </text>
      <text x={46} y={67} fontSize={11.5} fill={soft}>
        不是因为不会开更多，是还不信任它的产出
      </text>

      {steps.map((s, i) => (
        <g key={s.n}>
          <rect
            x={s.x}
            y={base - s.h}
            width={150}
            height={s.h}
            rx={8}
            fill={i === 0 ? accentSoft : 'var(--color-subtle)'}
            stroke={i === 0 ? accentLine : line}
          />
          <text
            x={s.x + 75}
            y={base - s.h / 2 + 5}
            textAnchor="middle"
            fontSize={15}
            fontWeight={700}
            fill={i === 0 ? accent : ink}
          >
            {s.n}
          </text>
          <text x={s.x + 75} y={base + 20} textAnchor="middle" fontSize={11} fill={soft}>
            {s.below}
          </text>
        </g>
      ))}

      <line x1={30} y1={base} x2={700} y2={base} stroke={ink} strokeWidth={1.5} />
      <text x={30} y={292} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        同时运行的智能体数量 →
      </text>
      <text x={700} y={292} textAnchor="end" fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        每一档的门票是「可验证」，不是「更多提示词」
      </text>
    </svg>
  )
}

/** 图 2 · 外循环 / 内循环：搞清楚哪一半在等你 */
export function TwoLoops() {
  return (
    <svg viewBox="0 0 720 268" role="img" aria-label="外循环收集信息，内循环执行">
      {/* 左：外循环 */}
      <rect x={24} y={44} width={300} height={140} rx={10} fill="var(--color-subtle)" stroke={line} />
      <text x={44} y={70} fontSize={13} fontWeight={700} fill={ink}>
        外循环 · 协调者
      </text>
      <text x={44} y={89} fontSize={11} fill={soft}>
        收集变化、判断优先级、派活
      </text>
      {['邮件', 'Slack', 'X', '日历'].map((t, i) => (
        <g key={t}>
          <rect x={44 + i * 66} y={106} width={58} height={24} rx={6} fill="var(--color-panel)" stroke={line} />
          <text x={44 + i * 66 + 29} y={122} textAnchor="middle" fontSize={11} fill={soft}>
            {t}
          </text>
        </g>
      ))}
      <text x={44} y={160} fontSize={11} fill={soft}>
        产出：一条带上下文的任务
      </text>

      {/* 右：内循环 */}
      <rect x={396} y={44} width={300} height={140} rx={10} fill="var(--color-subtle)" stroke={line} />
      <text x={416} y={70} fontSize={13} fontWeight={700} fill={ink}>
        内循环 · 执行者
      </text>
      <text x={416} y={89} fontSize={11} fill={soft}>
        写代码、跑测试、开 PR
      </text>
      {['改文件', '跑验证', '写 PR'].map((t, i) => (
        <g key={t}>
          <rect x={416 + i * 90} y={106} width={82} height={24} rx={6} fill="var(--color-panel)" stroke={line} />
          <text x={416 + i * 90 + 41} y={122} textAnchor="middle" fontSize={11} fill={soft}>
            {t}
          </text>
        </g>
      ))}
      <text x={416} y={160} fontSize={11} fill={soft}>
        产出：可核验的证据
      </text>

      {/* 中间两条箭头 */}
      <defs>
        <marker id="fig2-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill={soft} />
        </marker>
      </defs>
      <line x1={330} y1={94} x2={388} y2={94} stroke={soft} strokeWidth={1.5} markerEnd="url(#fig2-arrow)" />
      <line x1={388} y1={134} x2={330} y2={134} stroke={soft} strokeWidth={1.5} markerEnd="url(#fig2-arrow)" />
      <text x={360} y={86} textAnchor="middle" fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        任务
      </text>
      <text x={360} y={152} textAnchor="middle" fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        证据
      </text>

      {/* 人 */}
      <rect x={24} y={208} width={672} height={38} rx={8} fill={accentSoft} stroke={accentLine} />
      <text x={44} y={232} fontSize={12} fill={accent} fontWeight={600}>
        人只做两件不该自动化的事：拍板（要不要做）· 抽查（做得对不对）
      </text>
      <text x={676} y={232} textAnchor="end" fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        其余都是待搬走的瓶颈
      </text>
    </svg>
  )
}

/** 图 3 · 信任四步：每一步的「退出条件」才是重点 */
export function TrustSteps() {
  const steps = [
    { n: '① 看着做', l1: '你观察过程', l2: '当场即时纠错', exit: '它能一次做对' },
    { n: '② 存成技能', l1: '输入、步骤、', l2: '标准、例外', exit: '下次不用再教' },
    { n: '③ 只给任务名', l1: '不加任何', l2: '补充说明', exit: '不加说明也对' },
    { n: '④ 例行运行', l1: '定时或', l2: '事件触发', exit: '结果稳定才放行' },
  ]
  return (
    <svg viewBox="0 0 720 214" role="img" aria-label="建立信任的四个阶段">
      {steps.map((s, i) => {
        const x = 24 + i * 176
        return (
          <g key={s.n}>
            <rect x={x} y={30} width={140} height={76} rx={9} fill="var(--color-panel)" stroke={line} />
            <text x={x + 13} y={54} fontSize={12.5} fontWeight={700} fill={ink}>
              {s.n}
            </text>
            <text x={x + 13} y={74} fontSize={10.5} fill={soft}>
              {s.l1}
            </text>
            <text x={x + 13} y={90} fontSize={10.5} fill={soft}>
              {s.l2}
            </text>
            <text x={x + 13} y={126} fontSize={10} fill={faint} style={{ fontFamily: mono }}>
              退出条件
            </text>
            <text x={x + 13} y={143} fontSize={10.5} fill={accent}>
              {s.exit}
            </text>
            {i < steps.length - 1 && (
              <text x={x + 148} y={72} fontSize={15} fill={accent}>
                →
              </text>
            )}
          </g>
        )
      })}
      <text x={24} y={178} fontSize={11} fill={soft}>
        顺序不能跳：跳过「看着做」直接上例行任务，等于把一个没验证过的流程交给定时器。
      </text>
      <text x={24} y={199} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        每升一档，都要能拿出「上次它自己做对了」的证据
      </text>
    </svg>
  )
}

/** 图 4 · 闭环：每一步都要有证据，也要有叫停的地方 */
export function ClosedLoop() {
  const steps = [
    { n: '发现', ev: '原始链接' },
    { n: '建单', ev: '工单号' },
    { n: '复现', ev: '失败日志' },
    { n: '修复', ev: '改动范围' },
    { n: '验证', ev: '前后截图' },
  ]
  return (
    <svg viewBox="0 0 720 268" role="img" aria-label="闭环的五个环节，每步都要交证据">
      <defs>
        <marker id="fig4-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0 0 L 10 5 L 0 10 z" fill={soft} />
        </marker>
      </defs>
      {steps.map((s, i) => {
        const cx = 76 + i * 142
        return (
          <g key={s.n}>
            <circle cx={cx} cy={58} r={24} fill={i === 4 ? accentSoft : 'var(--color-panel)'} stroke={i === 4 ? accentLine : line} />
            <text x={cx} y={63} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={i === 4 ? accent : ink}>
              {s.n}
            </text>
            <line x1={cx} y1={84} x2={cx} y2={104} stroke={line} strokeDasharray="3 3" />
            <rect x={cx - 54} y={104} width={108} height={24} rx={6} fill="var(--color-subtle)" stroke={line} />
            <text x={cx} y={120} textAnchor="middle" fontSize={10.5} fill={soft} style={{ fontFamily: mono }}>
              {s.ev}
            </text>
            {i < steps.length - 1 && (
              <line x1={cx + 26} y1={58} x2={cx + 116} y2={58} stroke={soft} strokeWidth={1.5} markerEnd="url(#fig4-arrow)" />
            )}
          </g>
        )
      })}

      {/* 否决窗口：括号盖住「修复」和「验证」两步 */}
      <path d="M 452 146 L 452 160 L 690 160 L 690 146" fill="none" stroke={accent} strokeWidth={1.5} />
      <rect x={446} y={168} width={250} height={28} rx={7} fill={accentSoft} stroke={accentLine} />
      <text x={571} y={187} textAnchor="middle" fontSize={11} fill={accent} fontWeight={600}>
        人的否决窗口（例：1 小时）
      </text>

      <text x={24} y={186} fontSize={11} fill={soft}>
        每一步还要能叫停：
      </text>
      <text x={24} y={206} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        不可复现 → 交人
      </text>
      <text x={24} y={224} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        改动过大 → 交人
      </text>
      <text x={24} y={242} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        涉钱 / 发布 / 对外发消息 → 必须先批准
      </text>
    </svg>
  )
}

/** 图 5 · 重复纠错的修复顺序：越往上，越不依赖人记得 */
export function FixPriority() {
  const rows = [
    { n: '改结构', d: '让正确做法成为最容易的做法', w: 640, tone: accent, fill: accentSoft, stroke: accentLine },
    { n: '加自动检查', d: 'lint / 类型 / CI，把口头规则变成会红的灯', w: 560, tone: ink, fill: 'var(--color-panel)', stroke: line },
    { n: '沉淀技能', d: '写进 SKILL.md，下次自动加载', w: 480, tone: ink, fill: 'var(--color-panel)', stroke: line },
    { n: '人工检查', d: '每次都要靠人记得、盯着', w: 400, tone: soft, fill: 'var(--color-subtle)', stroke: line },
  ]
  return (
    <svg viewBox="0 0 720 246" role="img" aria-label="修复重复错误的优先级：结构优先于人工检查">
      <text x={24} y={22} fontSize={11} fill={faint} style={{ fontFamily: mono }}>
        优先级从高到低 ↓　　同一个错误出现第 3 次，就不要再加一句提醒
      </text>
      {rows.map((r, i) => {
        const y = 38 + i * 46
        return (
          <g key={r.n}>
            <rect x={24} y={y} width={r.w} height={36} rx={8} fill={r.fill} stroke={r.stroke} />
            <text x={40} y={y + 23} fontSize={12.5} fontWeight={700} fill={r.tone}>
              {r.n}
            </text>
            <text x={124} y={y + 23} fontSize={11} fill={soft}>
              {r.d}
            </text>
          </g>
        )
      })}
      <text x={24} y={234} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        越靠上：一次投入，以后都生效 · 越靠下：每次都要人再花一遍力气
      </text>
    </svg>
  )
}

/** 图 6 · 七天上手：重点不在第七天，在第二天的「观察」 */
export function WeekPlan() {
  const days = [
    { d: 'D1', t: '接工具', s: ['连必要应用', '讲清目标'] },
    { d: 'D2', t: '观察', s: ['选一件重复的事', '看它怎么做'] },
    { d: 'D3', t: '纠错', s: ['当场改', '记下纠正了什么'] },
    { d: 'D4', t: '写技能', s: ['固化输入', '与验收标准'] },
    { d: 'D5', t: '只给任务名', s: ['不加说明', '看它做对没'] },
    { d: 'D6', t: '补验证', s: ['截图、日志', '测试结果'] },
    { d: 'D7', t: '例行运行', s: ['定时触发', '保留抽查'] },
  ]
  return (
    <svg viewBox="0 0 720 236" role="img" aria-label="七天上手计划">
      <line x1={46} y1={70} x2={674} y2={70} stroke={line} strokeWidth={2} />
      {days.map((x, i) => {
        const cx = 62 + i * 99
        const hot = i === 6
        return (
          <g key={x.d}>
            <circle cx={cx} cy={70} r={13} fill={hot ? accent : 'var(--color-panel)'} stroke={hot ? accent : line} strokeWidth={1.5} />
            <text x={cx} y={74} textAnchor="middle" fontSize={10} fontWeight={700} fill={hot ? '#fff' : soft}>
              {i + 1}
            </text>
            <text x={cx} y={48} textAnchor="middle" fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
              {x.d}
            </text>
            <text x={cx} y={104} textAnchor="middle" fontSize={11} fontWeight={600} fill={hot ? accent : ink}>
              {x.t}
            </text>
            {x.s.map((seg, k) => (
              <text key={k} x={cx} y={122 + k * 15} textAnchor="middle" fontSize={9.5} fill={soft}>
                {seg}
              </text>
            ))}
          </g>
        )
      })}
      <text x={40} y={196} fontSize={11} fill={soft}>
        顺序始终一致：先确认一个任务做得对 → 再让它重复做对 → 然后才扩大分工、延长运行时间。
      </text>
      <text x={40} y={217} fontSize={10.5} fill={faint} style={{ fontFamily: mono }}>
        跳过 D2–D4 直接上 D7，得到的是一个会按时犯错的定时器
      </text>
    </svg>
  )
}
