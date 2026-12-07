# NOTES

> 工作笔记与偏好记录。给未来的教学会话提供上下文。**不是计划**（计划在 `MISSION.md`）。

## 学习者画像

- 前端工程师，Shopee，多年经验。985 本科。
- 技术栈：React / TypeScript / Node，做过组件库（SVX）、性能优化、插件体系与 manifest/MCP。
- **有 TypeScript 功底，没有后端/并发/评测经验。**
- 学习偏好：**项目驱动**。要任务书 + 代码评审，不要大段讲解替代动手。
- 明确说过：不要为了学机制而先花几周学 Python。

## 当前进度（2026-11-02）

| 项 | 状态 |
|---|---|
| 环境（Node 22 / npm 公网源 / dsh CLI） | ✅ 配好，自检 10/10 |
| DeepSeek API key | ✅ 已配，真调通过 |
| **P0 任务 0.3（原生 API 调用）** | ⬜ **未开始** —— 这是卡住的地方 |
| 01-raw-api/ 自己的实现 | ⬜ 无 |
| DSH 插件选题 | ⬜ 未提候选 |

**目录结构（2026-11-03 重排）**：

```
agent-lab/
├── teach/                     ← 本工作区
└── lab/                       ← 实验区
    ├── check-setup.mjs          （入口：npm run check）
    ├── exercises/               ★★ 学习者写代码的地方（现在只有空的 01-raw-api）
    ├── toolkit/                 我给的：reference/ mock-server demos/ cordis-probe
    └── starters/                脚手架：dsh-plugin-starter
```

**一条规则**：`exercises/` 是他的，`toolkit/` `starters/` 是我的。
之前混在一起，他明确说「结构看起来有点乱，不知道代码该写哪」——所以重排了。

跑命令前先 `cd ~/Desktop/Personal/agent-lab/lab && nvm use 22`。

## 已核实的技术事实（省得重复查）

**DeepSeek API**
- `thinking` **默认开启** → 开着时 `temperature` 无效、`max_tokens` 默认 64K、响应多 `reasoning_content`
- 流式要拿 `usage` 必须显式传 `stream_options: {include_usage: true}`
- `finish_reason` 六个取值：`stop` / `length` / `content_filter` / `tool_calls` / `insufficient_system_resource` / `aborted`
- `prompt_tokens` = `prompt_cache_hit_tokens` + `prompt_cache_miss_tokens`
- `tool_call_id` 必须从模型的 `tool_calls[].id` **原样透传**，否则 400（已探到报错原文）
- 缓存命中要求**完整匹配一个缓存前缀单元**，单元划分是**延迟的**（不是 TTL 机制）

**DSH**
- `apply` 是插件的**唯一入口**。只 `export class` 而不写 `apply` → **静默不加载**，无报错
- `dsh plugin add` **必须加 `-w`**，官方文档没写
- 实际有 **114 个服务 / 65 个事件 / 98 个槽位**（文档版分别是 26 / ~35 / ~40，差得多）
- UI 插件的客户端半边**可以手写** lazy-CJS，不需要 tsdown 构建预设
- 隔离测试：`DSH_HOME=/tmp/xxx` 被尊重，装坏了 `rm -rf` 重来

## 踩过的坑（别再犯）

1. **`cp .env.example .env` 是无条件覆盖** —— 会冲掉已填的 key。用 `[ -f .env ] || cp ...`
2. **`node 文件.ts` 忘了 `--env-file=.env` 不报错**，只会看到 `undefined`，然后 401 看起来像 key 有问题
3. **DeepSeek key 以 `sk-` 开头**。填成 UUID（会话 ID）会 401
4. **SSE 朴素解析会静默丢数据**：每 read 直接 `split('\n\n')` 会丢 60% 内容，但不抛异常

## 教学方式备忘

- ⚠️ **不要在对方动手期间持续产出文档**。之前 10 分钟发了 5 条长消息，造成信息过载，
  学习者提出「先暂停」。任务交付后应停止主动播报，只做：回答问题、评审提交、发现会害到他的缺陷时短提醒。
- 评审标准见 `~/Documents/Obsidian Vault/obsidian/Job/agent-transition/02-学习路径/P0-任务0.3-评审标准.md`
- 每次评审最多指出 3 个问题（多了吸收不了）

## 课程载体：从静态 HTML → TanStack Start 文档站（2026-11-03）

