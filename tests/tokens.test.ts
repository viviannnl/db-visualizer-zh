import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * 颜色契约：整站的颜色只在 styles/tokens.css 里写一次，其它任何地方都只引用名字。
 * 这样改一处磷光色，全站的四种状态跟着变。
 *
 * 两份来自 creamy-crt 的样式表（tokens.css / crt.css）是原样用的，它们本来就是这个契约的产地，
 * 所以只检查我们自己写的代码。
 */
const root = path.resolve(__dirname, "..");
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\(/g;

function files(dir: string, exts: string[]): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return files(rel, exts);
    return exts.some((x) => e.name.endsWith(x)) && !e.name.includes(".test.") ? [rel] : [];
  });
}

/** 内联 SVG 的 data URL 自带 %23 之类的转义，不是我们写的颜色 */
const strip = (src: string) => src.replace(/url\("data:[^"]*"\)/g, "").replace(/&#\d+;/g, "");

describe("颜色契约", () => {
  const sources = [
    "styles/app.css",
    ...files("app", [".tsx"]),
    ...files("components", [".tsx"]),
    ...files("lib", [".ts"]),
  ];

  it("确实扫到了画界面的那些文件", () => {
    expect(sources.length).toBeGreaterThan(15);
    expect(sources).toContain("styles/app.css");
  });

  it("没有把两份原样样式表混进检查范围", () => {
    expect(sources).not.toContain("styles/tokens.css");
    expect(sources).not.toContain("styles/crt.css");
  });

  it.each(sources)("%s 只引用 token，不写字面色值", (file) => {
    const src = strip(fs.readFileSync(path.join(root, file), "utf8"));
    const hits = src
      .split("\n")
      .flatMap((line, i) => (line.match(LITERAL) ? [`${i + 1}: ${line.trim().slice(0, 100)}`] : []));
    expect(hits).toEqual([]);
  });

  it("tokens.css 里每种状态的暗调都是同色相降亮度，而不是低透明度", () => {
    const tokens = fs.readFileSync(path.join(root, "styles/tokens.css"), "utf8");
    expect(tokens.match(/\brgba?\(/g)).toBeNull();
    for (const state of ["idle", "compare", "swap", "sorted"]) {
      for (const step of ["dim", "low"]) {
        expect(tokens).toMatch(
          new RegExp(`--${state}-${step}:\\s*oklch\\(from var\\(--${state}\\) 0\\.\\d+ calc\\(c \\* 0\\.\\d+\\) (h|calc\\(h - \\d+\\))\\)`),
        );
      }
    }
    expect(tokens).not.toMatch(/--(idle|compare|swap|sorted)-(dim|low):[^;]*transparent/);
  });

  it("四种状态在玻璃上各有一个色位", () => {
    const tokens = fs.readFileSync(path.join(root, "styles/tokens.css"), "utf8");
    for (const state of ["idle", "compare", "swap", "sorted"]) {
      expect(tokens).toMatch(new RegExp(`--${state}:\\s*\\S`));
    }
  });

  it("三种热状态在奶油上还各有一个压暗的墨色", () => {
    const tokens = fs.readFileSync(path.join(root, "styles/tokens.css"), "utf8");
    for (const state of ["compare", "swap", "sorted"]) {
      expect(tokens).toMatch(new RegExp(`--${state}-ink:\\s*\\S`));
    }
  });
});