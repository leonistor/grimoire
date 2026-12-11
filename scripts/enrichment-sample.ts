#!/usr/bin/env bun
/**
 * Cost-metered enrichment sample: the bounded 100-bookmark / $5 test.
 *
 * SAFETY: this script makes billable provider calls only with --run. Without it
 * it prints the deterministic sample and exits without touching the DB or the
 * provider. The slug must be passed explicitly so an accidental run cannot
 * spend money on a model nobody picked.
 *
 * Usage:
 *   bun scripts/enrichment-sample.ts --dry-run
 *   bun scripts/enrichment-sample.ts --run --model <slug> --out report.json
 *
 * Options: --count 100 --chunk-size 10 --cap-usd 5 --db <path> --config <path>
 *
 * The cap is a harness rule, not a daemon setting. Cost comes from OpenRouter's
 * per-response `usage.cost`; the run stops before the next item when the
 * running average plus the next item would cross the cap. Generation ids are
 * reconciled afterwards through /api/v1/generation. Retried/failed attempts
 * are not billed by OpenRouter and are not counted here.
 *
 * This calls enrichBookmark directly instead of going through the pipeline:
 * the metadata gate would skip billable calls on pages with a good description,
 * which would make the tag-count comparison meaningless across models.
 */
import { Database } from "bun:sqlite";
import { enrichBookmark } from "../daemon/src/ai/enrichment.js";
import type { LlmConfig, LlmUsage } from "../daemon/src/ai/llm-client.js";

interface Args {
  run: boolean;
  model?: string;
  count: number;
  chunkSize: number;
  capUsd: number;
  db: string;
  config: string;
  out: string;
}

function parseArgs(argv: string[]): Args {
  const a: Args = {
    run: false,
    count: 100,
    chunkSize: 10,
    capUsd: 5,
    db: `${process.env.HOME}/.local/share/littleimp/littleimp.db`,
    config: `${process.env.HOME}/.config/littleimp/config.json`,
    out: "enrichment-sample-report.json",
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]!;
    if (flag === "--run" || flag === "--dry-run") a.run = flag === "--run";
    else if (["--model", "--count", "--chunk-size", "--cap-usd", "--db", "--config", "--out"].includes(flag)) {
      const value = argv[++i];
      if (!value) throw new Error(`${flag} needs a value`);
      if (flag === "--model") a.model = value;
      if (flag === "--count") a.count = Number(value);
      if (flag === "--chunk-size") a.chunkSize = Number(value);
      if (flag === "--cap-usd") a.capUsd = Number(value);
      if (flag === "--db") a.db = value;
      if (flag === "--config") a.config = value;
      if (flag === "--out") a.out = value;
    } else {
      throw new Error(`unknown flag ${flag}`);
    }
  }
  if (!Number.isInteger(a.count) || a.count < 1) throw new Error("--count must be a positive integer");
  if (!Number.isInteger(a.chunkSize) || a.chunkSize < 1) throw new Error("--chunk-size must be a positive integer");
  if (!Number.isFinite(a.capUsd) || a.capUsd <= 0) throw new Error("--cap-usd must be positive");
  return a;
}

interface SampleRow {
  id: string;
  title: string;
  url: string;
  domain: string | null;
  categoryId: string | null;
  content: string;
}

function selectSample(db: Database, count: number): SampleRow[] {
  const rows = db
    .query<SampleRow, []>(
      `SELECT b.id, COALESCE(b.title, b.url) AS title, b.url, b.domain, b.category_id AS categoryId,
              COALESCE(c.markdown, '') AS content
       FROM bookmarks b LEFT JOIN bookmark_content c ON c.bookmark_id = b.id
       WHERE b.is_trashed = 0 AND COALESCE(b.is_archived, 0) = 0
       ORDER BY b.category_id, b.id`
    )
    .all();

  const chosen = new Set<string>();
  const titleOnly = rows.filter((row) => !row.content.trim() && row.title.trim());
  for (const row of titleOnly.slice(0, Math.min(10, count))) chosen.add(row.id);

  const byCategory = new Map<string, SampleRow[]>();
  for (const row of rows) {
    if (chosen.has(row.id)) continue;
    const key = row.categoryId ?? "none";
    const list = byCategory.get(key) ?? [];
    list.push(row);
    byCategory.set(key, list);
  }
  for (let depth = 0; chosen.size < count; depth++) {
    let added = false;
    for (const list of byCategory.values()) {
      const row = list[depth];
      if (!row) continue;
      chosen.add(row.id);
      added = true;
      if (chosen.size === count) break;
    }
    if (!added) break;
  }

  const selected = rows.filter((row) => chosen.has(row.id));
  return selected.slice(0, count);
}

interface Snapshot {
  summary: string | null;
  activeTags: number;
  category: string | null;
}

function snapshot(db: Database, bookmarkId: string): Snapshot {
  const row = db
    .query<{ summary: string | null; activeTags: number; category: string | null }, [string]>(
      `SELECT c.summary AS summary,
              (SELECT COUNT(*) FROM bookmark_tags bt
                 JOIN tags t ON t.id = bt.tag_id AND t.status = 'active'
                WHERE bt.bookmark_id = b.id) AS activeTags,
              cat.name AS category
       FROM bookmarks b
       LEFT JOIN bookmark_content c ON c.bookmark_id = b.id
       LEFT JOIN categories cat ON cat.id = b.category_id
       WHERE b.id = ?`
    )
    .get(bookmarkId);
  return row ?? { summary: null, activeTags: 0, category: null };
}

