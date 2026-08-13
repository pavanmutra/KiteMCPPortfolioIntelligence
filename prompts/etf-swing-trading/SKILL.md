# ETF Swing Scanner — "Anybody Can Trade" Framework

Scans the **full liquid NSE/BSE sectoral & index ETF universe** (~35 symbols) for high-probability swing trade opportunities using a disciplined, low-risk price action framework (Sundara Rami Reddy / "Anybody Can Trade" style). Every setup is verified against **official news sources** and rated for its chance of success on a **1–3 month swing horizon** before it becomes a top pick.

## What This Skill Does

- Scans ~35 liquid sectoral and index ETFs (NIFTYBEES, BANKBEES, ITBEES, PHARMABEES, AUTOBEES, CPSEETF, MON100, GOLDBEES, etc.) via Kite MCP data (~97 days of daily candles)
- Computes SMA20/50, EMA20/50/200, Bollinger Bands (20, 2σ), ATR14, **RSI14**, recent swing high & % correction
- Classifies volatility (LOW / MEDIUM / HIGH) and signal (BUY_ON_DIP / WAIT / AVOID)
- Builds a full trade plan per setup: primary buy zone (Level 1), secondary accumulation price (Level 2), Target 1 (+3%), Target 2 (+5–6%), stop-loss, holding period (5–15 sessions), R:R
- Ranks the best BUY_ON_DIP setups and emits **top 2–3 picks** with the complete 7-point setup format + **official news & impact check + 3-month probability** (AI enrichment step)
- Deterministic helper: `npm run etf:scan` computes all indicators from a raw-candles JSON

## When to Use This Skill

- "scan ETF swing setups", "ETF swing trade signals", "low risk ETF trades"
- "which ETF to buy on the dip", "NIFTYBEES / BANKBEES entry levels"
- Swing hunting with a 3–6% target on a 1–3 week hold, verified by official news

## Trading Framework & Methodology (Non-Negotiable)

1. **Focus**: Sectoral and Index ETFs in NSE/BSE (e.g., NIFTYBEES, BANKBEES, ITBEES, PHARMABEES, AUTOBEES, MON100, GOLDBEES, CPSEETF).
2. **Entry Strategy**: Look for mean reversion or trend continuation setups:
   - ETF pulling back to key support levels or moving averages (20-EMA / 50-EMA / 200-EMA).
   - Oversold RSI (below 30-40) on daily timeframe, or strong support bounce.
   - 2% to 5% correction from recent swing high.
3. **Profit Target**: 3% to 6% swing gain within a 1-to-3 week holding window.
4. **Risk Management**:
   - Define exact entry price or buy zone.
   - Suggest a staggering/averaging strategy (e.g., 50% capital at Level 1, 50% if it dips another 2-3% to Level 2).
   - Clear Stop-Loss / Risk level.

### News & Impact Screen (Mandatory — see Workflow Step 3.5)

- No top pick is final until it is checked against **official news sources** and given an impact rating and a **3-month swing probability**.
- Any pick with an adverse official announcement (RBI/Fed action, SEBI circular, index rebalancing, sector policy, AMC disclosure) is **downgraded or dropped**.

## ETF Watchlist (~35 Liquid Sectoral & Index ETFs)

### Broad Index Benchmarks
- NIFTYBEES, SETFNIF50, QNIFTY (Nifty 50) · SENSEXBEES (BSE SENSEX)
- JUNIORBEES / SETFNN50 (Next 50) · NIF100BEES / SETFNIF100 (Nifty 100)

### Sectoral / Smart Beta (Faster 3–6% Moves — Higher Risk)
- BANKBEES / SETFBANK (Bank) · FINNIFTY (Financial Services) · PSUBNKBEES (PSU Bank)
- ITBEES / NIFTYITETF (IT) · PHARMABEES (Pharma) · AUTOBEES (Auto)
- CPSEETF (CPSE) · METAL (Metal) · ENERGY (Energy) · INFRA (Infrastructure) · CONSUMBEES (Consumption)
- MIDCAPETF / MIDSELETF (Midcap) · SMALLCAP / SETFSMALL (Smallcap)
- NIFTYALPHA50 / ALPHA50 / MOM100 (Momentum)

