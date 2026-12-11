'use strict';

/**
 * Detects whether a natural-language request asks to change data, and which
 * statement it maps to. Deterministic on purpose: the decision decides whether
 * the request enters the approval workflow, so it must not depend on an LLM.
 *
 * Only the leading verb counts ("Update the age of employee 3 ..."), after
 * polite openers such as "please" or "can you". Questions that merely mention
 * a verb ("How many employees were updated last month?") stay reads.
 */

const OPENERS = [
  'please', 'kindly', 'can you', 'could you', 'would you', 'will you',
  'i want to', 'i would like to', "i'd like to", 'i need to', 'we need to',
  'i want you to', 'help me', 'go ahead and', 'lets', "let's"
];

const VERBS = {
  UPDATE: ['update', 'change', 'set', 'modify', 'edit', 'correct', 'rename', 'increase', 'decrease',
    'raise', 'reduce', 'mark', 'assign', 'reassign', 'move', 'transfer', 'promote', 'replace', 'adjust', 'make'],
  DELETE: ['delete', 'remove', 'erase', 'drop', 'purge', 'clear'],
  INSERT: ['insert', 'add', 'create', 'register', 'enroll', 'enrol', 'record', 'onboard']
};

const VERB_TO_OPERATION = new Map(
  Object.entries(VERBS).flatMap(([operation, verbs]) => verbs.map((verb) => [verb, operation]))
);

function stripOpeners(text) {
  let rest = text;
  let changed = true;
  while (changed) {
    changed = false;
    for (const opener of OPENERS) {
      if (rest === opener || rest.startsWith(`${opener} `)) {
        rest = rest.slice(opener.length).trim();
        changed = true;
      }
    }
  }
  return rest;
}

function detectWriteIntent(question) {
  const text = String(question || '').toLowerCase().replace(/[^a-z0-9'\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const rest = stripOpeners(text);
  const verb = rest.split(' ')[0] || '';
  const operation = VERB_TO_OPERATION.get(verb) || null;
  // "make a list", "add up", "show and remove"... keep the obvious read phrasings out.
  const readPhrase = /^(make|create|record) (a |an )?(list|report|chart|summary|table|graph)\b/.test(rest)
    || /^add up\b/.test(rest);
  if (!operation || readPhrase) {
    return { isWrite: false, operation: 'SELECT', verb: verb || null, reason: 'No data-changing verb leads the request.' };
  }
  return {
    isWrite: true,
    operation,
    verb,
    reason: `The request starts with "${verb}", which asks to ${operation === 'INSERT' ? 'add' : operation.toLowerCase()} data.`
  };
}

module.exports = { detectWriteIntent, VERBS };
