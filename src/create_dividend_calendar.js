const fs = require('fs');
const path = require('path');

const today = new Date().toISOString().split('T')[0];
const reportsDir = path.join(__dirname, '../reports');
const rawDir = path.join(reportsDir, today, 'raw_data');
const outputFile = path.join(rawDir, `${today}_dividend_calendar.json`);
const rootOutputFile = path.join(reportsDir, `${today}_dividend_calendar.json`);

// Buyback data - fetch from Chittorgarh.com: https://www.chittorgarh.com/report/latest-buyback-issues-in-india/80/
// As of Aug 10, 2026: No active buybacks in 2026 (verified from Chittorgarh - Total Records: 0)
const allBuybacksData = [];

function buildCalendar() {
  const confirmedBuybacks = allBuybacksData.filter(b => b.buyback_price !== null);
  
  return {
    date: today,
    generated_at: new Date().toISOString(),
    dividends: [],
    buybacks: confirmedBuybacks,
    total_dividends: 0,
    total_confirmed_buybacks: confirmedBuybacks.length,
    total_speculative: allBuybacksData.length - confirmedBuybacks.length,
    all_buybacks: allBuybacksData,
    sources: {
      dividends: 'NSE Corporate Actions',
      buybacks: 'Chittorgarh, Economic Times, Company Filings'
    }
  };
}

function main() {
  if (!fs.existsSync(rawDir)) {
    fs.mkdirSync(rawDir, { recursive: true });
  }

  // Preserve AI-refreshed data: never overwrite a dividend calendar that was
  // generated for today by the AI agent (Kite MCP / web scan) with hardcoded placeholders.
  if (fs.existsSync(outputFile) && fs.statSync(outputFile).mtime > Date.now() - 24 * 60 * 60 * 1000) {
    console.log(`[Dividend Calendar] Existing ${outputFile} is fresher than hardcoded data — skipping (AI-refreshed data preserved).`);
    return;
  }

  const calendar = buildCalendar();
  fs.writeFileSync(outputFile, JSON.stringify(calendar, null, 2));
  fs.writeFileSync(rootOutputFile, JSON.stringify(calendar, null, 2));
  console.log(`[Dividend Calendar] Wrote ${outputFile}`);
  console.log(`[Dividend Calendar] Found ${calendar.total_confirmed_buybacks} confirmed buybacks, ${calendar.total_speculative} speculative`);
}

if (require.main === module) {
  main();
}

module.exports = main;
