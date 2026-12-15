// Les rapports appartiennent au CLI du profil. Aucun appel HTTP ni lecture
// d'un fichier d'authentification, même quand les compteurs sont absents.
const { usageData } = require('./chat-probe');

function report(tool, input) {
  const rows = [];
  function add(name, percent, reset) {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return;
    const date = typeof reset === 'string' ? Date.parse(reset) : reset * 1000;
    rows.push({ name, percent, reset: Number.isSafeInteger(date) && date > 0 && date < 8640000000000000 ? date : null });
  }
  if (tool === 'claude') {
    const limits = input?.rate_limits?.limits;
    if (Array.isArray(limits)) for (const row of limits.slice(0,20)) {
      if (row?.kind === 'session') add('5 h',row.percent,row.resets_at);
      if (row?.kind === 'weekly_all') add('7 jours',row.percent,row.resets_at);
      if (row?.kind === 'weekly_scoped') {
        const scope = row.scope?.model?.display_name || row.scope?.surface?.display_name;
        if (typeof scope === 'string') add('7 j · ' + scope.slice(0,40),row.percent,row.resets_at);
      }
    }
  } else {
    const limits = input?.rateLimitsByLimitId?.codex || input?.rateLimits;
    for (const row of [limits?.primary, limits?.secondary]) {
      const mins = row?.windowDurationMins;
      if (!Number.isSafeInteger(mins) || mins <= 0) continue;
      const name = mins === 10080 ? '7 jours' : mins % 60 === 0 ? mins/60 + ' h' : mins + ' min';
      add(name,row.usedPercent,row.resetsAt);
    }
  }
  return { rows, at: Date.now() };
}

// Le nombre de jetons d'un tour est distinct du pourcentage du forfait.
function tokenCount(tool, usage) {
  const input = usage?.input_tokens, output = usage?.output_tokens;
  if (![input,output].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  const total = input + output + (tool === 'claude'
    ? (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0) : 0);
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}

async function readUsage(ctx, start) {
  return report(ctx.tool,await usageData(ctx,start));
}

module.exports = { readUsage, report, tokenCount };