### 演进过程（三次返工，都是学习者提的）

1. **静态 HTML 单页**，打印优先窄栏 → 反馈「观感不好，我主要在电脑上学」
2. **静态 HTML 双栏**（正文 + 右侧目录）→ 反馈「还是很奇怪」+ 给了参考站截图
3. **静态 HTML 三栏**（顶栏 + 左栏 + 右栏），照参考站做 → 反馈「改成文档站形式，参考 cloud-doc」
4. **当前：TanStack Start + Vite + MDX 文档站**

### 现在的技术栈

| | |
|---|---|
| 框架 | TanStack Start 1.169 + TanStack Router 1.170 |
| 构建 | Vite 8 |
| 内容 | MDX（`@mdx-js/rollup` + `remark-gfm` + `rehype-pretty-code`/Shiki）|
| 样式 | Tailwind v4（`@theme` token）|

**选 TanStack 不选 Next.js 的理由（实测）**：本机 16GB + `codex-node-guard`，
Turbopack 冷编译会拉起 ~320 个 postcss 子进程打满内存（见 `cloud-docs/AGENTS.md`）。
对比：依赖 739→293 包、安装 2min→42s、dev 启动数十秒→**1.8s**、构建分钟级→**445ms**。

### 关键文件

```
src/routes/$.tsx          catch-all，所有内容页由它接管
src/content/manifest.ts   课程清单 —— 侧栏顺序的唯一来源
src/lib/content.ts        MDX 加载（**eager glob**，有坑，见文件注释）
src/components/DocShell.tsx  三栏外壳
src/components/Quiz.tsx      测验
scripts/check-mdx.mjs     prebuild 内容检查
```

### ⚠️ 一个必须记住的坑

**TanStack Start 的 loader 返回值会被序列化，不能放 React 组件。**
第一版就这么写的，SSR 报 `SerovalUnsupportedTypeError: [Function: MDXContent]`。
现在用 `import.meta.glob(..., { eager: true })`，组件在两端各自解析。

### 静态 HTML 版去哪了

`.archive-static/`（`lessons/*.html` + `assets/` + `reference/`）。
内容已全部迁到 `src/content/*.mdx`，存档只为以防万一。

### 和 teach skill 的约定有偏离

teach skill 期望 `./lessons/*.html`。现在是 `src/content/lessons/*.mdx`。
**MISSION.md / NOTES.md / RESOURCES.md 仍在根目录**，skill 的状态部分不变；
只有课程载体换了形式。`learning-records/` 继续按 skill 的格式写。

---

## ⚠️ 给带教者的一条提醒

学习者在「搭课程站」上花了 **4 个回合**，而 Agent 学习仍停在第一课的**第一条命令**。

搭站是他擅长的事（前端），做起来舒服 —— 但**那不是通往 DeepSeek 的路**。
MISSION 里写得很清楚：胜负手是**被真实使用过的 DSH 插件**，不是课程站。

**下次他再提「站点还能怎么改」时，先把这条摆出来，再决定要不要做。**

## 布局与样式：一次系统性的修正（2026-11-03）

### 触发

学习者问：「左侧目录那么大的空间为什么一定要贴着正文呢？」

**他是个前端，一眼看出来了。** 实测确实是个缺陷：

```
改之前  容器 1288px 居中 → 两侧各空 190px（浪费 23% 屏幕）
        侧栏→正文 仅 40px  ← 「贴着」就是这个
```

**矛盾**：外面空 390px，里面只给 40px 间隙。

### 用了两个 skill

- **`ui-ux-pro-max`**：取机械数据（间距/字号/对比度规则、断点清单）。它的
  `--design-system` 推荐了 `Baloo 2 + Comic Neue`（儿童字体）—— 因为 query 里有
  "learning platform" 被误路由到 "kids, education"。换关键词重查才对。
- **`frontend-design`**：管审美方向，并规定其反默认规则**高于**数据库匹配。

### 三个改动

**① 布局**：容器 1288 → **1472px**，正文列在中间格里**居中**，
多出来的空间给间隙。侧栏→正文 **40 → 120px**，正文阅读宽**保持 704px 不变**。

> 核心原则：**窗口变宽时，空间给间隙，不给正文。**
> 长行比宽边距更伤阅读（中文 >42 字会串行）。

**② 断点算过才写**：最初 1280 档用 240px rail，正文被挤到 **672px**。
用 Playwright 实测 8 个视口才发现。改成 13rem rail 后回到 704。

