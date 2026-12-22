#!/usr/bin/env node

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const { renderFaq } = require("./build-faq");
const { appStoreUrl, loadAppStore } = require("./build-app-store");

const root = path.resolve(__dirname, "..");
const canonicalOrigin = "https://marble-fit.app";
const ignoredDirectories = new Set([".git", "node_modules", "dist"]);

const homeContract = {
  sectionIds: ["highlights", "tour", "notation", "ios", "privacy", "switch", "screens", "whats-new", "faq", "download", "formats-title"],
  labels: [
    "Type your workout. marble logs it.",
    "Get the highlights.",
    "Add. Log. Progress.",
    "Built into iOS.",
    "Add 11 sets to Log",
    "Coming from Hevy, Strong or Notes?",
    "Data Not Collected",
    "marble.fit",
  ],
};

const appStore = loadAppStore();
const appStoreId = appStore.appId;
const appStorePath = new URL(appStore.url).pathname;
const releaseRegionPattern = /<!-- marble:latest-release:start -->[\s\S]*?<!-- marble:latest-release:end -->/g;

const iconSprite = path.join(root, "icons.svg");
const iconIds = new Set(
  fs.existsSync(iconSprite)
    ? [...fs.readFileSync(iconSprite, "utf8").matchAll(/<symbol\b[^>]*\bid="([^"]+)"/g)].map((match) => match[1])
    : [],
);

const errors = [];
let checkCount = 0;

function walk(directory, extensions) {
  const files = [];

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (ignoredDirectories.has(entry.name)) continue;

    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(absolutePath, extensions));
    } else if (extensions.has(path.extname(entry.name).toLowerCase())) {
      files.push(absolutePath);
    }
  }

  return files.sort();
}

function relativeName(file) {
  return path.relative(root, file).split(path.sep).join("/");
}

function lineNumber(source, index) {
  return source.slice(0, Math.max(0, index)).split("\n").length;
}

function fail(file, source, index, message) {
  const location = typeof index === "number" ? `:${lineNumber(source, index)}` : "";
  errors.push(`${relativeName(file)}${location} — ${message}`);
}

function check(condition, file, source, index, message) {
  checkCount += 1;
  if (!condition) fail(file, source, index, message);
}

function parseAttributes(tag) {
  const attributes = new Map();
  const body = tag
    .replace(/^<\s*[^\s/>]+/, "")
    .replace(/\/?>\s*$/, "");
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  for (const match of body.matchAll(pattern)) {
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }

  return attributes;
}

function tags(source, name) {
  return [...source.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))];
}

function decodeHtml(value) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([\da-f]+);/gi, (_, number) => String.fromCodePoint(parseInt(number, 16)));
}

function visibleText(source) {
  return decodeHtml(
    source
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function pagePath(file) {
  const relative = relativeName(file);
  if (relative === "index.html") return "/";
  if (relative.endsWith("/index.html")) return `/${relative.slice(0, -"index.html".length)}`;
  return `/${relative}`;
}

function expectedCanonical(file) {
  return `${canonicalOrigin}${pagePath(file)}`;
}

function findLocalFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const normalized = path.posix.normalize(`/${decoded}`).replace(/^\/+/, "");
  if (normalized.startsWith("../")) return null;

  const direct = path.join(root, normalized);
  const candidates = [];

  if (decoded.endsWith("/")) {
    candidates.push(path.join(direct, "index.html"));
  } else if (path.extname(decoded)) {
    candidates.push(direct);
  } else {
    candidates.push(direct, `${direct}.html`, path.join(direct, "index.html"));
  }

  return candidates.find((candidate) => {
    const relative = path.relative(root, candidate);
    return !relative.startsWith("..") && !path.isAbsolute(relative) && fs.existsSync(candidate) && fs.statSync(candidate).isFile();
  }) || null;
}

function idsForFile(file, cache) {
  if (cache.has(file)) return cache.get(file);

  const source = fs.readFileSync(file, "utf8");
  const ids = new Set();
  for (const match of source.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)) {
    ids.add(decodeHtml(match[1] ?? match[2] ?? match[3] ?? ""));
  }
  cache.set(file, ids);
  return ids;
}

