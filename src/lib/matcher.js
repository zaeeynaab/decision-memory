// Pure matching logic for Decision Memory. No Forge imports, so it can be unit-tested with node.

const STOPWORDS = new Set(
  (
    'a an the and or but if then else of to in on at by for with from into onto over under about as is are was were be been being ' +
    'it its this that these those there here we our us you your they their them he she his her i me my mine ' +
    'do does did done doing have has had having will would shall should can could may might must ' +
    'not no yes all any some each every more most less least very so too also just only than such ' +
    'what which who whom whose when where why how up down out off again further once ' +
    'use used using uses decide decided decision decisions team teams going go get got make made need needs ' +
    'please add new update issue ticket task story bug page doc docs via per etc eg ie'
  ).split(/\s+/)
);

/** Very light stemmer: enough to match "migrating"/"migrate"/"migration", "caches"/"cache". */
export function stem(word) {
  let w = word;
  if (w.length <= 4) return w;
  for (const suf of ['ations', 'ation', 'ings', 'ing', 'ers', 'ies', 'ied', 'es', 'ed', 'er', 's']) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) {
      w = w.slice(0, -suf.length);
      if (suf === 'ies' || suf === 'ied') w += 'y';
      break;
    }
  }
  if (w.endsWith('e') && w.length > 4) w = w.slice(0, -1);
  return w;
}

