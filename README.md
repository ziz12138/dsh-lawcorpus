# dsh-lawcorpus · 法学论文框架语料库

一个 **DeepSeek Harness 插件**，内置近三年（2024–2026）四本 CLSCI 法学期刊（中国法学 / 比较法研究 / 法学研究 / 中外法学）真实论文的题名、作者、摘要、关键词与目录骨架，全部**本地离线、零依赖**。

做的是「论文框架语料库」：把期刊论文的**目录（章节小标题）、摘要、关键词、题名**结构化存成 JSONL，供模型在选题、仿写、投稿对标时检索与画像。**不存全文，不回传任何服务器。**

---

## 语料范围

> 下表为打包时的快照；具体篇数、按刊/按年分布、完整率以 `lawcorpus_status` 的实时输出为准。

| 期刊 | 2024 | 2025 | 2026 | 合计 |
|---|---|---|---|---|
| 中国法学 | 89 | 90 | 74 | 253 |
| 比较法研究 | 82 | 82 | 56 | 220 |
| 法学研究 | 69 | 70 | 58 | 197 |
| 中外法学 | 42 | 82 | 56 | 180 |
| **合计** | **282** | **324** | **244** | **850**（含 3 篇笔谈/编者按） |

- 850 = 847 篇标准论文 + 3 篇笔谈/编者按。
- 标准论文的**摘要 / 关键词 / 目录完整率均为 100%**，无乱码、无缺期号、无单字作者。
- 对照 CLSCI 24 种，还缺 20 本刊（当前只覆盖 4 本）。

### 数据源限制（如实声明）

1. **中外法学 2024** 只有 42 篇——源 PDF 本身只含第 3、4、6 三期（缺 1、2、5 期）。
2. **2026 年**各刊篇数偏少——期刊当年尚未出全。
3. 少数**期号**靠封面 `Vol./No.` 提取或按「期号缺口」回填，个别可能不精确。
4. 体裁（教义学/实证/比较法/案例评析等）与标题句式是**规则 + 词表抽取**，只当骨架参考，不保证与期刊官方分类一致。

---

## 五个工具

| 工具 | 用途 | 关键参数 |
|---|---|---|
| `lawcorpus_status` | 语料覆盖情况：总篇数、按刊/按年、完整率、缺哪些刊 | `journal`、`verbose` |
| `lawcorpus_profile` | 体裁/句式/功能句/字数/关键词画像 | `journal`、`yearFrom`、`yearTo`、`genre`、`topic` |
| `lawcorpus_frame` | 按选题抽「框架卡」（问题/方法/结论槽位 + 目录骨架 + 高频词） | `topic`（必填）、`journal`、`genre`、`limit` |
| `lawcorpus_match` | 把你的摘要/标题/关键词对标本库，给出最近似论文与差距 | `abstract`（必填）、`title`、`keywords`、`journal` |
| `lawcorpus_export` | 导出 CSV / JSONL / Markdown | `format`、`journal`、`yearFrom`、`yearTo`、`outFile`、`includeAbstract`、`overwrite` |

导出仅允许写入会话工作区，默认不覆盖已有文件；确需覆盖时显式设置 `overwrite=true`。`lawcorpus_match` 的分数表示查询词元覆盖率，用于粗略参考，不代表语义相似概率或投稿录用概率。

典型用法示例：

```
lawcorpus_frame topic="数据可携权" journal="法学研究"
lawcorpus_match abstract="……" title="……" keywords=["……"] journal="中国法学"
lawcorpus_profile journal="中外法学" yearFrom=2024 yearTo=2026
lawcorpus_status verbose=true
```

---

## 安装与更新（DeepSeek Harness ≥ 0.3.0-rc.3）

本包是一个 DSH 本地 bundle，`package.json` 的 `engines.dsh` 要求 `>=0.3.0-rc.3`（只设最低门槛，不设版本上限）。运行时由 DSH 自带，不需要在插件目录里 `npm install`。

- **安装**：在 DeepSeek Harness 里让代理调用 `plugin_manager` 工具，`action: "install_bundle"`，`target` 填本目录的绝对路径（目录本身就是包入口，`package.json` 已声明 `dsh.bundle.patch`）。也可以继续用现有的 `link:` 方式装进 profile；不要手工改 profile 的 `package.json` 或 `cordis.patch.yml`，这些由 Harness 写入。
- **更新**：替换/修改本目录文件后，调用 `plugin_manager`，`action: "set_bundle"`、`target: "dsh-lawcorpus"`、`enabled: true`，让 Harness 重新组合该 bundle（即使当前已是启用状态也会重载；`application: "applied"` 即已生效，无需重启）。`set_plugin` 只能寻址带独立 patchId 的插件行，对 bundle 内部的 `include:lawcorpus` 会返回 `unaddressable`，不适用于本包。
- **排查**：`plugin_manager` 的 `list_plugins` 里看 `dsh-lawcorpus` 一行的 `installed` / `enabled` / `error`。如果 `error.code` 是 `incompatible-version`，说明当前运行的 DSH 低于最低支持版本 `0.3.0-rc.3`（声明本身被改坏也会如此）；≥ 0.3.0-rc.3 的版本不会再因为版本声明被拦截。