function validateReference({ file, source, rawValue, index, baseUrl, idCache, label }) {
  const value = decodeHtml(rawValue.trim());
  if (
    !value ||
    value.startsWith("data:") ||
    value.startsWith("mailto:") ||
    value.startsWith("tel:") ||
    value.startsWith("javascript:")
  ) {
    return;
  }

  let url;
  try {
    url = new URL(value, baseUrl);
  } catch {
    check(false, file, source, index, `${label} is not a valid URL: ${JSON.stringify(value)}`);
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== canonicalOrigin) return;

  const target = findLocalFile(url.pathname);
  check(Boolean(target), file, source, index, `${label} points to missing local file: ${url.pathname}`);
  if (!target || !url.hash) return;

  let fragment;
  try {
    fragment = decodeURIComponent(url.hash.slice(1));
  } catch {
    check(false, file, source, index, `${label} has an invalid encoded fragment: ${url.hash}`);
    return;
  }

  check(
    idsForFile(target, idCache).has(fragment),
    file,
    source,
    index,
    `${label} points to missing fragment #${fragment} in ${relativeName(target)}`,
  );
}

function scriptElements(source) {
  return [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((match) => ({
    match,
    attributes: parseAttributes(`<script${match[1]}>`),
    body: match[2],
  }));
}

function executeAnalyticsBootstrap(body, hostname) {
  const appendedScripts = [];
  const windowObject = { location: { hostname } };
  const documentObject = {
    createElement(tagName) {
      return { tagName };
    },
    head: {
      appendChild(node) {
        appendedScripts.push(node);
      },
    },
  };

  vm.runInNewContext(body, { document: documentObject, URL, window: windowObject }, { timeout: 1_000 });
  return { appendedScripts, windowObject };
}

function validateAnalyticsHtml(file, source, withoutComments) {
  const scripts = scriptElements(withoutComments);
  const loaderPath = "/_vercel/insights/script.js";
  const loaderOccurrences = [...withoutComments.matchAll(/\/_vercel\/insights\/script\.js/g)];
  const loaderScripts = scripts.filter(({ body }) => body.includes(loaderPath));
  const queueScripts = scripts.filter(({ body }) =>
    /window\.vaq[\s\S]*?\.push\s*\(\s*arguments\s*\)/.test(body),
  );

  check(
    loaderOccurrences.length === 1,
    file,
    source,
    loaderOccurrences[0]?.index ?? 0,
    "must contain exactly one Vercel Web Analytics loader",
  );
  check(
    loaderScripts.length === 1,
    file,
    source,
    loaderScripts[0]?.match.index ?? 0,
    "must load Vercel Web Analytics from one inline production guard",
  );
  check(
    queueScripts.length === 1,
    file,
    source,
    queueScripts[0]?.match.index ?? 0,
    "must contain exactly one Vercel Web Analytics queue shim",
  );
  if (loaderScripts.length === 1 && queueScripts.length === 1) {
    check(
      loaderScripts[0].match.index === queueScripts[0].match.index,
      file,
      source,
      loaderScripts[0].match.index,
      "Vercel Web Analytics loader and queue shim must share one bootstrap",
    );
  }

  if (loaderScripts.length === 1) {
    const loader = loaderScripts[0];

    for (const hostname of ["localhost", "127.0.0.1", "::1"]) {
      try {
        const result = executeAnalyticsBootstrap(loader.body, hostname);
        check(
          result.appendedScripts.length === 0,
          file,
          source,
          loader.match.index,
          `Vercel Web Analytics must not load on ${hostname}`,
        );
      } catch (error) {
        check(false, file, source, loader.match.index, `analytics bootstrap failed for ${hostname}: ${error.message}`);
      }
    }

    try {
      const result = executeAnalyticsBootstrap(loader.body, "marble-fit.app");
      check(
        result.appendedScripts.length === 1,
        file,
        source,
        loader.match.index,
        "Vercel Web Analytics must load exactly once in production",
      );
      if (result.appendedScripts.length === 1) {
        check(
          result.appendedScripts[0].src === loaderPath && result.appendedScripts[0].defer === true,
          file,
          source,
          loader.match.index,
          "production analytics loader must be deferred and use /_vercel/insights/script.js",
        );
      }

      const queueLength = Array.isArray(result.windowObject.vaq) ? result.windowObject.vaq.length : -1;
      check(
        typeof result.windowObject.va === "function" && queueLength >= 1,
        file,
        source,
        loader.match.index,
        "analytics bootstrap must initialize window.va and queue beforeSend",
      );
      if (typeof result.windowObject.va === "function") {
        result.windowObject.va("validator-probe");
        check(
          Array.isArray(result.windowObject.vaq) &&
            result.windowObject.vaq.length === queueLength + 1 &&
            result.windowObject.vaq.at(-1)?.[0] === "validator-probe",
          file,
          source,
          loader.match.index,
          "window.va must queue calls made before the analytics client is ready",
        );
      }
    } catch (error) {
      check(false, file, source, loader.match.index, `analytics bootstrap failed in production: ${error.message}`);
    }
  }

  const trackedElements = [...withoutComments.matchAll(/<[a-z][^>]*\bdata-analytics-event\b[^>]*>/gi)].map((match) => ({
    match,
    attributes: parseAttributes(match[0]),
  }));

  for (const { match, attributes } of trackedElements) {
    for (const attribute of ["data-analytics-event", "data-analytics-location", "data-analytics-target"]) {
      check(
        Boolean(attributes.get(attribute)?.trim()),
        file,
        source,
        match.index,
        `tracked elements must have a non-empty ${attribute}`,
      );
    }
  }

  if (trackedElements.length) {
    const clientScripts = scripts.filter(({ attributes }) => attributes.get("src") === "/scripts/analytics.js");
    check(
      clientScripts.length === 1,
      file,
      source,
      clientScripts[0]?.match.index ?? trackedElements[0].match.index,
      "pages with custom analytics events must load /scripts/analytics.js exactly once",
    );

    const bodyTags = tags(withoutComments, "body");
    const bodyAttributes = bodyTags.length ? parseAttributes(bodyTags[0][0]) : new Map();
    check(
      bodyTags.length === 1 && Boolean(bodyAttributes.get("data-page")?.trim()),
      file,
      source,
      bodyTags[0]?.index ?? 0,
      "pages with custom analytics events must declare a non-empty body[data-page]",
    );
  }
}

// A page that opts out of indexing (only the 404 page) has no canonical URL,
// isn't in the sitemap and needs no structured data.
function isNoindex(source) {
  return /<meta\s+name="robots"\s+content="[^"]*\bnoindex\b/i.test(source);
}

