const fs = require('fs');
const path = require('path');

/**
 * create_risk_assessment.js — Portfolio Risk Assessment (GATE 10)
 *
 * Reads the daily portfolio snapshot + GTT audit and produces a
 * risk_assessment.json with holding/sector concentration, GTT
 * protection, loss exposure, VaR/stress checks and a 0-100 score.
 *
 * Spec: prompts/risk_assessment.md
 * Output: reports/YYYY-MM-DD/raw_data/YYYY-MM-DD_risk_assessment.json
 */

const TODAY = new Date().toISOString().split('T')[0];
const REPORTS_DIR = path.join(__dirname, '../reports');
const DAILY_DIR = path.join(REPORTS_DIR, TODAY);
const RAW_DIR = path.join(DAILY_DIR, 'raw_data');

function resolveFile(filename) {
  const candidates = [
    path.join(RAW_DIR, filename),
    path.join(DAILY_DIR, filename),
    path.join(REPORTS_DIR, filename)
  ];
  return candidates.find(p => fs.existsSync(p)) || null;
}

function readJSON(filename) {
  const p = resolveFile(filename);
  if (!p) {return null;}
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    console.error(`⚠️  Could not parse ${filename}: ${e.message}`);
    return null;
  }
}

const snapshot = readJSON(`${TODAY}_portfolio_snapshot.json`);
const gttAudit = readJSON(`${TODAY}_gtt_audit.json`);

const holdings = snapshot?.holdings || [];
const totalValue = snapshot?.total_value ?? snapshot?.total_market_value ?? holdings.reduce((s, h) => s + (h.market_value || (h.current_price * h.quantity) || 0), 0);

// ─── Step 2: Holding concentration ──────────────────────────────────────────
const holdingConcentration = holdings.map(h => {
  const value = h.market_value || (h.current_price || 0) * (h.quantity || 0);
  const weight = totalValue > 0 ? (value / totalValue) * 100 : 0;
  let status = 'OK';
  let action = null;
  if (weight > 25) { status = 'HIGH'; action = 'Consider reducing to <20%'; }
  else if (weight > 15) { status = 'MEDIUM'; action = 'Consider trimming toward 10-12%'; }
  return {
    symbol: h.symbol,
    weight_pct: Number(weight.toFixed(1)),
    status,
    action
  };
});

// ─── Step 3: Sector concentration ───────────────────────────────────────────
const sectorMap = {};
holdings.forEach(h => {
  const sector = h.sector || 'Diversified';
  const value = h.market_value || (h.current_price || 0) * (h.quantity || 0);
  if (!sectorMap[sector]) {sectorMap[sector] = { value: 0, symbols: [] };}
  sectorMap[sector].value += value;
  sectorMap[sector].symbols.push(h.symbol);
});

const sectorConcentration = Object.entries(sectorMap).map(([sector, d]) => {
  const weight = totalValue > 0 ? (d.value / totalValue) * 100 : 0;
  let status = 'OK';
  if (weight > 40) {status = 'OVERWEIGHT';}
  else if (weight > 25) {status = 'WATCH';}
  return {
    sector,
    weight_pct: Number(weight.toFixed(1)),
    holdings: d.symbols,
    status
  };
}).sort((a, b) => b.weight_pct - a.weight_pct);

// ─── Step 4: GTT protection ────────────────────────────────────────────────
const protectedSymbols = new Set((gttAudit?.protected_holdings || []).map(h => h.symbol));
const unprotected = holdings.filter(h => !protectedSymbols.has(h.symbol));
const protectedCount = holdings.length - unprotected.length;
const protectionRate = holdings.length > 0 ? (protectedCount / holdings.length) * 100 : 0;

const gttProtection = {
  total_holdings: holdings.length,
  protected: protectedCount,
  unprotected: unprotected.length,
  protection_rate_pct: Number(protectionRate.toFixed(1)),
  status: protectionRate >= 80 ? 'GOOD' : (protectionRate >= 50 ? 'WATCH' : 'CRITICAL')
};

// ─── Step 5: Loss exposure ──────────────────────────────────────────────────
const taxLossCandidates = holdings.filter(h => (h.pnl_percent || 0) < -10);
const largeLosses = holdings.filter(h => (h.pnl_percent || 0) < -15);
const totalUnrealizedLoss = holdings.reduce((s, h) => s + Math.min(0, h.pnl || 0), 0);
const lossExposure = {
  tax_loss_candidates: taxLossCandidates.length,
  large_losses: largeLosses.length,
  total_unrealized_loss: Number(totalUnrealizedLoss.toFixed(2)),
  status: largeLosses.length > 1 ? 'CRITICAL' : (taxLossCandidates.length > 2 ? 'REVIEW' : 'OK')
};

