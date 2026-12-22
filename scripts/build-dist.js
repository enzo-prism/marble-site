#!/usr/bin/env node
// Writes dist/, the folder Vercel serves.
//
// The pages in the repo stay readable and work as they are. This makes the
// fast copy, with no dependencies:
//
//   - each page carries only the CSS its own markup (or a client script) can
//     use, inline, so the first paint doesn't wait for a stylesheet request;
//   - app screens become <picture> with AVIF at 360, 540 and 720 px;
//   - local assets get ?v=<content hash>, which vercel.json caches for a year;
//   - links are prefetched on hover or touch where the browser supports it;
//   - comments, indentation and JSON-LD whitespace go.
//
// It fails if a page's text changes or a local asset is missing.
//
//     node scripts/build-dist.js

"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const out = path.join(root, "dist");

const CLIENT_SCRIPTS = ["analytics.js", "site.js", "tools.js", "note-preview.js"];
const SKIP = new Set([".git", ".github", ".vercel", "node_modules", "dist", "data", "scripts", ".gitignore", "README.md", "package.json", "server.js", "vercel.json"]);
const VERSIONED = /\.(?:css|js|svg|png|jpe?g|webp|avif|ico|mp4|webmanifest)$/;
const SCREEN_WIDTHS = [360, 540, 720];
// The frame's width; browsers that support sizes="auto" measure it instead.
const SCREEN_SIZES = "auto, (max-width: 734px) 262px, 340px";

const SPECULATION = JSON.stringify({
  prefetch: [{
    where: { and: [
      { href_matches: "/*" },
      { not: { href_matches: "/videos/*" } },
      { not: { href_matches: "/samples/*" } },
      { not: { href_matches: "/*.txt" } },
    ] },
    eagerness: "moderate",
  }],
});

/* ---------- CSS ---------- */

// Splits CSS into strings (kept as they are) and everything else.
function minifyCss(source) {
  return source
    .split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/)/)
    .map((part, index) => {
      if (index % 2) return part.startsWith("/*") ? "" : part;
      return part.replace(/\s+/g, " ").replace(/ ?([{};]) ?/g, "$1").replace(/, /g, ",");
    })
    .join("")
    .replace(/;}/g, "}")
    .trim();
}

// Top-level rules of minified CSS, as [prelude, body] pairs; a statement such
// as @import has a null body.
function parseRules(css) {
  const rules = [];
  let start = 0;
  let open = -1;
  let depth = 0;
  let quote = "";
  for (let i = 0; i < css.length; i += 1) {
    const char = css[i];
    if (quote) {
      if (char === "\\") i += 1;
      else if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "{") {
      if (depth === 0) open = i;
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        rules.push([css.slice(start, open), css.slice(open + 1, i)]);
        start = i + 1;
      }
    } else if (char === ";" && depth === 0) {
      rules.push([css.slice(start, i), null]);
      start = i + 1;
    }
  }
  if (depth !== 0) throw new Error("unbalanced braces in CSS");
  return rules;
}

function splitSelectors(prelude) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < prelude.length; i += 1) {
    if (prelude[i] === "(") depth += 1;
    else if (prelude[i] === ")") depth -= 1;
    else if (prelude[i] === "," && depth === 0) {
      parts.push(prelude.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(prelude.slice(start));
  return parts;
}

// Drops selectors that need a class this page can never have. Only classes
// count, and :not()/:is() arguments never cause a drop, so it errs on keeping.
function pruneCss(css, words) {
  return parseRules(css)
    .map(([prelude, body]) => {
      if (body === null) return `${prelude};`;
      if (/^@(?:media|supports|container|layer)\b/.test(prelude)) {
        const inner = pruneCss(body, words);
        return inner ? `${prelude}{${inner}}` : "";
      }
      if (prelude.startsWith("@")) return `${prelude}{${body}}`;
      const kept = splitSelectors(prelude).filter((selector) =>
        [...selector.replace(/\([^)]*\)|\[[^\]]*\]/g, "").matchAll(/\.([\w-]+)/g)].every((match) => words.has(match[1])),
      );
      return kept.length ? `${kept.join(",")}{${body}}` : "";
    })
    .join("");
}

/* ---------- assets ---------- */

const versions = new Map();

