#!/usr/bin/env node
"use strict";

// The visible FAQ is the source of truth. Preserve the rest of each hand-written graph.
const fs = require("node:fs");
const { decode } = require("./build-llms-full");

function plainText(html) {
  return decode(html.replace(/<\/p>/g, " ").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function renderFaq(source) {
  const items = [...source.matchAll(/<details class="(?:page-)?faq-item"[^>]*>([\s\S]*?)<\/details>/g)];
  if (!items.length && !source.includes('"FAQPage"')) return source;
  if (!items.length) throw new Error("FAQPage has no visible questions");

  const questions = items.map(([, body]) => {
    const parts = body.match(/^\s*<summary>([\s\S]*?)<\/summary>([\s\S]+)$/);
    if (!parts || !plainText(parts[1]) || !plainText(parts[2])) throw new Error("Incomplete FAQ item");
    return {
      "@type": "Question",
      name: plainText(parts[1]),
      acceptedAnswer: { "@type": "Answer", text: plainText(parts[2]) },
    };
  });

  const region = /("@type": "FAQPage",\s*"@id": "[^"]+#faq",\n( +)"mainEntity": )\[(?:\]|[\s\S]*?\n\2\])/;
  if (!region.test(source)) throw new Error("Missing FAQPage mainEntity region");
  return source.replace(region, (_, prefix, indent) =>
    prefix + JSON.stringify(questions, null, 2).replace(/</g, "\\u003c").replace(/\n/g, "\n" + indent),
  );
}

module.exports = { renderFaq };

if (require.main === module) {
  for (const file of require("./chrome").chromePages()) {
    const source = fs.readFileSync(file, "utf8");
    const next = renderFaq(source);
    if (source !== next) fs.writeFileSync(file, next);
  }
}
