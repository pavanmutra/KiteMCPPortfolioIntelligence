#!/usr/bin/env node
/**
 * scan_etf_swings.js — ETF swing scanner (Sundara Rami Reddy / "Anybody Can Trade" framework)
 * Scans the full liquid NSE sectoral & index ETF universe for swing setups:
 * mean reversion / trend continuation, RSI, EMA20/50/200 support, 2-5% swing-high pullback.
 * Emits trade plans (L1/L2 stagger, T1 +3%, T2 +6%, SL, holding sessions) and ranks top 3 picks.
 *
 * Input:  reports/YYYY-MM-DD/raw_data/YYYY-MM-DD_etf_candles_raw.json
 * Output: reports/YYYY-MM-DD/raw_data/YYYY-MM-DD_etf_swing_opportunities.json
 *
 * Run: npm run etf:scan
 */

const fs = require('fs');
const path = require('path');

const TODAY = process.env.ETF_SCAN_DATE || new Date().toISOString().split('T')[0];
const RAW_DIR = path.join(__dirname, '..', 'reports', TODAY, 'raw_data');
const INPUT = path.join(RAW_DIR, `${TODAY}_etf_candles_raw.json`);
const OUTPUT = path.join(RAW_DIR, `${TODAY}_etf_swing_opportunities.json`);

const TARGET_1_PCT = 3;
const TARGET_2_PCT = 6;
const MAX_DRAWDOWN_PCT = 2;
const ATR_MULTIPLIER = 1.5;
const LEVEL_2_DIP_PCT = 2.5;
const RSI_OVERSOLD = 40;
const SWING_HIGH_WINDOW = 20;
const TOP_PICKS_MAX = 3;

const ETF_NAMES = {
    NIFTYBEES: 'Nippon India ETF Nifty 50 BeES',
    SETFNIF50: 'SBI ETF Nifty 50',
    QNIFTY: 'Nippon India ETF Nifty 50 Quant',
    SENSEXBEES: 'Nippon India ETF BSE SENSEX',
    SETFNN50: 'SBI ETF Nifty Next 50',
    JUNIORBEES: 'Nippon India ETF Nifty Next 50',
    NIF100BEES: 'Nippon India ETF Nifty 100',
    SETFNIF100: 'SBI ETF Nifty 100',
    BANKBEES: 'Nippon India ETF Bank BeES',
    SETFBANK: 'SBI ETF Bank',
    FINNIFTY: 'Nippon India ETF Nifty Financial Services',
    PSUBNKBEES: 'Nippon India ETF PSU Bank BeES',
    ITBEES: 'Nippon India ETF IT BeES',
    NIFTYITETF: 'ICICI Prudential Nifty IT ETF',
    PHARMABEES: 'Nippon India ETF Nifty Pharma',
    AUTOBEES: 'Nippon India ETF Nifty Auto',
    CPSEETF: 'CPSE ETF',
    METAL: 'Nippon India ETF Nifty Metal',
    ENERGY: 'Nippon India ETF Nifty Energy',
    INFRA: 'Nippon India ETF Nifty Infrastructure',
    CONSUMBEES: 'Nippon India ETF Nifty Consumption',
    MIDCAPETF: 'Motilal Oswal Nifty Midcap 100 ETF',
    MIDSELETF: 'SBI ETF Nifty Midcap Select',
    SMALLCAP: 'Nippon India ETF Nifty Smallcap 250',
    SETFSMALL: 'SBI ETF Nifty Smallcap 250',
    NIFTYALPHA50: 'Nippon India ETF Nifty Alpha 50',
    ALPHA50: 'Motilal Oswal Nifty Alpha 50 ETF',
    MOM100: 'Motilal Oswal Nifty 100 Momentum 30 ETF',
    MAFANG: 'Mirae Asset NYSE FANG+ ETF',
    MON100: 'Motilal Oswal Nasdaq 100 ETF',
    HNGSNGBEES: 'Nippon India ETF Hang Seng BeES',
    GOLDBEES: 'Nippon India ETF Gold BeES',
    SETFGOLD: 'SBI ETF Gold',
    SILVERBEES: 'Nippon India ETF Silver BeES',
    SETFSILVER: 'SBI ETF Silver'
};

