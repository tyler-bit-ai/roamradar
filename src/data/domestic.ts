// 국내 판매 해외 eSIM (eSIMPriceCollectorDomestic). The collector publishes pre-aggregated
// comparison rows (country x site x days x quota x network, min price), so this module only types and loads them.
import { getJson, SOURCES } from './sources.ts';

export interface DomRow {
  country_code: string; country_name_ko: string; site: string; site_label: string;
  days: number; data_quota_label: string | null; network_type: string;
  lowest_price_krw: number | null; option_count: number; source_url: string;
  last_collected_at: string; sample_option_name: string | null;
}
export interface DomPremRow { country_code: string; site: string; days: number; data_quota_label: string | null; local_price_krw: number; roaming_price_krw: number }
export interface DomPayload {
  summary: { run_id: string; last_collected_at: string; record_count: number; country_count: number; site_count: number; lowest_price_krw: number };
  filters: { sites: string[]; countries: [string, string][]; data_quota_labels: string[]; network_types: string[] };
  country_summary: { country_code: string; country_name_ko: string; site_count: number; option_count: number; lowest_price_krw: number; last_collected_at: string }[];
  comparison_rows: DomRow[];
  network_premium_summary: DomPremRow[];
}
export interface DomSnapshot { run_id: string; collected_at: string; label: string; relative_path: string; selected_sites?: string[]; selected_countries?: string[] }
export interface DomIndex { latest_run_id: string; generated_at: string; snapshots: DomSnapshot[] }

const base = SOURCES.domestic.data;
export const loadDomIndex = () => getJson<DomIndex>(base + 'index.json');
export const loadDomLatest = () => getJson<DomPayload>(base + 'latest.json');
export const loadDomSnapshot = (s: DomSnapshot) => getJson<DomPayload>(base + s.relative_path);

export const HEATMAP_DAYS = [1, 3, 5, 7, 10, 15, 30];
export const QUICK_DAYS = [1, 3, 5, 7, 10, 15, 30];
export const TREND_DAYS = 7;

/** ₩ per GB per day; unlimited counted as 100GB (legacy rule). */
export function quotaGb(label: string | null): number {
  if (!label) return 0;
  if (label === 'unlimited') return 100;
  const gb = label.match(/^(\d+(?:\.\d+)?)\s*GB$/i);
  if (gb) return parseFloat(gb[1]);
  const mb = label.match(/^(\d+(?:\.\d+)?)\s*MB$/i);
  return mb ? parseFloat(mb[1]) / 1024 : 0;
}
export function unitPrice(r: DomRow): number | null {
  if (r.lowest_price_krw == null || !r.days) return null;
  const gb = quotaGb(r.data_quota_label);
  return gb > 0 ? r.lowest_price_krw / gb / r.days : null;
}
export const diffKey = (r: DomRow) => [r.country_code, r.site, r.days, r.data_quota_label ?? '', r.network_type].join('|');