const TITLE_MAX = 70;
const DESCRIPTION_MIN = 50;
const DESCRIPTION_MAX = 165;

function validateHtml(file, idCache, graph) {
  const source = fs.readFileSync(file, "utf8");
  const withoutComments = source.replace(/<!--[\s\S]*?-->/g, "");
  const canonical = expectedCanonical(file);
  const noindex = isNoindex(withoutComments);

  if (relativeName(file) === "404.html") {
    check(noindex, file, source, 0, "404.html must carry meta robots noindex");
  }

  validateAnalyticsHtml(file, source, withoutComments);

  const htmlTags = tags(withoutComments, "html");
  const htmlAttributes = htmlTags.length ? parseAttributes(htmlTags[0][0]) : new Map();
  check(htmlTags.length === 1, file, source, 0, "must contain exactly one <html> element");
  check(Boolean(htmlAttributes.get("lang")?.trim()), file, source, htmlTags[0]?.index ?? 0, "<html> must have a non-empty lang attribute");

  const titles = [...withoutComments.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)];
  check(titles.length === 1, file, source, titles[0]?.index ?? 0, "must contain exactly one <title>");
  if (titles.length === 1) {
    const title = visibleText(titles[0][1]);
    check(Boolean(title), file, source, titles[0].index, "<title> must not be empty");
    check(
      title.length <= TITLE_MAX,
      file,
      source,
      titles[0].index,
      `<title> is ${title.length} characters; keep it to ${TITLE_MAX} so search results don't cut it off`,
    );
  }

  const metaTags = tags(withoutComments, "meta").map((match) => ({
    match,
    attributes: parseAttributes(match[0]),
  }));
  const metaByName = (name) =>
    metaTags.filter(({ attributes }) => attributes.get("name")?.toLowerCase() === name.toLowerCase());
  const metaByProperty = (property) =>
    metaTags.filter(({ attributes }) => attributes.get("property")?.toLowerCase() === property.toLowerCase());

  check(
    metaTags.some(({ attributes }) => attributes.has("charset")),
    file,
    source,
    0,
    "must declare a character encoding",
  );

  for (const requiredName of ["viewport", "description"]) {
    const matches = metaByName(requiredName);
    check(matches.length === 1, file, source, matches[0]?.match.index ?? 0, `must contain exactly one meta[name="${requiredName}"]`);
    if (matches.length === 1) {
      check(
        Boolean(matches[0].attributes.get("content")?.trim()),
        file,
        source,
        matches[0].match.index,
        `meta[name="${requiredName}"] must have non-empty content`,
      );
    }
  }

  const descriptions = metaByName("description");
  if (descriptions.length === 1) {
    const description = decodeHtml(descriptions[0].attributes.get("content") || "").replace(/\s+/g, " ").trim();
    check(
      description.length >= DESCRIPTION_MIN && description.length <= DESCRIPTION_MAX,
      file,
      source,
      descriptions[0].match.index,
      `meta description is ${description.length} characters; keep it between ${DESCRIPTION_MIN} and ${DESCRIPTION_MAX}`,
    );
  }

  const canonicalTags = tags(withoutComments, "link")
    .map((match) => ({ match, attributes: parseAttributes(match[0]) }))
    .filter(({ attributes }) =>
      (attributes.get("rel") || "").toLowerCase().split(/\s+/).includes("canonical"),
    );
  if (noindex) {
    check(canonicalTags.length === 0, file, source, canonicalTags[0]?.match.index ?? 0, "a noindex page must not declare a canonical URL");
  } else {
    check(canonicalTags.length === 1, file, source, canonicalTags[0]?.match.index ?? 0, "must contain exactly one canonical link");
  }
  if (!noindex && canonicalTags.length === 1) {
    check(
      canonicalTags[0].attributes.get("href") === canonical,
      file,
      source,
      canonicalTags[0].match.index,
      `canonical URL must be ${canonical}`,
    );
  }

  const openGraphTags = metaTags.filter(({ attributes }) =>
    attributes.get("property")?.toLowerCase().startsWith("og:"),
  );
  if (openGraphTags.length) {
    // A noindex page has no canonical URL, so it carries no og:url either.
    const ogProperties = ["og:title", "og:description", "og:type", "og:image", "og:image:alt"];
    if (!noindex) ogProperties.splice(3, 0, "og:url");
    else {
      const ogUrlTags = metaByProperty("og:url");
      check(ogUrlTags.length === 0, file, source, ogUrlTags[0]?.match.index ?? 0, "noindex pages must not declare og:url");
    }
    for (const property of ogProperties) {
      const matches = metaByProperty(property);
      check(matches.length === 1, file, source, matches[0]?.match.index ?? 0, `must contain exactly one meta[property="${property}"]`);
      if (matches.length === 1) {
        check(Boolean(matches[0].attributes.get("content")?.trim()), file, source, matches[0].match.index, `meta[property="${property}"] must have non-empty content`);
      }
    }

    // Share images must be local files, so a renamed card can't silently 404.
    for (const [label, matches] of [
      ["og:image", metaByProperty("og:image")],
      ["twitter:image", metaByName("twitter:image")],
    ]) {
      if (matches.length !== 1) continue;
      const content = matches[0].attributes.get("content") || "";
      const local = content.startsWith(`${canonicalOrigin}/`) ? findLocalFile(new URL(content).pathname) : null;
      check(Boolean(local), file, source, matches[0].match.index, `${label} must be an existing ${canonicalOrigin} file: ${content}`);
    }

    const ogUrl = metaByProperty("og:url");
    if (ogUrl.length === 1 && !noindex) {
      check(ogUrl[0].attributes.get("content") === canonical, file, source, ogUrl[0].match.index, `og:url must match canonical URL ${canonical}`);
    }

    for (const name of ["twitter:card", "twitter:title", "twitter:description", "twitter:image", "twitter:image:alt"]) {
      const matches = metaByName(name);
      check(matches.length === 1, file, source, matches[0]?.match.index ?? 0, `must contain exactly one meta[name="${name}"]`);
      if (matches.length === 1) {
        check(Boolean(matches[0].attributes.get("content")?.trim()), file, source, matches[0].match.index, `meta[name="${name}"] must have non-empty content`);
      }
    }
  }

  const idOccurrences = new Map();
  for (const match of withoutComments.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)) {
    const id = decodeHtml(match[1] ?? match[2] ?? match[3] ?? "");
    check(Boolean(id), file, source, match.index, "id attributes must not be empty");
    if (!idOccurrences.has(id)) idOccurrences.set(id, []);
    idOccurrences.get(id).push(match.index);
  }
  for (const [id, occurrences] of idOccurrences) {
    if (occurrences.length > 1) {
      fail(file, source, occurrences[1], `duplicate id "${id}" appears ${occurrences.length} times`);
    }
    checkCount += 1;
  }
  idCache.set(file, new Set(idOccurrences.keys()));

  // Icons come from one sprite; a typo in a symbol id renders nothing.
  for (const match of tags(withoutComments, "use")) {
    const href = parseAttributes(match[0]).get("href") || "";
    const icon = href.match(/^\/icons\.svg#(.+)$/);
    check(Boolean(icon), file, source, match.index, `<use> must reference /icons.svg#<id>, got ${JSON.stringify(href)}`);
    if (icon) check(iconIds.has(icon[1]), file, source, match.index, `icon ${icon[1]} is not a <symbol> in icons.svg`);
  }

  for (const image of tags(withoutComments, "img")) {
    const attributes = parseAttributes(image[0]);
    check(attributes.has("alt"), file, source, image.index, `<img> is missing an alt attribute`);
  }

  const jsonLdScripts = [
    ...withoutComments.matchAll(
      /<script\b([^>]*)type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json)([^>]*)>([\s\S]*?)<\/script>/gi,
    ),
  ];
  for (const script of jsonLdScripts) {
    checkCount += 1;
    try {
      JSON.parse(script[3]);
    } catch (error) {
      fail(file, source, script.index, `JSON-LD does not parse: ${error.message}`);
    }
  }
  if (!noindex) check(jsonLdScripts.length > 0, file, source, 0, "must contain JSON-LD structured data");

  try {
    check(renderFaq(source) === source, file, source, 0, "FAQ schema is stale. Run npm run build:faq");
  } catch (error) {
    fail(file, source, 0, error.message);
  }

  // Allow site and article references across pages, but resolve them after the crawl.
  const definedIds = new Set();
  const referencedIds = [];
  const collect = (node) => {
    if (Array.isArray(node)) return node.forEach(collect);
    if (!node || typeof node !== "object") return;
    const keys = Object.keys(node);
    if (node["@id"] && keys.length === 1) referencedIds.push(node["@id"]);
    else if (node["@id"]) definedIds.add(node["@id"]);
    for (const key of keys) if (key !== "@id") collect(node[key]);
  };
  for (const script of jsonLdScripts) {
    try {
      collect(JSON.parse(script[3]));
    } catch {}
  }
  for (const id of definedIds) graph.ids.add(id);
  for (const id of new Set(referencedIds)) {
    if (/#(app|website|article)$/.test(id)) {
      graph.references.push({ file, id });
      continue;
    }
    check(definedIds.has(id), file, source, 0, `JSON-LD references ${id} but doesn't describe it on this page`);
  }

  const baseUrl = canonical;
  const referenceAttributes = {
    a: ["href"],
    area: ["href"],
    link: ["href"],
    script: ["src"],
    img: ["src"],
    source: ["src"],
    video: ["src", "poster"],
    audio: ["src"],
    track: ["src"],
    iframe: ["src"],
    object: ["data"],
  };

  for (const [tagName, attributeNames] of Object.entries(referenceAttributes)) {
    for (const match of tags(withoutComments, tagName)) {
      const attributes = parseAttributes(match[0]);
      for (const attributeName of attributeNames) {
        if (!attributes.has(attributeName)) continue;
        validateReference({
          file,
          source,
          rawValue: attributes.get(attributeName),
          index: match.index,
          baseUrl,
          idCache,
          label: `<${tagName}> ${attributeName}`,
        });
      }

      if (attributes.has("srcset")) {
        for (const candidate of attributes.get("srcset").split(",")) {
          const url = candidate.trim().split(/\s+/)[0];
          validateReference({
            file,
            source,
            rawValue: url,
            index: match.index,
            baseUrl,
            idCache,
            label: `<${tagName}> srcset`,
          });
        }
      }
    }
  }

  const smartBanners = metaByName("apple-itunes-app");
  check(
    smartBanners.length === 1 && smartBanners[0].attributes.get("content") === `app-id=${appStoreId}`,
    file,
    source,
    smartBanners[0]?.match.index ?? 0,
    `must contain exactly one Smart App Banner meta[name="apple-itunes-app"] with content="app-id=${appStoreId}"`,
  );

  for (const match of tags(withoutComments, "a")) {
    const href = decodeHtml(parseAttributes(match[0]).get("href") || "");
    if (!href.startsWith("https://apps.apple.com/")) continue;
    let url;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    // Links to other apps' listings are citations; only marble's own
    // listing needs the campaign form.
    if (!url.pathname.includes(`/id${appStoreId}`)) continue;
    check(url.pathname === appStorePath, file, source, match.index, `App Store links must point to ${appStorePath}`);
    const campaign = url.searchParams.get("ct") || "";
    const campaignOk = /^[a-z0-9-]{1,40}$/.test(campaign);
    check(
      campaignOk,
      file,
      source,
      match.index,
      "App Store links must carry a campaign token ct (lowercase, hyphens, ≤ 40 chars)",
    );
    if (campaignOk) {
      check(
        href === appStoreUrl(campaign, appStore),
        file,
        source,
        match.index,
        `App Store link must be ${appStoreUrl(campaign, appStore)} (run npm run build:app-store)`,
      );
    }
  }

  if (relativeName(file) === "index.html") {
    const regions = [...source.matchAll(releaseRegionPattern)];
    check(regions.length === 1, file, source, 0, "home page must contain exactly one generated latest-release region");

    // The version lives in data/releases.json; the home page may only show it
    // inside the region scripts/build-releases.js regenerates.
    const outsideRelease = source.replace(releaseRegionPattern, " ").replace(/<!--[\s\S]*?-->/g, "");
    const hardCodedVersion = visibleText(outsideRelease).match(/\b(?:marble|new in|version)\s+\d+\.\d+/i);
    check(
      !hardCodedVersion,
      file,
      source,
      0,
      `home page must not hard-code a version outside the generated latest-release region (found "${hardCodedVersion?.[0]}")`,
    );

    const pageIds = idCache.get(file);
    const text = visibleText(withoutComments);

    for (const id of homeContract.sectionIds) {
      check(pageIds.has(id), file, source, 0, `home contract requires section id="${id}"`);
    }
    for (const label of homeContract.labels) {
      check(text.includes(label), file, source, 0, `home contract requires visible text "${label}"`);
    }
  }
}