function sma(values, n) {
    if (values.length < n) { return null; }
    const window = values.slice(-n);
    return window.reduce((s, v) => s + v, 0) / n;
}

function stddev(values) {
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    return Math.sqrt(values.reduce((s, v) => s + (v - mean) * (v - mean), 0) / values.length);
}

function ema(values, n) {
    if (values.length < n) { return null; }
    const k = 2 / (n + 1);
    let e = values.slice(0, n).reduce((s, v) => s + v, 0) / n;
    for (let i = n; i < values.length; i++) {
        e = values[i] * k + e * (1 - k);
    }
    return e;
}

function atr(candles, n) {
    if (candles.length < n) { return null; }
    const trs = [];
    for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        const prevClose = i > 0 ? candles[i - 1].close : c.open;
        trs.push(Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose)));
    }
    const first = trs.slice(0, n).reduce((s, v) => s + v, 0) / n;
    let result = first;
    for (let i = n; i < trs.length; i++) {
        result = (result * (n - 1) + trs[i]) / n;
    }
    return result;
}

function rsi(candles, n) {
    if (candles.length <= n) { return null; }
    let avgGain = 0;
    let avgLoss = 0;
    for (let i = 1; i <= n; i++) {
        const change = candles[i].close - candles[i - 1].close;
        if (change >= 0) { avgGain += change; } else { avgLoss -= change; }
    }
    avgGain /= n;
    avgLoss /= n;
    for (let i = n + 1; i < candles.length; i++) {
        const change = candles[i].close - candles[i - 1].close;
        const gain = change > 0 ? change : 0;
        const loss = change < 0 ? -change : 0;
        avgGain = (avgGain * (n - 1) + gain) / n;
        avgLoss = (avgLoss * (n - 1) + loss) / n;
    }
    if (avgLoss === 0) {
        return avgGain === 0 ? 50 : 100;
    }
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
}

function swingHigh(candles, window) {
    const windowHighs = candles.slice(-window).map(c => c.high);
    return Math.max(...windowHighs);
}

function classifyVolatility(atrValue, price) {
    const pct = price ? (atrValue / price) * 100 : 999;
    return { pct, cls: pct < 1.5 ? 'LOW' : pct <= 2.5 ? 'MEDIUM' : 'HIGH' };
}

function buildTrendOverview(price, ema20, ema50, ema200, rsi14) {
    const parts = [];
    if (ema200 === null) {
        parts.push(ema20 !== null && ema50 !== null && ema20 > ema50 ? 'short history, EMA20 > EMA50' : 'short history, no trend filter');
    } else {
        parts.push(price >= ema200 ? 'Price above EMA200' : 'Price below EMA200');
    }
    if (ema20 !== null && ema50 !== null) {
        parts.push(ema20 > ema50 ? 'EMA20 > EMA50 (bullish)' : 'EMA20 < EMA50 (bearish)');
    }
    if (rsi14 !== null) {
        parts.push(`RSI14 ${round2(rsi14)}${rsi14 <= RSI_OVERSOLD ? ' (oversold zone)' : rsi14 >= 70 ? ' (overbought)' : ''}`);
    }
    return parts.join(' · ') || 'No trend data';
}

function buildSetupReason(price, ema20, ema50, atr14, rsi14, correctionPct, nearSupport, uptrend) {
    const reasons = [];
    if (!uptrend) {
        reasons.push('No uptrend (EMA structure/EMA200 filter failed)');
    }
    if (rsi14 !== null && rsi14 <= RSI_OVERSOLD) {
        reasons.push(`RSI14 ${round2(rsi14)} oversold (<${RSI_OVERSOLD})`);
    }
    if (correctionPct >= 2 && correctionPct <= 5) {
        reasons.push(`${round2(correctionPct)}% pullback from ${SWING_HIGH_WINDOW}-session high`);
    }
    if (nearSupport) {
        const supportLvl = ema20 !== null && (ema50 === null || ema20 <= ema50) ? 'EMA20' : 'EMA50';
        reasons.push(`price within 1xATR of ${supportLvl} support`);
    }
    if (atr14 !== null && reasons.length === 0) {
        reasons.push('no mean-reversion trigger yet (wait for RSI/pullback/support confluence)');
    }
    return reasons.join('; ') || 'Insufficient data';
}

