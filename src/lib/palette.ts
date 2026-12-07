// One palette for every page (CSS vars defined in styles/app.css, light + dark).
const S = (i: number) => `var(--s${i})`;

/** Destination countries in the JP/US marketplace dashboards (lowercase ISO). */
export const COUNTRY_COLOR: Record<string, string> = { kr: S(1), vn: S(3), th: S(4), tw: S(2), hk: S(5), mo: S(6), us: S(7), jp: S(7) };
export const countryColor = (c: string) => COUNTRY_COLOR[c.toLowerCase()] ?? S(8);

/** Marketplace sites and Korean eSIM shops (legacy colors + dash patterns kept for continuity). */
export const SITE_STYLE: Record<string, { c: string; d?: string }> = {
  amazon_jp: { c: S(4) }, qoo10_jp: { c: S(6) }, amazon_us: { c: S(1) },
  rokebi: { c: S(1) }, maaltalk: { c: S(2), d: '7 4' }, usimsa: { c: S(3), d: '2 3' }, pindirect: { c: S(6), d: '10 3 2 3' },
};
export const siteStyle = (s: string) => SITE_STYLE[s] ?? { c: S(8), d: '4 4' };

/** Rotating palette for open-ended sets (sellers, continents). */
export const seriesColor = (i: number) => S((i % 8) + 1);