async function reconcile(generations: string[], baseUrl: string, apiKey: string) {
  let total = 0;
  let failures = 0;
  for (const id of generations) {
    try {
      const res = await fetch(
        `${baseUrl.replace(/\/+$/, "")}/generation?id=${encodeURIComponent(id)}`,
        { headers: { Authorization: `Bearer ${apiKey}` } }
      );
      if (!res.ok) {
        failures++;
        continue;
      }
      // OpenRouter's generation endpoint reports billed cost as `usage`, not `cost`.
      const body = (await res.json()) as { data?: { cost?: unknown; usage?: unknown } };
      const cost = body.data?.usage ?? body.data?.cost;
      if (typeof cost === "number" && Number.isFinite(cost)) total += cost;
    } catch {
      failures++;
    }
  }
  return { totalUsd: total, failures };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const db = new Database(args.db, { readonly: !args.run });
  const sample = selectSample(db, args.count);
  const titleOnlyCount = sample.filter((row) => !row.content.trim()).length;

  if (!args.run) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          note: "No provider calls, no DB writes. Pass --run --model <slug> to spend money.",
          selected: sample.length,
          titleOnly: titleOnlyCount,
          categories: new Set(sample.map((row) => row.categoryId ?? "none")).size,
          plan: { chunkSize: args.chunkSize, capUsd: args.capUsd },
        },
        null,
        2
      )
    );
    db.close();
    return;
  }

  if (!args.model) throw new Error("--run requires --model <slug>");
  const settings = JSON.parse(await Bun.file(args.config).text()) as {
    ai: { provider: string; openrouter: { api_key: string; base_url: string } };
  };
  if (settings.ai.provider !== "openrouter") {
    throw new Error(`expected provider "openrouter", got "${settings.ai.provider}"`);
  }
  const llm: LlmConfig = {
    baseUrl: settings.ai.openrouter.base_url,
    apiKey: settings.ai.openrouter.api_key,
    model: args.model,
  };

  const items: Array<Record<string, unknown>> = [];
  const generations: string[] = [];
  let spent = 0;
  let stopReason: string | null = null;
  let consecutiveFailures = 0;

  outer: for (let offset = 0; offset < sample.length; offset += args.chunkSize) {
    const chunk = sample.slice(offset, offset + args.chunkSize);
    for (const row of chunk) {
      const average = items.length > 0 ? spent / items.length : 0;
      if (spent + average > args.capUsd) {
        stopReason = `cap guard: spent $${spent.toFixed(6)} + estimated $${average.toFixed(6)} would exceed $${args.capUsd}`;
        break outer;
      }

      const before = snapshot(db, row.id);
      const usages: LlmUsage[] = [];
      try {
        await enrichBookmark(
          db,
          llm,
          { bookmarkId: row.id, title: row.title, content: row.content },
          {
            preserveCategory: false,
            preserveTags: false,
            preserveDescription: false,
            onUsage: (usage) => usages.push(usage),
          }
        );
      } catch (error) {
        // A single bad provider response must not discard the whole sample or
        // its cost accounting. Skip the row, keep going, and stop only if the
        // provider keeps failing.
        consecutiveFailures++;
        items.push({
          id: row.id,
          url: row.url,
          before,
          after: snapshot(db, row.id),
          usage: usages,
          costUsd: 0,
          error: error instanceof Error ? error.message : String(error),
        });
        if (consecutiveFailures >= 5) {
          stopReason = `5 consecutive provider failures — stopping early`;
          break outer;
        }
        continue;
      }
      consecutiveFailures = 0;
      const after = snapshot(db, row.id);
      const itemCost = usages.reduce((sum, usage) => sum + (usage.cost ?? 0), 0);
      if (usages.length === 0 || itemCost <= 0) {
        stopReason = "provider did not report cost; cannot enforce the $5 cap — stopping after this item";
        items.push({ id: row.id, url: row.url, before, after, usage: usages, costUsd: itemCost });
        break outer;
      }
      spent += itemCost;
      for (const usage of usages) {
        if (usage.generationId) generations.push(usage.generationId);
      }
      items.push({ id: row.id, url: row.url, before, after, usage: usages, costUsd: itemCost });
    }
  }

  const reconciled = await reconcile(generations, llm.baseUrl, llm.apiKey);
  const report = {
    at: new Date().toISOString(),
    model: args.model,
    selected: sample.length,
    titleOnly: titleOnlyCount,
    processed: items.length,
    capUsd: args.capUsd,
    localCostUsd: spent,
    reconciledCostUsd: reconciled.totalUsd,
    reconciliationFailures: reconciled.failures,
    stopReason,
    items,
  };
  await Bun.write(args.out, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      out: args.out,
      processed: items.length,
      localCostUsd: spent,
      reconciledCostUsd: reconciled.totalUsd,
      stopReason,
    }, null, 2)
  );
  db.close();
}

await main();
