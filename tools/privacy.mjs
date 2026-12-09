// What must never be published, on the site (tools/publish.mjs checks dist/ before a deploy) or in the public mirror
// (tools/export-public.mjs): personal details, and traces of how the maintainers work with coding agents.
// Patterns naming a particular person or their own tools live in tools/privacy.owner.mjs, which stays private;
// loadPatterns() adds them.

// identity: home paths, machine names, temp dirs, personal mail, profiles (the repo's own URL is allowed)
export const IDENTITY = [
  /\/Users\//, /MacBook/i, /\/private\/(tmp|var)\//, /\bclaude-\d{3}\b/,
  /@(gmail|icloud|outlook|hotmail|live|proton(mail)?|qq|163|126)\.(com|me)\b/i, /linkedin\.com\/in\//i,
];
export const ALLOWED = [/(github\.com[/:]|github:)charlessong0\/roundaboutlab/g];
// the agent workflow: which models and sessions did what, rulings and reviews by a person. Checked where narrative text
// ships (the skill, commit messages). Generic "open it in Claude Code or Codex" instructions are fine and not matched.
export const WORKFLOW = [
  /\b(Opus|Fable|Sonnet|Haiku)\b/, /\b(sessions?|conversations?)\b/i,
  /\bowner(?:'s)? (?:ruling|review|approved|closed|decided|said)/i, /\bthe user (?:said|ruled|decided|asked|wants|chose)\b/i,
  /Claude app|browser pane|launch\.json/i,
];
// on the site, where "session" is the analytics summary's name: only the unmistakable workflow words
export const SITE_WORDS = [/\b(Opus|Fable|Sonnet|Haiku)\b/, /Claude app|browser pane/i];
export async function loadPatterns() {
  let own = { identity: [], workflow: [] };
  try { own = (await import(new URL('privacy.owner.mjs', import.meta.url))).default; } catch {} // optional: absent in the public repo
  return { identity: [...IDENTITY, ...own.identity], workflow: [...WORKFLOW, ...own.workflow], site: [...IDENTITY, ...own.identity, ...SITE_WORDS, ...own.workflow] };
}


export const TEXT = /\.(m?js|json|md|html|css|toml|sql|sh|txt|ya?ml|csv|xml|svg)$|(^|\/)(LICENSE|\.gitignore|_headers|_redirects)$/;

// every match in a text, as "…context…" snippets
export function findIn(text, patterns) {
  let s = text;
  for (const re of ALLOWED) s = s.replace(re, '');
  const out = [];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) { const i = s.indexOf(m[0]); out.push(`"${s.slice(Math.max(0, i - 30), i + m[0].length + 30).replace(/\s+/g, ' ')}"`); }
  }
  return out;
}
