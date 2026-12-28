#!/usr/bin/env node
// Brand check: flags colors and fonts that are not in the Political Integrity
// Project design system, in the lines a change ADDS. Code that was already
// there never fails, and moving or re-indenting it does not either.
//
//   node .github/brand-check/check.mjs --base origin/main
//
// compares your working copy with origin/main. CI passes --head as well.
//
// To keep a color or font on purpose (a wallet button, a party's own logo),
// write `brand-ok: <reason>` in a comment on that line or the line above.
//
// The same file is used in every site's repo. What differs per site is in
// config.json. The master copy is in data-diamine; change it there first.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const EXTENSIONS = /\.(css|scss|tsx|jsx|ts|js|mjs|html)$/i;
const ALWAYS_IGNORED = [
  "**/node_modules/**",
  "**/dist/**",
  "**/build/**",
  "**/.output/**",
  "**/*.min.*",
  "**/*.gen.*",
  "**/*.d.ts",
  "**/*.{test,spec}.*",
  "**/__tests__/**",
  "**/integrations/supabase/types.ts",
  ".github/**",
  "docs/**",
  "scripts/**",
  "tools/**",
];

// ---------------------------------------------------------------- colors

const HUES =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const TAILWIND = new RegExp(
  "(?<![\\w-])(?:(?:bg|text|border|border-[trblxyse]|from|via|to|ring|ring-offset|inset-ring|fill|stroke|divide|outline|shadow|inset-shadow|drop-shadow|accent|decoration|placeholder|caret)-|--color-)" +
    `(${HUES})-(50|[1-9]00|950)(?!\\d)`,
  "g",
);

const NAMED = {
  red: "#ff0000", blue: "#0000ff", green: "#008000", yellow: "#ffff00", orange: "#ffa500",
  purple: "#800080", pink: "#ffc0cb", gray: "#808080", grey: "#808080", silver: "#c0c0c0",
  gold: "#ffd700", navy: "#000080", teal: "#008080", cyan: "#00ffff", aqua: "#00ffff",
  magenta: "#ff00ff", fuchsia: "#ff00ff", maroon: "#800000", olive: "#808000", lime: "#00ff00",
  crimson: "#dc143c", tomato: "#ff6347", coral: "#ff7f50", salmon: "#fa8072", indigo: "#4b0082",
  violet: "#ee82ee", brown: "#a52a2a", beige: "#f5f5dc", ivory: "#fffff0", khaki: "#f0e68c",
  darkgreen: "#006400", darkred: "#8b0000", darkblue: "#00008b", lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", dimgray: "#696969",
  whitesmoke: "#f5f5f5", royalblue: "#4169e1", steelblue: "#4682b4", skyblue: "#87ceeb",
  forestgreen: "#228b22", seagreen: "#2e8b57", limegreen: "#32cd32", firebrick: "#b22222",
  goldenrod: "#daa520", orangered: "#ff4500", dodgerblue: "#1e90ff",
};
const NAMED_USE = new RegExp(
  `(?:^|[\\s;{"'(,])(?:color|background|background-color|backgroundColor|fill|stroke|border-color|borderColor|stopColor|stop-color|accent-color)["']?\\s*[:=]\\s*["'{\`]*(${Object.keys(NAMED).join("|")})(?![\\w-])`,
  "gi",
);

const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = (rgb) => "#" + rgb.map((n) => clamp(n).toString(16).padStart(2, "0")).join("");

export function parseHex(text) {
  let h = text.replace("#", "").toLowerCase();
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function hslToRgb(h, s, l) {
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

function oklchToRgb(L, C, H) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055));
}

const number = (t, percentOf = 100) => (t.endsWith("%") ? (parseFloat(t) / 100) * percentOf : parseFloat(t));

function parseFunction(name, body) {
  const parts = body.replace(/\/.*$/, "").split(/[\s,_]+/).filter(Boolean);
  if (parts.length < 3 || !parts.slice(0, 3).every((p) => /^[-+]?[\d.]+(%|deg)?$/.test(p))) return null;
  const [a, b, c] = parts;
  if (name.startsWith("rgb")) return [a, b, c].map((p) => number(p, 255));
  if (name.startsWith("hsl")) return hslToRgb(((parseFloat(a) % 360) + 360) % 360, parseFloat(b) / 100, parseFloat(c) / 100);
  return oklchToRgb(number(a, 1), number(b, 0.4), parseFloat(c));
}

