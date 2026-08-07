#!/usr/bin/env node
/**
 * scan_etf_swings.js — ETF swing trading scanner (low-drawdown, 5% target)
 * Reads raw daily candles (from Kite MCP) and emits swing opportunities JSON.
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

const TARGET_PCT = 5;
const MAX_DRAWDOWN_PCT = 2;
const ATR_MULTIPLIER = 1.5;

const ETF_NAMES = {
    NIFTYBEES: 'Nippon India ETF Nifty 50 BeES',
    SETFNIF50: 'SBI ETF Nifty 50',
    SETFNN50: 'SBI ETF Nifty Next 50',
    JUNIORBEES: 'Nippon India ETF Nifty Next 50',
    NIF100BEES: 'Nippon India ETF Nifty 100',
    SETFNIF100: 'SBI ETF Nifty 100',
    BANKBEES: 'Nippon India ETF Bank BeES',
    SETFBANK: 'SBI ETF Bank',
    PSUBNKBEES: 'Nippon India ETF PSU Bank BeES',
    ITBEES: 'Nippon India ETF IT BeES',
    NIFTYITETF: 'ICICI Prudential Nifty IT ETF',
    MIDCAPETF: 'Motilal Oswal Nifty Midcap 100 ETF',
    MIDSELETF: 'SBI ETF Nifty Midcap Select',
    SMALLCAP: 'Nippon India ETF Nifty Smallcap 250',
    SETFSMALL: 'SBI ETF Nifty Smallcap 250',
    NIFTYALPHA50: 'Nippon India ETF Nifty Alpha 50',
    ALPHA50: 'Motilal Oswal Nifty Alpha 50 ETF',
    MAFANG: 'Mirae Asset NYSE FANG+ ETF',
    MON100: 'Motilal Oswal Nasdaq 100 ETF',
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

function classifyVolatility(atrValue, price) {
    const pct = price ? (atrValue / price) * 100 : 999;
    return { pct, cls: pct < 1.5 ? 'LOW' : pct <= 2.5 ? 'MEDIUM' : 'HIGH' };
}

function computeSetup(symbol, name, candles) {
    const closes = candles.map(c => c.close);
    const last = candles[candles.length - 1];
    const price = last.close;

    const sma20 = sma(closes, 20);
    const sma50 = sma(closes, 50);
    const ema20 = ema(closes, 20);
    const ema50 = ema(closes, 50);
    const atr14 = atr(candles, 14);
    const vol = classifyVolatility(atr14, price);

    const bollingerUpper = sma20 ? sma20 + 2 * stddev(closes.slice(-20)) : null;
    const bollingerLower = sma20 ? sma20 - 2 * stddev(closes.slice(-20)) : null;

    const uptrend = sma20 !== null && sma50 !== null && sma20 > sma50;
    const nearSupport = atr14 && sma20 ? price <= sma20 + atr14 : false;

    let signal;
    let drawdownRiskPct;
    if (vol.cls === 'HIGH' || !uptrend) {
        signal = 'AVOID';
        drawdownRiskPct = vol.cls === 'HIGH' ? Math.round(vol.pct * 100) / 100 : 5;
    } else if (nearSupport) {
        signal = 'BUY_ON_DIP';
        drawdownRiskPct = Math.round(Math.max(MAX_DRAWDOWN_PCT, ATR_MULTIPLIER * vol.pct) * 100) / 100;
    } else {
        signal = 'WAIT';
        drawdownRiskPct = Math.round(Math.max(MAX_DRAWDOWN_PCT, ATR_MULTIPLIER * vol.pct) * 100) / 100;
    }

    const entryZoneHigh = Math.round(price * 100) / 100;
    const entryZoneLow = sma20 ? Math.round(Math.min(price, sma20 - atr14) * 100) / 100 : Math.round(price * 0.98 * 100) / 100;
    const entry50 = entryZoneHigh;
    const entry100 = entryZoneLow;
    const target = Math.round(price * (1 + TARGET_PCT / 100) * 100) / 100;
    const stop = Math.round(price * (1 - drawdownRiskPct / 100) * 100) / 100;
    const reward = target - price;
    const risk = price - stop;
    const rewardRisk = risk > 0 ? Math.round((reward / risk) * 10) / 10 : 0;

    const notes = [];
    if (vol.cls === 'HIGH') { notes.push('HIGH volatility — drawdown risk contradicts minimal-loss mandate'); }
    if (!uptrend) { notes.push('SMA20 below SMA50 — downtrend, no dip-buy setup'); }
    if (vol.cls !== 'HIGH' && uptrend && nearSupport) { notes.push('Price near SMA20/Bollinger support, uptrend intact'); }
    if (atr14 === null) { notes.push('Insufficient history (<14 candles)'); }

    return {
        symbol,
        name: name || ETF_NAMES[symbol] || symbol,
        current_price: price,
        sma20: round2(sma20),
        sma50: round2(sma50),
        ema20: round2(ema20),
        ema50: round2(ema50),
        bollinger_upper: round2(bollingerUpper),
        bollinger_lower: round2(bollingerLower),
        atr14: round2(atr14),
        signal,
        entry_zone_low: entryZoneLow,
        entry_zone_high: entryZoneHigh,
        entry_50_pct: entry50,
        entry_100_pct: entry100,
        target_price: target,
        stop_loss: stop,
        reward_risk_ratio: rewardRisk,
        drawdown_risk_pct: drawdownRiskPct,
        volatility_class: vol.cls,
        notes: notes.join('. ')
    };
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

    const output = {
        report_date: TODAY,
        fetched_at: raw.fetched_at || new Date().toISOString(),
        data_source: raw.data_source || 'Kite MCP',
        strategy: {
            target_pct: TARGET_PCT,
            max_drawdown_pct: MAX_DRAWDOWN_PCT,
            stop_rule: 'max(2%, 1.5x ATR)',
            risk_reward: '1:2.5',
            holding_period_weeks: '1-4',
            entry_rule: '50% at support, 50% on confirmation'
        },
        etfs,
        scan_summary: {
            total: symbols.length,
            buy_on_dip: etfs.filter(e => e.signal === 'BUY_ON_DIP').length,
            wait: etfs.filter(e => e.signal === 'WAIT').length,
            avoid: etfs.filter(e => e.signal === 'AVOID').length,
            live: live,
            failed: failed
        },
        scan_status: live > 0 ? (failed > 0 ? 'PARTIAL' : 'LIVE') : 'FAILED'
    };

    fs.mkdirSync(RAW_DIR, { recursive: true });
    fs.writeFileSync(OUTPUT, JSON.stringify(output, null, 2));
    console.log(`✅ ETF swing scan saved to ${OUTPUT}`);
    console.log(`   Total: ${output.scan_summary.total} | BUY_ON_DIP: ${output.scan_summary.buy_on_dip} | WAIT: ${output.scan_summary.wait} | AVOID: ${output.scan_summary.avoid}`);
}

main();
