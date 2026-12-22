#!/usr/bin/env node
// The site chrome: the global nav, the sticky local nav and the footer.
//
// One source for every page. Hand-written pages carry the generated markup
// between <!-- marble:chrome-header:start/end --> and
// <!-- marble:chrome-footer:start/end -->; `node scripts/chrome.js` rewrites
// those regions, and `--check` (run by the validator) fails when one is stale.
// scripts/build-releases.js calls header() and footer() for the release pages.

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { appStoreHref: appStoreUrl } = require("./build-app-store");

const root = path.resolve(__dirname, "..");

// Global nav, in order. `key` matches a page's section.
const GLOBAL_LINKS = [
  { key: "features", href: "/features/", label: "Features" },
  { key: "guides", href: "/guides/", label: "Guides" },
  { key: "tools", href: "/tools/", label: "Tools" },
  { key: "releases", href: "/releases/", label: "What’s New" },
  { key: "about", href: "/about/", label: "About" },
  { key: "support", href: "https://github.com/enzo-prism/marble/issues", label: "Support" },
];

const GUIDE_LINKS = [
  { href: "/guides/hevy-alternative/", label: "Switch from Hevy" },
  { href: "/guides/strong-alternative/", label: "Switch from Strong" },
  { href: "/guides/workout-notation/", label: "Notation" },
];
const TOOL_LINKS = [
  { href: "/tools/one-rep-max-calculator/", label: "One-Rep Max" },
  { href: "/tools/dots-calculator/", label: "DOTS" },
];

// Section of the site → the local nav it shows.
const SECTIONS = {
  home: { title: "marble", href: "/", links: [
    { href: "#highlights", label: "Highlights" },
    { href: "#privacy", label: "Privacy" },
    { href: "#faq", label: "FAQ" },
  ] },
  features: { title: "Features", href: "/features/", links: [
    { href: "#add", label: "Add" },
    { href: "#log", label: "Log" },
    { href: "#progress", label: "Progress" },
    { href: "#ios", label: "iOS" },
    { href: "#health", label: "Health" },
    { href: "#privacy", label: "Privacy" },
  ] },
  guides: { title: "Guides", href: "/guides/", links: GUIDE_LINKS },
  tools: { title: "Tools", href: "/tools/", links: TOOL_LINKS },
  releases: { title: "What’s New", href: "/releases/", links: [] },
  about: { title: "About", href: "/about/", links: [
    { href: "/privacy/", label: "Privacy" },
    { href: "/releases/", label: "Release Notes" },
  ] },
  privacy: { title: "Privacy", href: "/privacy/", links: [
    { href: "/about/", label: "About" },
  ] },
  notfound: { title: "marble", href: "/", links: [] },
};

const FOOTER_COLUMNS = [
  { title: "Explore marble", links: [
    { href: "/", label: "Overview" },
    { href: "/features/", label: "Features" },
    { href: "/releases/", label: "What’s New" },
    { href: "/#faq", label: "Questions" },
  ] },
  { title: "Switch to marble", links: [
    { href: "/guides/hevy-alternative/", label: "From Hevy" },
    { href: "/guides/strong-alternative/", label: "From Strong" },
    { href: "/guides/log-workouts-from-apple-notes/", label: "From Apple Notes" },
    { href: "/guides/import-hevy-strong-workouts/", label: "Import a CSV" },
  ] },
  { title: "Guides", links: [
    { href: "/guides/workout-notation/", label: "Workout Notation" },
    { href: "/guides/private-offline-workout-tracker/", label: "Private Offline Tracker" },
    { href: "/guides/sprint-training-log/", label: "Sprint Training Log" },
    { href: "/guides/apple-watch-strength-training-log/", label: "Apple Watch and Health" },
    { href: "/guides/", label: "All Guides" },
  ] },
  { title: "Tools", links: [
    { href: "/tools/one-rep-max-calculator/", label: "One-Rep Max Calculator" },
    { href: "/tools/dots-calculator/", label: "DOTS Calculator" },
    { href: "/tools/", label: "All Tools" },
  ] },
  { title: "About marble", links: [
    { href: "/about/", label: "About" },
    { href: "/privacy/", label: "Privacy" },
    { href: "https://github.com/enzo-prism/marble/issues", label: "Support" },
    { href: "https://github.com/enzo-prism/marble", label: "Source Code" },
  ] },
];

// Which section a page belongs to, from its body[data-page].
function sectionFor(page) {
  if (page === "home") return "home";
  if (page === "404" || page === "not-found") return "notfound";
  if (page.startsWith("guide")) return "guides";
  if (page.startsWith("tool")) return "tools";
  if (page.startsWith("release")) return "releases";
  if (SECTIONS[page]) return page;
  return "notfound";
}