**③ 可访问性**（skill 列为 CRITICAL 优先级）：`ink-faint` 原为 `#8b8b96`，
对比度只有 **3.25:1**（要求 4.5）—— 侧栏小字、TOC 未选中项全不合格。
换成 `#71717a`（4.67:1）。另加 `:focus-visible` 焦点环、`prefers-reduced-motion`、
`tabular-nums`。

### 关于字体：**没有**采纳数据库的推荐

它推荐 `JetBrains Mono + IBM Plex Sans`。**Google Fonts 在国内不可用**，
加载会失败；中文字体 webfont 又是 MB 级。所以正文继续用系统栈，
等宽只用于数据（这一门课通篇是测量值，等宽是内容决定的）。

### 工具沉淀

`scripts/check-responsive.mjs` + `npm run check:responsive` ——
Playwright 实测 8 个视口，输出栏位可见性 / 正文宽 / 间隙 / 横向溢出。

**这比肉眼可靠**：布局的 bug 只在特定宽度出现。上一版就是在 1280 和 1024
两个临界点上坏了，而在我自己 1680 的屏上完全看不出来。

### 顺带修的内容 bug

第 4 节有个小标题写的是「② 改动**任何位置**都会让那个单元失效」——
但正文早已更正为「失效的是被改动所在的单元」。**标题没跟着改**，
而它又被右侧目录直接引用，等于把错的结论放在了最显眼的位置。

## ★ 教学法修正：练习文件要**我建好**，把「怎么调试」写进注释（2026-11-03）

### 学习者的话

> 「这种内容我觉得你可以把文件创建好，怎么调试怎么写都在注释中写清楚」

**他说得对，而且这是个更好的教学法。**

我原来在「你的产出」里只写三条要求（不用 SDK / 不丢字 / 打印三个数字），
让他对着空白文件自己想办法。**这制造了不必要的摩擦** ——
真正要练的是**缓冲区逻辑**，不是「猜该把文件放哪、怎么跑」。

### 改法：给过程，不给答案

| 给 | 不给 |
|---|---|
| 文件放哪、怎么跑（两条命令） | **核心逻辑**（缓冲区怎么切、事件怎么解析）|
| **「常见报错 → 病因」对照表** | 直接能抄的完整实现 |
| 要填哪几个 TODO、每个 TODO 做什么 | |
| **自检脚本** —— 写完跑一下就知道过没过 | |

这是教学设计里的「**完成问题策略**」：先给半成品范例，
脚手架随能力增长逐步撤掉。**不是把题做掉。**

### 关键：自检要能真的跑

- 先验证 mock 输出**确定性**（跑两次比对，一致）→ 才能硬编码期望值
- 自检分三档：非空 / 数值合理 / **和期望值一字不差**
- **失败路径必须测** —— 我用「朴素解析器」跑了一遍，发现它不是静默丢数据而是
  `SyntaxError: Unexpected end of JSON input` 崩溃。于是补了一张报错对照表。

### 顺手改进了 mock

原来 mock 写死返回 `greet` 工具调用，学习者一旦定义自己的工具就跑不通。
改成 **`pickToolCall()`：用客户端声明的第一个工具**，`arguments` 按 schema 的
`required` 字段生成占位值（string → "Ada"，number → 42，boolean → true）。

实测：`greet` → `{"name":"Ada"}`；`read_file` → `{"path":"Ada","lines":42}`；无参工具 → `{}`。

### 又一个实测发现

给练习文件挂错误诊断时，`process.on('unhandledRejection')` **没有触发**。
单独测了一下：

```js
process.on('unhandledRejection', () => console.log('unhandledRejection'))
process.on('uncaughtException',  () => console.log('uncaughtException'))
await Promise.reject(new Error('boom'))
// 输出：uncaughtException
```

**顶层 `await` 抛错在 ESM 里走的是 `uncaughtException`，不是 `unhandledRejection`。**
两个都挂才管事。

现在把 `tool_call_id` 写错，学习者看到的不是堆栈，是：

```text
  ❌ 请求失败
      An assistant message with 'tool_calls' must be followed by tool messages
      responding to each 'tool_call_id' ... call_WRONG

  💡 病因：tool_call_id 和上一轮 tool_calls[].id 对不上。
     ★ 必须原样透传 call.id，不能自己重新生成。
```