插件配置由本包的 `cordis.patch.yml` 提供（`dataDir`、`topK`、`maxCards`、`journals` 与五个 `enable*` 开关）。`dataDir` 留空即直接读插件自带的 `data/*.jsonl`（只读）。也可以改成自定义目录，放入同格式 JSONL 后本插件照常检索。

### 兼容性策略（v0.4.1 起）

- `engines.dsh: ">=0.3.0-rc.3"`：只保留最低版本门槛，**不再设上限**。DSH 以后的版本不会仅因声明写的是旧版本号而被宿主或 dsh-market 判成 `incompatible-version`；低版本里 0.3.0-rc.3 及以上的仍然适配，0.2.x 等原本就不支持的版本继续被拦住。
- `peerDependencies` 保留 `@deepseek-ai/dsh-tools: ">=0.3.0-rc.3"`：目录是 profile 外的 `link:` 时，宿主靠这条声明把 `@deepseek-ai/dsh-tools` 解析到运行时自带的包，不能删。manifest 带 `engines.dsh` 时，DSH 与 dsh-market 的适配判断只看 `engines.dsh`，peer 不参与版本判定。
- **真正的适配性由运行时检验**：插件加载时会检查宿主 `defineTool` 是否存在、`ctx.tools.register` 是否可用，并对工具注册做真实校验；任何一项失效（或启用的工具全部注册失败）会直接抛出「与当前 DeepSeek Harness 不兼容」的错误，而不是静默地加载成“0 个工具”。注意 dsh-market 的搜索/发现只读 `package.json`、不执行插件，因此“真正不适配”只能在 DSH 加载或运行插件时暴露，市场卡片无法预先知道。
- 升级后想复查是否真兼容，运行 `test/real-host.mjs`：它加载当前安装 DSH 自带的真实 `@deepseek-ai/dsh-tools`，编译 5 个工具、校验参数/输出 schema、render 与导出。v0.4.1 在本机 DSH 0.4.0-alpha.1 上测试全部通过。之前已对照 0.3.0-rc.3 → 0.4.0-alpha.1 的升级说明确认所用 API 没有改名或移除。

## 测试

在插件目录下运行（用 DSH 运行时自带的 Node，例如 `harness-home/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe`，或 Electron-as-node）：

```powershell
# 1) 离线回归：用 test/stub.mjs 假装 defineTool，不依赖 DSH 安装
node test/run.mjs
node test/auto.mjs
node test/edge.mjs

# 2) 真实宿主契约测试：加载当前安装 DSH 的 @deepseek-ai/dsh-tools（本轮在 0.4.0-alpha.1 上验证），
#    用真实 defineTool 编译五个工具，校验参数/输出 schema、render、真实参数校验与导出落盘
$env:ELECTRON_RUN_AS_NODE = '1'
& '<DSH安装目录>\DeepSeek Harness.exe' '<本目录>\test\real-host.mjs'
```

`real-host.mjs` 会自动在 `$env:DSH_INSTALL_DIR` 同级的 `dsh-tools/lib/index.js`、或 `$env:DSH_NODE_EXECUTABLE` 旁的 `app.asar` 里找真实 dsh-tools；普通 Node 读不到 `app.asar` 时会打印提示并跳过（退出码 0）。也可以显式设置 `DSH_LAWCORPUS_REAL_TOOLS` 为 `dsh-tools/lib/index.js` 的路径。

## JSONL 字段

每行一条记录（`data/articles_<刊>_<年>.jsonl`）：

```json
{"id":"…","journal":"中国法学","year":2024,"issue":4,"title":"…","authors":["…"],"abstract":"…","keywords":["…"],"outline":["一、…","二、…"],"outlineCount":5,"pages":"…","startPage":88,"type":"article","source":"…","quality":{},"extractedAt":"…"}
```

---

## 实现说明

- 纯 ESM、**零依赖**（无 sqlite / 原生模块），Node `^24.22.3 || >=26.13.1`（与 DSH 0.4.0-alpha.1 对齐）；宿主工具 API 来自 `@deepseek-ai/dsh-tools`（peer 声明 `>=0.3.0-rc.3`，不设上限；已在 0.3.0-rc.3 与 0.4.0-alpha.1 验证）。
- 检索 = 内存 BM25（字段权重：标题 3 / 关键词 4 / 摘要 1，汉字 bigram + 拉丁整词分词）。
- 语料在启动时载入内存并按文件 `mtime+size` 缓存；千篇以内量级瞬间完成。