### Global / Commodity ETFs (Diversifier — Check Global Macro News)
- MAFANG (FANG+) · MON100 (Nasdaq 100) · HNGSNGBEES (Hang Seng)
- GOLDBEES / SETFGOLD · SILVERBEES / SETFSILVER

> Resolve the **exact NSE tradingsymbol** for every symbol above via `kite_search_instruments()` before fetching candles (e.g. `MOALPHA50`, not `NIFTYALPHA50`/`ALPHA50`).

## Workflow (MCP FIRST — Node CANNOT call Kite MCP)

### Step 1: Kite MCP — Data Collection
```
1. kite_search_instruments()  → resolve exact NSE tradingsymbols for the ~35-symbol watchlist
2. kite_get_ltp()             → current prices (NSE:{SYMBOL})
3. kite_get_ohlc()            → open/high/low/close snapshot
4. kite_get_historical_data() → ~90–97 daily candles per symbol (interval="day")
```

### Step 2: Save Raw Candles
Save the candle series to:
```
reports/YYYY-MM-DD/raw_data/YYYY-MM-DD_etf_candles_raw.json
```
```json
{
  "report_date": "YYYY-MM-DD",
  "fetched_at": "<ISO timestamp>",
  "data_source": "Kite MCP",
  "candles": {
    "NIFTYBEES": [{"date":"2026-05-01","open":255.1,"high":256.4,"low":254.0,"close":255.8,"volume":500000}, ...],
    "BANKBEES": [...]
  }
}
```

### Step 3: Compute Indicators (Deterministic)
Run `npm run etf:scan` — reads the raw-candles file, computes SMA/EMA/Bollinger/ATR/RSI, builds trade plans, ranks top picks, writes the output JSON.
- The scanner derives the date from the system clock. To scan a specific report date set `ETF_SCAN_DATE`:
```bash
ETF_SCAN_DATE=2026-08-06 npm run etf:scan   # or PowerShell: $env:ETF_SCAN_DATE='2026-08-06'; npm run etf:scan
```

### Step 3.5: Official News & Impact Check (AI ENRICHMENT — MANDATORY for top picks)
After the scan, the AI agent verifies each top pick against **official news sources only** (no rumor/CNBC-style sites):

| Asset Class of ETF | Official Sources To Check |
|--------------------|---------------------------|
| Banking (BANKBEES, PSUBNKBEES, FINNIFTY) | RBI policy statements, rate decisions, banking-sector circulars; NSE/BSE announcements |
| IT / Pharma / Auto / Metal / Energy / CPSE / Infra | NSE/BSE corporate filings, SEBI circulars, government policy (Budget, disinvestment), AMC disclosures |
| All index ETFs | Nifty index rebalancing / semi-annual review notices, SEBI ETF/LOF liquidity circulars |
| Global (MON100, MAFANG, HNGSNGBEES) | US Fed / FOMC, ECB/BOJ, US CPI, earnings season calendar |
| Gold / Silver (GOLDBEES, SILVERBEES, SETFGOLD, SETFSILVER) | LBMA / COMEX moves, RBI gold imports, global macro (USD, rates) |

For **each top pick**, enrich the output JSON with:
- `news_summary` — what the official announcement says, in one line
- `news_sources[]` — named sources (e.g. ["RBI press release 2026-08-12", "NSE announcement dd/mm/yyyy"])
- `impact_rating` — POSITIVE / NEUTRAL / NEGATIVE
- `impact_score` — 1–10 (10 = most market-moving)
- `swing_probability_3m` — HIGH / MEDIUM / LOW: chance the swing resolves profitably within ~3 months, with the 1-line rationale appended to `news_summary`

**Gate rule:** NEGATIVE official impact (score ≥ 7 or an adverse RBI/Fed/SEBI action) → the pick is downgraded to `AVOID` and removed from `top_picks`; the next ranked BUY_ON_DIP replaces it. Never present a top pick with unverified news as "confirmed".