诊断认得出三种最常见错误：id 对不上、忘了塞回 assistant 消息、key 没读到。

## ★ 学习者报了类型错误，暴露我脚手架的结构缺陷（2026-11-03）

### 他的话

> 「在文件中有很多类型报错 找不到名称"process"… 是否需要安装 Node.js 的类型定义?」

### 表层问题：lab/ 没有 tsconfig

`lab/` 里**根本没有 `tsconfig.json`**，编辑器用默认推断，认不出 Node 全局。
`@types/node` 其实已经在 `node_modules` 里（`@deepseek-ai/dsh` 的传递依赖），
但没配 `types` 就没生效。

修：装 `typescript` + `@types/node`，写 tsconfig（`types: ["node"]`，strict），
加 `npm run typecheck`，并接进 `check-setup.mjs` 第 8 节。

### ★ 真正的问题：我的脚手架设计是错的

我为了做「没写完时的友好提示」，在自检里写了：

```ts
if (typeof fullText === 'undefined') { /* 还没写完 */ }
```

而 `fullText` 是**学习者才要声明的**变量。**这在 TypeScript 里必然是
`Cannot find name`** —— 我拿一个静态分析看得见的作用域，去做运行时的存在性判断。

一开 tsc，**66 个错误**。

### 改法：你的代码进 `main()`，自检读返回值

```ts
type StreamResult = { fullText: string; chunks: number; ttftMs: number; ... }

async function main(): Promise<StreamResult | undefined> {
  // 学习者的代码在这里，变量是他自己的局部变量
  return undefined   // ← 写完改成 return { ... }
}

const result = await main()
if (!result) { /* 还没写完 */ }
```

**这个结构比原来好，不只是「不报错」**：

1. **类型定义成了脚手架的一部分** —— 学习者少写一个字段，TS 直接告诉他
2. **变量作用域干净** —— 他写 `const buffer = ''` 不会和任何东西冲突
3. **自检不再猜** —— 有返回值就是写完了，没有就是没写完

### 顺手修的

- `toolkit/reference/` 的两个参考实现也有 10 个错误（`res.json()` 是 `unknown`）
- 新增 `toolkit/reference/types.ts` —— **API 响应的完整类型定义**，
  每个字段带注释。它本身也是有用的参考产物。
- strict 模式抓出真问题：`choices[0]` 可能 undefined、我漏了 `prompt_tokens_details`

### 一条给自己的教训

**我写脚手架时没跑过 tsc。** 我跑了 `node xxx.ts`（类型擦除，不做检查），
全绿，就以为没事了。

→ **写了 TypeScript 就要跑 `tsc --noEmit`。** `node file.ts` 通过 ≠ 类型正确。
这条已经加进 check-setup 的第 8 节，以后环境自检会替我盯着。

## ★ 右侧目录永远慢一整页 —— 框架时序 bug（2026-11-04）

### 学习者发现的

> 「右侧导航是不是有缓存？我切换章节还是这个目录还是没变」

截图里他在第 0003 节（工具调用），右侧列的全是 0004 节（读懂账单）的标题。

### 复现

```
硬跳转 0003      → ✅ 正确
点侧栏 → 0004    → ❌ 显示 0003 的标题
点侧栏 → 0003    → ❌ 显示 0004 的标题
```

**永远慢一整页。**

### 根因：framework 的 commit 时序

TanStack Router 的客户端导航里：
- `pathname` **先**更新（urgent）
- 路由内容 **后**更新（transition）

我原来的 effect 只依赖 `[pathname]`，所以它跑的时候 DOM 里还是**上一页**的标题。
等内容真的换了，`pathname` 没再变 → effect 不重跑 → 目录就停在那儿了。

**这个 bug 最恶劣的地方：整页刷新（硬导航）完全正常。**
所以手动点几下很容易漏掉，只有**连续客户端跳转**才暴露。

### 修法：别只信路由状态，直接看 DOM

挂一个 `MutationObserver` 盯住 `main.doc-main`（它在路由切换间常驻，
`.prose` 本身会被换掉）。内容一换就重扫。

关键细节：
- 观察 `main` 而不是 `.prose` —— 后者每次导航都被替换，observer 会跟着失效
- `setHeads` 里做**相等性检查**，否则 observer 会被自己的 setState 触发成死循环
- 用 `requestAnimationFrame` 合并高频 mutation
- 标题变了要把 `active` 清空 —— 否则高亮会停在上一页那个已不存在的 id 上

