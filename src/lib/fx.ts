// Port of the legacy dashboards' exchange-rate.js (Frankfurter / ECB reference), parameterised by base currency.
import { store } from './store.ts';

export type Currency = 'JPY' | 'USD';
export interface FxMeta { base: Currency; rate: number | null; updatedAt: string | null; fetchedAt: string | null; stale: boolean; unavailable: boolean; error: string | null }

const FRESH_MS = 12 * 3600_000, STALE_MS = 7 * 24 * 3600_000, TIMEOUT_MS = 5000;
const endpoint = (b: Currency) => `https://api.frankfurter.dev/v1/latest?base=${b}&symbols=KRW`;
const unavailable = (base: Currency, error: string): FxMeta => ({ base, rate: null, updatedAt: null, fetchedAt: null, stale: true, unavailable: true, error });
const age = (m: FxMeta | null) => (m?.fetchedAt ? Date.now() - Date.parse(m.fetchedAt) : Infinity);

const inflight = new Map<Currency, Promise<FxMeta>>();

export function fetchFx(base: Currency): Promise<FxMeta> {
  if (!inflight.has(base)) inflight.set(base, load(base));
  return inflight.get(base)!;
}

async function load(base: Currency): Promise<FxMeta> {
  const key = `fx.${base.toLowerCase()}-krw`;
  let cached: FxMeta | null = null;
  try { cached = JSON.parse(store.get(key) || 'null'); } catch { cached = null; }
  if (cached?.rate && age(cached) <= FRESH_MS) return { ...cached, stale: false, unavailable: false };
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    const res = await fetch(endpoint(base), { cache: 'no-store', signal: ctl.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    const rate = Number(body?.rates?.KRW);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error('KRW rate missing');
    const meta: FxMeta = { base, rate, updatedAt: typeof body.date === 'string' ? body.date : null, fetchedAt: new Date().toISOString(), stale: false, unavailable: false, error: null };
    store.set(key, JSON.stringify(meta));
    return meta;
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    if (cached?.rate && age(cached) <= STALE_MS) return { ...cached, stale: true, unavailable: false, error };
    return unavailable(base, error);
  }
}

export const toKrw = (price: number | null, fx: FxMeta | null): number | null =>
  price != null && price > 0 && fx?.rate && !fx.unavailable ? Math.round(price * fx.rate) : null;

export const fxLabel = (fx: FxMeta | null): string =>
  !fx || fx.unavailable || !fx.rate ? 'KRW 환산 불가' : `1 ${fx.base} = ${fx.rate.toLocaleString('ko-KR', { maximumFractionDigits: 4 })} KRW${fx.stale ? ' (캐시)' : ''}`;
