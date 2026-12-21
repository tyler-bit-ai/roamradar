// 국내 판매 해외 eSIM (eSIMPriceCollectorDomestic). The collector publishes pre-aggregated
// comparison rows (country x site x days x quota x network, min price), so this module only types and loads them.
//
// Direct bundle (schema v2): data_quota_label is spec-aware ("매일 2GB" / "총 2GB" / "완전 무제한") and rows carry
// data_kind / spec_key, so a per-day quota is never compared with a per-period one. Legacy payloads have plain
// "2GB" labels: kind is then unknown and value-per-GB is not computed.
import { getJson, resolveSource, type ManifestSeries } from './sources.ts';

export type DataKind = 'daily' | 'total' | 'unlimited_throttled' | 'unlimited_full' | 'unlimited' | 'unknown';
export const KIND_LABEL: Record<DataKind, string> = {
  daily: '매일 제공량', total: '총량', unlimited_throttled: '총량 후 저속', unlimited_full: '완전 무제한', unlimited: '무제한(조건 미표기)', unknown: '미확인',
};

export interface DomRow {
  country_code: string; country_name_ko: string; site: string; site_label: string;
  days: number; data_quota_label: string | null; network_type: string;
  lowest_price_krw: number | null; option_count: number; source_url: string;
  last_collected_at: string; sample_option_name: string | null;
  data_kind?: DataKind; data_daily_mb?: number | null; data_total_mb?: number | null; after_cap_speed?: string | null; spec_key?: string | null;
}
export interface DomPremRow { country_code: string; site: string; days: number; data_quota_label: string | null; local_price_krw: number; roaming_price_krw: number }
export interface DomPayload {
  summary: { run_id: string; last_collected_at: string; record_count: number; country_count: number; site_count: number; lowest_price_krw: number };
  filters: { sites: string[]; countries: [string, string][]; data_quota_labels: string[]; network_types: string[] };
  country_summary: { country_code: string; country_name_ko: string; site_count: number; option_count: number; lowest_price_krw: number; last_collected_at: string }[];
  comparison_rows: DomRow[];
  network_premium_summary: DomPremRow[];
  schema_version?: number;
}
export interface DomSnapshot { run_id: string; collected_at: string; label: string; relative_path: string; selected_sites?: string[]; selected_countries?: string[] }
export interface DomIndex { latest_run_id: string; generated_at: string; snapshots: DomSnapshot[]; mode: 'direct' | 'legacy'; base: string; series: ManifestSeries[] }

export async function loadDomIndex(): Promise<DomIndex> {
  const s = await resolveSource('domestic');
  if (s.mode === 'direct') {
    const m = s.manifest;
    return {
      mode: 'direct', base: s.base, series: m.series ?? [],
      latest_run_id: m.datasets[0].id, generated_at: m.datasets[0].collected_at ?? m.generated_at,
      snapshots: m.datasets.map((d) => ({ run_id: d.id, collected_at: d.collected_at ?? d.date ?? '', label: d.date ?? d.id, relative_path: d.file })),
    };
  }
  const legacy = await getJson<Omit<DomIndex, 'mode' | 'base' | 'series'>>(s.base + 'index.json');
  return { ...legacy, mode: 'legacy', base: s.base, series: [] };
}
export const loadDomSnapshot = (idx: DomIndex, s: DomSnapshot) => getJson<DomPayload>(idx.base + s.relative_path);
export const loadDomLatest = async () => { const idx = await loadDomIndex(); return loadDomSnapshot(idx, idx.snapshots.find((s) => s.run_id === idx.latest_run_id) ?? idx.snapshots[0]); };

export const HEATMAP_DAYS = [1, 3, 5, 7, 10, 15, 30];
export const QUICK_DAYS = [1, 3, 5, 7, 10, 15, 30];
export const TREND_DAYS = 7;

export const kindOf = (r: DomRow): DataKind => r.data_kind ?? 'unknown';

/** Total data the plan gives over its whole period, in GB. null when the plan does not say (unlimited, legacy rows). */
export function totalGb(r: DomRow): number | null {
  const k = kindOf(r);
  if (k === 'daily' && r.data_daily_mb && r.days) return (r.data_daily_mb / 1024) * r.days;
  if ((k === 'total' || k === 'unlimited_throttled') && r.data_total_mb) return r.data_total_mb / 1024;
  return null;
}

/** ₩ per GB of high-speed data over the whole period. Unlimited plans and rows without a known quota are excluded
 *  (the legacy "unlimited = 100GB" guess is gone). */
export function unitPrice(r: DomRow): number | null {
  const gb = totalGb(r);
  return r.lowest_price_krw != null && gb ? r.lowest_price_krw / gb : null;
}
export const diffKey = (r: DomRow) => [r.country_code, r.site, r.days, r.data_quota_label ?? '', r.network_type].join('|');

/** The comparison condition with the widest country x day coverage (default for KPI / cards / heatmap). */
export function dominantLabel(rows: DomRow[]): string | null {
  const cover = new Map<string, Set<string>>();
  for (const r of rows) if (r.data_quota_label) (cover.get(r.data_quota_label) ?? cover.set(r.data_quota_label, new Set()).get(r.data_quota_label)!).add(`${r.country_code}|${r.days}`);
  return [...cover.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}