const loc = (page) => page.replace(/-/g, "_");

const track = (event, location, target) =>
  `data-analytics-event="${event}" data-analytics-location="${location}" data-analytics-target="${target}"`;

const slug = (label) => label.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function linkAttrs(href) {
  return /^https?:/.test(href) ? ` rel="noopener"` : "";
}

/**
 * The global nav and local nav.
 * @param {{page: string, current?: string, title?: string, ct?: string}} options
 *   page: body[data-page]; current: the local nav link to mark current (its href);
 *   title: overrides the local nav title; ct: App Store campaign prefix (default: page).
 */
function header({ page, current = "", title, ct: ctBase } = {}) {
  const section = sectionFor(page);
  const local = SECTIONS[section];
  const l = loc(page);
  const ct = ctBase || page.replace(/[^a-z0-9-]/g, "-");
  const gKey = section === "privacy" ? "about" : section;

  const globalItems = GLOBAL_LINKS.map((link) => {
    const isCurrent = link.key === gKey && !(page === "home");
    return `            <li class="gn-item"><a class="gn-link" href="${link.href}"${linkAttrs(link.href)}${isCurrent ? ` aria-current="page"` : ""} ${track(link.key === "support" ? "Support Click" : "Nav Click", `${l}_globalnav`, slug(link.key))}>${link.label}</a></li>`;
  }).join("\n");

  const localItems = local.links.map((link) => {
    const isCurrent = current && link.href === current;
    const event = link.href.startsWith("#") ? "Section Navigate" : "Nav Click";
    return `              <li><a class="ln-link" href="${link.href}"${isCurrent ? ` aria-current="page"` : ""} ${track(event, `${l}_localnav`, slug(link.label))}>${link.label}</a></li>`;
  }).join("\n");

  const localTitle = title || local.title;
  const titleTag = section === "home" ? "span" : "a";
  const titleHref = section === "home" ? "" : ` href="${local.href}"`;
  const hasLinks = local.links.length > 0;

  return `<a class="skip-link" href="#top">Skip to content</a>
    <header class="gn" data-gn>
      <nav class="gn-inner" aria-label="Global">
        <a class="gn-home" href="/" aria-label="marble home" ${track("Nav Click", `${l}_globalnav`, "home")}>
          <img src="/images/mark-80.webp" alt="" width="20" height="20" />
        </a>
        <ul class="gn-list" id="gn-list">
${globalItems}
        </ul>
        <button class="gn-menu" type="button" aria-expanded="false" aria-controls="gn-list" aria-label="Menu" data-gn-toggle>
          <span class="gn-menu-bar"></span><span class="gn-menu-bar"></span>
        </button>
      </nav>
    </header>
    <div class="ln" data-ln>
      <div class="ln-inner">
        <${titleTag} class="ln-title"${titleHref}>${localTitle}</${titleTag}>
        <div class="ln-menu">${hasLinks ? `
          <button class="ln-toggle" type="button" aria-expanded="false" aria-controls="ln-list" aria-label="Show ${localTitle} links" data-ln-toggle>
            <svg viewBox="0 0 12 7" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <nav class="ln-tray" aria-label="${localTitle}">
            <ul class="ln-list" id="ln-list">
${localItems}
            </ul>
          </nav>` : ""}
          <a class="ln-cta" href="${appStoreUrl(`${ct}-header`)}" ${track("App Store Click", `${l}_header`, "app_store")}>Download</a>
        </div>
      </div>
    </div>`;
}

/**
 * The footer: footnotes (optional), breadcrumbs, directory, get-the-app line, legal.
 * @param {{page: string, crumb?: string, footnotes?: string[]}} options
 */
