function selectCypressBrowser(info, requested = 'auto') {
  const available = new Set([...info.replace(/\u001b\[[0-9;]*m/g, '').matchAll(/Name:\s*(chrome|edge)\b/gi)].map(match => match[1].toLowerCase()));
  if (!['auto', 'chrome', 'edge', 'electron'].includes(requested)) throw new Error(`Unknown Cypress browser: ${requested}`);
  if (requested === 'edge') {
    if (!available.has('edge')) throw new Error('Edge coverage was requested, but browser preflight did not find Edge.');
    return 'edge';
  }
  if (requested === 'electron') return 'electron';
  return available.has('chrome') ? 'chrome' : 'electron';
}
module.exports = { selectCypressBrowser };
