/**
 * Unit tests for the ETF swing scanner (src/scan_etf_swings.js).
 * Tests pure indicator + setup logic in isolation.
 */

const {
    sma,
    ema,
    atr,
    rsi,
    swingHigh,
    classifyVolatility,
    computeSetup,
    scoreSetup,
    selectTopPicks
} = require('../scan_etf_swings');

function makeCandles(closes, opts) {
    const spread = (opts && opts.spread) || 0.5;
    return closes.map((close, i) => ({
        date: `2026-01-${String(i + 1).padStart(2, '0')}`,
        open: close - spread / 2,
        high: close + spread / 2,
        low: close - spread / 2,
        close,
        volume: 500000
    }));
}

function uptrendThenPullback() {
    // 220 sessions: steady uptrend, then a ~3% pullback from the swing high
    const closes = [];
    for (let i = 0; i < 214; i++) {
        closes.push(100 + i * 0.5);
    }
    const peak = closes[closes.length - 1];
    for (let i = 1; i <= 6; i++) {
        closes.push(peak * (1 - 0.03 * (i / 6)));
    }
    return makeCandles(closes, { spread: 1 });
}

describe('indicators', () => {
    test('sma returns null with insufficient data', () => {
        expect(sma([1, 2, 3], 20)).toBeNull();
        expect(sma([1, 2, 3, 4, 5], 5)).toBe(3);
    });

    test('ema returns null with insufficient data', () => {
        expect(ema([1, 2], 20)).toBeNull();
        expect(ema(Array(20).fill(10), 20)).toBeCloseTo(10, 5);
    });

    test('atr computes a positive value on trending data', () => {
        const candles = uptrendThenPullback();
        expect(atr(candles, 14)).toBeGreaterThan(0);
        expect(atr(makeCandles([1, 2]), 14)).toBeNull();
    });

    test('rsi is 50 for flat closes and 100 for a steady uptrend', () => {
        expect(rsi(makeCandles(Array(30).fill(100)), 14)).toBe(50);
        const rising = makeCandles(Array.from({ length: 30 }, (_, i) => 100 + i));
        expect(rsi(rising, 14)).toBe(100);
        expect(rsi(makeCandles([1, 2]), 14)).toBeNull();
    });

    test('swingHigh returns the max high of the window', () => {
        const candles = uptrendThenPullback();
        const maxHigh = Math.max(...candles.slice(-20).map(c => c.high));
        expect(swingHigh(candles, 20)).toBeCloseTo(maxHigh, 5);
    });

    test('classifyVolatility buckets by ATR%', () => {
        expect(classifyVolatility(1, 200)).toEqual({ pct: 0.5, cls: 'LOW' });
        expect(classifyVolatility(4, 200)).toEqual({ pct: 2, cls: 'MEDIUM' });
        expect(classifyVolatility(6, 200)).toEqual({ pct: 3, cls: 'HIGH' });
    });
});

describe('computeSetup', () => {
    test('flags BUY_ON_DIP on an uptrend with a 2-5% pullback', () => {
        const setup = computeSetup('NIFTYBEES', 'Nippon India ETF Nifty 50 BeES', uptrendThenPullback());
        expect(setup.signal).toBe('BUY_ON_DIP');
        expect(setup.rsi14).not.toBeNull();
        expect(setup.ema200).not.toBeNull();
        expect(setup.correction_pct).toBeGreaterThanOrEqual(2);
        expect(setup.correction_pct).toBeLessThanOrEqual(5);
        expect(setup.swing_high).toBeGreaterThan(setup.current_price);
        expect(setup.target_1_pct).toBe(3);
        expect(setup.target_2_pct).toBe(6);
        expect(setup.target_1_price).toBeCloseTo(setup.current_price * 1.03, 1);
        expect(setup.target_2_price).toBeCloseTo(setup.current_price * 1.06, 1);
        expect(setup.entry_level_2).toBeLessThanOrEqual(setup.entry_level_1);
        expect(setup.stop_loss).toBeLessThan(setup.entry_level_2);
        expect(setup.holding_sessions).toBe('5-15');
        expect(setup.reward_risk_ratio).toBeGreaterThan(0);
        expect(setup.trend_overview).toMatch(/EMA200|EMA20/);
        expect(setup.setup_reason.length).toBeGreaterThan(0);
    });

    test('flags AVOID when price breaks below EMA200', () => {
        const candles = uptrendThenPullback();
        const last = candles[candles.length - 1];
        candles.push({ ...last, close: 50, open: 50, high: 51, low: 49 });
        const setup = computeSetup('NIFTYBEES', null, candles);
        expect(setup.signal).toBe('AVOID');
    });

    test('flags AVOID on HIGH volatility', () => {
        // 6% daily swings -> ATR% > 2.5
        const closes = Array.from({ length: 220 }, (_, i) => 100 + Math.sin(i) * 6);
        const setup = computeSetup('METAL', null, makeCandles(closes, { spread: 12 }));
        expect(setup.volatility_class).toBe('HIGH');
        expect(setup.signal).toBe('AVOID');
    });

    test('survives insufficient history without crashing', () => {
        const setup = computeSetup('GOLDBEES', null, makeCandles([1, 2, 3, 4, 5, 6, 7, 8]));
        expect(setup.atr14).toBeNull();
        expect(setup.notes).toMatch(/Insufficient history/);
    });

    test('uses fallback name for unknown symbols', () => {
        const setup = computeSetup('NIFTYBEES', null, uptrendThenPullback());
        expect(setup.name).toBe('Nippon India ETF Nifty 50 BeES');
    });
});

describe('top picks', () => {
    test('ranks BUY_ON_DIP setups and emits news placeholders', () => {
        const candles = uptrendThenPullback();
        const a = computeSetup('NIFTYBEES', null, candles);
        const b = computeSetup('BANKBEES', null, candles);
        const c = computeSetup('GOLDBEES', null, candles);
        const d = computeSetup('ITBEES', null, candles);
        const picks = selectTopPicks([a, b, c, d]);

        expect(picks.length).toBeLessThanOrEqual(3);
        expect(picks.length).toBeGreaterThan(0);
        expect(picks.map(p => p.rank)).toEqual([1, 2, 3].slice(0, picks.length));
        picks.forEach(p => {
            expect(p.news_summary).toBeNull();
            expect(p.news_sources).toEqual([]);
            expect(p.impact_rating).toBeNull();
            expect(p.impact_score).toBeNull();
            expect(p.swing_probability_3m).toBeNull();
            expect(p.news_checked_at).toBeNull();
            expect(p.execution_advice).toMatch(/Buy 50% at ₹/);
        });
        const scores = picks.map(p => scoreSetup(p));
        expect([...scores].sort((x, y) => y - x)).toEqual(scores);
    });

    test('ignores non-BUY setups in ranking', () => {
        const candles = uptrendThenPullback();
        const good = computeSetup('NIFTYBEES', null, candles);
        const broken = computeSetup('GOLDBEES', null, candles);
        broken.signal = 'WAIT';
        const picks = selectTopPicks([broken, good]);
        expect(picks.length).toBe(1);
        expect(picks[0].symbol).toBe('NIFTYBEES');
    });
});
