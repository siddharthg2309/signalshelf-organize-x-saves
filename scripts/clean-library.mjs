#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, parse } from "node:path";

const inputPath = process.argv[2];
const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
const batchSize = 25;

if (!inputPath) {
  console.error("Usage: OPENAI_API_KEY=sk-... node scripts/clean-library.mjs <export.json>");
  process.exit(1);
}

if (!apiKey) {
  console.error("Missing OPENAI_API_KEY. Set it in your shell; never paste it into app.js or commit it.");
  process.exit(1);
}

const parsed = JSON.parse(await readFile(inputPath, "utf8"));
const items = Array.isArray(parsed) ? parsed : parsed.items;
if (!Array.isArray(items)) throw new Error("The input file does not contain an items array.");

const policy = `
Keep only signals meaningfully related to one or more of these areas:
- computer science: algorithms, data structures, operating systems, databases, networking, distributed systems, system design, security
- competitive programming (CP)
- software development and engineering (Dev): programming languages, frameworks, developer tools, testing, architecture, engineering practice, developer career advice
- artificial intelligence (AI): machine learning, LLMs, agents, model research, evaluation, prompts, AI products

Remove clear off-topic content such as cricket, sports, games/gaming, entertainment, celebrity news, lifestyle, food, travel, shopping, and unrelated politics or general news. A post that is ambiguous or has a meaningful technical connection must be marked review, not remove.
`;

function compactItem(item, index) {
  return {
    id: String(item.id || `item-${index}`),
    title: String(item.title || ""),
    author: String(item.author || item.username || ""),
    note: String(item.note || ""),
    topics: Array.isArray(item.topics) ? item.topics.map(String) : [],
    article_url: String(item.outbound_url || item.article_url || ""),
  };
}

function responseText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && typeof content.text === "string") return content.text;
    }
  }
  throw new Error("The model returned no text output.");
}

async function classifyBatch(batch, attempt = 0) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      store: false,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: `You classify saved reading signals. ${policy}\nReturn one result for every input id. Use remove only for high-confidence off-topic items.` }],
        },
        {
          role: "user",
          content: [{ type: "input_text", text: JSON.stringify(batch) }],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "signalshelf_cleanup",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              results: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    id: { type: "string" },
                    decision: { type: "string", enum: ["keep", "remove", "review"] },
                    topics: { type: "array", items: { type: "string" } },
                    reason: { type: "string" },
                  },
                  required: ["id", "decision", "topics", "reason"],
                },
              },
            },
            required: ["results"],
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    if (attempt < 2 && response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      return classifyBatch(batch, attempt + 1);
    }
    throw new Error(`OpenAI request failed (${response.status}): ${detail.slice(0, 500)}`);
  }

  const payload = await response.json();
  const result = JSON.parse(responseText(payload));
  if (!Array.isArray(result.results)) throw new Error("The model response did not contain results.");
  return result.results;
}

const decisions = [];
for (let start = 0; start < items.length; start += batchSize) {
  const batch = items.slice(start, start + batchSize).map(compactItem);
  console.error(`Classifying ${Math.min(start + batch.length, items.length)} of ${items.length}…`);
  decisions.push(...await classifyBatch(batch));
}

const byId = new Map(decisions.map((decision) => [decision.id, decision]));
const kept = [];
const removed = [];
const unknown = [];

items.forEach((item, index) => {
  const decision = byId.get(String(item.id || `item-${index}`));
  if (!decision) {
    unknown.push(item);
    return;
  }
  const topics = [...new Set([...(Array.isArray(item.topics) ? item.topics : []), ...(decision.topics || [])].map((topic) => String(topic).trim().toLowerCase()).filter(Boolean))];
  const enriched = { ...item, topics };
  if (decision.decision === "remove") removed.push({ item: enriched, reason: decision.reason });
  else {
    if (decision.decision === "review") enriched.topics = [...new Set([...topics, "needs review"])];
    kept.push(enriched);
  }
});

unknown.forEach((item) => kept.push({ ...item, topics: [...new Set([...(item.topics || []), "needs review"])] }));

const outputStem = parse(basename(inputPath)).name.replace(/-export$|-history$/i, "") || "signalshelf";
const outputDir = dirname(inputPath);
const cleanedPath = join(outputDir, `${outputStem}-cleaned.json`);
const removedPath = join(outputDir, `${outputStem}-removed.json`);

await writeFile(cleanedPath, JSON.stringify({
  replace: true,
  generatedAt: new Date().toISOString(),
  policy: "Keep CS, CP, Dev, and AI-related signals; remove high-confidence unrelated items.",
  items: kept,
}, null, 2));

await writeFile(removedPath, JSON.stringify({
  generatedAt: new Date().toISOString(),
  items: removed,
}, null, 2));

console.error(`Kept ${kept.length}; removed ${removed.length}; marked ${unknown.length} for review.`);
console.log(JSON.stringify({ cleanedPath, removedPath, kept: kept.length, removed: removed.length, review: unknown.length }));