function validateAnalyticsImplementation(file) {
  const source = fs.readFileSync(file, "utf8");
  const emitted = [];
  const windowObject = {
    location: { pathname: "/validator/" },
    va(...args) {
      emitted.push(args);
    },
  };
  class StubElement {}
  class StubHTMLElement extends StubElement {}
  const documentObject = {
    body: { dataset: { page: "validator" } },
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
  };

  try {
    vm.runInNewContext(
      source,
      {
        document: documentObject,
        Element: StubElement,
        HTMLElement: StubHTMLElement,
        window: windowObject,
      },
      { filename: relativeName(file), timeout: 1_000 },
    );
  } catch (error) {
    check(false, file, source, 0, `analytics implementation does not execute: ${error.message}`);
    return;
  }

  const track = windowObject.marbleAnalytics?.track;
  check(typeof track === "function", file, source, 0, "analytics implementation must expose marbleAnalytics.track");
  if (typeof track !== "function") return;

  track("Validator Event", {
    location: "validator_location",
    target: "validator_target",
    label: "must_not_be_sent",
    page: "automatic_pageview_dimension",
    unexpected: { nested: true },
  });

  check(emitted.length === 1, file, source, 0, "one track call must emit exactly one analytics event");
  if (emitted.length !== 1) return;

  const [command, payload] = emitted[0];
  check(command === "event", file, source, 0, "custom analytics must use the raw event command");
  check(payload && typeof payload === "object", file, source, 0, "custom analytics must emit an event payload object");
  if (!payload || typeof payload !== "object") return;

  check(
    JSON.stringify(Object.keys(payload).sort()) === JSON.stringify(["data", "name"]),
    file,
    source,
    0,
    "custom analytics payload must use { name, data } without redundant page or label fields",
  );
  check(payload.name === "Validator Event", file, source, 0, "custom analytics must preserve the event name");

  const data = payload.data;
  check(data && typeof data === "object" && !Array.isArray(data), file, source, 0, "custom analytics data must be an object");
  if (!data || typeof data !== "object" || Array.isArray(data)) return;

  const dataKeys = Object.keys(data).sort();
  check(
    dataKeys.length <= 2,
    file,
    source,
    0,
    "custom analytics events cannot send more than two data properties",
  );
  check(
    JSON.stringify(dataKeys) === JSON.stringify(["location", "target"]),
    file,
    source,
    0,
    "custom analytics data must contain only location and target",
  );
  check(
    data.location === "validator_location" && data.target === "validator_target",
    file,
    source,
    0,
    "custom analytics must preserve location and target values",
  );
  check(
    Object.values(data).every((value) => ["string", "number", "boolean"].includes(typeof value)),
    file,
    source,
    0,
    "custom analytics data values must be primitive",
  );
}

