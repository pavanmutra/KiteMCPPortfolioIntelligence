# ETF Swing Trading Scanner (Low-Drawdown 5% Target)

Generates low-risk swing trading setups on liquid NSE ETFs. Designed for a **"very minimal loss" mandate** paired with a **5% swing target** — it favors low-volatility, high-liquidity ETFs and flags high-drawdown thematic ETFs as AVOID.

## What This Skill Does

- Scans a watchlist of liquid NSE ETFs using Kite MCP data (LTP, OHLC, ~90 days of daily candles)
- Computes SMA20, SMA50, EMA20, EMA50, Bollinger Bands (20, 2σ) and ATR14
- Classifies each ETF's volatility (LOW / MEDIUM / HIGH) and swing signal (BUY_ON_DIP / WAIT / AVOID)
- Emits `YYYY-MM-DD_etf_swing_opportunities.json` with entry zones, stop-loss, target and R:R
- Optional deterministic helper: `npm run etf:scan` computes all indicators from a raw-candles JSON

## When to Use This Skill

- "scan ETF swing setups", "ETF swing trade signals", "low risk ETF trades"
- "which ETF to buy on the dip", "NIFTYBEES / BANKBEES entry levels"
- Low-drawdown swing hunting with a ~5% target

## Strategy Rules (Non-Negotiable)

| Parameter | Rule |
|-----------|------|
| Target Profit | 5% gain |
| Max Drawdown / Stop-Loss | 2.0% max drawdown limit OR 1.5×ATR below entry (whichever is higher). Never hold past support breakdown. |
| Risk-to-Reward | 1:2.5 to 1:3 |
| Position Sizing | Stagger: 50% at initial support level, 50% on secondary confirmation |
| Holding Period | 1 to 4 weeks |
| Entry Signal | Price approaches lower Bollinger Band or 20-day SMA support in an intact uptrend |
| Volume Filter | Skip ETFs with low daily turnover (illiquid = slippage risk) |

## ETF Watchlist (All Liquid NSE ETFs)

The scanner universe includes high-liquidity index and sectoral ETFs. Sectoral / smallcap / PSU / momentum ETFs are retained in the scan but will normally score **HIGH volatility** and be flagged `AVOID` because their drawdown risk contradicts the minimal-loss mandate.

### Low Volatility Factor (Top Pick for Minimal Loss)
- Nifty 100 Low Volatility 30 ETFs (ICICI / Mirae / Motilal) — resolve exact NSE symbol via `kite_search_instruments`
- Nifty Alpha Low Volatility 30 ETFs

### Large-Cap Benchmark (High Liquidity, Lowest Slippage)
- NIFTYBEES (Nippon India ETF Nifty 50 BeES)
- SETFNIF50 (SBI ETF Nifty 50)
- JUNIORBEES (Nifty Next 50), NIF100BEES / SETFNIF100 (Nifty 100)

### Sectoral / Smart Beta (Faster 5% Moves — Higher Risk)
- BANKBEES / SETFBANK (Banking)
- PSUBNKBEES, ITBEES, MIDCAPETF, SMALLCAP ETFs, NIFTYALPHA50
- MAFANG / MON100 (Global Tech) — volatile, treat with care

### Commodity ETFs (Diversifier, Not Swing-Targeted)
- GOLDBEES, SILVERBEES

## Workflow (MCP FIRST — Node CANNOT call Kite MCP)

### Step 1: Kite MCP — Data Collection
```
1. kite_search_instruments()  → resolve exact NSE tradingsymbols for the watchlist
2. kite_get_ltp()             → current prices (NSE:{SYMBOL})
3. kite_get_ohlc()            → open/high/low/close snapshot
4. kite_get_historical_data() → ~90 daily candles per symbol (interval="day")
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

### Step 3: Compute Indicators (Two Options)
1. **Deterministic (recommended):** run `npm run etf:scan` — reads the raw-candles file, computes SMA/EMA/Bollinger/ATR, writes the output JSON.
   - The scanner derives the date from the system clock. To scan a specific report date (e.g. after a date rollover), set `ETF_SCAN_DATE`:
   ```bash
   ETF_SCAN_DATE=2026-08-06 npm run etf:scan   # or PowerShell: $env:ETF_SCAN_DATE='2026-08-06'; npm run etf:scan
   ```
2. **Manual:** compute the indicators yourself with the rules below.

### Indicator Rules (if computed manually)
- SMA20 / SMA50: simple mean of closes
- EMA: standard exponential weighting
- Bollinger Bands: SMA20 ± 2 × stdev(20)
- ATR14: Wilder's average true range
- Volatility class: ATR14 / price × 100 → <1.5% LOW, 1.5–2.5% MEDIUM, >2.5% HIGH
- Signal:
  - `BUY_ON_DIP` — LOW/MEDIUM vol, price within 1×ATR of SMA20 or lower band, uptrend (SMA20 > SMA50)
  - `WAIT` — price above SMA50 pullback zone but no confirmation / no setup
  - `AVOID` — HIGH vol class OR SMA20 < SMA50 (downtrend) OR low volume

## Output Schema — `YYYY-MM-DD_etf_swing_opportunities.json`

```json
{
  "report_date": "YYYY-MM-DD",
  "strategy": {
    "target_pct": 5,
    "max_drawdown_pct": 2,
    "stop_rule": "max(2%, 1.5x ATR)",
    "risk_reward": "1:2.5",
    "holding_period_weeks": "1-4",
    "entry_rule": "50% at support, 50% on confirmation"
  },
  "etfs": [
    {
      "symbol": "NIFTYBEES",
      "name": "Nippon India ETF Nifty 50 BeES",
      "current_price": 258.4,
      "sma20": 254.0,
      "sma50": 249.5,
      "ema20": 254.8,
      "ema50": 250.2,
      "bollinger_upper": 260.1,
      "bollinger_lower": 247.9,
      "atr14": 3.1,
      "signal": "BUY_ON_DIP",
      "entry_zone_low": 249.0,
      "entry_zone_high": 253.0,
      "entry_50_pct": 253.0,
      "entry_100_pct": 250.5,
      "target_price": 268.3,
      "stop_loss": 248.0,
      "reward_risk_ratio": 2.8,
      "drawdown_risk_pct": 1.9,
      "volatility_class": "LOW",
      "notes": "Price at SMA20 support, uptrend intact."
    }
  ],
  "scan_status": "LIVE"
}
```

Field mismatch causes "undefined" values in reports — always include every field.

## Error Handling

| Error | Handling |
|-------|----------|
| No OAuth session / "Invalid session ID" | Run `kite_login()` to generate a fresh authorize link |
| Search returns multiple symbols | Prefer NSE-listed, higher-volume tradingsymbol |
| Historical data empty | Mark ETF `data_status: FAILED`, keep others |
| Market closed | Use last close; `scan_status: "STALE"` |

## Integration

- **Dashboard:** data renders under the "ETF Swings" tab (`/api/etf-swings`)
- **GTT workflow:** a confirmed `BUY_ON_DIP` entry can be paired with a GTT stop-loss near `stop_loss`
- **india-market-breadth** / **fii-dii-flow-tracker** — confirm market posture before acting on signals

## Skill Metadata

- **Type**: Market Timing / Swing Trading
- **API Required**: Kite MCP (OAuth) + optional `npm run etf:scan`
- **Execution Time**: 3-6 minutes
- **Update Frequency**: Daily (after market close)
- **Confidence Level**: High for LOW-vol setups on liquid ETFs