### 沉淀成回归测试

`scripts/check-toc.mjs` + `npm run check:toc`。

判据是硬的：**目录首项必须等于正文第一个 h2 的文字**。
比「肉眼看一眼」可靠 —— 这个 bug 就是肉眼漏掉的。

### 一条教训

**跨组件依赖「另一个组件渲染了什么」时，不要用路由状态当时钟。**
路由状态反映的是「导航开始了」，不是「内容上屏了」。
要观察的就是那个东西本身。

## ★ 路线 V2 与第 1 章交付（2026-11-05，已被 V3 取代）

**路线**：参考 hello-agents（16 章）和 waylandz 第 01 章，重新编排为 12 章三阶段。
完整依据见 vault：`02-学习路径/学习路线-V2-参考hello-agents与waylandz重编排.md`。

**已确认**：低代码、Agentic-RL、赛博小镇移出主线；综合项目选深度研究智能体（第 14 章）。

**第 1 章的数据口径**（写进课程，也写在练习文件头）：
- 单次会话测的，绝对值会漂移。同样短的请求在两次实验里是 757 ms 和 350 ms。只讲相对关系。
- 强制 miss 用随机 nonce 放在 system 最前面。每个点取 3 次最小值。
- A/B 交替测缓存，避免「跑久了变快」的漂移。
- 参考解法跑过一次真 API：中间一档（800 行）比 200 行快，这是噪声。课里已经写明，建议改 RUNS=5 再看。
- 「假想的标准多头」只用来说明量级，不是 DeepSeek-V3 的真实存法。
- 「缓存只能削 prefill」是推断。网络、排队、固定开销没有单独测。

**下一步**：等学习者提交 `ex:ttft` 的表、`ex:kv` 的自检结果、0007 的 TTFT 预算说明，再写第 2 章「能扛的客户端」。

## ★ 路线 V3：对齐 waylandz 书结构（2026-11-05）

**依据**：waylandz《AI Agent 架构模式与实战》，45 章，10 个部分加附录。页脚标注 CC BY-NC-SA 4.0 与 MIT，具体适用以仓库 LICENSE 为准。

**决定**：
- 书的结构做骨架，15 章（ch0–ch14），39 节。
- 必读 33 章，选读 12 章移出主线（已确认）。
- 代码自己写。书里的 Shannon 框架只作阅读参考，不作依赖。
- 版权：只借结构和概念，正文和代码都自己写，不把原文拷进站点。
- A 线（Agent 前端）和 DSH 插件保留，这是书里没有的部分。

**站点**：`src/content/manifest.ts` 已同步。第 0、1 章有内容，其余为草稿。完整路线见 vault 的 `学习路线-V3`。

## ★ 查证：书不覆盖推理机制（2026-11-09）

抽查了书里最相关的 12 章（22/23/31/33/34/35/36/37/38/39/42/44），全文关键词扫描：

- `prefill`、`decode`、`KV Cache`、`TTFT`：**0 次**（12 章都没有）
- `prompt cach`：只有第 39 章（6 次）和第 35、37、38 章各 1-3 次
- `Token 预算`：只有第 23 章（15 次）
- `吞吐`：0 次；`量化` 命中的是订阅栏的固定文字（「选择 Agent、量化」），不是正文

结论：这本书是 **Agent 架构书**，没有推理层的内容。第 0、1 章（API 与推理成本）只能靠论文和官方文档，书只能作为「成本控制的工程用法」的延伸（第 22、23、39 章）。

所以「完整参考教程」在第 0-1 章做不到，不要为了凑书的内容硬写。从第 2 章（能扛的客户端）起，书的覆盖才好起来。

## ★ 第二本参考书：Datawhale《Hello-Agents》（2026-11-09）

16 章 5 个部分，站点 `https://datawhalechina.github.io/hello-agents/`，docsify 结构（正文按 `#/./chapterN/<标题>` 取）。
**许可 CC BY-NC-SA 4.0**，和 waylandz 那本一样：只借概念、放链接，不转载正文。

覆盖情况（已核实到章节结构）：

