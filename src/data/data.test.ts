// Run: npm test  (node --test with native TS type stripping)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARKETS, normalize, withKrw, daysOf, jpTravel, usTravel, buildGroups, resolveDataPath, premium, computeDiff, type Listing } from './market.ts';
import { quotaGb, unitPrice, type DomRow } from './domestic.ts';
import { rowSnapshot, SHORT_MODES, type ArrivalRow } from './arrivals.ts';

const jp = MARKETS.jp, us = MARKETS.us;

test('daysOf / per buckets', () => {
  assert.equal(daysOf('3일'), 3);
  assert.equal(daysOf('unknown'), null);
  const r = normalize(jp, { title: '【韓国eSIM】7日間 データ SIM', price_jpy: 980, usage_validity: '7일', country: 'kr', site: 'amazon_jp' }, { site: 'amazon_jp', country: 'kr' })!;
  assert.equal(r.days, 7);
  assert.equal(r.per, '7일'); // JP folds 6~7 into 7일권
  const u = normalize(us, { title: 'Korea eSIM 7 Days data', price_usd: 9.9, usage_validity: '7일', seller: 'Brand: TSIM' }, { site: 'amazon_us', country: 'kr' })!;
  assert.equal(u.per, '6~7일');
  assert.equal(u.vendor, 'TSIM');
});

test('travel filters match legacy rules', () => {
  assert.equal(jpTravel('UQ mobile ウェルカムパッケージ SIM', 'kr'), false);
  assert.equal(jpTravel('【台湾 eSIM】5日間', 'kr'), false); // off-destination
  assert.equal(jpTravel('韓国 eSIM 3日間', 'kr'), true);
  assert.equal(usTravel('T-Mobile prepaid SIM USA'), false);
  assert.equal(usTravel('Asia 13 countries eSIM USA'), true); // multi-region plan kept
  assert.equal(usTravel('eSIM adapter reader'), false);
});

test('carrier support: explicit map, kr fallback and alias scan', () => {
  const a = normalize(jp, { title: '韓国 SIM', price_jpy: 500, carrier_support_kr: { skt: true, kt: null, lgu: true } }, { site: 'amazon_jp', country: 'kr' })!;
  assert.deepEqual(a.carriers, ['skt', 'lgu']);
  const b = normalize(jp, { title: '韓国 SIM KT olleh', price_jpy: 500 }, { site: 'amazon_jp', country: 'kr' })!;
  assert.deepEqual(b.carriers, ['kt']);
});

test('KRW + per-day unit', () => {
  const [r] = withKrw([normalize(jp, { title: '韓国 eSIM', price_jpy: 1000, usage_validity: '4일' }, { site: 'qoo10_jp', country: 'kr' })!], 9.3);
  assert.equal(r.priceKrw, 9300);
  assert.equal(r.unit, 2325);
});

test('buildGroups: latest first, runs grouped by date (newest run per series wins)', () => {
  const g = buildGroups({
    latest: { amazon_jp: { kr: { jsonl: 'sites/amazon_jp/kr/latest.jsonl', crawled_at: '2026-11-30T00:00:00Z', item_count: 10 } } },
    runs: [
      { site: 'amazon_jp', country: 'kr', jsonl: 'runs/a.jsonl', crawled_at: '2026-11-16T01:00:00Z', item_count: 5 },
      { site: 'amazon_jp', country: 'kr', jsonl: 'runs/b.jsonl', crawled_at: '2026-11-16T05:00:00Z', item_count: 7 },
    ],
  }, 'amazon_jp');
  assert.deepEqual(g.map((x) => x.id), ['latest', '2026-11-16']);
  assert.equal(g[1].recs.get('amazon_jp|kr')!.jsonl, 'runs/b.jsonl');
  assert.equal(resolveDataPath('https://x/d/dashboard/data/', 'runs/b.jsonl', ''), 'https://x/d/dashboard/data/runs/b.jsonl');
  assert.equal(resolveDataPath('https://x/d/dashboard/data/', './data/a.jsonl', ''), 'https://x/d/dashboard/data/a.jsonl');
});

const L = (o: Partial<Listing>): Listing => ({ site: 'amazon_us', country: 'kr', title: 't', url: null, price: 1, priceKrw: 1, unit: 100, days: 3, per: '2~3일', dataAmount: null, net: 'local', gen: 'unknown', carriers: [], reviewCount: null, monthlySold: null, isBestseller: null, bestsellerRank: null, sellerBadge: null, searchPosition: null, seller: null, brand: null, asin: null, siteProductId: null, activation: null, usage: null, vendor: 'v', key: Math.random().toString(), ...o });

test('premium: US single bucket equals legacy simple median gap', () => {
  const rows = [L({ unit: 100 }), L({ unit: 200 }), L({ unit: 300 }), L({ net: 'roaming', unit: 300 }), L({ net: 'roaming', unit: 400, days: 40 }), L({ net: 'roaming', unit: 500 })];
  const p = premium(us, rows, 'kr');
  assert.equal(p.na, false);
  assert.equal(Math.round(p.pct), 100); // med 200 -> 400
});

test('diff: price change, new, gone', () => {
  const a = L({ key: 'k1', price: 10 }), b = L({ key: 'k2' }), c = L({ key: 'k3' });
  const { entries } = computeDiff([{ ...a, price: 8 }, b], [a, c]);
  assert.deepEqual(entries.map((e) => e.type).sort(), ['down', 'gone', 'new']);
});

test('domestic ₩/GB/day', () => {
  assert.equal(quotaGb('unlimited'), 100);
  assert.equal(quotaGb('500MB'), 500 / 1024);
  assert.equal(unitPrice({ lowest_price_krw: 3000, days: 3, data_quota_label: '1GB' } as DomRow), 1000);
  assert.equal(unitPrice({ lowest_price_krw: 3000, days: 3, data_quota_label: null } as DomRow), null);
});

test('arrivals: multi-mode sum with monthly share denominator', () => {
  const row = { periodKey: '2026-10', totalPopulationCount: 100, b1ShortTermVisitorsTotal: 10, b2ShortTermVisitorsTotal: 30, maleB1ShortTermVisitors: 4, maleB2ShortTermVisitors: 10, femaleB1ShortTermVisitors: 6, femaleB2ShortTermVisitors: 20 } as unknown as ArrivalRow;
  const s = rowSnapshot(row, SHORT_MODES.slice(1, 3), new Map([['2026-10', { b1: 100, b2: 300 }]]));
  assert.equal(s.total, 40);
  assert.equal(s.male, 14);
  assert.equal(s.shareRatio, 0.1);
  assert.equal(s.visaRatio, 0.4);
});