function computeSetup(symbol, name, candles) {
    const closes = candles.map(c => c.close);
    const last = candles[candles.length - 1];
    const price = last.close;

    const sma20 = sma(closes, 20);
    const sma50 = sma(closes, 50);
    const ema20 = ema(closes, 20);
    const ema50 = ema(closes, 50);
    const ema200 = ema(closes, 200);
    const atr14 = atr(candles, 14);
    const rsi14 = rsi(candles, 14);
    const vol = classifyVolatility(atr14, price);
    const swingHighVal = swingHigh(candles, SWING_HIGH_WINDOW);
    const correctionPct = swingHighVal > 0 ? Math.max(0, ((swingHighVal - price) / swingHighVal) * 100) : 0;

    const bollingerUpper = sma20 ? sma20 + 2 * stddev(closes.slice(-20)) : null;
    const bollingerLower = sma20 ? sma20 - 2 * stddev(closes.slice(-20)) : null;

    const uptrend = ema200 !== null
        ? price >= ema200 && ema20 !== null && ema50 !== null && ema20 > ema50
        : ema20 !== null && ema50 !== null && ema20 > ema50;
    const nearSupport = atr14 !== null && ((ema20 !== null && price <= ema20 + atr14) || (ema50 !== null && price <= ema50 + atr14));
    const rsiOversold = rsi14 !== null && rsi14 <= RSI_OVERSOLD;
    const correctionInBand = correctionPct >= 2 && correctionPct <= 5;

    let signal;
    let drawdownRiskPct;
    if (vol.cls === 'HIGH' || !uptrend) {
        signal = 'AVOID';
        drawdownRiskPct = vol.cls === 'HIGH' ? Math.round(vol.pct * 100) / 100 : 5;
    } else if (nearSupport && (rsiOversold || correctionInBand)) {
        signal = 'BUY_ON_DIP';
        drawdownRiskPct = Math.round(Math.max(MAX_DRAWDOWN_PCT, ATR_MULTIPLIER * vol.pct) * 100) / 100;
    } else {
        signal = 'WAIT';
        drawdownRiskPct = Math.round(Math.max(MAX_DRAWDOWN_PCT, ATR_MULTIPLIER * vol.pct) * 100) / 100;
    }

    // Entry plan: L1 = CMP, L2 = ~2.5% dip (or EMA20 support if below CMP)
    const l2Candidate = (ema20 !== null && ema20 < price)
        ? Math.max(ema20, price * (1 - LEVEL_2_DIP_PCT / 100))
        : price * (1 - LEVEL_2_DIP_PCT / 100);
    const entryLevel1 = Math.round(price * 100) / 100;
    const entryLevel2 = Math.min(Math.round(l2Candidate * 100) / 100, entryLevel1);

    const target1 = Math.round(price * (1 + TARGET_1_PCT / 100) * 100) / 100;
    const target2 = Math.round(price * (1 + TARGET_2_PCT / 100) * 100) / 100;

    // Stop: just below nearest EMA20/50 support minus 0.5xATR, capped at 2% below Level 2
    let stop;
    if (atr14 !== null) {
        const supportMin = Math.min(ema20 !== null ? ema20 : price, ema50 !== null ? ema50 : price);
        const supportStop = Math.round((supportMin - 0.5 * atr14) * 100) / 100;
        const minStop = Math.round(entryLevel2 * (1 - MAX_DRAWDOWN_PCT / 100) * 100) / 100;
        stop = Math.min(supportStop, minStop);
    } else {
        stop = Math.round(price * (1 - MAX_DRAWDOWN_PCT / 100) * 100) / 100;
    }

    const reward = target2 - entryLevel1;
    const risk = entryLevel1 - stop;
    const rewardRisk = risk > 0 ? Math.round((reward / risk) * 10) / 10 : 0;

    const trendOverview = buildTrendOverview(price, ema20, ema50, ema200, rsi14);
    const setupReason = buildSetupReason(price, ema20, ema50, atr14, rsi14, correctionPct, nearSupport, uptrend);

    const notes = [];
    if (vol.cls === 'HIGH') { notes.push('HIGH volatility — drawdown risk contradicts minimal-loss mandate'); }
    if (!uptrend) { notes.push(ema200 !== null ? 'Price below EMA200 / EMA20 < EMA50 — no dip-buy setup' : 'SMA/EMA trend filters failed'); }
    if (vol.cls !== 'HIGH' && uptrend && nearSupport) { notes.push('Price near EMA support, uptrend intact'); }
    if (atr14 === null) { notes.push('Insufficient history (<14 candles)'); }
    if (rsiOversold) { notes.push(`RSI14 ${round2(rsi14)} oversold`); }
    if (correctionInBand) { notes.push(`${round2(correctionPct)}% pullback from swing high`); }

    return {
        symbol,
        name: name || ETF_NAMES[symbol] || symbol,
        current_price: price,
        trend_overview: trendOverview,
        setup_reason: setupReason,
        sma20: round2(sma20),
        sma50: round2(sma50),
        ema20: round2(ema20),
        ema50: round2(ema50),
        ema200: round2(ema200),
        bollinger_upper: round2(bollingerUpper),
        bollinger_lower: round2(bollingerLower),
        atr14: round2(atr14),
        rsi14: round2(rsi14),
        swing_high: round2(swingHighVal),
        correction_pct: Math.round(correctionPct * 100) / 100,
        signal,
        entry_zone_low: entryLevel2,
        entry_zone_high: entryLevel1,
        entry_level_1: entryLevel1,
        entry_level_2: entryLevel2,
        entry_50_pct: entryLevel1,
        entry_100_pct: entryLevel2,
        target_1_price: target1,
        target_1_pct: TARGET_1_PCT,
        target_2_price: target2,
        target_2_pct: TARGET_2_PCT,
        target_price: target2,
        stop_loss: stop,
        reward_risk_ratio: rewardRisk,
        drawdown_risk_pct: drawdownRiskPct,
        volatility_class: vol.cls,
        holding_sessions: '5-15',
        notes: notes.join('. ')
    };
}