function validateCss(file, idCache) {
  const source = fs.readFileSync(file, "utf8");
  const baseUrl = `${canonicalOrigin}/${relativeName(file)}`;

  for (const match of source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi)) {
    validateReference({
      file,
      source,
      rawValue: match[1] ?? match[2] ?? match[3] ?? "",
      index: match.index,
      baseUrl,
      idCache,
      label: "CSS url()",
    });
  }
}

// Keep the downloadable imports consistent with the worked examples.
function checkImportSamples() {
  const page = path.join(root, "guides/import-hevy-strong-workouts/index.html");
  const html = fs.readFileSync(page, "utf8");
  for (const app of ["hevy", "strong"]) {
    const route = `/samples/${app}.csv`;
    const csv = fs.readFileSync(path.join(root, route), "utf8").trim();
    check(html.includes(`href="${route}"`), page, html, 0, `missing link to ${route}`);
    check(html.includes(`<code>${csv}</code>`), page, html, 0, `example differs from ${route}`);
  }
}

checkImportSamples();

// Every page is listed in sitemap.xml, and every listed URL exists.
function validateSitemap(htmlFiles) {
  const sitemapFile = path.join(root, "sitemap.xml");
  const source = fs.existsSync(sitemapFile) ? fs.readFileSync(sitemapFile, "utf8") : "";
  check(Boolean(source), sitemapFile, source, 0, "sitemap.xml is required");

  const listed = [...source.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => ({ url: match[1].trim(), index: match.index }));
  const listedUrls = new Set(listed.map(({ url }) => url));

  check(listed.length === listedUrls.size, sitemapFile, source, 0, "duplicate sitemap URL");
  const routes = new Set(htmlFiles.map(expectedCanonical));
  const shortText = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
  for (const file of htmlFiles) {
    const url = expectedCanonical(file);
    if (relativeName(file).startsWith("guides/")) {
      check(shortText.includes("(" + url + ")"), file, "", 0, "guide missing from llms.txt");
    }
    const noindex = isNoindex(fs.readFileSync(file, "utf8"));
    if (noindex) {
      check(!listedUrls.has(url), sitemapFile, source, 0, `sitemap.xml lists a noindex page: ${url}`);
      continue;
    }
    check(listedUrls.has(url), sitemapFile, source, 0, `sitemap.xml is missing ${url}`);
  }
  for (const { url, index } of listed) {
    check(routes.has(url), sitemapFile, source, index, `sitemap.xml lists a noncanonical URL: ${url}`);
  }
}

