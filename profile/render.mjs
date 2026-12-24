import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as simpleIcons from "simple-icons";
import subsetFont from "subset-font";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const configPath = path.join(__dirname, "config.json");
const dataPath = path.join(__dirname, "data", "github.json");
const cardsDir = path.join(__dirname, "cards");
const rootEntries = readdirSync(rootDir);
const readmeName = rootEntries.includes("README.md")
  ? "README.md"
  : rootEntries.includes("readme.md")
    ? "readme.md"
    : "README.md";
const readmePath = path.join(rootDir, readmeName);

const FONT_REGULAR_PATH = path.join(
  rootDir,
  "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2"
);
const FONT_BOLD_PATH = path.join(
  rootDir,
  "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2"
);

const [fontRegularBuf, fontBoldBuf] = await Promise.all([
  readFile(FONT_REGULAR_PATH),
  readFile(FONT_BOLD_PATH),
]);

const config = JSON.parse(await readFile(configPath, "utf8"));
const fetchedData = existsSync(dataPath)
  ? JSON.parse(await readFile(dataPath, "utf8"))
  : null;

const isSample = !fetchedData;

// Deterministic PRNG (Mulberry32) so sample data & header background stay stable across runs
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSampleData() {
  const rng = mulberry32(202614);
  const weeks = [];
  const endDate = new Date("2026-12-20T00:00:00Z");
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (53 * 7 - 1));

  let totalContributions = 0;
  const flatDays = [];
  const cur = new Date(startDate);

  // Build realistic sample weeks with a clear sample streak
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const iso = cur.toISOString().slice(0, 10);
      const isLongestWindow = w >= 24 && w <= 26 && (w < 26 || d <= 4);
      const isCurrentWindow = w === 52 && d >= 2;
      let count = 0;
      if (isLongestWindow) {
        count = 2 + Math.floor(rng() * 8);
      } else if (isCurrentWindow) {
        count = 1 + Math.floor(rng() * 5);
      } else {
        const roll = rng();
        if (roll > 0.36) count = 1 + Math.floor(rng() * 3);
        if (roll > 0.72) count = 4 + Math.floor(rng() * 5);
        if (roll > 0.91) count = 9 + Math.floor(rng() * 6);
      }
      const level =
        count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 8 ? 3 : 4;
      totalContributions += count;
      const entry = { date: iso, count, level };
      days.push(entry);
      flatDays.push(entry);
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    weeks.push(days);
  }

  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };
  for (const day of flatDays) {
    if (day.count > 0) {
      if (run.count === 0) run = { count: 1, start: day.date, end: day.date };
      else {
        run.count += 1;
        run.end = day.date;
      }
      if (run.count > longest.count) longest = { ...run };
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  let current = { count: 0, start: null, end: null };
  for (let i = flatDays.length - 1; i >= 0; i--) {
    if (flatDays[i].count > 0) {
      if (current.count === 0) {
        current = {
          count: 1,
          start: flatDays[i].date,
          end: flatDays[i].date,
        };
      } else {
        current.count += 1;
        current.start = flatDays[i].date;
      }
    } else {
      break;
    }
  }

  return {
    isSample: true,
    stats: {
      commits: 412,
      prs: 28,
      issues: 19,
      stars: 24,
      repos: 18,
      followers: 15,
    },
    languages: [
      { name: "Java", percent: 26 },
      { name: "JavaScript", percent: 22 },
      { name: "Python", percent: 20 },
      { name: "Dart", percent: 14 },
      { name: "TypeScript", percent: 10 },
      { name: "HTML/CSS", percent: 8 },
    ],
    calendar: {
      totalContributions,
      from: flatDays[0].date,
      to: flatDays[flatDays.length - 1].date,
      weeks,
      currentStreak: current,
      longestStreak: longest,
    },
    repos: {},
  };
}

const data = fetchedData || makeSampleData();

// Build simple-icons lookup map by slug
const iconMap = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === "object" && value.slug && value.path) {
    iconMap.set(value.slug, value);
  }
}