function scoreSetup(s) {
    let score = 0;
    if (s.signal !== 'BUY_ON_DIP') { return -1; }
    if (s.rsi14 !== null) { score += Math.max(0, RSI_OVERSOLD - s.rsi14); }
    if (s.correction_pct >= 2 && s.correction_pct <= 5) { score += 10; } else if (s.correction_pct < 2) { score += 5; }
    if (s.ema20 !== null && s.current_price <= s.ema20) { score += 10; } else if (s.ema20 !== null) { score += 5; }
    if (s.volatility_class === 'LOW') { score += 10; } else if (s.volatility_class === 'MEDIUM') { score += 5; }
    return score;
}

function selectTopPicks(setups) {
    return setups
        .filter(s => scoreSetup(s) >= 0)
        .sort((a, b) => scoreSetup(b) - scoreSetup(a))
        .slice(0, TOP_PICKS_MAX)
        .map((s, i) => ({
            rank: i + 1,
            symbol: s.symbol,
            name: s.name,
            current_price: s.current_price,
            trend_overview: s.trend_overview,
            setup_reason: s.setup_reason,
            rsi14: s.rsi14,
            correction_pct: s.correction_pct,
            entry_level_1: s.entry_level_1,
            entry_level_2: s.entry_level_2,
            target_1_price: s.target_1_price,
            target_2_price: s.target_2_price,
            target_1_pct: s.target_1_pct,
            target_2_pct: s.target_2_pct,
            holding_sessions: s.holding_sessions,
            stop_loss: s.stop_loss,
            reward_risk_ratio: s.reward_risk_ratio,
            execution_advice: buildExecutionAdvice(s),
            news_summary: null,
            news_sources: [],
            impact_rating: null,
            impact_score: null,
            swing_probability_3m: null,
            news_checked_at: null
        }));
}

