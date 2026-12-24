#!/usr/bin/env node
/**
 * 真实宿主契约测试：用当前安装的 DSH 自带的 @deepseek-ai/dsh-tools（而不是 test/stub.mjs）
 * 校验 dsh-lawcorpus：
 *   - defineTool 能编译 5 个工具的入参与输出 schema（object 节点显式 additionalProperties）
 *   - execute 的返回值通过真实 validateJsonSchemaValue 且可无损 JSON 序列化
 *   - output.render(args, value) 返回可序列化的文本块
 *   - 真实 defineTool 的参数校验生效（缺必填参数 → ToolArgsError）
 *   - workingDirectory.ensure(agent, signal) 契约下导出落在会话工作区
 *
 * 用法（必须用 DSH 自带的 Electron 运行时；普通 Node 读不到 app.asar 内的包）：
 *   PowerShell:
 *     $env:ELECTRON_RUN_AS_NODE = '1'
 *     & '<DSH 安装目录>\DeepSeek Harness.exe' '<本目录>\test\real-host.mjs'
 *
 * 自动定位顺序：DSH_INSTALL_DIR 同级的 dsh-tools → DSH_NODE_EXECUTABLE 旁的 app.asar →
 * DSH_LAWCORPUS_REAL_TOOLS（显式 file URL 或绝对路径，优先级最高）。
 * 找不到真实包时打印提示并以 0 跳过（其余测试继续用 test/stub.mjs）。
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");

/** 找到当前安装的 @deepseek-ai/dsh-tools 的 lib/index.js（file URL）。 */
function locateRealTools() {
  const explicit = process.env.DSH_LAWCORPUS_REAL_TOOLS?.trim();
  if (explicit) return explicit.startsWith("file:") ? explicit : pathToFileURL(explicit).href;
  const candidates = [];
  if (process.env.DSH_INSTALL_DIR) {
    // 当前 DSH 的 DSH_INSTALL_DIR 指向 .../@deepseek-ai/dsh
    candidates.push(path.join(process.env.DSH_INSTALL_DIR, "..", "dsh-tools", "lib", "index.js"));
    // 兼容窗口：若它指向 .../dsh/node_modules/@deepseek-ai/dsh
    candidates.push(path.join(process.env.DSH_INSTALL_DIR, "..", "..", "dsh-tools", "lib", "index.js"));
  }
  if (process.env.DSH_NODE_EXECUTABLE) {
    const exeDir = path.dirname(process.env.DSH_NODE_EXECUTABLE);
    candidates.push(
      path.join(exeDir, "resources", "app.asar", "dsh", "node_modules", "@deepseek-ai", "dsh-tools", "lib", "index.js"),
    );
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return pathToFileURL(candidate).href;
    } catch {
      /* 普通 Node 读不到 app.asar 时继续找下一个候选 */
    }
  }
  return undefined;
}

/** 校验 object 节点都显式声明 additionalProperties（DSH 0.3.0+ 的 value schema DSL 要求；本轮在 0.4.0-alpha.1 验证）。 */
function checkOpenness(node, where) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((child, index) => checkOpenness(child, `${where}[${index}]`));
    return;
  }
  if (node.type === "object") {
    assert.equal(typeof node.additionalProperties, "boolean", `${where} 是 object 但缺少 additionalProperties`);
  }
  if (node.properties) for (const [key, value] of Object.entries(node.properties)) checkOpenness(value, `${where}.${key}`);
  if (node.items) checkOpenness(node.items, `${where}[]`);
  if (node.oneOf) checkOpenness(node.oneOf, `${where}.oneOf`);
  if (node.anyOf) checkOpenness(node.anyOf, `${where}.anyOf`);
}