export function tokenize(text) {
  if (!text) return [];
  const raw = String(text)
    .toLowerCase()
    .replace(/<[^>]+>/g, ' ')
    .match(/[a-z0-9][a-z0-9+#]*(?:\.[a-z0-9]+)*/g);
  if (!raw) return [];
  const out = [];
  for (const t of raw) {
    if (t.length < 2 || STOPWORDS.has(t) || /^\d+$/.test(t)) continue;
    out.push(stem(t));
  }
  return out;
}

const OPTION_PATTERNS = [
  /\binstead of\s+([^.,;:\n()]+)/gi,
  /\brather than\s+([^.,;:\n()]+)/gi,
  /\bdecided against\s+([^.,;:\n()]+)/gi,
  /\breject(?:ed|ing)?\s+([^.,;:\n()]+)/gi,
  /\b(?:won't|will not|do not|don't|should not|shouldn't|must not|never)\s+(?:use|adopt|build|add|move to|migrate to|switch to|go with|support|introduce)\s+([^.,;:\n()]+)/gi,
  /\bnot\s+(?:using|adopting|moving to|migrating to|switching to|going with)\s+([^.,;:\n()]+)/gi,
  /\bno more\s+([^.,;:\n()]+)/gi,
  /\b(?:drop|dropping|deprecate|deprecating|sunset|sunsetting|remove|removing)\s+(?:support for\s+)?([^.,;:\n()]+)/gi,
];

/** Pull out the options a decision explicitly ruled out ("instead of X", "decided against X", ...). */
export function extractRejectedOptions(text) {
  if (!text) return [];
  const found = new Map();
  for (const re of OPTION_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const phrase = m[1]
        .replace(/\b(?:because|since|as|for|due|so|until|unless|and then|which|that)\b.*$/i, '')
        .trim()
        .split(/\s+/)
        .slice(0, 4)
        .join(' ')
        .replace(/[^\w+#.\s-]+$/g, '')
        .replace(/^(?:a|an|the|any|our)\s+/i, '')
        .trim();
      const toks = tokenize(phrase);
      if (toks.length === 0) continue;
      const key = toks.join(' ');
      if (!found.has(key)) found.set(key, phrase);
    }
  }
  return [...found.values()];
}

function decisionText(d) {
  return [d.title, d.title, d.decision, d.rationale, (d.tags || []).join(' ')].filter(Boolean).join(' ');
}

/** Inverse document frequency over the decision corpus (plus a floor so tiny corpora still work). */
function buildIdf(docsTokens) {
  const df = new Map();
  for (const toks of docsTokens) for (const t of new Set(toks)) df.set(t, (df.get(t) || 0) + 1);
  const n = Math.max(docsTokens.length, 1);
  return (t) => Math.log(1 + (n + 1) / ((df.get(t) || 0) + 0.5));
}

/**
 * Rank decisions against free text (an issue, a page, a question).
 * Returns [{ decision, score, kind: 'conflict'|'related', sharedTerms, conflictOption, reason }] sorted by relevance.
 */
export function matchDecisions(text, decisions, opts = {}) {
  const { minScore = 0.18, minShared = 2, limit = 5, includeInactive = false, detectConflicts = true } = opts;
  const pool = (decisions || []).filter((d) => includeInactive || !d.status || d.status === 'active');
  if (!text || pool.length === 0) return [];

  const qTokens = tokenize(text);
  const qSet = new Set(qTokens);
  if (qSet.size === 0) return [];
  const lowerText = ` ${String(text).toLowerCase().replace(/\s+/g, ' ')} `;

  const docsTokens = pool.map((d) => tokenize(decisionText(d)));
  const idf = buildIdf(docsTokens);

  const results = [];
  pool.forEach((d, i) => {
    const dSet = new Set(docsTokens[i]);
    const shared = [...dSet].filter((t) => qSet.has(t));
    const dWeight = [...dSet].reduce((s, t) => s + idf(t), 0) || 1;
    const qWeight = [...qSet].reduce((s, t) => s + idf(t), 0) || 1;
    const sWeight = shared.reduce((s, t) => s + idf(t), 0);
    let score = 0.6 * (sWeight / dWeight) + 0.4 * (sWeight / qWeight);

    // Conflict: the text brings back an option this decision ruled out.
    let conflictOption = null;
    const rejected = [...new Set([...(d.rejectedOptions || []), ...extractRejectedOptions(d.decision || '')])];
    for (const opt of detectConflicts ? rejected : []) {
      const optToks = tokenize(opt);
      if (optToks.length === 0) continue;
      const allPresent = optToks.every((t) => qSet.has(t));
      const literal = lowerText.includes(` ${opt.toLowerCase()}`);
      if (allPresent || literal) {
        conflictOption = opt;
        break;
      }
    }

    // A rejected option on its own is strong evidence; still require some topical link unless the option is specific.
    const optionIsSpecific = conflictOption && tokenize(conflictOption).some((t) => idf(t) > 1.0 && t.length > 3);
    const isConflict = Boolean(conflictOption) && (shared.length >= 1 || optionIsSpecific);
    if (isConflict) score = Math.max(score, 0.5) + 0.25;

    if (!isConflict && (score < minScore || shared.length < minShared)) return;

    results.push({
      decision: d,
      score: Math.round(Math.min(score, 1) * 100) / 100,
      kind: isConflict ? 'conflict' : 'related',
      sharedTerms: shared.slice(0, 8),
      conflictOption: isConflict ? conflictOption : null,
      reason: isConflict
        ? `Mentions "${conflictOption}", which ${d.id || 'this decision'} ruled out.`
        : `Shares key terms: ${shared.slice(0, 5).join(', ')}.`,
    });
  });

  results.sort((a, b) => (a.kind === b.kind ? b.score - a.score : a.kind === 'conflict' ? -1 : 1));
  return results.slice(0, limit);
}

/** Is a new decision basically the same as an existing one? Used to avoid duplicate log entries. */
export function findDuplicate(candidate, decisions) {
  const text = `${candidate.title || ''} ${candidate.decision || ''}`;
  const top = matchDecisions(text, decisions, { minScore: 0.6, minShared: 3, limit: 1, includeInactive: true, detectConflicts: false });
  return top.length && top[0].kind === 'related' ? top[0].decision : null;
}

function stripTags(html) {
  return String(html || '')
    .replace(/<(br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ');
}

/** Plain text from Confluence storage format, for the agent and for matching. */
export function storageToText(storage, maxLen = 4000) {
  return stripTags(storage)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, maxLen);
}

const SENTENCE_PATTERNS = [
  /(?:^|\n)\s*(?:decision|outcome|resolution|we agreed)\s*[:\-–]\s*([^\n]{8,300})/gi,
  /\b(?:we|the team|it was|we've|we have)\s+(?:have\s+)?(?:decided|agreed|chosen|chose)\s+(?:to|that|on|against)\s+([^\n.]{6,300})/gi,
];

/**
 * Find decisions written in a Confluence page.
 * Picks up native decision items (the "/decision" element) and plain-language statements.
 */
export function extractDecisionsFromStorage(storage) {
  const out = [];
  const seen = new Set();
  const push = (text, source) => {
    const clean = stripTags(text).replace(/\s+/g, ' ').trim();
    const key = tokenize(clean).join(' ');
    if (clean.length < 6 || !key || seen.has(key)) return;
    seen.add(key);
    out.push({ text: clean, source });
  };

  const s = String(storage || '');
  // Native decision items: <ac:adf-node type="decision-item"> ... <ac:adf-content>TEXT</ac:adf-content>
  const itemRe = /<ac:adf-node[^>]*type="decision-item"[^>]*>([\s\S]*?)<\/ac:adf-node>/gi;
  let m;
  while ((m = itemRe.exec(s))) {
    const state = /<ac:adf-attribute key="state">([^<]*)</i.exec(m[1]);
    if (state && state[1] && state[1].toUpperCase() !== 'DECIDED') continue;
    const content = /<ac:adf-content>([\s\S]*?)<\/ac:adf-content>/i.exec(m[1]);
    push(content ? content[1] : m[1], 'decision-item');
  }

  // Plain-language statements in the remaining text (skip anything inside the ADF fallback copy).
  const text = storageToText(s.replace(/<ac:adf-fallback>[\s\S]*?<\/ac:adf-fallback>/gi, ' '), 20000);
  for (const re of SENTENCE_PATTERNS) {
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      const full = m[0].replace(/^\s*(?:decision|outcome|resolution|we agreed)\s*[:\-–]\s*/i, '').trim();
      push(full, 'statement');
    }
  }
  return out;
}

/** Short title from a decision sentence. */
export function titleFrom(text, maxWords = 9) {
  const words = String(text || '')
    .replace(/^(?:we|the team)\s+(?:have\s+)?(?:decided|agreed)\s+against\s+(?:(?:a|an|the|any)\s+)?/i, 'No ')
    .replace(/^(?:we|the team)\s+(?:have\s+)?(?:decided|agreed|chose|chosen)\s+(?:to|that|on)\s+/i, '')
    .replace(/\s+because\b.*$/i, '')
    .replace(/,?\s+(?:instead of|rather than)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ');
  const t = words.slice(0, maxWords).join(' ').replace(/[.,;:]+$/, '');
  const titled = t.charAt(0).toUpperCase() + t.slice(1);
  return words.length > maxWords ? `${titled}…` : titled;
}

/** Split "X because Y" / "X; Y" into the decision and its reason. */
export function splitRationale(text) {
  const t = String(text || '').trim();
  const m = /^(.*?)(?:,?\s+(?:because|since|as)\s+|;\s+|\s+[-–—]\s+)(.{8,})$/i.exec(t);
  if (!m || m[1].length < 8) return { decision: t, rationale: '' };
  const reason = m[2].replace(/[.\s]+$/, '');
  return { decision: t, rationale: reason.charAt(0).toUpperCase() + reason.slice(1) + '.' };
}
