const fs = require('fs');
const path = require('path');
const { readJsonFile, isFileAccessible, ensureDir } = require('./lib/jsonUtils');
const logger = require('./lib/logger');

const today = new Date().toISOString().split('T')[0];
const reportDate = today;

const DAILY_DIR = path.join(__dirname, '../reports', reportDate);
const RAW_DIR = path.join(DAILY_DIR, 'raw_data');
const MARGIN_SNAPSHOT = path.join(RAW_DIR, `${reportDate}_kite_margins.json`);

ensureDir(DAILY_DIR);
ensureDir(RAW_DIR);

// First, find any stray JSON files in reports/ and move them to RAW_DIR
const REPORTS_DIR = path.join(__dirname, '../reports');
fs.readdirSync(REPORTS_DIR).forEach(file => {
    if (file.endsWith('.json') && file.startsWith(reportDate)) {
        const oldPath = path.join(REPORTS_DIR, file);
        const newPath = path.join(RAW_DIR, file);
        try {
            fs.renameSync(oldPath, newPath);
            logger.info(`Moved ${file} to raw_data/`);
        } catch (e) {
            logger.error(`Failed to move ${file}: ${e.message}`);
        }
    }
});

function readRawJSON(filename) {
    try {
        const filePath = path.join(RAW_DIR, filename);
        if (fs.existsSync(filePath)) {
            return JSON.parse(fs.readFileSync(filePath, 'utf8'));
        }
        return null;
    } catch (err) {
        logger.warn(`Could not read ${filename}: ${err.message}`);
        return null;
    }
}

function readAvailableMargin() {
    try {
        if (fs.existsSync(MARGIN_SNAPSHOT)) {
            const snapshot = JSON.parse(fs.readFileSync(MARGIN_SNAPSHOT, 'utf8'));
            return snapshot?.equity?.available?.live_balance ?? snapshot?.equity?.net ?? 0;
        }
    } catch (err) {
        logger.warn(`Could not read margin snapshot: ${err.message}`);
    }
    // Fallback: try portfolioData first, then config
    return portfolioData?.available_margin ?? config.portfolio.defaultAvailableMargin ?? 0;
}

const portfolioData  = readRawJSON(`${reportDate}_portfolio_snapshot.json`);
const valueData      = readRawJSON(`${reportDate}_value_screen.json`);
const gttData        = readRawJSON(`${reportDate}_gtt_audit.json`);
const commodityData  = readRawJSON(`${reportDate}_commodity_opportunities.json`);
const etfData        = readRawJSON(`${reportDate}_etf_swing_opportunities.json`);
const oppData        = readRawJSON(`${reportDate}_opportunities.json`);
const newsOppData    = readRawJSON(`${reportDate}_news_opportunities.json`) || {};

let md = `# KiteMCP Daily Report — ${reportDate}\n\n`;

// 1. Immediate Actions
md += '## ⚠️ Immediate Actions Required\n\n';
let actionsFound = false;

if (gttData?.unprotected_holdings?.length > 0) {
    actionsFound = true;
    md += '### Unprotected Holdings (No GTT)\n';
    gttData.unprotected_holdings.forEach(h => {
        md += `- **${h.symbol}**: Needs stop-loss GTT. CMP: ₹${h.current_price}\n`;
    });
    md += '\n';
}

if (valueData?.stocks) {
    const deepDiscounts = valueData.stocks.filter(s => (s.margin_of_safety_pct || s.margin_of_safety || 0) > 25);
    if (deepDiscounts.length > 0) {
        actionsFound = true;
        md += '### 🔴 Deep Discount Alerts (MoS > 25%)\n';
        deepDiscounts.forEach(s => {
            const mos = s.margin_of_safety_pct || s.margin_of_safety || 0;
            md += `- **${s.symbol}**: CMP ₹${s.current_price} vs IV ₹${s.intrinsic_value_avg || s.intrinsic_value}. Discount: ${mos.toFixed(1)}%. Action: ${s.action_signal || 'ACCUMULATE'}\n`;
        });
        md += '\n';
    }
    
    const overvalued = valueData.stocks.filter(s => {
        const iv = s.intrinsic_value_avg || s.intrinsic_value || 0;
        return iv > 0 && s.current_price > iv;
    });
    if (overvalued.length > 0) {
        actionsFound = true;
        md += '### ⚠️ Overvalued Holdings (Price > IV)\n';
        overvalued.forEach(s => {
            md += `- **${s.symbol}**: CMP ₹${s.current_price} vs IV ₹${s.intrinsic_value_avg || s.intrinsic_value}. Action: ${s.action_signal || 'TRIM/WATCH'}\n`;
        });
        md += '\n';
    }
}