### Step 4: Final Qualification + Presentation (Output Structure)
For each of the top 2–3 picks, present the setup exactly in this format:

```
1. ETF Name & Symbol
2. Current Market Price (CMP) & Trend Overview
3. Technical Setup / Reason for Selection (Moving average bounce, RSI, support zone, sector momentum)
4. Recommended Entry Strategy:
   - Primary Buy Zone (Entry Price)
   - Secondary Accumulation Price (if dip continues)
5. Targets & Timeline:
   - Target 1 (3%)
   - Target 2 (5-6%)
   - Expected Holding Period (e.g., 5-15 trading sessions)
6. Risk Management & Stop-Loss Level
7. Risk-to-Reward Ratio & Execution Advice (in simple, actionable terms)
8. News & Impact (official sources cited, impact rating/score)
9. 3-Month Probability of Success (HIGH / MEDIUM / LOW + rationale)
```

Identify **2 to 3** ETF swing trade opportunities based on today's market data.

## Indicator Rules (deterministic scanner)

- SMA20 / SMA50: simple mean of closes
- EMA20 / EMA50 / EMA200: standard exponential weighting
- Bollinger Bands: SMA20 ± 2 × stdev(20)
- ATR14: Wilder's average true range
- RSI14: Wilder's RSI on closes
- Swing high: highest high of the last 20 sessions; `correction_pct` = (swing high − CMP) / swing high × 100 (target band 2–5%)
- Volatility class: ATR14 / price × 100 → <1.5% LOW, 1.5–2.5% MEDIUM, >2.5% HIGH

## Signal Rules

| Signal | Rule |
|--------|------|
| `AVOID` | HIGH volatility class OR price below EMA200 OR EMA20 < EMA50 (downtrend) OR insufficient history |
| `BUY_ON_DIP` | Uptrend (price ≥ EMA200, EMA20 > EMA50) AND (RSI14 ≤ 40 OR correction 2–5% from swing high) AND price within 1×ATR of EMA20/EMA50 support |
| `WAIT` | Uptrend but no trigger yet (no oversold RSI, no 2–5% pullback, price away from support) |

### Trade Plan Rules (deterministic)
| Parameter | Rule |
|-----------|------|
| Level 1 (Primary Buy Zone) | Current market price (CMP) — 50% capital |
| Level 2 (Secondary Accumulation) | ~2.5% below CMP, or EMA20 support (whichever is higher, never above CMP) — 50% capital if dip continues |
| Target 1 | +3% |
| Target 2 | +5–6% (scanner uses +6%) — `target_price` aliases Target 2 |
| Stop-Loss | Just below nearest EMA20/EMA50 support minus ½×ATR buffer, with a minimum of 2% below Level 2 |
| Holding Period | 5–15 trading sessions (1–3 weeks) |
| Risk-to-Reward | (Target 2 − Level 1) : (Level 1 − Stop) — target ≥ 1:2 |
| Tradeable signal | BUY_ON_DIP only; WAIT/AVOID are not entries |

## Output Schema — `YYYY-MM-DD_etf_swing_opportunities.json`