## 自动触发（law-paper-writing skill）

本插件附带了全局 Skill `skill/law-paper-writing/SKILL.md`。插件加载时（apply 阶段）会**自动把它装进** harness-home 的 `skills/law-paper-writing/SKILL.md`（`DSH_HOME` 环境变量指向 harness-home），插件加载后新开会话即可自动触发，**无需手动拷贝**：检测到你在做**法学论文相关事项**（写摘要/标题/关键词/目录、选题、润色、审稿自查、投稿对标、搭论证框架）时会**自动调用** `lawcorpus_*` 工具，无需手动点名。详见该 SKILL.md 的触发规则与场景映射表。

自动安装只做「缺失时补齐」：目标文件已存在则不覆盖（保留你改过的版本）；`DSH_HOME` 未设置或插件包内缺源文件时仅告警跳过，不影响插件加载。若 skill 尚未出现在技能列表，新开一个会话即可。

> 提示：具体篇数、覆盖、完整率以 `lawcorpus_status` 的输出为准；SKILL.md 里不写死数字。

## 扩展语料（tools/）

`tools/` 目录提供从「可搜索」PDF 重建/扩展语料的脚本（`build_corpus.py` / `run_batch.sh` / `summary.py` / `analyze.py` / `任务书.md`）。想加新刊、加新年份、换数据源时先读 `tools/README.md` 与 `tools/任务书.md`，再用 `bash tools/run_batch.sh <PDF目录>` 重建 `data/*.jsonl`。日常查询无需这些脚本。

## 边界声明

- 语料为**题录层**（题名/作者/摘要/关键词/目录），不含全文，无法回答「某篇原文第几段写了什么」。
- 体裁、标题句式、功能句分类为规则抽取，供「骨架参考」，不是官方标注。

## 变更记录

- v0.4.1：取消 DSH 版本声明上限——`engines.dsh` 与 `@deepseek-ai/dsh-tools` peer 改为 `>=0.3.0-rc.3`，避免后续 DSH 升级再次因过期声明被市场/宿主误判不适配；`lib/index.js` 增加运行时快速失败检查（`defineTool` 缺失、`ctx.tools.register` 不可用、或启用的工具全部注册失败时抛出明确的不兼容错误，不再静默 0 工具）；工具行为与语料未变，真实宿主测试在 DSH 0.4.0-alpha.1 通过。
- v0.4.0：适配 DeepSeek Harness 0.4.0-alpha.1——将 `engines.dsh` 从 `^0.3.0-rc.3` 扩为 `^0.3.0-rc.3 || ^0.4.0-alpha.1`（修复新版 DSH 下 `incompatible-version` 导致插件不加载），`@deepseek-ai/dsh-tools` peer 范围与 README 同步；对照 v0.3.0-rc.4 / v0.4.0-alpha.1 升级说明确认所用 API 无破坏性变更，并用新版真实 `dsh-tools` 跑通 `test/real-host.mjs`（真实 `defineTool`、参数/输出 schema、render、真实参数校验与导出落盘）；`lib/` 逻辑与语料数据未变。
- v0.3.0：适配 DeepSeek Harness 0.3.0-rc.3——`package.json` 新增 `engines.dsh: "^0.3.0-rc.3"`（修复启动时 `incompatible-version` 导致插件不加载），同步 `@deepseek-ai/dsh-tools` 对等依赖到 `^0.3.0-rc.3`、Node 引擎到 `^24.22.3 || >=26.13.1`；新增 `test/real-host.mjs` 真实宿主契约测试（真实 `defineTool` 编译、参数校验、输出 schema 校验、render、导出落盘）；README 安装/更新说明改为 `plugin_manager` 流程。工具逻辑与语料数据未变。
- v0.2.2：修复 `lawcorpus_status` 按刊过滤时把已覆盖刊误报为「还没覆盖」；单字主题词查询给出明确提示；导出默认文件名改用本地时间（原为 UTC）；相对 `dataDir` 改为以插件目录为基准；`inject` 声明补全 `workingDirectory`；修正打包中 `tools/任务书.md` 文件名乱码。
- v0.2.1：`lawcorpus_frame` 体裁筛选假阴性修复、`lawcorpus_match` 评分改为词元覆盖率、导出路径安全加固、skill 安装防并发竞态、`lawcorpus_status` 增加 verbose 逐年矩阵。
- v0.2.0：首版。