| 它的章节 | 对应我们的 | 说明 |
| --- | --- | --- |
| 第三章 大语言模型基础 | 0001 | 3.1.2 Transformer、3.2.2 文本分词（BPE 带代码）、3.2.1 提示工程、温度与采样。**没有** prefill/decode/KV cache/TTFT |
| 第四章 智能体经典范式构建 | 第 4 章 | ReAct、Plan-and-Solve、Reflection，各有完整 Python 实现，1311 行 |
| 第七章 构建你的Agent框架 | 第 11 章 | 从零写框架 |
| 第八章 记忆与检索 / 第九章 上下文工程 | 第 7 章 | |
| 第十章 智能体通信协议 | 第 6 章 | MCP 等 |
| 第十二章 智能体性能评估 | 第 9 章 | **真正讲评测的章节**，补上了 waylandz 缺的那块 |
| 第十四章 自动化深度研究智能体 | 第 13 章 | |

所以两本书是互补的：waylandz 偏架构与生产化，Hello-Agents 偏「从零实现 + 评测」。
第 1 章仍然只有 first-party 资料（论文 + 官方文档），两本书都覆盖不到推理机制。

**踩过的坑**：改 manifest 的书表时写错了替换逻辑，WAYLANDZ 表变成空表，所有引用它的页面在渲染期抛错 → 500。
已在 `check:mdx` 加规则：`bookRef` 的键必须存在，表为空直接报错。这类错误必须停在检查阶段。

## ★ 第 2 章交付：能扛的客户端（2026-11-11）

两节：0008 生产级 LLM 客户端、0009 取消与重试。

**为什么这一章能对上书**：waylandz 第 42 章「Agent 超时与 Watchdog」是同一主题的 Agent 层版本，但它是 Agent 循环视角，不涉及 HTTP 客户端细节。所以书的映射只是延伸，主体内容是一手实测。

**先建了故障注入服务器**（`toolkit/fault-server.mjs`，39002 端口），因为原 mock server 只会正常返回，
没有东西可以重试。场景：ok / 429 / 500 / slow / drop / flaky / unstable / slowbody。

**实测出来的关键事实**（课里都用了）：
- fetch 对 429/500 **不抛错**，只把 res.ok 设成 false
- 超时 → TimeoutError(code 23)；手动取消 → AbortError(code 20)；断流 → TypeError: terminated
- 已 abort 的 signal 复用 → 1ms 就抛错，请求根本不发出去
- AbortSignal.any 合成后，错误名会保留触发源，所以仍能区分超时/取消
- 重试收益：p=0.5 时 1/3/5 次的成功率 50%/90%/95%，理论 50/87.5/96.9（实测 40 次/档）
- 中途取消：完整 3015ms/10 字 vs 700ms 取消 1005ms/3 字，省约 2100ms

**踩到的坑**：
- Node 的 --experimental-strip-types 不支持 TS「参数属性」（constructor(public kind: Kind)），
  会报 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX。脚手架改成普通字段声明。
- 用正则去掉 `wip: true` 时留下了双逗号，构建报 Unexpected token。
- 用 `npm run fault:serve` 当锚点替换会命中 `fault:server`（前缀匹配）。

**自查（按学习者要求做的）**：以初学者身份通读两节，改了 13 处——
0008：标题「四种」和表格 6 行不符、缺可运行的超时代码、1−p^n 没解释、熔断没定义、
实验没写要先启服务器、总预算没给实现思路、缺决策流程图、端口冲突没提、静默成功的后果没说清；
0009：两件事表述、缺触发取消的代码、引用按编号易变、AbortSignal.any 兼容性、
已到内容的代码骨架、重试前提没突出、产出说明。
另外软化了两个过满的说法（「只会让限流更严」「工业界的做法」），并加了章末的「能教别人」六问清单。

## ★ 教学规则：写代码之前，先给数据形状（2026-11-12）

学习者的原话：「我对于这个各种情况的返回值并不熟悉，我没法知道具体的字段在什么位置，
不然我根本不知道怎么写代码。」

他在 ex:client 上卡了两轮，不是因为不懂重试逻辑，而是不知道：
- `retry-after` 在 `res.headers.get()` 里，返回**字符串**、单位**秒**
- 超时/取消看 `e.name`，断流的底层原因在 `e.cause.message`
- 流式内容在 `d.choices?.[0]?.delta?.content`，最后一块是 `undefined`
- `signal.reason` 是错误对象

**规则**：任何「让你写一段代码」的课或练习，必须同时给出**这一节会碰到的所有数据的形状**，
包括字段名、类型、单位、可能为 null/undefined 的情况。只写「要做什么」不够。

