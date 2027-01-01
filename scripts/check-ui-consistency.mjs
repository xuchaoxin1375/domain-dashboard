// scripts/check-ui-consistency.mjs - Static guardrails for project UI conventions.
// Usage: node scripts/check-ui-consistency.mjs [--root <dir>]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(SCRIPT_PATH);
export const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

const SRC_DIR = path.join("apps", "web", "src");
const INDEX_HTML = path.join("apps", "web", "index.html");
const ICONS_FILE = "apps/web/src/lib/icons.tsx";
const STYLES_FILE = "apps/web/src/styles.css";
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".css", ".html"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "data", ".git"]);

const ICON_LIBRARY_IMPORT_RE =
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](lucide-react|@phosphor-icons\/react|react-icons|@heroicons\/react|@tabler\/icons-react)(?:\/[^"']*)?["']/g;
const INLINE_SVG_RE = /<svg\b/gi;
const NATIVE_DIALOG_RE = /\b(?:window|globalThis)\.(?:alert|confirm|prompt)\s*\(/g;
const HARDCODED_COLOR_RE = /(?:#[0-9a-fA-F]{3,8}\b|(?:rgb|hsl)a?\s*\()/g;
const BACKDROP_PROPERTY_RE = /backdrop-?filter/i;
const BACKDROP_DECLARATION_RE = /(?:-webkit-)?backdrop-filter\s*:\s*([^;]+);/gi;
const VIEWPORT_ZOOM_LOCK_RE = /user-scalable\s*=\s*no/gi;

export const HELP = `check-ui-consistency.mjs - 检查项目 UI 一致性约定

用法
  node scripts/check-ui-consistency.mjs [--root <目录>]

选项
  --root <目录>   扫描的仓库根目录（默认：当前仓库根）
  -h, --help      显示帮助

检查项
  图标库导入      禁止从 lucide-react、@phosphor-icons/react 等第二套图标库导入
  内联 SVG        仅 apps/web/src/lib/icons.tsx 允许写 <svg>
  原生弹窗        禁止 window.alert、window.confirm、window.prompt
  硬编码色值      TS/TSX 中禁止直接写 #hex、rgb()、rgba()、hsl()、hsla()
  私有模糊        仅 styles.css 的共享玻璃预设允许非 none 的 backdrop-filter
  缩放锁定        禁止 viewport 使用 user-scalable=no

退出码
  0  通过
  1  发现违规
  2  参数或路径错误

示例
  node scripts/check-ui-consistency.mjs
  node scripts/check-ui-consistency.mjs --root /path/to/repo
`;

function lineColumnAt(text, index) {
  const before = text.slice(0, index);
  const lines = before.split("\n");
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

function addRegexViolations(violations, file, text, regex, rule, message) {
  for (const match of text.matchAll(regex)) {
    const { line, column } = lineColumnAt(text, match.index ?? 0);
    violations.push({ file, line, column, rule, message });
  }
}

export function scanText(relativeFile, text) {
  const file = relativeFile.split(path.sep).join("/");
  const violations = [];
  const isCode = /\.(?:ts|tsx)$/i.test(file);
  const isCss = /\.css$/i.test(file);
  const isHtml = /\.html$/i.test(file);

  if (isCode) {
    addRegexViolations(
      violations,
      file,
      text,
      ICON_LIBRARY_IMPORT_RE,
      "icon-library-import",
      "只使用 apps/web/src/lib/icons.tsx 的 Icon；不要引入第二套图标库",
    );
    if (file !== ICONS_FILE) {
      addRegexViolations(
        violations,
        file,
        text,
        INLINE_SVG_RE,
        "inline-svg",
        "组件中不要散写 <svg>；使用 Icon 或补充 icons.tsx 的 PATHS",
      );
    }
    addRegexViolations(
      violations,
      file,
      text,
      NATIVE_DIALOG_RE,
      "native-dialog-alert",
      "不要使用 window.alert/confirm/prompt；使用 Dialog、Toast 或就地状态",
    );
    addRegexViolations(
      violations,
      file,
      text,
      HARDCODED_COLOR_RE,
      "hardcoded-color",
      "不要硬编码色值；使用 styles.css 的语义令牌",
    );
  }

  if ((isCode || isCss) && file !== STYLES_FILE && BACKDROP_PROPERTY_RE.test(text)) {
    addRegexViolations(
      violations,
      file,
      text,
      new RegExp(BACKDROP_PROPERTY_RE.source, "gi"),
      "backdrop-filter-outside-preset",
      "只在 styles.css 的共享玻璃预设中声明 backdrop-filter",
    );
  }

  if (file === STYLES_FILE) {
    const lines = text.split("\n");
    let offset = 0;
    let nonNoneCount = 0;
    for (const line of lines) {
      for (const match of line.matchAll(BACKDROP_DECLARATION_RE)) {
        const value = match[1].trim();
        if (value === "none") continue;
        nonNoneCount += 1;
        if (value !== "var(--glass-backdrop)" || nonNoneCount > 2) {
          const { line: lineNumber, column } = lineColumnAt(text, offset + (match.index ?? 0));
          violations.push({
            file,
            line: lineNumber,
            column,
            rule: "private-backdrop-filter",
            message:
              "共享玻璃预设只允许 var(--glass-backdrop)（含 -webkit- 前缀各一次）；回退使用 none",
          });
        }
      }
      offset += line.length + 1;
    }
  }

  if (isHtml) {
    addRegexViolations(
      violations,
      file,
      text,
      VIEWPORT_ZOOM_LOCK_RE,
      "viewport-zoom-lock",
      "不要禁止页面缩放（user-scalable=no）",
    );
  }

  return violations;
}

function collectSourceFiles(rootDir) {
  const files = [];
  const srcRoot = path.join(rootDir, SRC_DIR);

  function walk(dir) {
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
        continue;
      }
      if (entry.isFile() && SOURCE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
        files.push(path.join(dir, entry.name));
      }
    }
  }

  if (fs.existsSync(srcRoot)) walk(srcRoot);
  const indexHtml = path.join(rootDir, INDEX_HTML);
  if (fs.existsSync(indexHtml)) files.push(indexHtml);
  return files;
}

export function scanWorkspace(rootDir) {
  const root = path.resolve(rootDir);
  const files = collectSourceFiles(root);
  const violations = [];
  for (const absoluteFile of files) {
    const relativeFile = path.relative(root, absoluteFile).split(path.sep).join("/");
    const text = fs.readFileSync(absoluteFile, "utf8");
    violations.push(...scanText(relativeFile, text));
  }
  violations.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      a.rule.localeCompare(b.rule),
  );
  return { filesScanned: files.length, violations };
}

export function formatViolation(violation) {
  return `${violation.file}:${violation.line}:${violation.column} [${violation.rule}] ${violation.message}`;
}

export function main(argv = process.argv.slice(2)) {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        root: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    console.error(`参数错误：${error instanceof Error ? error.message : String(error)}`);
    console.error("使用 --help 查看用法。");
    return 2;
  }

  if (values.help) {
    console.log(HELP);
    return 0;
  }

  const root = path.resolve(values.root ?? REPO_ROOT);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.error(`扫描根目录不存在或不是目录：${root}`);
    return 2;
  }

  const { filesScanned, violations } = scanWorkspace(root);
  if (violations.length > 0) {
    for (const violation of violations) console.error(formatViolation(violation));
    console.error(`UI 一致性检查失败：${violations.length} 个问题，扫描 ${filesScanned} 个文件。`);
    return 1;
  }

  console.log(`UI 一致性检查通过：扫描 ${filesScanned} 个文件。`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === SCRIPT_PATH.toLowerCase()) {
  process.exitCode = main();
}