```json
{
  "report_date": "YYYY-MM-DD",
  "strategy": {
    "target_pct": 6,
    "target_1_pct": 3,
    "target_2_pct": 6,
    "max_drawdown_pct": 2,
    "stop_rule": "below nearest EMA20/50 support (min 2% below Level 2)",
    "risk_reward": "1:2+ (T2 vs L1)",
    "holding_period_sessions": "5-15",
    "holding_period_weeks": "1-3",
    "entry_rule": "50% at Level 1 (CMP), 50% at Level 2 (-2.5% dip)"
  },
  "etfs": [
    {
      "symbol": "NIFTYBEES",
      "name": "Nippon India ETF Nifty 50 BeES",
      "current_price": 258.4,
      "trend_overview": "Price above EMA20/50/200 — uptrend intact",
      "setup_reason": "RSI14 34 (near oversold) with 3.2% pullback to EMA20 support in uptrend",
      "sma20": 254.0, "sma50": 249.5,
      "ema20": 254.8, "ema50": 250.2, "ema200": 235.0,
      "bollinger_upper": 260.1, "bollinger_lower": 247.9,
      "atr14": 3.1, "rsi14": 34.2,
      "swing_high": 267.0, "correction_pct": 3.2,
      "signal": "BUY_ON_DIP",
      "entry_zone_low": 251.9, "entry_zone_high": 258.4,
      "entry_level_1": 258.4, "entry_level_2": 251.9,
      "entry_50_pct": 258.4, "entry_100_pct": 251.9,
      "target_1_price": 266.2, "target_1_pct": 3,
      "target_2_price": 273.9, "target_2_pct": 6,
      "target_price": 273.9,
      "stop_loss": 247.0,
      "reward_risk_ratio": 1.9,
      "drawdown_risk_pct": 1.9,
      "volatility_class": "LOW",
      "holding_sessions": "5-15",
      "notes": "Price at EMA20 support, uptrend intact."
    }
  ],
  "top_picks": [
    {
      "rank": 1,
      "symbol": "NIFTYBEES",
      "name": "Nippon India ETF Nifty 50 BeES",
      "current_price": 258.4,
      "trend_overview": "...",
      "setup_reason": "...",
      "entry_level_1": 258.4, "entry_level_2": 251.9,
      "target_1_price": 266.2, "target_2_price": 273.9,
      "target_1_pct": 3, "target_2_pct": 6,
      "holding_sessions": "5-15",
      "stop_loss": 247.0, "reward_risk_ratio": 1.9,
      "execution_advice": "Buy 50% at ₹258.4 (L1); add 50% at ₹251.9 (L2) if it dips ~2.5%. T1 ₹266.2 (+3%), T2 ₹273.9 (+6%). Stop ₹247.0. Hold 5-15 sessions.",
      "news_summary": null,
      "news_sources": [],
      "impact_rating": null,
      "impact_score": null,
      "swing_probability_3m": null,
      "news_checked_at": null
    }
  ],
  "scan_summary": {
    "total": 35, "buy_on_dip": 3, "wait": 10, "avoid": 22,
    "top_picks": 3, "live": 35, "failed": 0
  },
  "scan_status": "LIVE"
}
```

> `news_summary`, `news_sources`, `impact_rating`, `impact_score`, `swing_probability_3m`, `news_checked_at` are **AI-enriched** in Step 3.5. They stay `null`/`[]` if verification is skipped — render fallbacks ("Not verified"), never "undefined".

## Error Handling

| Error | Handling |
|-------|----------|
| No OAuth session / "Invalid session ID" | Run `kite_login()` to generate a fresh authorize link |
| Search returns multiple symbols | Prefer NSE-listed, higher-volume tradingsymbol |
| Historical data empty | Mark ETF `data_status: FAILED`, keep others |
| Market closed | Use last close; `scan_status: "STALE"` |
| News source unreachable | Mark `impact_rating: null`; do NOT fabricate impact; note "unverified" in report |

## Integration

- **Dashboard:** data renders under the "ETF Swings" tab (`/api/etf-swings`) with L1/L2, T1/T2, RSI, sessions and a news badge when enriched
- **Daily report:** `create_master_markdown.js` renders top picks in the 9-point format + full scan tables
- **GTT workflow:** a confirmed top pick can be paired with a GTT stop-loss near `stop_loss`
- **india-market-breadth** / **fii-dii-flow-tracker** — confirm market posture before acting on signals

## Skill Metadata

- **Type**: Market Timing / Swing Trading
- **API Required**: Kite MCP (OAuth) + optional `npm run etf:scan`
- **Execution Time**: 5–10 minutes (data + news check)
- **Update Frequency**: Daily (after market close)
- **Confidence Level**: High for LOW-vol setups on liquid ETFs with confirmed positive official news; MEDIUM otherwise