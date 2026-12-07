# RoamRadar

로밍 Inbound/Outbound 마케팅 통합 플랫폼. 따로 운영되던 4개 대시보드를 하나의 앱(같은 내비게이션·필터·카드·차트 문법)으로 합쳤습니다. 디자인은 roamingpulse(WDS 토큰)를 기반으로 하고 라이트/다크 모드를 지원합니다.

- 배포: https://tyler-bit-ai.github.io/roamradar/

| 메뉴 | 방향 | 원본 대시보드 / 데이터 |
|---|---|---|
| Overview | - | 아래 4개 소스 요약 + 수집 현황 |
| Arrivals (방한 외국인 입국) | Inbound | [kresident](https://github.com/tyler-bit-ai/kresident) `site/data/*.json` |
| Japan Market eSIM | Inbound | [eSIMPriceJapan](https://github.com/tyler-bit-ai/eSIMPriceJapan) `dashboard/data/` |
| USA Market eSIM | Inbound | [eSIMPriceUSA](https://github.com/tyler-bit-ai/eSIMPriceUSA) `dashboard/data/` |
| Domestic eSIM (국내 판매 해외 eSIM) | Outbound | [eSIMPriceCollectorDomestic](https://github.com/tyler-bit-ai/eSIMPriceCollectorDomestic) `dashboard/data/` |

기존 Program Hub의 나머지 도구(Keyword Signals, Competitor Monitor, Churn Analyzer, NewsCollector, YouTube Comments)는 사이드바 외부 링크로 연결합니다.

## 구조

RoamRadar는 **읽기 전용**입니다. 각 수집 파이프라인(크롤러·GitHub Actions·Mac mini 러너)은 기존 저장소에서 그대로 돌고, 이 앱은 그 저장소들이 GitHub Pages에 공개한 JSON/JSONL을 브라우저에서 직접 읽습니다(같은 origin, `Access-Control-Allow-Origin: *`). 기존 저장소에는 아무것도 쓰지 않으며, localStorage 키도 `roamradar.` 접두사로 분리했습니다.

```
src/
  data/sources.ts      모든 외부 데이터 URL
  data/market.ts       일본/미국 마켓 설정 + 정규화(여행 필터, 통신사, 기간권) + 분석 함수
  data/domestic.ts     국내 판매 비교 행 타입/로더, ₩/GB/일
  data/arrivals.ts     입국 통계 타입/로더, 입국 구분 합산
  data/data.test.ts    위 로직 자체검증 (npm test)
  components/          Shell(사이드바·헤더), ui(KPI·필터·팝오버·모달), charts(Recharts·히트맵)
  pages/               Overview, Arrivals, MarketEsim(jp|us 공용), DomesticEsim
  styles/wds.css       roamingpulse index.css 범용 영역 이식
  styles/app.css       다크 테마 + RoamRadar 추가 컴포넌트
```

## 개발

```bash
npm install
npm run dev      # http://localhost:5173/roamradar/
npm test         # 데이터 로직 테스트 (node --test)
npm run build
```

`main`에 push하면 `.github/workflows/deploy.yml`이 빌드해 `gh-pages` 브랜치로 배포합니다.