function footer({ page, crumb, footnotes = [], ct: ctBase } = {}) {
  const section = sectionFor(page);
  const l = loc(page);
  const ct = ctBase || page.replace(/[^a-z0-9-]/g, "-");
  const local = SECTIONS[section];

  const crumbs = [];
  if (section !== "home" && section !== "notfound") {
    const atRoot = !crumb || crumb === local.title;
    crumbs.push(atRoot ? `<li><span aria-current="page">${local.title}</span></li>` : `<li><a href="${local.href}">${local.title}</a></li>`);
    if (!atRoot) crumbs.push(`<li><span aria-current="page">${crumb}</span></li>`);
  } else if (section === "notfound") {
    crumbs.push(`<li><span aria-current="page">Page Not Found</span></li>`);
  }

  const notes = footnotes.length
    ? `
        <section class="footnotes" aria-label="Footnotes">
          <ol>
${footnotes.map((note) => `            <li>${note}</li>`).join("\n")}
          </ol>
        </section>`
    : "";

  const columns = FOOTER_COLUMNS.map((column, index) => `          <details class="fd-col" data-fd open>
            <summary class="fd-title">${column.title}</summary>
            <ul class="fd-list">
${column.links.map((link) => `              <li><a href="${link.href}"${linkAttrs(link.href)} ${track(/github\.com\/enzo-prism\/marble\/issues/.test(link.href) ? "Support Click" : /github\.com/.test(link.href) ? "Source Click" : "Nav Click", `${l}_footer`, slug(link.label))}>${link.label}</a></li>`).join("\n")}
            </ul>
          </details>`).join("\n");

  return `<footer class="ft">
      <div class="ft-inner">${notes}
        <nav class="ft-crumbs" aria-label="Breadcrumb">
          <a class="ft-home" href="/" aria-label="marble home"><img src="/images/mark-80.webp" alt="" width="16" height="16" /></a>
          <ol>${crumbs.join("")}</ol>
        </nav>
        <nav class="fd" aria-label="Site directory">
${columns}
        </nav>
        <p class="ft-get">More ways to get marble: <a href="${appStoreUrl(`${ct}-footer`)}" ${track("App Store Click", `${l}_footer`, "app_store")}>download it on the App Store</a>, or search for marble.fit. Free on iPhone and iPad with iOS 26 or later.</p>
        <div class="ft-legal">
          <p class="ft-copyright">Copyright © 2026 marble. All rights reserved.</p>
          <ul class="ft-legal-links">
            <li><a href="/privacy/" ${track("Nav Click", `${l}_footer`, "privacy_policy")}>Privacy Policy</a></li>
            <li><a href="/releases/" ${track("Nav Click", `${l}_footer`, "release_notes")}>Release Notes</a></li>
            <li><a href="https://github.com/enzo-prism/marble/issues" rel="noopener" ${track("Support Click", `${l}_footer`, "contact")}>Contact</a></li>
          </ul>
          <p class="ft-trademark">marble is an independent app. Apple, iPhone, iPad, Apple Watch, Siri and App Store are trademarks of Apple Inc.</p>
        </div>
      </div>
    </footer>`;
}

// ---- regions in hand-written pages ----

const HEADER_RE = /<!-- marble:chrome-header:start -->[\s\S]*?<!-- marble:chrome-header:end -->/;
const FOOTER_RE = /<!-- marble:chrome-footer:start -->[\s\S]*?<!-- marble:chrome-footer:end -->/;

// Per-page options live in the page itself, so the page stays the source:
// <body data-page="…" data-ln-current="#add" data-crumb="Hevy alternative">.
// Footnotes are written in the page itself, at the end of <main>.
function pageOptions(source) {
  const body = source.match(/<body\b[^>]*>/i)?.[0] || "";
  const attr = (name) => body.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
  return { page: attr("data-page") || "page", current: attr("data-ln-current") || "", crumb: attr("data-crumb") };
}

function render(source) {
  const options = pageOptions(source);
  return source
    .replace(HEADER_RE, `<!-- marble:chrome-header:start -->\n    ${header(options)}\n    <!-- marble:chrome-header:end -->`)
    .replace(FOOTER_RE, `<!-- marble:chrome-footer:start -->\n    ${footer(options)}\n    <!-- marble:chrome-footer:end -->`);
}

function chromePages() {
  const pages = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if ([".git", "node_modules", "dist", "releases", ".claude"].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".html")) pages.push(full);
    }
  };
  walk(root);
  return pages.sort();
}

function run({ check = false } = {}) {
  const stale = [];
  for (const file of chromePages()) {
    const source = fs.readFileSync(file, "utf8");
    if (!HEADER_RE.test(source) || !FOOTER_RE.test(source)) {
      stale.push(`${path.relative(root, file)} (missing chrome markers)`);
      continue;
    }
    const next = render(source);
    if (next === source) continue;
    if (check) stale.push(path.relative(root, file));
    else fs.writeFileSync(file, next);
  }
  return stale;
}

if (require.main === module) {
  const check = process.argv.includes("--check");
  const stale = run({ check });
  if (stale.length) {
    console.error(`${check ? "Stale" : "Could not update"} chrome:\n  ${stale.join("\n  ")}\nRun: node scripts/chrome.js`);
    process.exit(1);
  }
  if (!check) console.log("Chrome up to date.");
}

module.exports = { header, footer, run, sectionFor, chromePages };
