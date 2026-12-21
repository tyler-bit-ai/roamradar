#!/usr/bin/env node
// Checks the bundles the collectors push into public/data/<source>/ before a build.
// A broken bundle stops the deploy so the last good deployment stays live.
// A source without a bundle is fine: the app then reads the legacy dashboard files.
//
//   node scripts/validate-data.mjs [dataDir]
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'public/data';
const SOURCES = ['jp', 'us', 'domestic', 'arrivals'];
const KINDS = new Set(['daily', 'total', 'unlimited_throttled', 'unlimited_full', 'unlimited', 'unknown']);
const errors = [];
const warn = [];
const err = (src, msg) => errors.push(`${src}: ${msg}`);

const readJson = (src, file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { err(src, `${file} is not valid JSON (${e.message})`); return null; }
};

function checkMarketRows(src, file, rows) {
  if (!Array.isArray(rows)) return err(src, `${file}: rows is not an array`);
  if (!rows.length) return err(src, `${file}: no rows`);
  const priceField = src === 'jp' ? 'price_jpy' : 'price_usd';
  let bad = 0;
  for (const r of rows) {
    if (!r.site || !r.country || !r.title || !(r[priceField] > 0) || !KINDS.has(r.data_kind)) bad++;
  }
  if (bad / rows.length > 0.02) err(src, `${file}: ${bad}/${rows.length} rows miss site/country/title/${priceField}/data_kind`);
  else if (bad) warn.push(`${src}: ${file}: ${bad} incomplete rows`);
}

function checkDomestic(src, file, d) {
  for (const k of ['summary', 'filters', 'country_summary', 'comparison_rows']) if (!(k in d)) return err(src, `${file}: missing ${k}`);
  if (!d.comparison_rows.length) return err(src, `${file}: no comparison_rows`);
  const bad = d.comparison_rows.filter((r) => !r.country_code || !r.site || !(r.days > 0) || !(r.lowest_price_krw > 0)).length;
  if (bad / d.comparison_rows.length > 0.02) err(src, `${file}: ${bad} comparison rows miss country/site/days/price`);
}

function checkArrivals(src, file, d) {
  if (!d.metadata?.generatedAt || !Array.isArray(d.monthlyTrend) || !Array.isArray(d.detailTable) || !d.detailTable.length) err(src, `${file}: missing metadata/monthlyTrend/detailTable`);
}

for (const src of SOURCES) {
  const dir = join(root, src);
  const mf = join(dir, 'manifest.json');
  if (!existsSync(mf)) { warn.push(`${src}: no bundle (legacy fallback)`); continue; }
  const m = readJson(src, mf);
  if (!m) continue;
  if (m.schema_version !== 2) { err(src, `schema_version ${m.schema_version} (expected 2)`); continue; }
  if (m.source !== src) err(src, `manifest.source is ${m.source}`);
  if (!Array.isArray(m.datasets) || !m.datasets.length) { err(src, 'manifest has no datasets'); continue; }
  for (const f of m.files ?? []) if (!existsSync(join(dir, f))) err(src, `listed file missing: ${f}`);
  const checked = new Set();
  for (const ds of m.datasets) {
    if (!ds.file) { err(src, `dataset ${ds.id} has no file`); continue; }
    if (checked.has(ds.file)) continue;
    checked.add(ds.file);
    const p = join(dir, ds.file);
    if (!existsSync(p)) { err(src, `dataset ${ds.id}: ${ds.file} missing`); continue; }
    const d = readJson(src, p);
    if (!d) continue;
    if (src === 'jp' || src === 'us') checkMarketRows(src, ds.file, d.rows);
    else if (src === 'domestic') checkDomestic(src, ds.file, d);
    else checkArrivals(src, ds.file, d);
  }
  if (src === 'jp' || src === 'us') {
    const h = existsSync(join(dir, 'history.json')) ? readJson(src, join(dir, 'history.json')) : null;
    if (!h || typeof h.trend !== 'object' || typeof h.by_date !== 'object') err(src, 'history.json missing or without trend/by_date');
  }
  const size = [...checked].reduce((s, f) => s + (existsSync(join(dir, f)) ? statSync(join(dir, f)).size : 0), 0);
  console.log(`✔ ${src}: ${m.datasets.length} datasets, ${(size / 1e6).toFixed(1)} MB, run ${m.run_id ?? '-'}`);
}

for (const w of warn) console.log(`! ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`✘ ${e}`);
  process.exit(1);
}