// Minimal crisp custom icons (24x24 viewBox) for marks not present in simple-icons
const CUSTOM_ICONS = {
  java: {
    hex: "E76F00",
    markup: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M5 10.5h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5v-4.5Z"/>` +
      `<path d="M16 11.5h1.5a2.25 2.25 0 0 1 0 4.5H16"/>` +
      `<path d="M4 21.5h13"/>` +
      `<path d="M8.5 7.5c0-1.5 1.8-1.5 1.8-3"/>` +
      `<path d="M12.5 7.5c0-1.5 1.8-1.5 1.8-3"/>` +
      `</g>`,
  },
  microsoftsqlserver: {
    hex: "CC2927",
    markup: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/>` +
      `<path d="M4.5 5.5v6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6"/>` +
      `<path d="M4.5 11.5v6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6"/>` +
      `</g>`,
  },
  visualstudiocode: {
    hex: "007ACC",
    markup: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M17.5 3.5L21 5.2v13.6l-3.5 1.7-10.5-9.8 4-3.7"/>` +
      `<path d="M17.5 3.5L7 13.3 3.5 10.7 10.5 7"/>` +
      `<path d="M17.5 20.5L7 10.7l-3.5 2.6L10.5 17"/>` +
      `<path d="M17.5 3.5v17"/>` +
      `</g>`,
  },
  adobephotoshop: {
    hex: "31A8FF",
    markup: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<rect x="3" y="3.5" width="18" height="17" rx="3"/>` +
      `<path d="M7.5 16V8.5h2.6a2.3 2.3 0 0 1 0 4.6H7.5"/>` +
      `<path d="M16.5 11.2c-.3-.7-1-1.1-1.9-1.1-1.1 0-1.9.5-1.9 1.4 0 .8.6 1.2 1.8 1.5 1.3.3 2.1.7 2.1 1.7 0 1-.9 1.6-2.1 1.6-1 0-1.8-.4-2.1-1.1"/>` +
      `</g>`,
  },
  linkedin: {
    hex: "0A66C2",
    markup: (color) =>
      `<g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` +
      `<rect x="3" y="3" width="18" height="18" rx="3.2"/>` +
      `<line x1="8" y1="10.2" x2="8" y2="16.8"/>` +
      `<circle cx="8" cy="7.2" r="0.9" fill="${color}" stroke="none"/>` +
      `<path d="M12 16.8v-6.6"/>` +
      `<path d="M12 12.6a2.6 2.6 0 0 1 5.2 0v4.2"/>` +
      `</g>`,
  },
};

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function resolveIconColor(hex, mode, fallback) {
  const lum = relativeLuminance(hex);
  if (mode === "dark" && lum < 0.08) return fallback;
  if (mode === "light" && lum > 0.75) return fallback;
  return `#${hex.replace("#", "")}`;
}

function renderIconSvg(slug, x, y, size, mode, theme) {
  const scale = size / 24;
  const si = iconMap.get(slug);
  if (si) {
    const color = resolveIconColor(si.hex, mode, theme.text);
    return `<g transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${scale.toFixed(4)})"><path d="${si.path}" fill="${color}"/></g>`;
  }
  const custom = CUSTOM_ICONS[slug];
  if (custom) {
    const color = resolveIconColor(custom.hex, mode, theme.text);
    return `<g transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${scale.toFixed(4)})">${custom.markup(color)}</g>`;
  }
  // Fallback simple square-code line mark
  return `<g transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke="${theme.muted}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9.5 9l-3 3 3 3M14.5 9l3 3-3 3"/></g>`;
}

function esc(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function shortHash(text) {
  return createHash("sha1").update(text).digest("hex").slice(0, 7);
}

function truncate(str, maxLen) {
  const s = String(str);
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function wrapText(text, maxChars, maxLines = 3) {
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= maxChars) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) {
    // Append remaining words if we stopped early
    const consumed = lines.join(" ").length;
    const rest = String(text).trim().slice(consumed).trim();
    lines.push(rest.length > maxChars ? truncate(rest, maxChars) : rest);
  }
  return lines.slice(0, maxLines);
}

function formatShortDate(iso) {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function allocateHundredSquares(languages) {
  const excluded = new Set(
    (config.excludeLanguages || []).map((name) => name.toLowerCase())
  );
  const filtered = languages.filter(
    (l) => !excluded.has(String(l.name || "").toLowerCase())
  );
  const source = filtered.length > 0 ? filtered : languages;
  const top = source.slice(0, 5);
  const restPct = source
    .slice(5)
    .reduce((sum, l) => sum + (l.percent || 0), 0);
  const items = top.map((l) => ({
    name: l.name,
    raw: Number(l.percent || 0),
  }));
  if (restPct > 0.05) {
    items.push({ name: "Other", raw: restPct });
  }
  const total = items.reduce((s, i) => s + i.raw, 0) || 1;
  const scaled = items.map((item) => {
    const exact = (item.raw / total) * 100;
    const floor = Math.floor(exact);
    return { name: item.name, count: floor, frac: exact - floor, raw: exact };
  });
  let remaining = 100 - scaled.reduce((s, i) => s + i.count, 0);
  const byFrac = [...scaled].sort((a, b) => b.frac - a.frac);
  let i = 0;
  while (remaining > 0 && byFrac.length > 0) {
    byFrac[i % byFrac.length].count += 1;
    remaining -= 1;
    i += 1;
  }
  return scaled.filter((item) => item.count > 0);
}

// Subset JetBrains Mono fonts to the exact characters used in each card
const fontCache = new Map();

async function getSubsetFontFaceCss(charsText, needBold = true) {
  // Always keep basic ASCII space & ensure non-empty
  const uniqueChars = [...new Set(`${charsText} `)].sort().join("");
  const key = `${needBold ? "B" : "R"}:${uniqueChars}`;
  if (fontCache.has(key)) return fontCache.get(key);

  const regularSub = await subsetFont(fontRegularBuf, uniqueChars, {
    targetFormat: "woff2",
  });
  let css = `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${regularSub.toString("base64")}) format('woff2');}`;
  if (needBold) {
    const boldSub = await subsetFont(fontBoldBuf, uniqueChars, {
      targetFormat: "woff2",
    });
    css += `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${boldSub.toString("base64")}) format('woff2');}`;
  }
  fontCache.set(key, css);
  return css;
}

async function wrapCardSvg({
  width,
  height,
  title,
  theme,
  body,
  style,
  textUsed,
  needBold = true,
  rx = 16,
}) {
  const fontCss = await getSubsetFontFaceCss(textUsed, needBold);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>
    ${fontCss}
    .mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
    ${style || ""}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="${rx}" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>
  ${body}
</svg>
`;
}

function cardHeaderBar({ x = 32, y = 34, label, cmd, theme, width, sample }) {
  let out =
    `<rect x="${x}" y="${y - 9}" width="10" height="10" rx="2.5" fill="${theme.accent}"/>` +
    `<text class="mono" x="${x + 20}" y="${y}" font-size="15" font-weight="700" fill="${theme.text}">${esc(label)}</text>`;
  if (cmd) {
    const cmdX = x + 20 + label.length * 9.6 + 18;
    out += `<text class="mono" x="${cmdX.toFixed(1)}" y="${y}" font-size="13" font-weight="400" fill="${theme.muted}">${esc(cmd)}</text>`;
  }
  if (sample) {
    const pillW = 94;
    const pillX = width - x - pillW;
    out +=
      `<rect x="${pillX}" y="${y - 16}" width="${pillW}" height="22" rx="6" fill="${theme.tile}" stroke="${theme.border}" stroke-width="1"/>` +
      `<text class="mono" x="${pillX + pillW / 2}" y="${y - 1}" text-anchor="middle" font-size="10.5" font-weight="400" fill="${theme.muted}">Sample data</text>`;
  }
  return out;
}

// Crisp 5x7 pixel font (I is 3px wide for balanced kerning; space is 3px)
const PIXEL_FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["111", "010", "010", "010", "010", "010", "111"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["00", "00", "00", "00", "00", "00", "00"],
};

function buildNameBitmap(text) {
  const upper = text.toUpperCase();
  const rows = Array.from({ length: 7 }, () => []);
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const glyph = PIXEL_FONT[ch] || PIXEL_FONT[" "];
    for (let r = 0; r < 7; r++) {
      for (const bit of glyph[r]) {
        rows[r].push(bit === "1");
      }
      if (i < upper.length - 1) rows[r].push(false);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (Name only — no photo)
// ---------------------------------------------------------------------------
async function renderHeader(mode, theme) {
  const width = 1280;
  const height = 364;
  const padX = 42;
  const bitmap = buildNameBitmap(config.headerName);
  const glyphCols = bitmap[0].length;
  const padCols = 2;
  const padRows = 3;
  const cols = glyphCols + padCols * 2;
  const rows = 7 + padRows * 2;
  const pitch = (width - padX * 2) / cols;
  const gap = Math.max(2, pitch * 0.17);
  const sqSize = pitch - gap;
  const rx = Math.min(3.5, sqSize * 0.22);
  const gridY = 44;

  const rng = mulberry32(mode === "dark" ? 4242 : 4242);
  const rects = [];
  const bgLevelCounts = [0.46, 0.22, 0.18, 0.14];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const br = r - padRows;
      const bc = c - padCols;
      const isName =
        br >= 0 && br < 7 && bc >= 0 && bc < glyphCols && bitmap[br][bc];
      const x = padX + c * pitch + gap / 2;
      const y = gridY + r * pitch + gap / 2;
      const roll = rng();
      let initLevel = 0;
      if (roll > bgLevelCounts[0]) initLevel = 1;
      if (roll > bgLevelCounts[0] + bgLevelCounts[1]) initLevel = 2;
      if (roll > bgLevelCounts[0] + bgLevelCounts[1] + bgLevelCounts[2])
        initLevel = 3;

      const finalColor = isName ? theme.squares[3] : theme.squares[0];
      const startColor = theme.squares[initLevel];
      const delayRatio = (c / cols) * 1.4; // seconds inside a 12s loop
      const cls = isName ? `px-on` : `px-off`;
      const styleAttr = isName
        ? `style="animation-delay:${delayRatio.toFixed(2)}s;--s:${startColor};"`
        : initLevel > 0
          ? `style="animation-delay:${delayRatio.toFixed(2)}s;--s:${startColor};"`
          : "";
      rects.push(
        `<rect class="${cls}${!isName && initLevel === 0 ? " px-zero" : ""}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${sqSize.toFixed(1)}" height="${sqSize.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${finalColor}" ${styleAttr}/>`
      );
    }
  }

  // Soft light sweep bar across the grid (uses clipPath matching grid bounds)
  const gridW = cols * pitch;
  const gridH = rows * pitch;
  const subText = `${config.fullName}  ·  ${config.location}`;
  const textUsed = `${config.role}${subText}`;

  const sweepHighlight = mode === "dark" ? "#FFFFFF" : "#FFFFFF";
  const body = `
    <defs>
      <linearGradient id="sweep-${mode}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${sweepHighlight}" stop-opacity="0"/>
        <stop offset="50%" stop-color="${sweepHighlight}" stop-opacity="${mode === "dark" ? "0.24" : "0.35"}"/>
        <stop offset="100%" stop-color="${sweepHighlight}" stop-opacity="0"/>
      </linearGradient>
      <clipPath id="grid-clip-${mode}">
        <rect x="${padX}" y="${gridY}" width="${gridW.toFixed(2)}" height="${gridH.toFixed(2)}" rx="4"/>
      </clipPath>
    </defs>
    ${rects.join("\n    ")}
    <g clip-path="url(#grid-clip-${mode})">
      <rect class="sweep-bar" x="${padX - 240}" y="${gridY}" width="220" height="${gridH.toFixed(2)}" fill="url(#sweep-${mode})"/>
    </g>
    <text class="mono role-text" x="${width / 2}" y="${(gridY + gridH + 46).toFixed(1)}" text-anchor="middle" font-size="20" font-weight="700" fill="${theme.text}">${esc(config.role)}</text>
    <g class="meta-text">
      <rect x="${(width / 2 - (subText.length * 9.0) / 2 - 18).toFixed(1)}" y="${(gridY + gridH + 72).toFixed(1)}" width="10" height="10" rx="2" fill="${theme.accent}"/>
      <text class="mono" x="${(width / 2 - (subText.length * 9.0) / 2).toFixed(1)}" y="${(gridY + gridH + 82).toFixed(1)}" font-size="14.5" font-weight="400" fill="${theme.muted}">${esc(subText)}</text>
    </g>
  `;

  const style = `
    .px-on {
      animation: pxOn 12s ease-in-out infinite;
    }
    .px-off {
      animation: pxOff 12s ease-in-out infinite;
    }
    .px-zero {
      animation: none;
    }
    @keyframes pxOn {
      0% { fill: ${theme.squares[3]}; opacity: 1; }
      5%, 8% { fill: var(--s); opacity: 0.72; }
      18% { fill: ${theme.squares[4]}; opacity: 1; }
      25%, 91% { fill: ${theme.squares[3]}; opacity: 1; }
      97%, 100% { fill: ${theme.squares[3]}; opacity: 1; }
    }
    @keyframes pxOff {
      0% { fill: ${theme.squares[0]}; opacity: 1; }
      5%, 8% { fill: var(--s); opacity: 0.9; }
      18%, 91% { fill: ${theme.squares[0]}; opacity: 1; }
      97%, 100% { fill: ${theme.squares[0]}; opacity: 1; }
    }
    .sweep-bar {
      opacity: 0;
      animation: sweep 12s ease-in-out infinite;
    }
    @keyframes sweep {
      0%, 24% { transform: translateX(0px); opacity: 0; }
      27% { opacity: 1; }
      38% { transform: translateX(${(gridW + 280).toFixed(0)}px); opacity: 1; }
      40%, 100% { transform: translateX(${(gridW + 280).toFixed(0)}px); opacity: 0; }
    }
    .role-text, .meta-text {
      animation: fadeMeta 12s ease-in-out infinite;
    }
    @keyframes fadeMeta {
      0%, 10% { opacity: 0.35; transform: translateY(4px); }
      20%, 88% { opacity: 1; transform: translateY(0px); }
      96%, 100% { opacity: 0.35; transform: translateY(4px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: `${config.fullName} — ${config.role}`,
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (git log --graph)
// ---------------------------------------------------------------------------
async function renderAbout(mode, theme) {
  const width = 1280;
  const rows = config.about;
  const rowH = 44;
  const startY = 88;
  const height = startY + rows.length * rowH + 22;
  const lineX = 48;
  const firstY = startY;
  const lastY = startY + (rows.length - 1) * rowH;
  const lineLen = Math.max(1, lastY - firstY);

  const hashColor = mode === "dark" ? "#D95F5C" : "#B94440";
  let textUsed = "aboutgit log --graph(HEAD -> main)";

  const rowMarkup = rows
    .map((item, idx) => {
      const y = startY + idx * rowH;
      const hash = shortHash(`${idx}:${item.message}`);
      const isHead = idx === 0;
      const delay = idx * 0.28;
      textUsed += hash + item.message + item.date;

      const headTag = isHead
        ? `<tspan fill="${theme.accent}" font-weight="700"> (HEAD -&gt; main)</tspan>`
        : "";

      const dot = isHead
        ? `<circle cx="${lineX}" cy="${y - 4}" r="9" fill="${theme.card}" stroke="${theme.accent}" stroke-width="2"/>` +
          `<circle cx="${lineX}" cy="${y - 4}" r="4.5" fill="${theme.accent}"/>`
        : `<circle cx="${lineX}" cy="${y - 4}" r="4.5" fill="${theme.accent}"/>`;

      return `
        <g class="commit-row" style="animation-delay:${delay.toFixed(2)}s">
          ${dot}
          <text class="mono" x="78" y="${y}" font-size="14" font-weight="400" fill="${hashColor}">${esc(hash)}${headTag}<tspan fill="${theme.text}">  ${esc(item.message)}</tspan></text>
          <text class="mono" x="${width - 36}" y="${y}" text-anchor="end" font-size="13" font-weight="400" fill="${theme.muted}">${esc(item.date)}</text>
        </g>
      `;
    })
    .join("");

  const body = `
    ${cardHeaderBar({ label: "about", cmd: "git log --graph", theme, width })}
    <line class="branch-line" x1="${lineX}" y1="${firstY - 4}" x2="${lineX}" y2="${lastY - 4}" stroke="${theme.accent}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${lineLen}" stroke-dashoffset="0"/>
    ${rowMarkup}
  `;

  const style = `
    .branch-line {
      animation: drawBranch 12s ease-in-out infinite;
    }
    @keyframes drawBranch {
      0%, 2% { stroke-dashoffset: ${lineLen}; }
      20%, 88% { stroke-dashoffset: 0; }
      96%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    .commit-row {
      animation: commitIn 12s ease-in-out infinite;
    }
    @keyframes commitIn {
      0%, 2% { opacity: 0; transform: translateX(-8px); }
      10%, 88% { opacity: 1; transform: translateX(0px); }
      96%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: "About — git log",
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (8 tiles per row, flipping in one by one)
// ---------------------------------------------------------------------------
async function renderStack(mode, theme) {
  const width = 1280;
  const perRow = 8;
  const tileW = 136;
  const tileH = 120;
  const gapX = 18;
  const gapY = 18;
  const topY = 66;
  const items = config.stack;
  const rowCount = Math.ceil(items.length / perRow);
  const height = topY + rowCount * tileH + (rowCount - 1) * gapY + 34;

  const cmd = `ls ~/stack | wc -l ${items.length}`;
  let textUsed = `stack${cmd}`;

  const tilesMarkup = items
    .map((item, idx) => {
      const r = Math.floor(idx / perRow);
      const c = idx % perRow;
      const itemsInRow =
        r === rowCount - 1 ? items.length - r * perRow : perRow;
      const rowWidth = itemsInRow * tileW + (itemsInRow - 1) * gapX;
      const rowStartX = (width - rowWidth) / 2;
      const x = rowStartX + c * (tileW + gapX);
      const y = topY + r * (tileH + gapY);
      const cx = x + tileW / 2;
      const cy = y + tileH / 2;
      const delay = idx * 0.085;
      textUsed += item.name;

      return `
        <g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)})">
          <g class="tile" style="animation-delay:${delay.toFixed(2)}s">
            <rect x="${(-tileW / 2).toFixed(1)}" y="${(-tileH / 2).toFixed(1)}" width="${tileW}" height="${tileH}" rx="12" fill="${theme.tile}" stroke="${theme.border}" stroke-width="1"/>
            ${renderIconSvg(item.icon, -21, -38, 42, mode, theme)}
            <text class="mono" x="0" y="34" text-anchor="middle" font-size="12.5" font-weight="400" fill="${theme.text}">${esc(item.name)}</text>
          </g>
        </g>
      `;
    })
    .join("");

  const body = `
    ${cardHeaderBar({ label: "stack", cmd, theme, width })}
    ${tilesMarkup}
  `;

  const style = `
    .tile {
      transform-origin: 0px 0px;
      animation: flipIn 13s ease-in-out infinite;
    }
    @keyframes flipIn {
      0%, 2% { opacity: 0; transform: scaleX(0.08); }
      9%, 88% { opacity: 1; transform: scaleX(1); }
      95%, 100% { opacity: 0; transform: scaleX(0.08); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: "Tech Stack",
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (Half width — 630x360, log-scaled block towers)
// ---------------------------------------------------------------------------
async function renderStats(mode, theme) {
  const width = 630;
  const height = 360;
  const metrics = [
    { key: "Commits", value: data.stats.commits },
    { key: "PRs", value: data.stats.prs },
    { key: "Issues", value: data.stats.issues },
    { key: "Stars", value: data.stats.stars },
    { key: "Repos", value: data.stats.repos },
  ];

  const maxBlocks = 10;
  const maxLog = Math.max(
    1,
    ...metrics.map((m) => Math.log10(Math.max(0, m.value) + 1))
  );

  const areaX = 48;
  const areaW = width - areaX * 2;
  const colW = areaW / metrics.length;
  const blockW = 58;
  const blockH = 14;
  const blockGap = 4;
  const baseY = 278;

  let textUsed = "statsgh stats --allSample dataFollowers";
  const parts = [];

  metrics.forEach((m, colIdx) => {
    const val = Math.max(0, Number(m.value || 0));
    const blocks =
      val === 0
        ? 0
        : Math.max(
            1,
            Math.min(
              maxBlocks,
              Math.round((Math.log10(val + 1) / maxLog) * maxBlocks)
            )
          );
    const centerX = areaX + colIdx * colW + colW / 2;
    const x = centerX - blockW / 2;
    const valStr = formatNumber(val);
    textUsed += m.key + valStr;

    // Subtle empty column slots for visual structure
    for (let b = 0; b < maxBlocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      if (b >= blocks) {
        parts.push(
          `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[0]}" opacity="0.55"/>`
        );
      } else {
        const shadeIdx = Math.min(
          4,
          1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.99)
        );
        const delay = colIdx * 0.16 + b * 0.06;
        parts.push(
          `<rect class="blk" style="animation-delay:${delay.toFixed(2)}s" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${blockW}" height="${blockH}" rx="3.5" fill="${theme.squares[shadeIdx]}"/>`
        );
      }
    }

    const topBlockY = baseY - Math.max(1, blocks) * (blockH + blockGap) - 10;
    const numDelay = colIdx * 0.16 + blocks * 0.06 + 0.08;
    parts.push(
      `<text class="mono num" style="animation-delay:${numDelay.toFixed(2)}s" x="${centerX.toFixed(1)}" y="${(blocks === 0 ? baseY - 12 : topBlockY).toFixed(1)}" text-anchor="middle" font-size="16" font-weight="700" fill="${theme.text}">${esc(valStr)}</text>` +
        `<text class="mono" x="${centerX.toFixed(1)}" y="${baseY + 20}" text-anchor="middle" font-size="12.5" font-weight="400" fill="${theme.muted}">${esc(m.key)}</text>`
    );
  });

  const followersStr = `Followers: ${formatNumber(data.stats.followers)}`;
  textUsed += followersStr;

  const body = `
    ${cardHeaderBar({
      label: "stats",
      cmd: "gh stats --all",
      theme,
      width,
      sample: isSample,
    })}
    ${parts.join("\n    ")}
    <line x1="32" y1="316" x2="${width - 32}" y2="316" stroke="${theme.border}" stroke-width="1"/>
    <rect x="32" y="330" width="8" height="8" rx="2" fill="${theme.accent}"/>
    <text class="mono" x="48" y="339" font-size="12" font-weight="400" fill="${theme.muted}">${esc(followersStr)}</text>
    <text class="mono" x="${width - 32}" y="339" text-anchor="end" font-size="11" font-weight="400" fill="${theme.muted}">log scale towers</text>
  `;
  textUsed += "log scale towers";

  const style = `
    .blk {
      animation: dropBlock 11s ease-in-out infinite;
    }
    @keyframes dropBlock {
      0%, 2% { opacity: 0; transform: translateY(-22px); }
      10%, 88% { opacity: 1; transform: translateY(0px); }
      95%, 100% { opacity: 0; transform: translateY(-10px); }
    }
    .num {
      animation: popNum 11s ease-in-out infinite;
    }
    @keyframes popNum {
      0%, 4% { opacity: 0; transform: translateY(6px); }
      12%, 88% { opacity: 1; transform: translateY(0px); }
      95%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: "GitHub Stats",
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (Half width — 630x360, 10x10 grid = 100 squares)
// ---------------------------------------------------------------------------
async function renderLanguages(mode, theme) {
  const width = 630;
  const height = 360;
  const allocated = allocateHundredSquares(data.languages);
  const palette = theme.languages;

  const gridSize = 10;
  const sq = 19;
  const gap = 4;
  const startX = 36;
  const startY = 74;

  const cells = [];
  for (let i = 0; i < allocated.length; i++) {
    const item = allocated[i];
    const color = palette[i % palette.length];
    for (let k = 0; k < item.count; k++) {
      cells.push({ color, name: item.name });
    }
  }
  while (cells.length < 100) {
    cells.push({ color: theme.squares[0], name: "" });
  }

  const squaresMarkup = cells
    .slice(0, 100)
    .map((cell, idx) => {
      const r = Math.floor(idx / gridSize);
      const c = idx % gridSize;
      const x = startX + c * (sq + gap);
      const y = startY + r * (sq + gap);
      const delay = idx * 0.022;
      return `<rect class="lsq" style="animation-delay:${delay.toFixed(3)}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3.5" fill="${cell.color}"/>`;
    })
    .join("\n    ");

  let textUsed = "languagesdu -sh --langSample data1 square = 1% of code";
  const legendX = startX + gridSize * (sq + gap) + 38;
  const legendStartY = 98;
  const legendRowH = 34;

  const legendMarkup = allocated
    .map((item, i) => {
      const color = palette[i % palette.length];
      const y = legendStartY + i * legendRowH;
      const pctStr = `${item.count}%`;
      const delay = 0.2 + i * 0.14;
      textUsed += item.name + pctStr;
      return `
        <g class="lrow" style="animation-delay:${delay.toFixed(2)}s">
          <rect x="${legendX}" y="${y - 11}" width="13" height="13" rx="3" fill="${color}"/>
          <text class="mono" x="${legendX + 24}" y="${y}" font-size="14" font-weight="400" fill="${theme.text}">${esc(truncate(item.name, 14))}</text>
          <text class="mono" x="${width - 36}" y="${y}" text-anchor="end" font-size="14" font-weight="700" fill="${theme.text}">${esc(pctStr)}</text>
        </g>
      `;
    })
    .join("");

  const body = `
    ${cardHeaderBar({
      label: "languages",
      cmd: "du -sh --lang",
      theme,
      width,
      sample: isSample,
    })}
    ${squaresMarkup}
    ${legendMarkup}
    <line x1="32" y1="316" x2="${width - 32}" y2="316" stroke="${theme.border}" stroke-width="1"/>
    <rect x="32" y="330" width="8" height="8" rx="2" fill="${theme.accent}"/>
    <text class="mono" x="48" y="339" font-size="12" font-weight="400" fill="${theme.muted}">1 square = 1% of code</text>
  `;

  const style = `
    .lsq {
      transform-box: fill-box;
      transform-origin: center;
      animation: langPop 11s ease-in-out infinite;
    }
    @keyframes langPop {
      0%, 1% { opacity: 0.12; transform: scale(0.45); }
      7%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.12; transform: scale(0.45); }
    }
    .lrow {
      animation: legendIn 11s ease-in-out infinite;
    }
    @keyframes legendIn {
      0%, 3% { opacity: 0; transform: translateX(8px); }
      11%, 88% { opacity: 1; transform: translateX(0px); }
      95%, 100% { opacity: 0; transform: translateX(8px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: "Top Languages",
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (1280x294, full-year graph + longest streak animation)
// ---------------------------------------------------------------------------
async function renderStreak(mode, theme) {
  const width = 1280;
  const height = 316;
  const weeks = data.calendar.weeks.slice(-53);
  const sq = 12;
  const gap = 3;
  const pitch = sq + gap;
  const gridX = 36;
  const gridY = 92;

  const ls = data.calendar.longestStreak;
  const cs = data.calendar.currentStreak;
  const totalStr = formatNumber(data.calendar.totalContributions);
  const yearRange = `${formatShortDate(data.calendar.from)} - ${formatShortDate(data.calendar.to)}`;
  const curRange = cs.count
    ? `${formatShortDate(cs.start)} - ${formatShortDate(cs.end)}`
    : "No active streak";
  const longRange = ls.count
    ? `${formatShortDate(ls.start)} - ${formatShortDate(ls.end)}`
    : "—";

  let textUsed =
    "streakcal --contrib 365dSample dataLessMore" +
    "TOTAL CONTRIBUTIONS" +
    "CURRENT STREAK" +
    "LONGEST STREAK" +
    "days" +
    totalStr +
    yearRange +
    curRange +
    longRange +
    String(cs.count) +
    String(ls.count);

  // Month labels
  const monthLabels = [];
  let prevMonth = -1;
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  weeks.forEach((week, wi) => {
    const first = week[0];
    if (!first) return;
    const m = new Date(`${first.date}T00:00:00Z`).getUTCMonth();
    if (m !== prevMonth) {
      prevMonth = m;
      const label = monthNames[m];
      textUsed += label;
      monthLabels.push(
        `<text class="mono" x="${gridX + wi * pitch}" y="${gridY - 12}" font-size="11" fill="${theme.muted}">${label}</text>`
      );
    }
  });

  // Assign sequential index to days inside longest streak
  const streakIdxMap = new Map();
  let streakStep = 0;
  if (ls.start && ls.end) {
    for (const week of weeks) {
      for (const day of week) {
        if (day.date >= ls.start && day.date <= ls.end && day.count > 0) {
          streakIdxMap.set(day.date, streakStep++);
        }
      }
    }
  }
  const totalStreakSteps = Math.max(1, streakStep);

  const dayRects = [];
  weeks.forEach((week, wi) => {
    week.forEach((day, di) => {
      const x = gridX + wi * pitch;
      const y = gridY + di * pitch;
      const baseColor = theme.squares[day.level] || theme.squares[0];
      const inLongest = streakIdxMap.has(day.date);

      if (inLongest) {
        const sIdx = streakIdxMap.get(day.date);
        const sDelay = 1.9 + (sIdx / totalStreakSteps) * 2.1;
        dayRects.push(
          `<rect class="st-day" style="animation-delay:${sDelay.toFixed(2)}s;--base:${baseColor};" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${theme.squares[4]}" stroke="${mode === "dark" ? "#FFE0E1" : "#1E0B0C"}" stroke-width="1"/>`
        );
      } else {
        const delay = wi * 0.025 + di * 0.015;
        dayRects.push(
          `<rect class="cal-day" style="animation-delay:${delay.toFixed(2)}s" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${baseColor}"/>`
        );
      }
    });
  });

  // Legend below grid
  const legendY = gridY + 7 * pitch + 24;
  const legendItems = theme.squares
    .map(
      (col, i) =>
        `<rect x="${gridX + 42 + i * 16}" y="${legendY - 10}" width="11" height="11" rx="2" fill="${col}"/>`
    )
    .join("");

  // Right metrics column
  const divX = gridX + weeks.length * pitch + 32;
  const statsX = divX + 34;

  const body = `
    ${cardHeaderBar({
      label: "streak",
      cmd: "cal --contrib 365d",
      theme,
      width,
      sample: isSample,
    })}
    ${monthLabels.join("\n    ")}
    ${dayRects.join("\n    ")}
    <text class="mono" x="${gridX}" y="${legendY}" font-size="11" fill="${theme.muted}">Less</text>
    ${legendItems}
    <text class="mono" x="${gridX + 42 + 5 * 16 + 6}" y="${legendY}" font-size="11" fill="${theme.muted}">More</text>
    <rect x="${gridX + 205}" y="${legendY - 10}" width="11" height="11" rx="2" fill="${theme.squares[4]}" stroke="${mode === "dark" ? "#FFE0E1" : "#1E0B0C"}" stroke-width="1"/>
    <text class="mono" x="${gridX + 223}" y="${legendY}" font-size="11" fill="${theme.muted}">longest streak</text>

    <line x1="${divX}" y1="74" x2="${divX}" y2="${height - 32}" stroke="${theme.border}" stroke-width="1"/>

    <g class="st-metric" style="animation-delay:0.15s">
      <text class="mono" x="${statsX}" y="94" font-size="11" font-weight="700" fill="${theme.muted}">TOTAL CONTRIBUTIONS</text>
      <text class="mono" x="${statsX}" y="122" font-size="24" font-weight="700" fill="${theme.text}">${esc(totalStr)}</text>
      <text class="mono" x="${statsX}" y="138" font-size="11" fill="${theme.muted}">${esc(yearRange)}</text>
    </g>

    <g class="st-metric" style="animation-delay:0.35s">
      <text class="mono" x="${statsX}" y="168" font-size="11" font-weight="700" fill="${theme.muted}">CURRENT STREAK</text>
      <text class="mono" x="${statsX}" y="194" font-size="22" font-weight="700" fill="${theme.text}">${esc(String(cs.count))} <tspan font-size="13" font-weight="400" fill="${theme.muted}">days</tspan></text>
      <text class="mono" x="${statsX}" y="210" font-size="11" fill="${theme.muted}">${esc(curRange)}</text>
    </g>

    <g class="st-metric" style="animation-delay:0.55s">
      <text class="mono" x="${statsX}" y="240" font-size="11" font-weight="700" fill="${theme.accent}">LONGEST STREAK</text>
      <text class="mono" x="${statsX}" y="266" font-size="22" font-weight="700" fill="${theme.accent}">${esc(String(ls.count))} <tspan font-size="13" font-weight="400" fill="${theme.muted}">days</tspan></text>
      <text class="mono" x="${statsX}" y="282" font-size="11" fill="${theme.muted}">${esc(longRange)}</text>
    </g>
  `;
  textUsed += "longest streak";

  const style = `
    .cal-day {
      animation: calIn 14s ease-in-out infinite;
    }
    @keyframes calIn {
      0%, 1% { opacity: 0.1; }
      7%, 88% { opacity: 1; }
      95%, 100% { opacity: 0.1; }
    }
    .st-day {
      animation: streakIgnite 14s ease-in-out infinite;
    }
    @keyframes streakIgnite {
      0%, 2% { fill: var(--base); stroke-opacity: 0; opacity: 0.25; }
      8%, 12% { fill: var(--base); stroke-opacity: 0; opacity: 1; }
      18% { fill: ${theme.squares[4]}; stroke-opacity: 1; opacity: 1; }
      88% { fill: ${theme.squares[4]}; stroke-opacity: 1; opacity: 1; }
      95%, 100% { fill: var(--base); stroke-opacity: 0; opacity: 0.25; }
    }
    .st-metric {
      animation: metricFade 14s ease-in-out infinite;
    }
    @keyframes metricFade {
      0%, 3% { opacity: 0; transform: translateY(6px); }
      11%, 88% { opacity: 1; transform: translateY(0px); }
      95%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: "Contribution Streak",
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 7. SECTION HEADING CARDS (Projects / Links)
// ---------------------------------------------------------------------------
async function renderSectionHeading(label, cmd, rightText, theme) {
  const width = 1280;
  const height = 60;
  const textUsed = `${label}${cmd}${rightText || ""}`;
  const body =
    cardHeaderBar({ label, cmd, theme, width, y: 36 }) +
    (rightText
      ? `<text class="mono" x="${width - 32}" y="36" text-anchor="end" font-size="13" fill="${theme.muted}">${esc(rightText)}</text>`
      : "");
  return wrapCardSvg({
    width,
    height,
    title: label,
    theme,
    body,
    style: "",
    textUsed,
    rx: 14,
  });
}

// ---------------------------------------------------------------------------
// 8. PROJECT CARD (Half width — 630x192)
// ---------------------------------------------------------------------------
async function renderProjectCard(project, idx, mode, theme) {
  const width = 630;
  const height = 192;
  const repoMeta = data.repos?.[project.name] || {};
  const desc = repoMeta.description || project.description;
  const lang = repoMeta.language || project.language;
  const stars = typeof repoMeta.stars === "number" ? repoMeta.stars : null;
  const descLines = wrapText(desc, 58, 3);
  const displayName = truncate(project.name, 34);
  const tags = (project.tags || []).slice(0, 3);

  let textUsed = `${displayName}${descLines.join("")}${lang}${tags.join("")}↗★0123456789`;

  const descMarkup = descLines
    .map(
      (line, i) =>
        `<text class="mono" x="30" y="${84 + i * 21}" font-size="13" fill="${theme.muted}">${esc(line)}</text>`
    )
    .join("\n    ");

  let tagX = width - 30;
  const tagMarkup = [...tags]
    .reverse()
    .map((tag) => {
      const tw = Math.max(46, tag.length * 7.8 + 18);
      tagX -= tw;
      const out =
        `<rect x="${tagX.toFixed(1)}" y="144" width="${tw.toFixed(1)}" height="24" rx="6" fill="${theme.tile}" stroke="${theme.border}" stroke-width="1"/>` +
        `<text class="mono" x="${(tagX + tw / 2).toFixed(1)}" y="160" text-anchor="middle" font-size="11" fill="${theme.muted}">${esc(tag)}</text>`;
      tagX -= 8;
      return out;
    })
    .join("");

  const starMarkup =
    stars !== null && stars > 0
      ? `<text class="mono" x="${width - 56}" y="44" text-anchor="end" font-size="12" fill="${theme.muted}">★ ${stars}</text>`
      : "";

  const delay = (idx % 6) * 0.14;
  const microSquares = [0, 1, 2, 3]
    .map((k) => {
      const r = Math.floor(k / 2);
      const c = k % 2;
      const shade = theme.squares[k === 0 ? 4 : k === 3 ? 2 : 3];
      return `<rect class="pm" style="animation-delay:${(delay + k * 0.08).toFixed(2)}s" x="${30 + c * 8}" y="${30 + r * 8}" width="6" height="6" rx="1.5" fill="${shade}"/>`;
    })
    .join("");

  const body = `
    <g class="proj-in" style="animation-delay:${delay.toFixed(2)}s">
      ${microSquares}
      <text class="mono" x="54" y="43" font-size="16" font-weight="700" fill="${theme.text}">${esc(displayName)}</text>
      ${starMarkup}
      <text class="mono" x="${width - 30}" y="44" text-anchor="end" font-size="16" fill="${theme.accent}">↗</text>
      ${descMarkup}
      <line x1="30" y1="132" x2="${width - 30}" y2="132" stroke="${theme.border}" stroke-width="1"/>
      <rect x="30" y="151" width="10" height="10" rx="2.5" fill="${theme.accent}"/>
      <text class="mono" x="48" y="160" font-size="12.5" font-weight="700" fill="${theme.text}">${esc(lang)}</text>
      ${tagMarkup}
    </g>
  `;

  const style = `
    .proj-in {
      animation: projReveal 12s ease-in-out infinite;
    }
    @keyframes projReveal {
      0%, 2% { opacity: 0.25; transform: translateY(5px); }
      10%, 88% { opacity: 1; transform: translateY(0px); }
      95%, 100% { opacity: 0.25; transform: translateY(5px); }
    }
    .pm {
      animation: microPop 12s ease-in-out infinite;
    }
    @keyframes microPop {
      0%, 2% { opacity: 0; }
      9%, 88% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: project.name,
    theme,
    body,
    style,
    textUsed,
  });
}

// ---------------------------------------------------------------------------
// 9. LINK BUTTON CARD (410x84, 3 per row matching user's 3 real links)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, idx, mode, theme) {
  const width = 410;
  const height = 84;
  const handle = truncate(link.handle, 29);
  const textUsed = `${link.label}${handle}↗`;
  const delay = idx * 0.16;

  const body = `
    <g class="lnk-in" style="animation-delay:${delay.toFixed(2)}s">
      <rect x="0" y="18" width="4" height="48" rx="2" fill="${theme.accent}"/>
      <rect x="20" y="20" width="44" height="44" rx="10" fill="${theme.tile}" stroke="${theme.border}" stroke-width="1"/>
      ${renderIconSvg(link.icon, 30, 30, 24, mode, theme)}
      <text class="mono" x="78" y="38" font-size="15.5" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
      <text class="mono" x="78" y="57" font-size="11.5" font-weight="400" fill="${theme.muted}">${esc(handle)}</text>
      <text class="mono" x="${width - 24}" y="48" text-anchor="end" font-size="16" fill="${theme.accent}">↗</text>
    </g>
  `;

  const style = `
    .lnk-in {
      animation: lnkIn 10s ease-in-out infinite;
    }
    @keyframes lnkIn {
      0%, 2% { opacity: 0.3; transform: translateX(-6px); }
      11%, 88% { opacity: 1; transform: translateX(0px); }
      95%, 100% { opacity: 0.3; transform: translateX(-6px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: link.label,
    theme,
    body,
    style,
    textUsed,
    rx: 14,
  });
}

// ---------------------------------------------------------------------------
// 10. FOOTER CARD (git push origin main + square progress bar)
// ---------------------------------------------------------------------------
async function renderFooter(mode, theme) {
  const width = 1280;
  const height = 114;
  const cmd = "$ git push origin main";
  const doneMsg = "✓ Everything up-to-date";
  const totalSquares = 32;
  const barX = 36;
  const barY = 58;
  const sqW = 28;
  const sqH = 12;
  const gap = 7;

  const textUsed = `${cmd}${doneMsg}100%`;

  const bars = [];
  for (let i = 0; i < totalSquares; i++) {
    const x = barX + i * (sqW + gap);
    const delay = (i / totalSquares) * 2.2;
    const shadeIdx = Math.min(
      4,
      1 + Math.floor((i / (totalSquares - 1)) * 3.99)
    );
    bars.push(
      `<rect x="${x}" y="${barY}" width="${sqW}" height="${sqH}" rx="3" fill="${theme.squares[0]}"/>` +
        `<rect class="pbar" style="animation-delay:${delay.toFixed(2)}s" x="${x}" y="${barY}" width="${sqW}" height="${sqH}" rx="3" fill="${theme.squares[shadeIdx]}"/>`
    );
  }

  const body = `
    <text class="mono" x="36" y="40" font-size="14.5" font-weight="700" fill="${theme.text}"><tspan fill="${theme.accent}">$ </tspan>git push origin main</text>
    <rect class="cursor" x="234" y="27" width="9" height="15" rx="1.5" fill="${theme.accent}"/>
    <text class="mono" x="${width - 36}" y="40" text-anchor="end" font-size="13" fill="${theme.muted}">${esc(config.fullName)}</text>
    ${bars.join("\n    ")}
    <text class="mono pct" x="${width - 36}" y="${barY + 10}" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.accent}">100%</text>
    <text class="mono done" x="36" y="96" font-size="13" font-weight="700" fill="${theme.accent}">${esc(doneMsg)}</text>
  `;

  const style = `
    .pbar {
      animation: fillBar 10s ease-in-out infinite;
    }
    @keyframes fillBar {
      0%, 2% { opacity: 0; }
      6%, 88% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
    .cursor {
      animation: blink 1s steps(1, end) infinite;
    }
    @keyframes blink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    .done, .pct {
      animation: doneFade 10s ease-in-out infinite;
    }
    @keyframes doneFade {
      0%, 22% { opacity: 0; transform: translateY(3px); }
      28%, 88% { opacity: 1; transform: translateY(0px); }
      95%, 100% { opacity: 0; transform: translateY(3px); }
    }
  `;

  return wrapCardSvg({
    width,
    height,
    title: "Footer — git push origin main",
    theme,
    body,
    style,
    textUsed: `${textUsed}${config.fullName}`,
  });
}

// ---------------------------------------------------------------------------
// GENERATE ALL CARDS (light & dark)
// ---------------------------------------------------------------------------
await rm(cardsDir, { recursive: true, force: true });
await mkdir(cardsDir, { recursive: true });

const written = [];
async function saveCard(name, svg) {
  const filePath = path.join(cardsDir, name);
  await writeFile(filePath, svg, "utf8");
  written.push(name);
}

for (const mode of ["light", "dark"]) {
  const theme = config.theme[mode];
  await saveCard(`header-${mode}.svg`, await renderHeader(mode, theme));
  await saveCard(`about-${mode}.svg`, await renderAbout(mode, theme));
  await saveCard(`stack-${mode}.svg`, await renderStack(mode, theme));
  await saveCard(`stats-${mode}.svg`, await renderStats(mode, theme));
  await saveCard(`languages-${mode}.svg`, await renderLanguages(mode, theme));
  await saveCard(`streak-${mode}.svg`, await renderStreak(mode, theme));
  await saveCard(
    `projects-header-${mode}.svg`,
    await renderSectionHeading(
      "projects",
      "ls ~/projects",
      `${config.projects.length} repos`,
      theme
    )
  );
  for (let i = 0; i < config.projects.length; i++) {
    await saveCard(
      `project-${i + 1}-${mode}.svg`,
      await renderProjectCard(config.projects[i], i, mode, theme)
    );
  }
  await saveCard(
    `links-header-${mode}.svg`,
    await renderSectionHeading("links", "cat ~/.links", "", theme)
  );
  for (let i = 0; i < config.links.length; i++) {
    const slug = config.links[i].label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    await saveCard(
      `link-${slug}-${mode}.svg`,
      await renderLinkCard(config.links[i], i, mode, theme)
    );
  }
  await saveCard(`footer-${mode}.svg`, await renderFooter(mode, theme));
}

// ---------------------------------------------------------------------------
// GENERATE README.md
// ---------------------------------------------------------------------------
function picture(baseName, alt, width = "100%") {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${baseName}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="./profile/cards/${baseName}-light.svg"><img alt="${esc(alt)}" src="./profile/cards/${baseName}-dark.svg" width="${width}"></picture>`;
}

const projectPairs = [];
for (let i = 0; i < config.projects.length; i += 2) {
  const pair = config.projects.slice(i, i + 2);
  const cells = pair
    .map((proj, j) => {
      const idx = i + j + 1;
      return `<a href="${proj.url}">${picture(`project-${idx}`, `${proj.name} — ${proj.description}`, "49%")}</a>`;
    })
    .join(" ");
  projectPairs.push(`<p align="center">\n  ${cells}\n</p>`);
}

const linkWidth =
  config.links.length === 4 ? "23%" : config.links.length === 3 ? "32%" : "49%";
const linkButtons = config.links
  .map((link) => {
    const slug = link.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return `<a href="${link.url}">${picture(`link-${slug}`, `${link.label} — ${link.handle}`, linkWidth)}</a>`;
  })
  .join(" ");

const readme = `<div align="center">

${picture("header", `${config.fullName} — ${config.role}`, "100%")}

${picture("about", `About ${config.fullName} as a git log`, "100%")}

${picture("stack", `Tech stack of ${config.fullName}`, "100%")}

<p align="center">
  ${picture("stats", "GitHub stats as stacked square towers", "49%")} ${picture("languages", "Languages distribution as a 10x10 grid", "49%")}
</p>

${picture("streak", "Contribution graph and streak highlights", "100%")}

${picture("projects-header", "Featured projects", "100%")}

${projectPairs.join("\n\n")}

${picture("links-header", "Links", "100%")}

<p align="center">
  ${linkButtons}
</p>

${picture("footer", "git push origin main — Everything up-to-date", "100%")}

</div>
`;

await writeFile(readmePath, readme, "utf8");
console.log(
  `Rendered ${written.length} SVG cards (${isSample ? "Sample data" : "Live GitHub data"}) and wrote ${readmeName}.`
);
