// Finds passwords and keys in what is about to be committed or pushed, by fixed rules. Only forms that are hardly ever
// anything else are named here, since a find stops the commit. A find never holds the secret itself.
const KINDS = [
  ['a private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/],
  ['an AWS access key', /\b(?:AKIA|ASIA)(?![A-Z0-9]{9}EXAMPLE)[A-Z0-9]{16}\b/],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})/],
  ['a GitLab token', /\bglpat-[\w-]{20,}/],
  ['an API key of an AI provider', /\bsk-(?:(?:ant|proj|svcacct|admin|or-v1)-[\w-]{20,}|[A-Za-z0-9]{32,})/],
  ['a Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{10,}|hooks\.slack\.com\/services\/T\w+\/B\w+\/\w+/],
  ['a Google key', /\bAIza[\w-]{35}|\bGOCSPX-[\w-]{20,}/],
  ['a Stripe live key', /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ['an npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['an Azure storage key', /\bAccountKey=[A-Za-z0-9+/]{80,}={0,2}/],
];
const FILE = /(?:^|\/)(?:\.env(?:\.(?!example$|sample$|template$|dist$)[^/]+)?|\.netrc|\.pgpass|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:p12|pfx|jks|keystore))$/i;

export const secretFiles = names => names.filter(n => FILE.test(n)).map(n => `${n}: a file that usually holds secrets`);
const inLine = (text, where) => { const kind = KINDS.find(([, form]) => form.test(text))?.[0]; return kind ? [`${where}: ${kind}`] : []; };
export const secretsInText = (name, text) => text.split('\n').flatMap((l, i) => inLine(l, `${name}, line ${i + 1}`));

// The lines a diff adds. A row `commit <id>` before a file's part names the commit it is in.
export function secretsInDiff(diff) {
  const out = [];
  let commit = '', file = '', line = 0, adds = 0, takes = 0;
  for (const row of diff.split('\n')) {
    if (adds > 0 || takes > 0) { // counted, since an added line can look like a header
      if (row[0] === '+') { out.push(...inLine(row.slice(1), `${file}, line ${line}${commit && `, in commit ${commit}`}`)); line++; adds--; }
      else if (row[0] === '-') takes--;
      else if (row[0] !== '\\') { line++; adds--; takes--; }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
    if (hunk) [takes, line, adds] = [+(hunk[1] ?? 1), +hunk[2], +(hunk[3] ?? 1)];
    else if (row.startsWith('+++ ')) file = row.slice(4).replace(/\t$/, '').replace(/^("?)b\//, '$1');
    else if (row.startsWith('commit ')) commit = row.slice(7);
  }
  return out;
}