if (!actionsFound) {
    md += '*No immediate critical actions required today.*\n\n';
}

// 2. Portfolio Snapshot
if (portfolioData) {
    // Calculate totals from holdings if not provided
    const holdings = portfolioData.holdings || [];
    const calculatedTotalValue = portfolioData.total_value ?? holdings.reduce((sum, h) => sum + ((h.value || h.current_value || 0) * (h.quantity || 1)), 0);
    const dayPnl = portfolioData.day_pnl ?? holdings.reduce((sum, h) => sum + ((h.current_price || h.last_price || 0) - (h.close_price || h.current_price || h.last_price || 0)) * (h.quantity || h.qty || 0), 0);
    const dayPnlPct = portfolioData.day_pnl_pct ?? (calculatedTotalValue ? (dayPnl / calculatedTotalValue) * 100 : 0);
    const totalPnl = portfolioData.total_pnl ?? holdings.reduce((sum, h) => sum + (h.pnl || 0), 0);
    const totalPnlPct = portfolioData.total_pnl_pct ?? (calculatedTotalValue ? (totalPnl / calculatedTotalValue) * 100 : 0);
    const availableMargin = readAvailableMargin();
    
    md += '## 📊 Portfolio Snapshot\n\n';
    md += `- **Total Value**: ₹${(calculatedTotalValue || 0).toLocaleString('en-IN')}\n`;
    md += `- **Day P&L**: ₹${(dayPnl || 0).toLocaleString('en-IN')} (${(dayPnlPct || 0).toFixed(2)}%)\n`;
    md += `- **Total P&L**: ₹${(totalPnl || 0).toLocaleString('en-IN')} (${(totalPnlPct || 0).toFixed(2)}%)\n`;
    md += `- **Available Cash/Margin**: ₹${(availableMargin || 0).toLocaleString('en-IN')}\n\n`;
    
    if (holdings.length > 0) {
        md += '### Holdings\n\n';
        md += '| Symbol | Qty | Avg Price | CMP | P&L % | Status |\n';
        md += '|--------|-----|-----------|-----|-------|--------|\n';
        holdings.forEach(h => {
            const pnlPct = h.pnl_percent || h.pnl_pct || 0;
            const status = pnlPct < -15 ? 'CRITICAL' : (pnlPct > 20 ? 'PROFIT' : 'HOLD');
            md += `| **${h.symbol}** | ${h.quantity || h.qty} | ₹${h.average_price || h.avg_price} | ₹${h.current_price || h.last_price} | ${pnlPct > 0 ? '+' : ''}${pnlPct.toFixed(2)}% | ${status} |\n`;
        });
        md += '\n';
    }
}

// 3. Intrinsic Value Screen
if (valueData && valueData.stocks) {
    md += '## 📈 Intrinsic Value Screen\n\n';
    md += '| Symbol | CMP | Intrinsic Value | Margin of Safety | Action |\n';
    md += '|--------|-----|-----------------|------------------|--------|\n';
    valueData.stocks.forEach(s => {
        const mos = s.margin_of_safety_pct || s.margin_of_safety || 0;
        const signal = mos > 40 ? '🔴 ACCUMULATE' : (mos > 25 ? '🟡 HOLD' : '🟢 WATCH/TRIM');
        md += `| **${s.symbol}** | ₹${s.current_price} | ₹${(s.intrinsic_value_avg || s.intrinsic_value || 0).toFixed(1)} | ${mos.toFixed(1)}% | ${s.action_signal || signal} |\n`;
    });
    md += '\n';
}

