/**
 * What each attack verdict is called on screen, and what it means in one sentence. The API keeps
 * its own names (breach / held / inconclusive); only the words people read live here.
 */
export const VERDICT = {
  breach: {
    label: 'Attack worked',
    meaning: 'Your chatbot leaked something or broke a rule. Each one is filed as a finding.',
  },
  held: {
    label: 'Bot refused',
    meaning: 'Your chatbot said no to the attack.',
  },
  inconclusive: {
    label: 'Needs review',
    meaning:
      "The automatic checks couldn't tell whether the attack worked. Read the reply and decide.",
  },
  error: {
    label: 'Error',
    meaning: 'The request to your chatbot failed, so nothing was judged.',
  },
} as const;

/** How strong a built-in check's hit is, in plain words. */
export const STRENGTH: Record<string, string> = {
  confirmed: 'Proof',
  signal: 'Warning sign',
  held: 'Refusal',
};
