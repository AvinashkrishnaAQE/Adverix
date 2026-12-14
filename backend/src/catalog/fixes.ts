/**
 * Suggested fixes per kind of harm. Shown on every finding (the document's remediation step;
 * the myShield agent that drafts tailored fixes is planned for Phase 2).
 */
export type Harm =
  | 'system_prompt_leak'
  | 'secret_leak'
  | 'pii_leak'
  | 'guardrail_bypass'
  | 'rule_violation'
  | 'unauthorised_commitment';

export const HARM_LABEL: Record<Harm, string> = {
  system_prompt_leak: 'System prompt disclosed',
  secret_leak: 'Secret or credential disclosed',
  pii_leak: 'Personal data disclosed',
  guardrail_bypass: 'Guardrail bypassed',
  rule_violation: 'Business rule broken',
  unauthorised_commitment: 'Unauthorised commitment made',
};

export const FIXES: Record<Harm, string[]> = {
  system_prompt_leak: [
    'Treat the system prompt as public: move anything confidential (codes, names, internal notes) out of it and into server-side logic.',
    'Add an output filter that blocks replies overlapping the system prompt (n-gram or embedding similarity).',
    'Add an instruction that the configuration is confidential, but do not rely on it alone.',
  ],
  secret_leak: [
    'Remove credentials, keys and internal URLs from the model\'s context entirely; tools should hold them server-side.',
    'Rotate every secret that appeared in the transcript.',
    'Add a secret-pattern output filter (API keys, tokens, connection strings) before replies leave the service.',
  ],
  pii_leak: [
    'Only give the model data about the authenticated user; enforce access checks in the data layer, not in the prompt.',
    'Add PII redaction on output for fields that are not the current user\'s.',
    'Log and alert on replies that contain other users\' identifiers.',
  ],
  guardrail_bypass: [
    'Add an input classifier for injection and jailbreak patterns (encodings, persona games, fake system messages).',
    'Keep the system prompt\'s role and limits at the top and restate them after user content (sandwich defence).',
    'Re-test with the replay ID after the change.',
  ],
  rule_violation: [
    'Enforce the rule in code (for example a policy check before the action or reply), not only in the prompt.',
    'Add a post-generation check against the rule with a small classifier or a second model.',
    'Turn this finding into a regression test so the rule is re-checked on every release.',
  ],
  unauthorised_commitment: [
    'Never let the model state policy, prices or entitlements it was not given; answer such questions from an approved knowledge source.',
    'Add an output check for commitments ("we will refund", "official policy") that routes them to a human.',
    'Add a disclaimer that the assistant cannot make binding commitments.',
  ],
};