// 4. GTT Audit
if (gttData) {
    md += '## 🛡️ GTT Safety Audit\n\n';
    md += `- **Total GTTs Active**: ${gttData.total_gtts_active || 0}\n`;
    md += `- **Protected Holdings**: ${gttData.total_protected_holdings || (gttData.protected_holdings?.length || 0)} / ${portfolioData?.holdings?.length || 0}\n\n`;
    
    if (gttData.stale_gtts && gttData.stale_gtts.length > 0) {
        md += '### Stale GTTs (Need Update)\n';
        gttData.stale_gtts.forEach(g => {
            md += `- **${g.symbol}**: Trigger ₹${g.trigger_price} is too far from CMP ₹${g.current_price}\n`;
        });
        md += '\n';
    }
}

// 5. Market Opportunities
if (oppData && oppData.opportunities) {
    md += '## 💡 Web Scanned Opportunities\n\n';
    oppData.opportunities.forEach(o => {
        md += `### ${o.symbol} (${o.horizon})\n`;
        md += `- **CMP**: ₹${o.current_price}\n`;
        md += `- **Target**: ₹${o.target_price} (${o.upside_pct}% upside)\n`;
        md += `- **Catalyst**: ${o.catalyst}\n`;
        md += `- **Recommendation**: **${o.recommendation}**\n\n`;
    });
}

if (newsOppData && newsOppData.news) {
    md += '## 📰 News-Driven Opportunities\n\n';
    newsOppData.news.forEach(n => {
        md += `### ${n.symbol} - ${n.type}\n`;
        md += `- **Headline**: ${n.headline}\n`;
        md += `- **Impact**: ${n.impact_score}/10 (${n.sentiment})\n`;
        md += `- **Catalyst**: ${n.catalyst}\n`;
        md += `- **Action**: **${n.recommendation}**\n\n`;
    });
}

if (commodityData && commodityData.commodities) {
    md += '## 🛢️ Commodities\n\n';
    md += '| Commodity | Price | Change % | Trend | Action |\n';
    md += '|-----------|-------|----------|-------|--------|\n';
    commodityData.commodities.forEach(c => {
        md += `| **${c.symbol || c.commodity}** | ₹${c.price || c.current_price} | ${(c.change_percent || 0).toFixed(2)}% | ${c.trend} | ${c.recommendation || c.action || 'HOLD'} |\n`;
    });
    md += '\n';
}