// Release pages and the home page's latest-release region are generated from
// data/releases.json; fail the build if someone edited one without the other.
function validateGeneratedReleases() {
  const script = path.join(root, "scripts", "build-releases.js");
  checkCount += 1;
  const result = spawnSync(process.execPath, [script, "--check"], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    const detail = `${result.stdout || ""}${result.stderr || ""}`.trim();
    fail(script, "", undefined, `generated release pages are out of date; run npm run build:releases\n${detail}`);
  }
}

// llms-full.txt is the text of every page for language models; it must match
// the pages it was built from.
function validateGeneratedLlmsFull() {
  const script = path.join(root, "scripts", "build-llms-full.js");
  checkCount += 1;
  const result = spawnSync(process.execPath, [script, "--check"], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    const detail = `${result.stdout || ""}${result.stderr || ""}`.trim();
    fail(script, "", undefined, `llms-full.txt is out of date; run npm run build:llms\n${detail}`);
  }
}

// App Store links and the home page's rating are generated from
// data/app-store.json.
function validateGeneratedAppStore() {
  const script = path.join(root, "scripts", "build-app-store.js");
  checkCount += 1;
  const result = spawnSync(process.execPath, [script, "--check"], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    const detail = `${result.stdout || ""}${result.stderr || ""}`.trim();
    fail(script, "", undefined, `App Store links or ratings are out of date; run npm run build:app-store\n${detail}`);
  }
}