**落地的三个位置**：
1. 课里：一行表格或速查卡链接（`/reference/error-shapes`）
2. 练习文件顶部：一个「字段速查」注释块，写代码时第一眼能看到
3. 站点的速查区：完整版，可随时查

**每章交付前的自检项**：这一章要求写的每一行代码，用到的每个值，读者知不知道从哪拿？
不知道就把那一行加进速查卡。

## ★ 补充规则：速查卡是「补充」，不是「替代」（2026-11-14）

学习者的原话：「你这种不应该让我去速查表里看，应该就直接写在这个位置。」

我在 0009 的正文里放了一个「字段在哪」的提示框，内容是「完整的位置表在速查卡」——
这等于把讲清楚的责任推给了另一个页面。同样的问题在 0008 也有一处。

**规则**：正文里用到的字段，必须在**用它的那个位置**直接给出来（表格或代码片段）。
速查卡只能作为「还有更多」的延伸入口，绝不能承担「这一节需要的基本信息」。

判断标准：把速查卡那页删掉，这一节还读得懂吗？读不懂就是没写清。

## ★ 再补一条：讲到某个响应，就把那段真实原文放进来（2026-11-14）

学习者第二次纠正我：「如果这一章节中用到了这个真实响应，就应该有一段真实响应的内容放在这里。」

第一次我只做了「字段表」（值在哪），但那仍然是抽象描述。他要的是**原文**：
429 的完整 HTTP 响应（含响应头）、错误对象的实样子、取消时收到的半截流。

**规则**：课里只要提到某个具体响应/事件，就在那一处贴它的真实原文（可截断，但要标明）。
字段表是「索引」，原文是「证据」，两个都要，原文优先。

**写法约定**：
- 超长单行（如 SSE 的 250 字符）要折行显示，并注明「线上是单行」
- 折行不能改数据，断点要落在 JSON 的真实结构处
- 截断的地方要说清「后面没有了」，因为截断本身就是知识点（半块 JSON）

## ★ 课外阅读上线：土豆姐的 Bot 方法论（2026-12-02）

学习者给了一条推文（@kylewmi 整理的 poteto 方法论），要求「总结成一个课外阅读的课程，图文详尽」。

**做法**
- 新增分区 `readings`（manifest + 侧栏 + 首页 + 顶栏「阅读」），和章节、速查卡并列
- 正文按「材料来源 → 为什么 → 怎么做 → 怎么落地 → 我的保留意见」重排，
  不照搬原文的十二章顺序（原顺序是入门→进阶→实战，学习者的诉求是「先看懂逻辑再决定要不要抄」）
- 6 张原创 SVG 插图（`ReadingFigures.tsx`），不热链原文配图：版权不可控、色板不一致、信息量过大
- 每张图配「该看什么」的图注，而不是标题式图注

**来源分级写进正文了**：一手（poteto 演讲/访谈）／二手（kylewmi 长文）／二手但独立（Self Aligned 技术拆解）／三手（摘要评论）。
三个数字特别标注了「自述，未核验」：2,500 PR、13 个 agent 各造验证、9–13 个假失败。
第五部分写了「我的保留意见」五条，包括「全自动上线别学」。

**踩的工具坑**
- Chrome CDP 直连截图脚本挂死（Runtime.evaluate 在 session 转发下找不到）→ 放弃
- 内置 `browser_screenshot` 报 schema 错（`originalDimensions` 未声明）→ 不可用
- 最终方案：项目里自带 playwright（`node_modules/.bin/playwright`），
  必须在**项目目录内**跑脚本才能解析到包；按元素 `locator.screenshot()` 逐图检查
- 必须 `nvm use 24`：playwright 要 Node ≥ 20

**图排版的三类错误（都靠逐图截图发现）**
1. SVG marker 箭头被相邻方框盖住 → 改用「→」字符
2. 说明文字 y 坐标压在证据条上 → 重排垂直分区
3. 时间轴 7 列文字超宽互相重叠 → 每列文案压到 ≤ 9 字、允许两行
**结论：手写 SVG 必须逐图截图目检，代数式核对坐标不可靠。**

## ★ 第 5 章交付：Agent 前端（2026-12-04）

三节：0015 流式渲染与 tool_call 拼装、0016 审批与取消、0017 聊天面板（作品）。