function versioned(url) {
  const [, pathname, hash] = url.match(/^([^#?]*)(#.*)?$/) || [];
  if (!pathname || !VERSIONED.test(pathname)) return url;
  if (!versions.has(pathname)) {
    const file = path.join(out, decodeURIComponent(pathname));
    if (!fs.existsSync(file)) throw new Error(`missing asset ${pathname}`);
    versions.set(pathname, crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 10));
  }
  return `${pathname}?v=${versions.get(pathname)}${hash || ""}`;
}

const screenPattern = /\/images\/app-store-[\d.]+\/screens\/[\w-]+\.png/;

// A screen as AVIF at three widths, then the 720 px WebP.
function picture(img, style = "") {
  const base = img.match(screenPattern)[0].replace(/\.png$/, "");
  const avif = SCREEN_WIDTHS.map((width) => `${base}-${width}.avif`);
  if (!avif.every((file) => fs.existsSync(path.join(out, file)))) {
    throw new Error(`no AVIF for ${base}; run scripts/prepare-screens.py`);
  }
  const srcset = avif.map((file, index) => `${file} ${SCREEN_WIDTHS[index]}w`).join(", ");
  return `<picture${style}><source type="image/avif" srcset="${srcset}" sizes="${SCREEN_SIZES}" />${img.replace(/\.png"/, '.webp"')}</picture>`;
}

function optimizeImages(html) {
  return html
    .replace(/<picture>\s*<source\b[^>]*>\s*(<img\b[^>]*>)\s*<\/picture>/g, (whole, img) => (screenPattern.test(img) ? picture(img) : whole))
    // Bare screens keep their place in the layout: the wrapper makes no box.
    .replace(/<img\b[^>]*class="phone-shot"[^>]*>/g, (img) => (screenPattern.test(img) ? picture(img, ' style="display:contents"') : img));
}

/* ---------- HTML ---------- */

const squash = (html) =>
  html
    .split(/(<pre\b[\s\S]*?<\/pre>|<textarea\b[\s\S]*?<\/textarea>)/)
    .map((part, index) => (index % 2 ? part : part.replace(/\n\s+/g, "\n")))
    .join("");

const textOf = (html) =>
  html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function buildPage(source, styles, scriptWords) {
  let html = source.replace(/<!--[\s\S]*?-->/g, "");
  html = optimizeImages(html);

  // Classes come from the markup, the client scripts and the page's inline scripts (`js`).
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].flatMap((match) => match[1].match(/[\w-]+/g) || []);
  const words = new Set([...scriptWords, ...inline, ...[...html.matchAll(/\bclass="([^"]*)"/g)].flatMap((match) => match[1].split(/\s+/))]);
  let css = "";
  html = html.replace(/<link rel="stylesheet" href="([^"]+)" \/>\s*/g, (_, href) => {
    if (!styles.has(href)) throw new Error(`unknown stylesheet ${href}`);
    css += pruneCss(styles.get(href), words);
    return "";
  });

  html = html.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/g, (_, open, json, close) => open + JSON.stringify(JSON.parse(json)).replace(/</g, "\\u003c") + close);

  html = html.replace(/\b(href|src|data-src|data-poster)="(\/[^"/][^"]*)"/g, (_, name, url) => `${name}="${versioned(url)}"`);
  html = html.replace(/\bsrcset="([^"]+)"/g, (_, set) => `srcset="${set.split(/,\s*/).map((item) => {
    const [url, size] = item.split(/\s+/);
    return versioned(url) + (size ? ` ${size}` : "");
  }).join(", ")}"`);

  // Styles go ahead of the structured data, so they arrive in the first packets.
  const at = html.indexOf('<script type="application/ld+json">');
  const slot = at === -1 ? html.indexOf("</head>") : at;
  html = `${html.slice(0, slot)}<style>${css}</style>\n${html.slice(slot)}`;
  html = html.replace("</head>", `<script type="speculationrules">${SPECULATION}</script>\n</head>`);
  return squash(html);
}

/* ---------- build ---------- */

function build() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "scripts"), { recursive: true });
  for (const entry of fs.readdirSync(root)) {
    if (!SKIP.has(entry)) fs.cpSync(path.join(root, entry), path.join(out, entry), { recursive: true });
  }

  let scripts = "";
  for (const name of CLIENT_SCRIPTS) {
    const source = fs.readFileSync(path.join(root, "scripts", name), "utf8").replace(/^\s*\/\/.*\n/gm, "");
    fs.writeFileSync(path.join(out, "scripts", name), source);
    scripts += source;
  }
  const scriptWords = new Set(scripts.match(/[\w-]+/g));

  const styles = new Map();
  const pages = [];
  (function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith(".html")) pages.push(file);
      else if (entry.name.endsWith(".css")) {
        const css = minifyCss(fs.readFileSync(file, "utf8"));
        styles.set(`/${path.relative(out, file).split(path.sep).join("/")}`, css);
        fs.writeFileSync(file, css);
      }
    }
  })(out);

  for (const file of pages) {
    const source = fs.readFileSync(file, "utf8");
    const html = buildPage(source, styles, scriptWords);
    if (textOf(html) !== textOf(source)) throw new Error(`${path.relative(out, file)}: the page text changed`);
    fs.writeFileSync(file, html);
  }
  console.log(`✓ Built dist/ with ${pages.length} pages.`);
}

if (require.main === module) build();

module.exports = { minifyCss, pruneCss };