// The global nav, local nav and footer of every hand-written page are written by
// scripts/chrome.js; fail the build if one was edited by hand or is stale.
function validateGeneratedChrome() {
  const script = path.join(root, "scripts", "chrome.js");
  checkCount += 1;
  const result = spawnSync(process.execPath, [script, "--check"], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) {
    const detail = `${result.stdout || ""}${result.stderr || ""}`.trim();
    fail(script, "", undefined, `site chrome is out of date; run npm run build:chrome\n${detail}`);
  }
}

function main() {
  const htmlFiles = walk(root, new Set([".html"]));
  const cssFiles = walk(root, new Set([".css"]));
  const analyticsFile = path.join(root, "scripts", "analytics.js");
  const siteScript = path.join(root, "scripts", "site.js");

  check(iconIds.size > 0, iconSprite, "", 0, "icons.svg must define <symbol> icons");
  // Any icon site.js writes at runtime must exist too.
  if (fs.existsSync(siteScript)) {
    const siteSource = fs.readFileSync(siteScript, "utf8");
    for (const match of siteSource.matchAll(/\/icons\.svg#([a-z0-9-]+)/g)) {
      check(iconIds.has(match[1]), siteScript, siteSource, match.index, `icon ${match[1]} is not a <symbol> in icons.svg`);
    }
  }
  const idCache = new Map();

  check(htmlFiles.length > 0, path.join(root, "index.html"), "", 0, "no HTML files found");
  check(fs.existsSync(analyticsFile), analyticsFile, "", 0, "scripts/analytics.js is required");

  const graph = { ids: new Set(), references: [] };
  for (const file of htmlFiles) validateHtml(file, idCache, graph);
  for (const { file, id } of graph.references) {
    check(graph.ids.has(id), file, "", 0, `JSON-LD references an undefined entity: ${id}`);
  }
  for (const file of cssFiles) validateCss(file, idCache);
  if (fs.existsSync(analyticsFile)) validateAnalyticsImplementation(analyticsFile);
  validateSitemap(htmlFiles);
  validateGeneratedChrome();
  validateGeneratedReleases();
  validateGeneratedAppStore();
  validateGeneratedLlmsFull();

  if (errors.length) {
    console.error(`\nSite validation failed with ${errors.length} error${errors.length === 1 ? "" : "s"}:\n`);
    for (const error of errors) console.error(`  ✖ ${error}`);
    console.error(`\n${checkCount} checks ran across ${htmlFiles.length} HTML and ${cssFiles.length} CSS file${cssFiles.length === 1 ? "" : "s"}.\n`);
    process.exitCode = 1;
    return;
  }

  console.log(`✓ Site validation passed: ${checkCount} checks across ${htmlFiles.length} HTML and ${cssFiles.length} CSS file${cssFiles.length === 1 ? "" : "s"}.`);
}

main();