async function main() {
  const toolsUrl = locateRealTools();
  if (!toolsUrl) {
    console.log("⚠ 未找到当前安装的 @deepseek-ai/dsh-tools（app.asar 需用 DSH 自带的 Electron 运行时）。");
    console.log("  跳过真实宿主契约测试；其余测试（test/run.mjs、test/auto.mjs、test/edge.mjs）使用 test/stub.mjs 照常可跑。");
    console.log('  用法：ELECTRON_RUN_AS_NODE=1 "<DeepSeek Harness.exe>" test/real-host.mjs');
    return 0;
  }

  let realTools;
  try {
    realTools = await import(toolsUrl);
  } catch (error) {
    console.error(`✗ 无法加载真实 @deepseek-ai/dsh-tools：${toolsUrl}`);
    console.error(error?.stack ?? error);
    return 1;
  }

  let version = "unknown";
  try {
    version = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../package.json", toolsUrl)), "utf8")).version;
  } catch {
    /* 版本号只用于打印 */
  }
  console.log(`== dsh-lawcorpus 真实宿主契约测试（@deepseek-ai/dsh-tools ${version}）==`);

  process.env.DSH_LAWCORPUS_TOOLS_SPEC = toolsUrl;
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "lawcorpus-host-home-"));
  const workdir = fs.mkdtempSync(path.join(os.tmpdir(), "lawcorpus-host-work-"));
  process.env.DSH_HOME = tmpHome;
  const cleanups = [];

  try {
    const mod = await import(pathToFileURL(path.join(root, "lib/index.js")).href);
    assert.equal(typeof mod.apply, "function", "插件应导出 apply");
    assert.deepEqual([...mod.inject].sort(), ["tools", "workingDirectory"], "插件 inject 声明");

    const registered = [];
    const logs = { info: [], warn: [] };
    const fakeCtx = {
      logger: {
        info: (...parts) => logs.info.push(parts.join(" ")),
        warn: (...parts) => logs.warn.push(parts.join(" ")),
        error: (...parts) => logs.warn.push(parts.join(" ")),
      },
      inject(deps, callback) {
        assert.deepEqual([...deps].sort(), ["tools", "workingDirectory"], "apply 内 inject 的依赖");
        const sctx = {
          tools: {
            register(tool) {
              registered.push(tool);
              return () => {
                const index = registered.indexOf(tool);
                if (index >= 0) registered.splice(index, 1);
              };
            },
          },
          workingDirectory: { ensure: async () => workdir },
          get: () => undefined,
        };
        const result = callback(sctx);
        if (typeof result === "function") cleanups.push(result);
        return result;
      },
    };

    mod.apply(fakeCtx, {});
    assert.equal(logs.warn.length, 0, `apply 阶段不应有告警：${logs.warn.join(" | ")}`);

    // 自动安装 skill 到临时 DSH_HOME（不影响真实用户目录）
    const installedSkill = path.join(tmpHome, "skills", "law-paper-writing", "SKILL.md");
    assert.ok(fs.existsSync(installedSkill), "apply 应把 skill 装进 $DSH_HOME/skills");
    assert.equal(
      fs.readFileSync(installedSkill, "utf8"),
      fs.readFileSync(path.join(root, "skill/law-paper-writing/SKILL.md"), "utf8"),
      "安装的 SKILL.md 应与包内源文件一致",
    );

    const expected = ["lawcorpus_export", "lawcorpus_frame", "lawcorpus_match", "lawcorpus_profile", "lawcorpus_status"];
    assert.deepEqual(registered.map((tool) => tool.name).sort(), expected, "应注册 5 个 lawcorpus_* 工具");
    const byName = new Map(registered.map((tool) => [tool.name, tool]));

    for (const tool of registered) {
      assert.equal(tool.parameters?.type, "object", `${tool.name}.parameters 应是 defineTool 编译后的 object JSON Schema`);
      assert.equal(tool.parameters?.properties !== undefined, true, `${tool.name}.parameters 缺 properties`);
      assert.equal(tool.output?.schema?.type, "object", `${tool.name}.output.schema 应为 object`);
      assert.equal(typeof tool.output?.render, "function", `${tool.name} 缺 output.render`);
      assert.equal(typeof tool.execute, "function", `${tool.name} 缺 execute`);
      checkOpenness(tool.output.schema, `${tool.name}.output.schema`);
    }
    console.log("  ✓ 5 个工具经真实 defineTool 编译并注册，输出 schema 全部显式 additionalProperties");

    const signal = new AbortController().signal;
    const exec = { agent: { id: "lawcorpus-real-host-test" }, signal };
    const run = async (name, args) => {
      const tool = byName.get(name);
      assert.ok(tool, `没有注册 ${name}`);
      const value = await tool.execute(args, exec);
      assert.equal(
        JSON.stringify(JSON.parse(JSON.stringify(value))),
        JSON.stringify(value),
        `${name} 返回值必须是可无损序列化的 JSON`,
      );
      const violations = realTools.validateJsonSchemaValue(tool.output.schema, value, "value");
      assert.deepEqual(violations, [], `${name} 返回值不符合 output.schema：${violations.join("; ")}`);
      const blocks = tool.output.render(args, value);
      assert.ok(Array.isArray(blocks) && blocks.length > 0, `${name} output.render 应返回非空 ContentBlock[]`);
      assert.ok(
        blocks.some((block) => block && typeof block === "object" && typeof block.text === "string" && block.text.length > 0),
        `${name} output.render 应包含非空文本块`,
      );
      assert.equal(
        JSON.stringify(JSON.parse(JSON.stringify(blocks))),
        JSON.stringify(blocks),
        `${name} output.render 结果必须可无损序列化`,
      );
      console.log(`  ✓ ${name}(${JSON.stringify(args)}) 输出通过 schema 校验，render 有文本`);
      return value;
    };

    const status = await run("lawcorpus_status", {});
    assert.equal(status.ok, true);
    assert.equal(status.total, 850, "内置语料应仍为 850 条题录");

    const verbose = await run("lawcorpus_status", { verbose: true, journal: "法学研究" });
    assert.equal(verbose.verbose, true);
    assert.ok(Array.isArray(verbose.matrix) && verbose.matrix.length > 0, "verbose=true 应返回逐年矩阵");

    const profile = await run("lawcorpus_profile", { journal: "法学研究" });
    assert.ok(profile.total > 0);

    const frame = await run("lawcorpus_frame", { topic: "数据", genre: "实证研究" });
    assert.ok(frame.matched > 0 && frame.cards.length > 0, "frame 应命中并产出卡片");

    const match = await run("lawcorpus_match", {
      abstract: "本文以算法解释权为对象，通过比较域外立法并实证考察我国司法实践，提出算法解释权的规范构造与行使边界。",
      title: "算法解释权的规范构造与行使边界",
      keywords: ["算法解释权", "规范构造"],
    });
    assert.ok(match.nearest.length > 0, "match 应返回最近似论文");

    const exported = await run("lawcorpus_export", { format: "csv", journal: "法学研究" });
    assert.ok(exported.count > 0 && exported.bytes > 0, "导出应有记录与字节数");
    const relative = path.relative(workdir, exported.file);
    assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative), "导出应落在 workingDirectory.ensure 返回的工作区内");
    assert.ok(fs.existsSync(exported.file) && fs.statSync(exported.file).size > 0, "导出文件应真实存在");

    await assert.rejects(
      () => byName.get("lawcorpus_frame").execute({}, exec),
      (error) => error?.name === "ToolArgsError" && /topic/.test(String(error?.message)),
      "缺少必填参数应由真实 defineTool 拒绝（ToolArgsError 提到 topic）",
    );
    console.log("  ✓ 参数校验：缺 topic → ToolArgsError");

    await assert.rejects(
      () => byName.get("lawcorpus_status").execute({ verbose: "yes" }, exec),
      (error) => error?.name === "ToolArgsError",
      "参数类型错误应由真实 defineTool 拒绝（ToolArgsError）",
    );
    console.log("  ✓ 参数校验：verbose 类型错误 → ToolArgsError");

    for (const cleanup of cleanups.splice(0)) cleanup();
    console.log("全部通过 ✅");
    return 0;
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
    fs.rmSync(workdir, { recursive: true, force: true });
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`✗ 真实宿主契约测试失败：${error?.stack ?? error}`);
  process.exitCode = 1;
}
