// Liest .env in process.env, ohne etwas auszugeben.
import fs from 'node:fs';
if (fs.existsSync('.env')) for (const z of fs.readFileSync('.env', 'utf8').split('\n')) {
  const m = z.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
// US-Dollar pro Million Tokens (Eingabe, Ausgabe)
const PREISE = { 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'claude-opus-5-5': [4, 20] };
export function kosten(modell, usage) {
  const [ein, aus] = PREISE[Object.keys(PREISE).find((k) => modell.startsWith(k))] || [0, 0];
  return ((usage.input_tokens + (usage.cache_read_input_tokens || 0)) * ein + usage.output_tokens * aus) / 1e6;
}