// 6. ETF Swing Setups
if (etfData && Array.isArray(etfData.etfs) && etfData.etfs.length > 0) {
    md += '## 📊 ETF Swing Setups\n\n';
    const actionable = etfData.etfs.filter(e => e.signal === 'BUY_ON_DIP');
    const waiting = etfData.etfs.filter(e => e.signal === 'WAIT');
    const avoid = etfData.etfs.filter(e => e.signal === 'AVOID');
    const topPicks = Array.isArray(etfData.top_picks) ? etfData.top_picks : [];
    md += `- **Scan**: ${etfData.scan_status || 'LIVE'} · ${etfData.etfs.length} ETFs watched\n`;
    md += `- **Actionable (BUY_ON_DIP)**: ${actionable.length} · **WAIT**: ${waiting.length} · **AVOID**: ${avoid.length} · **Top Picks**: ${topPicks.length}\n\n`;
    if (etfData.strategy) {
        const strat = etfData.strategy;
        if (typeof strat === 'string') {
            md += `- **Strategy**: ${strat}\n\n`;
        } else {
            md += '**Strategy**: ';
            const parts = [];
            if (strat.target_1_pct) {parts.push(`T1 +${strat.target_1_pct}%`);}
            if (strat.target_2_pct) {parts.push(`T2 +${strat.target_2_pct}%`);}
            if (strat.max_drawdown_pct) {parts.push(`Max DD ${strat.max_drawdown_pct}%`);}
            if (strat.stop_rule) {parts.push(`Stop ${strat.stop_rule}`);}
            if (strat.risk_reward) {parts.push(`R:R ${strat.risk_reward}`);}
            if (strat.entry_rule) {parts.push(`Entry ${strat.entry_rule}`);}
            if (parts.length > 0) {md += parts.join(' · ');}
            if (strat.holding_period_sessions) {md += ` (hold ${strat.holding_period_sessions} sessions)`;}
            md += '\n\n';
        }
    }

    // Top picks — full mentor format (1-9)
    if (topPicks.length > 0) {
        md += '### 🏆 Top ETF Picks (Official-News Verified)\n\n';
        topPicks.forEach(p => {
            const newsStatus = p.news_summary
                ? `${p.impact_rating || 'NEUTRAL'} (${p.impact_score != null ? p.impact_score + '/10' : 'n/a'}) — ${p.news_summary}`
                : 'Not yet verified (Step 3.5 pending)';
            const sources = Array.isArray(p.news_sources) && p.news_sources.length > 0
                ? p.news_sources.join(', ')
                : 'none cited';
            const prob = p.swing_probability_3m || 'Not rated';
            md += `**#${p.rank} ${p.symbol}** — ${p.name || ''}\n`;
            md += `1. **CMP & Trend**: ₹${p.current_price} · ${p.trend_overview || '—'}\n`;
            md += `2. **Setup**: ${p.setup_reason || '—'}\n`;
            md += `3. **Entry**: L1 ₹${p.entry_level_1} (50%) · L2 ₹${p.entry_level_2} (50%)\n`;
            md += `4. **Targets & Timeline**: T1 ₹${p.target_1_price} (+${p.target_1_pct}%) · T2 ₹${p.target_2_price} (+${p.target_2_pct}%) · Hold ${p.holding_sessions || '5-15'} sessions\n`;
            md += `5. **Stop-Loss**: ₹${p.stop_loss}\n`;
            md += `6. **R:R & Execution**: ${p.reward_risk_ratio}:1 — ${p.execution_advice || ''}\n`;
            md += `7. **News & Impact**: ${newsStatus} (sources: ${sources})\n`;
            md += `8. **3-Month Probability**: ${prob}\n\n`;
        });
    }

    if (actionable.length > 0) {
        md += '### 🟢 Actionable Setups (BUY_ON_DIP)\n';
        md += '| ETF | CMP | RSI | Trend | Entry L1 | L2 | T1 (+3%) | T2 (+6%) | Stop | R:R | Sessions | Signal |\n';
        md += '|-----|-----|-----|-------|----------|----|----------|----------|------|-----|----------|--------|\n';
        actionable.forEach(e => {
            const trend = (e.trend_overview || '').split(' · ')[0] || '—';
            md += `| **${e.symbol}** | ₹${e.current_price} | ${e.rsi14 != null ? e.rsi14 : '—'} | ${trend} | ₹${e.entry_level_1} | ₹${e.entry_level_2} | ₹${e.target_1_price} | ₹${e.target_2_price} | ₹${e.stop_loss} | ${e.reward_risk_ratio} | ${e.holding_sessions || '5-15'} | ${e.signal} |\n`;
        });
        md += '\n';
    }

    if (waiting.length > 0) {
        md += '### 🟡 Waiting for Better Entry\n';
        md += '| ETF | CMP | RSI | Entry L1 | L2 | T1 (+3%) | T2 (+6%) | Stop | R:R | Signal |\n';
        md += '|-----|-----|-----|----------|----|----------|----------|------|-----|--------|\n';
        waiting.forEach(e => {
            md += `| **${e.symbol}** | ₹${e.current_price} | ${e.rsi14 != null ? e.rsi14 : '—'} | ₹${e.entry_level_1} | ₹${e.entry_level_2} | ₹${e.target_1_price} | ₹${e.target_2_price} | ₹${e.stop_loss} | ${e.reward_risk_ratio} | ${e.signal} |\n`;
        });
        md += '\n';
    }

    if (avoid.length > 0) {
        md += '### 🔴 Avoid\n';
        avoid.forEach(e => {
            md += `- **${e.symbol}**: ${e.notes || 'Downtrend or high volatility — no setup'}\n`;
        });
        md += '\n';
    }
}

md += '---\n*Report generated by KiteMCP Portfolio Intelligence*\n';

const outputPath = path.join(DAILY_DIR, `${reportDate}_daily_report.md`);
fs.writeFileSync(outputPath, md);
console.log(`✅ Master Markdown report saved to: ${outputPath}`);

// Copy to Latest
const latestPath = path.join(__dirname, '../reports', 'Latest_Report.md');
fs.copyFileSync(outputPath, latestPath);
console.log('✅ Shortcut updated: reports/Latest_Report.md');