function buildExecutionAdvice(s) {
    const parts = [];
    parts.push(`Buy 50% at ₹${s.entry_level_1} (Level 1)`);
    parts.push(`add 50% at ₹${s.entry_level_2} (Level 2) if it dips ~${LEVEL_2_DIP_PCT}%`);
    parts.push(`T1 ₹${s.target_1_price} (+${s.target_1_pct}%)`);
    parts.push(`T2 ₹${s.target_2_price} (+${s.target_2_pct}%)`);
    parts.push(`Stop ₹${s.stop_loss}`);
    parts.push(`R:R ~${s.reward_risk_ratio}:1`);
    parts.push(`Hold ${s.holding_sessions} sessions (1-3 weeks)`);
    return parts.join('. ') + '.';
}

function round2(v) {
    return v == null ? null : Math.round(v * 100) / 100;
}

function main() {
    if (!fs.existsSync(INPUT)) {
        console.error(`❌ Raw candles not found: ${INPUT}`);
        console.error('   Have the AI agent fetch historical candles via Kite MCP first.');
        process.exit(1);
    }

    const raw = JSON.parse(fs.readFileSync(INPUT, 'utf8'));
    const candles = raw.candles || {};
    const symbols = Object.keys(candles);

    if (!symbols.length) {
        console.error('❌ No candles found in input file.');
        process.exit(1);
    }

    const etfs = [];
    let live = 0;
    let failed = 0;

    for (const symbol of symbols) {
        const series = candles[symbol];
        const arr = Array.isArray(series) ? series : (series.candles || []);
        if (!arr.length) {
            etfs.push({ symbol, signal: 'AVOID', volatility_class: 'HIGH', current_price: null, drawdown_risk_pct: null, data_status: 'FAILED', notes: 'No historical data' });
            failed++;
            continue;
        }
        const sorted = [...arr].sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const setup = computeSetup(symbol, (raw.names && raw.names[symbol]) || ETF_NAMES[symbol], sorted);
        if (setup.current_price != null) { live++; }
        etfs.push({ ...setup, data_status: 'LIVE' });
    }

    const topPicks = selectTopPicks(etfs.filter(e => e.data_status === 'LIVE'));

    const output = {
        report_date: TODAY,
        fetched_at: raw.fetched_at || new Date().toISOString(),
        data_source: raw.data_source || 'Kite MCP',
        strategy: {
            target_pct: TARGET_2_PCT,
            target_1_pct: TARGET_1_PCT,
            target_2_pct: TARGET_2_PCT,
            max_drawdown_pct: MAX_DRAWDOWN_PCT,
            stop_rule: 'below nearest EMA20/50 support (min 2% below Level 2)',
            risk_reward: '1:2+ (T2 vs L1)',
            holding_period_sessions: '5-15',
            holding_period_weeks: '1-3',
            entry_rule: '50% at Level 1 (CMP), 50% at Level 2 (-2.5% dip)'
        },
        etfs,
        top_picks: topPicks,
        scan_summary: {
            total: symbols.length,
            buy_on_dip: etfs.filter(e => e.signal === 'BUY_ON_DIP').length,
            wait: etfs.filter(e => e.signal === 'WAIT').length,
            avoid: etfs.filter(e => e.signal === 'AVOID').length,
            top_picks: topPicks.length,
            live: live,
            failed: failed
        },
        scan_status: live > 0 ? (failed > 0 ? 'PARTIAL' : 'LIVE') : 'FAILED'
    };

    fs.mkdirSync(RAW_DIR, { recursive: true });
    fs.writeFileSync(OUTPUT, JSON.stringify(output, null, 2));
    console.log(`✅ ETF swing scan saved to ${OUTPUT}`);
    console.log(`   Total: ${output.scan_summary.total} | BUY_ON_DIP: ${output.scan_summary.buy_on_dip} | WAIT: ${output.scan_summary.wait} | AVOID: ${output.scan_summary.avoid} | Top picks: ${output.scan_summary.top_picks}`);
}

if (require.main === module) {
    main();
}

module.exports = {
    sma,
    ema,
    atr,
    rsi,
    swingHigh,
    classifyVolatility,
    computeSetup,
    scoreSetup,
    selectTopPicks
};