// Where "#abc" is a link, an element id or an issue number, not a color.
const NOT_A_COLOR_BEFORE = /(?:&|href=["'{`]*|\bto=["'{`]*|url\(["']?|(?:querySelector|querySelectorAll|closest|matches)\(\s*["'`][^"'`]*|\/|\w)$/;
const SHORT_HEX_BEFORE = /(?:["'`[(:=,]|[:=][^;]*\s)$/;

export function findColors(line, isCss) {
  const found = [];
  const add = (index, shown, rgb) => found.push({ kind: "color", index, shown, value: toHex(rgb), rgb });

  for (const m of line.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi)) {
    const before = line.slice(0, m.index);
    if (NOT_A_COLOR_BEFORE.test(before)) continue;
    if (isCss && /^\s*[{,>+~.:]/.test(line.slice(m.index + m[0].length)) && !/:/.test(before)) continue;
    if (!isCss && m[1].length <= 4 && !SHORT_HEX_BEFORE.test(before)) continue;
    if (!isCss && /^\d+$/.test(m[1]) && m[1].length <= 4 && !/["'`[:(]$/.test(before)) continue;
    add(m.index, m[0], parseHex(m[0]));
  }
  for (const m of line.matchAll(/\b(rgba?|hsla?|oklch)\(([^()]*)\)/gi)) {
    const rgb = parseFunction(m[1].toLowerCase(), m[2].trim());
    if (rgb) add(m.index, m[0], rgb);
  }
  if (isCss) {
    const m = /^\s*(--[\w-]+)\s*:\s*([\d.]+)(?:deg)?\s+([\d.]+)%\s+([\d.]+)%\s*(?:\/[^;]*)?;?/.exec(line);
    if (m) add(line.indexOf(m[2]), `${m[2]} ${m[3]}% ${m[4]}%`, hslToRgb(+m[2] % 360, +m[3] / 100, +m[4] / 100));
  }
  for (const m of line.matchAll(NAMED_USE)) add(m.index, m[1], parseHex(NAMED[m[1].toLowerCase()]));
  for (const m of line.matchAll(TAILWIND)) {
    // A stylesheet that redefines or restyles a Tailwind color is not using it.
    if (isCss && !/@apply\s[^;]*$|var\(\s*$/.test(line.slice(0, m.index))) continue;
    found.push({ kind: "tailwind", index: m.index, shown: m[0], value: `${m[1]}-${m[2]}`, hue: m[1] });
  }
  return found;
}

// ----------------------------------------------------------------- fonts

// Names that only ever stand in until the real font loads.
const FALLBACKS = new Set(
  (
    "sans-serif|sans|monospace|system-ui|ui-sans-serif|ui-monospace|ui-rounded|-apple-system|blinkmacsystemfont|segoe ui|segoe ui emoji|" +
    "segoe ui symbol|apple color emoji|noto color emoji|noto sans|roboto|roboto mono|helvetica|helvetica neue|arial|oxygen|ubuntu|cantarell|" +
    "open sans|fira sans|droid sans|sf pro|sf pro text|sf pro display|sf mono|sfmono-regular|menlo|monaco|consolas|courier|courier new|" +
    "liberation mono|inherit|initial|unset|revert|none|emoji|math"
  ).split("|"),
);
const cleanFont = (name) => name.replace(/["'`\\]/g, "").replace(/[_+]/g, " ").replace(/!important/, "").replace(/\s+/g, " ").trim();
const plainFont = (name) => cleanFont(name).toLowerCase().replace(/[\s-]*(variable|fallback)$/, "").trim();

function fontList(text) {
  return text
    .replace(/\$\{[^}]*\}/g, "")
    .split(",")
    .map(cleanFont)
    .filter((n) => /^-?[a-z][\w -]*$/i.test(n) && !/^var\b/i.test(n) && n.length < 50);
}

export function findFonts(line, isCss, path = "") {
  const found = [];
  const add = (index, names) => {
    for (const shown of names) found.push({ kind: "font", index, shown, value: plainFont(shown) });
  };
  // font-family in CSS, in inline HTML and in SVG
  for (const m of line.matchAll(/font-family\s*:\s*([^;}<>]+)/gi)) {
    // Inside a quoted style, the list ends where the outer quote closes.
    const outer = isCss ? null : /(["'`])[^"'`]*$/.exec(line.slice(0, m.index))?.[1];
    add(m.index, fontList(outer ? m[1].split(outer)[0] : m[1]));
  }
  for (const m of line.matchAll(/(?:font-family|fontFamily)\s*=\s*\{?\s*(["'`])(.*?)\1/g)) add(m.index, fontList(m[2]));
  for (const m of line.matchAll(/["']?fontFamily["']?\s*:\s*(["'`])(.*?)\1/g)) add(m.index, fontList(m[2]));
  if (isCss) {
    for (const m of line.matchAll(/--(?:font|f)-(?!size|weight|feature|variation|style)[\w-]+\s*:\s*([^;}]+)/g)) {
      if (!/^\s*[\d.]/.test(m[1])) add(m.index, fontList(m[1]));
    }
  }
  // font: 700 12px "Name", and the same on a canvas
  for (const m of line.matchAll(/(?<![\w-])font["']?\s*[:=]\s*["'`]?[^;]*?\d(?:px|rem|em|pt)(?:\/[\d.]+\w*)?\s+([^;}]+)/g)) {
    add(m.index, fontList(m[1].replace(/["'`]\s*[;,)].*$/, "")));
  }
  // Tailwind: font-['Name'] and font-serif
  for (const m of line.matchAll(/(?<![\w-])font-\[(?:family-name:)?([^\]]+)\]/g)) {
    if (!/^(?:\d|var\(|--|weight)/.test(m[1])) add(m.index, fontList(m[1]));
  }
  if (!isCss) for (const m of line.matchAll(/(?<=["'`\s])font-serif(?=["'`\s])/g)) add(m.index, ["serif"]);
  if (/tailwind\.config\./.test(path)) {
    const m = /^\s*["']?(?:sans|serif|mono|display|heading|body|brand)["']?\s*:\s*\[([^\]]+)/.exec(line);
    if (m) add(m.index, fontList(m[1]));
  }
  // Loading a font
  if (/fonts\.(?:googleapis|bunny)\.|fonts\.gstatic\./.test(line)) {
    for (const m of line.matchAll(/family=([A-Za-z0-9+]+)/g)) add(m.index, fontList(m[1]));
  }
  for (const m of line.matchAll(/@fontsource(?:-variable)?\/([a-z0-9-]+)/g)) add(m.index, [m[1].replace(/-/g, " ")]);
  for (const m of line.matchAll(/new FontFace\(\s*["'`]([^"'`]+)/g)) add(m.index, fontList(m[1]));

  const seen = new Set();
  return found.filter((f) => {
    if (FALLBACKS.has(f.value) || seen.has(f.value)) return false;
    seen.add(f.value);
    return true;
  });
}

// ------------------------------------------------------------ reading code

/** Replaces comments with spaces, keeping every line and column in place. */
export function blankComments(text, path = "") {
  const css = /\.(css|scss)$/i.test(path);
  const html = /\.html$/i.test(path);
  const lineComments = !html && !/\.css$/i.test(path);
  let out = "";
  let quote = "";
  for (let i = 0; i < text.length; ) {
    const two = text.slice(i, i + 2);
    const c = text[i];
    if (quote) {
      if (c === "\\") {
        out += two;
        i += 2;
        continue;
      }
      // A plain quote never runs past its line, so an apostrophe in page text can't swallow the file.
      if (c === quote || (c === "\n" && quote !== "`")) quote = "";
      out += c;
      i++;
      continue;
    }
    let end = -1;
    if (two === "/*") end = text.indexOf("*/", i + 2) + 2 || text.length + 1;
    else if (html && text.startsWith("<!--", i)) end = text.indexOf("-->", i) + 3;
    else if (lineComments && two === "//" && text[i - 1] !== ":") end = (text.indexOf("\n", i) + 1 || text.length + 1) - 1;
    if (end > i + 1) {
      out += text.slice(i, end).replace(/[^\n]/g, " ");
      i = end;
      continue;
    }
    if (c === '"' || c === "'" || (c === "`" && !css && !html)) quote = c;
    out += c;
    i++;
  }
  return out;
}

const findAll = (line, path) => {
  const css = /\.(css|scss)$/i.test(path);
  return [...findColors(line, css), ...findFonts(line, css, path)];
};
const keyOf = (f) => `${f.kind}:${f.value}`;

function globToRegex(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    if (glob.startsWith("**/", i)) (out += "(?:.*/)?"), (i += 2);
    else if (glob.startsWith("**", i)) (out += ".*"), (i += 1);
    else if (glob[i] === "*") out += "[^/]*";
    else if (glob[i] === "{") out += "(?:";
    else if (glob[i] === "}") out += ")";
    else if (glob[i] === "," ) out += "|";
    else out += glob[i].replace(/[.+?^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** Reads `git diff --unified=0` into the line numbers each file gained and lost. */
export function parseDiff(diff) {
  const files = [];
  let file;
  let skip = 0;
  for (const line of diff.split("\n")) {
    if (skip > 0 && /^[-+]/.test(line)) {
      skip--;
      continue;
    }
    if (line.startsWith("diff --git ")) files.push((file = { from: null, to: null, added: [], removed: [] }));
    else if (line.startsWith("--- ")) file.from = line.slice(4).replace(/\t$/, "") === "/dev/null" ? null : line.slice(6).replace(/\t$/, "");
    else if (line.startsWith("+++ ")) file.to = line.slice(4).replace(/\t$/, "") === "/dev/null" ? null : line.slice(6).replace(/\t$/, "");
    else if (line.startsWith("@@ ")) {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      const lost = m[2] === undefined ? 1 : +m[2];
      const gained = m[4] === undefined ? 1 : +m[4];
      for (let i = 0; i < lost; i++) file.removed.push(+m[1] + i);
      for (let i = 0; i < gained; i++) file.added.push(+m[3] + i);
      skip = lost + gained;
    }
  }
  return files.filter((f) => f.from || f.to);
}

// ---------------------------------------------------------------- the check

const near = (a, b) => a.every((n, i) => Math.abs(clamp(n) - b[i]) <= 2);

function oklab([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459945 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function buildPalette(tokens, config) {
  const palette = [
    { name: "white", rgb: [255, 255, 255] },
    { name: "black", rgb: [0, 0, 0] },
  ];
  const put = (group) => {
    for (const [name, value] of Object.entries(group ?? {})) palette.push({ name, value, rgb: parseHex(value) });
  };
  for (const theme of config.themes ?? []) {
    if (!tokens.themes[theme]) throw new Error(`config.json names a theme that tokens.json does not have: ${theme}`);
    put(tokens.themes[theme]);
  }
  put(tokens.brand);
  for (const color of config.colors ?? []) palette.push({ name: color, value: color, rgb: parseHex(color) });
  return palette;
}

// Colors with a fixed meaning, and artwork colors: allowed, but never suggested.
const NOT_SUGGESTED = /^(?:grade|party|pledge|money|pip|sidebar)-?/;

const TAILWIND_ADVICE = {
  red: "`destructive` or `danger`", rose: "`destructive` or `danger`",
  green: "`success`, or `primary` for an action", emerald: "`success`, or `primary` for an action",
  lime: "`success`", teal: "`success`", amber: "`warning`", yellow: "`warning`", orange: "`warning`",
  slate: "`muted`, `muted-foreground` or `border`", gray: "`muted`, `muted-foreground` or `border`",
  zinc: "`muted`, `muted-foreground` or `border`", neutral: "`muted`, `muted-foreground` or `border`",
  stone: "`muted`, `muted-foreground` or `border`",
};

function advice(f, palette, fonts) {
  if (f.kind === "tailwind") return `use a named color such as ${TAILWIND_ADVICE[f.hue] ?? "a `chart` or `party` color"}`;
  if (f.kind === "font") return `use ${fonts.join(" or ")}`;
  const lab = oklab(f.rgb.map(clamp));
  // Hue counts for more than lightness, so a gray is matched with a gray.
  const distance = (p) => Math.hypot(...oklab(p.rgb).map((n, i) => (n - lab[i]) * (i ? 3 : 1)));
  const closest = palette.filter((p) => !NOT_SUGGESTED.test(p.name)).reduce((best, p) => (distance(p) < distance(best) ? p : best));
  return `closest is \`${closest.name}\`${closest.value && closest.value !== closest.name ? ` (${closest.value})` : ""}`;
}

/**
 * files: [{ path, addedLines: [{ number, raw, code, previous }], removedLines: [{ code, path }] }]
 * existing: keys of everything already in the site; siteColors: colors its stylesheet names.
 */
export function check({ files, tokens, config, existing = new Set(), siteColors = [] }) {
  const palette = buildPalette(tokens, config);
  const fonts = [...tokens.fonts, ...(config.fonts ?? [])];
  const fontKeys = new Set([...fonts, ...tokens.artworkFonts].map(plainFont));

  const onBrand = (f) => {
    if (f.kind === "font") return fontKeys.has(f.value);
    if (f.kind === "tailwind") return false;
    return palette.some((p) => near(f.rgb, p.rgb));
  };

  // What the change takes away cancels out what it puts back, so moved code is not new.
  const credit = new Map();
  for (const file of files) {
    for (const line of file.removedLines) {
      for (const f of findAll(line.code, line.path)) credit.set(keyOf(f), (credit.get(keyOf(f)) ?? 0) + 1);
    }
  }

  const result = { errors: [], warnings: [], typedIn: 0, excused: 0 };
  for (const file of files) {
    for (const line of file.addedLines) {
      for (const f of findAll(line.code, file.path)) {
        const key = keyOf(f);
        if (onBrand(f)) {
          if (f.kind === "color" && f.value !== "#ffffff" && f.value !== "#000000") result.typedIn++;
          continue;
        }
        if (credit.get(key) > 0) {
          credit.set(key, credit.get(key) - 1);
          continue;
        }
        if (/brand-ok\s*:\s*[^\s*/}-]/.test(line.raw) || /brand-ok\s*:\s*[^\s*/}-]/.test(line.previous ?? "")) {
          result.excused++;
          continue;
        }
        if (f.kind === "color" && siteColors.some((rgb) => near(f.rgb, rgb))) {
          result.typedIn++;
          continue;
        }
        const known = existing.has(key);
        if (known && config.existing === "allow") continue;
        const item = {
          path: file.path,
          line: line.number,
          shown: f.shown,
          known,
          advice: advice(f, palette, fonts),
          what: f.kind === "font" ? "font" : f.kind === "tailwind" ? "Tailwind color" : "color",
        };
        const soft = config.new === "warn" || (known && config.existing === "warn");
        (soft ? result.warnings : result.errors).push(item);
      }
    }
  }
  return result;
}

// -------------------------------------------------------------- git and output

const git = (...args) =>
  execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });

/** Every off-brand value the site already uses, from the version being changed. */
function readExisting(base, wanted) {
  const keys = new Set();
  let out = "";
  try {
    out = git("grep", "-I", "-i", "-E", "--null", "#[0-9a-f]{3}|rgba?\\(|hsla?\\(|oklch\\(|font|family=|color|fill|stroke|-[1-9]00|-50|%", base, "--");
  } catch (error) {
    if (error.status !== 1) throw error; // 1 means nothing matched
  }
  for (const row of out.split("\n")) {
    const cut = row.indexOf("\0");
    if (cut < 0) continue;
    const path = row.slice(base.length + 1, cut);
    if (wanted(path)) for (const f of findAll(row.slice(cut + 1), path)) keys.add(keyOf(f));
  }
  return keys;
}

/** Colors that have a name in the site's own stylesheet. */
function readSiteColors(base, wanted) {
  const colors = [];
  for (const path of git("ls-tree", "-r", "--name-only", base).split("\n")) {
    if (!/\.(css|scss)$/i.test(path) || !wanted(path)) continue;
    for (const line of blankComments(git("show", `${base}:${path}`), path).split("\n")) {
      if (/^\s*--[\w-]+\s*:/.test(line)) for (const f of findColors(line, true)) if (f.rgb) colors.push(f.rgb.map(clamp));
    }
  }
  return colors;
}

const escapeData = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const escapeProperty = (s) => escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function report(result, config) {
  const inActions = process.env.GITHUB_ACTIONS === "true";
  const lines = [];
  for (const [level, items] of [["error", result.errors], ["warning", result.warnings]]) {
    for (const item of items) {
      const lead = item.known ? "Already used on this site, but not a brand" : "Not a brand";
      const message = `${lead} ${item.what === "font" ? "font" : "color"}: ${item.shown}. Instead, ${item.advice.replace(/`/g, "")}.`;
      if (inActions) console.log(`::${level} file=${escapeProperty(item.path)},line=${item.line},title=Brand check::${escapeData(message)}`);
      else console.log(`${level === "error" ? "✗" : "!"} ${item.path}:${item.line}  ${message}`);
    }
  }
  const { errors, warnings } = result;
  const headline = errors.length
    ? `${plural(errors.length, "off-brand color or font", "off-brand colors and fonts")} added`
    : warnings.length
      ? `Nothing blocking. ${plural(warnings.length, "thing")} to look at`
      : "Colors and fonts are on brand";
  lines.push(`## ${headline}`, "");
  if (errors.length + warnings.length) {
    lines.push("| | Where | Found | Instead |", "|---|---|---|---|");
    for (const [mark, items] of [["Fix", errors], ["Look", warnings]]) {
      for (const i of items.slice(0, 200)) {
        lines.push(`| ${mark} | \`${i.path.replace(/[`|]/g, "")}:${i.line}\` | \`${i.shown.replace(/[`|]/g, "")}\`${i.known ? " (already used here)" : ""} | ${i.advice} |`);
      }
    }
    lines.push("", "To keep one on purpose, write `brand-ok: <reason>` in a comment on that line or the line above.");
  }
  if (result.typedIn) lines.push("", `${plural(result.typedIn, "color")} typed in by value ${result.typedIn === 1 ? "matches" : "match"} the palette. The named color is better, so a brand change carries over.`);
  if (result.excused) lines.push("", `${plural(result.excused, "exception")} marked \`brand-ok\`.`);
  lines.push("", `Rules for ${config.product}: https://claude.ai/artifact/EybnkE1E8rhfbfykhwLDc8`, "");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n"));
  console.log(`\n${headline}.`);
  if (errors.length) console.log("To keep one on purpose, write `brand-ok: <reason>` in a comment on that line or the line above.");
}

function main(argv) {
  const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const head = option("--head");
  let base = option("--base") ?? "origin/main";
  // Locally, compare with where the branch started, not with what main has gained since.
  if (!head) base = git("merge-base", base, "HEAD").trim();

  process.chdir(git("rev-parse", "--show-toplevel").trim());
  const tokens = JSON.parse(readFileSync(join(HERE, "tokens.json"), "utf8"));
  const config = JSON.parse(readFileSync(join(HERE, "config.json"), "utf8"));
  const ignored = [...ALWAYS_IGNORED, ...(config.ignore ?? [])].map(globToRegex);
  const wanted = (path) => EXTENSIONS.test(path) && !ignored.some((r) => r.test(path));

  const changed = parseDiff(git("diff", "--unified=0", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/", "-M", base, ...(head ? [head] : []), "--"));
  if (!head) {
    for (const path of git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean)) {
      if (wanted(path)) changed.push({ from: null, to: path, added: "all", removed: [] });
    }
  }
  const readNew = (path) => (head ? git("show", `${head}:${path}`) : existsSync(path) ? readFileSync(path, "utf8") : "");
  const pick = (numbers, text, path) => {
    const raw = text.split("\n");
    const code = blankComments(text, path).split("\n");
    const wantedLines = numbers === "all" ? raw.map((_, i) => i + 1) : numbers;
    return wantedLines.map((n) => ({ number: n, path, raw: raw[n - 1] ?? "", code: code[n - 1] ?? "", previous: raw[n - 2] }));
  };
  const files = changed.map((f) => ({
    path: f.to ?? f.from,
    addedLines: f.to && wanted(f.to) && f.added.length ? pick(f.added, readNew(f.to), f.to) : [],
    removedLines: f.from && wanted(f.from) && f.removed.length ? pick(f.removed, git("show", `${base}:${f.from}`), f.from) : [],
  }));

  const anything = files.some((f) => f.addedLines.length);
  const result = check({
    files,
    tokens,
    config,
    existing: anything ? readExisting(base, wanted) : new Set(),
    siteColors: anything ? readSiteColors(base, wanted) : [],
  });
  report(result, config);
  process.exitCode = result.errors.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