// ─── Step 6: VaR & stress tests ─────────────────────────────────────────────
// 1-day 95% VaR using a default portfolio vol (1.2% daily) when no vol data exists
const DAILY_VOL = 0.012;
const var95 = totalValue * DAILY_VOL * 1.65;
const stressTests = [
  {
    scenario: 'Nifty -20%',
    estimated_impact_pct: -16,
    estimated_impact: Number((totalValue * -0.16).toFixed(2))
  },
  {
    scenario: 'Top sector -30%',
    estimated_impact_pct: sectorConcentration[0] ? -(sectorConcentration[0].weight_pct * 0.3) : 0,
    estimated_impact: sectorConcentration[0] ? Number((-totalValue * sectorConcentration[0].weight_pct * 0.3 / 100).toFixed(2)) : 0
  },
  {
    scenario: 'Largest position -50%',
    estimated_impact_pct: holdingConcentration[0] ? -(holdingConcentration[0].weight_pct * 0.5) : 0,
    estimated_impact: holdingConcentration[0] ? Number((-totalValue * holdingConcentration[0].weight_pct * 0.5 / 100).toFixed(2)) : 0
  }
];

const cashReservePct = snapshot?.available_margin && totalValue > 0
  ? ((snapshot.available_margin / (totalValue + snapshot.available_margin)) * 100)
  : 0;

// ─── Step 7: Risk score ─────────────────────────────────────────────────────
let riskScore = 0;
holdingConcentration.forEach(h => { if (h.status === 'HIGH') {riskScore += 25;} });
sectorConcentration.forEach(s => { if (s.status === 'OVERWEIGHT') {riskScore += 25;} });
unprotected.forEach(() => { riskScore += 15; });
largeLosses.forEach(() => { riskScore += 10; });
taxLossCandidates.forEach(() => { riskScore += 5; });
if (cashReservePct < 10) {riskScore += 20;}

riskScore = Math.min(100, riskScore);
let riskLabel = 'LOW';
if (riskScore > 80) {riskLabel = 'CRITICAL';}
else if (riskScore > 60) {riskLabel = 'HIGH';}
else if (riskScore > 30) {riskLabel = 'MEDIUM';}

// ─── Warnings & rebalancing suggestions ─────────────────────────────────────
const warnings = [];
const rebalancingSuggestions = [];

if (protectionRate < 100) {
  warnings.push(`${unprotected.length} holdings without GTT protection (${protectionRate.toFixed(0)}% covered)`);
  rebalancingSuggestions.push({
    action: 'PLACE GTT',
    symbols: unprotected.map(h => h.symbol),
    priority: protectionRate < 50 ? 'HIGH' : 'MEDIUM'
  });
}
holdingConcentration.filter(h => h.status === 'HIGH').forEach(h => {
  warnings.push(`${h.symbol} at ${h.weight_pct}% portfolio weight (>25%)`);
  rebalancingSuggestions.push({
    action: 'REBALANCE',
    reason: `${h.symbol} overweight`,
    suggestion: 'Trim to <20%'
  });
});
sectorConcentration.filter(s => s.status !== 'OK').forEach(s => {
  warnings.push(`${s.sector} sector at ${s.weight_pct}% (${s.status})`);
});
if (taxLossCandidates.length > 2) {warnings.push(`${taxLossCandidates.length} tax-loss harvesting candidates`);}
if (largeLosses.length > 1) {warnings.push(`${largeLosses.length} holdings with losses >15%`);}
if (cashReservePct < 10) {warnings.push(`Cash reserve at ${cashReservePct.toFixed(1)}% (<10% threshold)`);}

// ─── Output ─────────────────────────────────────────────────────────────────
const result = {
  date: TODAY,
  generated_at: new Date().toISOString(),
  risk_score: riskScore,
  risk_label: riskLabel,
  total_value: Number(totalValue.toFixed(2)),
  holding_concentration: holdingConcentration,
  sector_concentration: sectorConcentration,
  gtt_protection: gttProtection,
  loss_exposure: lossExposure,
  var_95_1day: Number(var95.toFixed(2)),
  stress_tests: stressTests,
  cash_reserve_pct: Number(cashReservePct.toFixed(1)),
  warnings,
  rebalancing_suggestions: rebalancingSuggestions
};

const outputDir = fs.existsSync(RAW_DIR) ? RAW_DIR : DAILY_DIR;
const outputPath = path.join(outputDir, `${TODAY}_risk_assessment.json`);
fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));

console.log(`\n📊 Risk Assessment — ${TODAY}`);
console.log(`   Score: ${riskScore}/100 (${riskLabel})`);
console.log(`   Portfolio Value: ₹${totalValue.toLocaleString('en-IN')}`);
console.log(`   GTT Protection: ${protectedCount}/${holdings.length} holdings (${protectionRate.toFixed(0)}%)`);
console.log(`   Unprotected: ${unprotected.map(h => h.symbol).join(', ') || 'none'}`);
console.log(`   Warnings: ${warnings.length} | Rebalance suggestions: ${rebalancingSuggestions.length}`);
console.log(`✅ Saved to: ${outputPath}`);
