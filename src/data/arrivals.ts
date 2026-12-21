// 방한 외국인 입국 통계 (kresident). Monthly x country-group rows with per-visa-mode fields.
import { getJson, resolveSource } from './sources.ts';

export type DatasetKey = 'short' | 'long';
export interface VisitMode { key: string; label: string; shortLabel: string; fields: { total: string; male: string; female: string; share: string; ratio: string } }
export interface ArrivalRow {
  year: number; month: number; periodKey: string; continentName: string | null; countryName: string; normalizedCountryLabel: string;
  totalPopulationCount: number; sourceFile?: { articleTitle?: string; publishedAt?: string };
  [field: string]: unknown;
}
export interface ArrivalDataset {
  metadata: { generatedAt: string; sourceRecordCount: number; visitModes?: VisitMode[] };
  monthlyTrend: ({ periodKey: string } & Record<string, unknown>)[];
  detailTable: ArrivalRow[];
}

const mode = (key: string, label: string, shortLabel: string, p: string, s: string): VisitMode => ({
  key, label, shortLabel,
  fields: { total: `${p}ShortTermVisitorsTotal`, male: `male${s}ShortTermVisitors`, female: `female${s}ShortTermVisitors`, share: `${p}MonthlyShareRatio`, ratio: `${p}ShortTermVisaRatio` },
});
// Field names exactly as in dashboard_data.json (see kresident src/domain/dashboard.ts).
export const SHORT_MODES: VisitMode[] = [
  { key: 'all', label: '전체', shortLabel: '전체', fields: { total: 'shortTermVisitorsTotal', male: 'maleShortTermVisitors', female: 'femaleShortTermVisitors', share: 'monthlyShareRatio', ratio: 'shortTermVisaRatio' } },
  mode('b1', 'B1(사증면제)', 'B1', 'b1', 'B1'),
  mode('b2', 'B2(관광통과)', 'B2', 'b2', 'B2'),
  mode('nonB1B2', '단기관광객(B1,B2 제외)', 'B1,B2 제외', 'nonB1B2', 'NonB1B2'),
];

export const DATASETS: Record<DatasetKey, { label: string; file: string; noun: string; ratioLabel: string; exportPrefix: string }> = {
  short: { label: '단기', file: 'dashboard_data.json', noun: '단기 입국자', ratioLabel: '단기 비자 비율', exportPrefix: 'roamradar-arrivals-short' },
  long: { label: '장기', file: 'long_term_data.json', noun: '장기 입국자', ratioLabel: '장기 비자 비율', exportPrefix: 'roamradar-arrivals-long' },
};

export const loadArrivals = (k: DatasetKey) => resolveSource('arrivals').then((s) => getJson<ArrivalDataset>(s.base + DATASETS[k].file));
export const modesOf = (k: DatasetKey, d: ArrivalDataset | null): VisitMode[] => (k === 'short' ? SHORT_MODES : d?.metadata.visitModes ?? []);

export interface Snapshot { total: number; male: number | null; female: number | null; shareRatio: number | null; visaRatio: number | null }

/** Value of a row under the selected visit modes (legacy getRowSnapshot). monthlyTotals: periodKey -> modeKey -> national total. */
export function rowSnapshot(row: ArrivalRow, modes: VisitMode[], monthlyTotals: Map<string, Record<string, number>>): Snapshot {
  const n = (f: string) => (row[f] == null ? null : Number(row[f]));
  if (modes.length === 1) {
    const f = modes[0].fields;
    return { total: n(f.total) ?? 0, male: n(f.male), female: n(f.female), shareRatio: n(f.share), visaRatio: n(f.ratio) };
  }
  const sum = (k: keyof VisitMode['fields']) => {
    let s = 0, seen = false;
    for (const m of modes) { const v = n(m.fields[k]); if (v != null) { s += v; seen = true; } }
    return seen ? s : null;
  };
  const total = sum('total') ?? 0;
  const monthly = monthlyTotals.get(row.periodKey);
  const denom = monthly ? modes.reduce((s, m) => s + (monthly[m.key] ?? 0), 0) : 0;
  const pop = row.totalPopulationCount ?? 0;
  return { total, male: sum('male'), female: sum('female'), shareRatio: denom > 0 ? total / denom : null, visaRatio: pop > 0 ? total / pop : null };
}

export function monthlyTotalsOf(d: ArrivalDataset, modes: VisitMode[]): Map<string, Record<string, number>> {
  return new Map(d.monthlyTrend.map((p) => [p.periodKey, Object.fromEntries(modes.map((m) => [m.key, Number(p[m.fields.total] ?? 0)]))]));
}