**为什么这一章要开一个新前端项目**：前三章的练习都是 Node 脚本，但「Agent 前端」这个岗位
考的是浏览器里的东西。learner 本身是前端工程师，用 Vite + React 是他的主场，
而且 0017 明确是「作品」——要能放进简历、面试时打开演示。

### lab/web/ 结构

- Vite 8 + React 19 + TS，独立 package.json（在 lab/web 内 npm install）
- `vite.config.ts` 配 `/api` proxy 到 mock（39001）——**这是重点教学点**：
  key 不能进浏览器，真实项目必须走后端代理
- `src/stream.ts`：parseSSELines + ToolCallAssembler（两个 TODO，纯函数）
- `src/approval.ts`：ApprovalGate（一个 TODO，Promise 挂起）
- `src/App.tsx`：能跑的面板，三处 TODO（工具卡片 / 审批 / 停止）
- `check.ts`：33 项自检，前 13 项纯函数、后 20 项真打 mock
- 根目录加了 `npm run web` / `npm run ex:web`

### 实测教学素材

- 真实流式 tool_call 的 7 个 chunk（id/name 只在首块、arguments 四字符一段切）
- EventSource 只能 GET，所以浏览器必须 fetch 手撸（这是真实的面试考点）

### 自检抓出的一个真 bug（写进课里了）

我第一版 `parseSSELines` 用 `buffer.split('\n\n')`，看起来对，
但 `"\r\n\r\n"` 里根本没有 `\n\n` 这个子串，CRLF 服务端会一个事件都切不出来。
必须先 `replace(/\r\n/g, '\n')` 再切。**这是自检的第 5 项抓出来的。**

### 数字对不上的自我修正

第一稿在 0015 写「自检 34 项 / 最后 11 项」、0016 写「12 项」，
实际跑出来是 33 项、分组 5/8/20、审批 14 项。全部按实测数字改正。

### 这一章与前面章节的接续

- 0015 用第 0002 节的 SSE 知识，但补了浏览器特有的三个坑（EventSource、汉字截断、跨块事件）
- 0016 是第 0009 节的镜像：那次是「用户停 Agent」，这次是「Agent 停下来等用户」
- 0017 把第 3 章的循环搬进 React，并给了完整的 messages 形状（含 tool_call_id 必须一致）

## ★ 被指出「练习找不到」：目录约定断了（2026-12-07）

学习者问「你生成的 todo 在哪，我怎么没有看到」，我猜了两次都没猜对，
最后追问才确认：他问的是「这一章要写的代码在哪」。

**根因**：前四章练习都在 `lab/exercises/NN-xxx/`，第 5 章因为要跑浏览器界面，
新开了一个平级的 `lab/web/`。**目录约定断了，但没有任何地方说明这件事。**

**修法（四处）**：
1. `lab/exercises/README.md`：一张「第几章 → 代码在哪」的表，并单独解释第 5 章为什么例外
2. `lab/README.md`：仓库根的指针
3. `npm run todos`：列出所有待写位置和行号（`npm run todos web` 只看前端）
4. 三节课正文里直接写文件路径 + 行号

**教训**：换目录结构可以，但**必须在「原来的位置」留指路牌**。
学习者是按习惯找的，习惯来自前面四章——约定一旦破了，他会先怀疑自己。

## ★ 第 5 章脚手架的三个缺陷（实测发现，2026-12-07）

学习者写完 stream.ts 两个 TODO、跑起来看界面时暴露的，都是我的设计问题：

1. **`finally` 里 `gateRef.current.cancelAll()` 会抛「还没写」。**
   approval.ts 还没实现时，这行让整个 send() 抛 unhandled rejection，
   页面报错、什么都看不到。修法：闸门调用全部包 try/catch，让未实现的模块不挡住已验证的部分。
   **教训**：脚手架里对「尚未实现的依赖」调用必须容错，否则读者会在错误的地方找问题。

2. **默认传 tools，导致看不到「纯文字流式」。**
   mock 一收到 tools 就返回 tool_calls，正文只有一句「我来调用工具。」，
   读者以为流式坏了。修法：加「工具」开关，默认关。

3. **mock 吐太快，看不出流式。**
   默认 8ms/块，整段 206ms 就送完。修法：mock 加 `?delay=N`，前端用 45ms，
   总耗时 515ms，肉眼能看到字在长。

这三条都是「明明功能是好的，但读者以为坏了」——比真 bug 更浪费学习者的时间。
