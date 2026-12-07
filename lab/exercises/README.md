# 练习索引

按章节查「这一章的代码在哪」。

| 章 | 课程节 | 练习位置 | 跑什么 |
| --- | --- | --- | --- |
| 0 | 0001–0004 | `exercises/01-raw-api/` | `npm run ex:stream` · `npm run ex:tools` |
| 1 | 0005–0007 | `exercises/02-inference/` | `npm run ex:kv` · `npm run ex:ttft` |
| 2 | 0008–0009 | `exercises/03-resilience/` | `npm run ex:client` |
| 3 | 0010–0012 | `exercises/04-agent-loop/` | `npm run ex:loop` |
| 4 | 0013–0014 | `exercises/05-react/` | `npm run ex:react` |
| 5 | 0015–0017 | **`web/src/`** ← 注意，不是本目录 | `npm run ex:web` |

## 第 5 章为什么不在这个目录下

前四章的练习都是「一个 .ts 文件 + 自检」，跑在终端里就够。

第 5 章是 **Agent 前端**，要真的在浏览器里跑界面，所以是一个独立的 Vite + React 项目，
放在 `lab/web/`（和 `exercises/` 平级）：

```text
lab/
├── exercises/          ← 第 0–4 章
│   ├── 01-raw-api/
│   ├── 02-inference/
│   ├── 03-resilience/
│   ├── 04-agent-loop/
│   └── 05-react/
└── web/                ← 第 5 章（Vite 项目，有自己的 package.json）
    └── src/
        ├── stream.ts     ← 0015 的两个 TODO
        ├── approval.ts   ← 0016 的 TODO
        └── App.tsx       ← 0017 的三个 TODO
```

它在 `web/` 有自己的 `package.json`，所以要单独装依赖（已经装好了，不用再装）。

## 三个入口

```bash
cd ~/Desktop/Personal/agent-lab/lab

npm run todos         # 列出所有还没写的地方（带行号）
npm run todos 05      # 只看某一组（这里 05 = exercises/05-react）
npm run todos web     # 只看第 5 章前端
```

## 每一章怎么跑

**第 0–4 章**：纯 Node 脚本，绝大多数要 mock 在跑。

```bash
npm run mock          # 终端 1
npm run ex:xxx        # 终端 2
```

**第 5 章**：要两个服务 + 一个浏览器。

```bash
npm run mock          # 终端 1：mock API（39001）
npm run web           # 终端 2：前端 dev server（5273）
npm run ex:web        # 终端 3：自检（不需要浏览器）

# 浏览器打开 http://localhost:5273
```

## 自检没过怎么办

每个练习文件的开头都有一段注释，里面有：

- 「要写什么」—— 这一节的任务和验收标准
- 「字段速查」—— 会碰到的数据长什么样
- 「常见错误对照」—— 报错和症状的对应

先看这三段，再对照自检输出。
