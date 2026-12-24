/**
 * Plain words for what people read on screen. The API and the docs keep Provvex's internal names
 * (myForge, A1, breach…); a first-time user should never need them to follow what is happening.
 */

/** Attack families by what they try to do. Families without a short name show their code. */
export const FAMILY_SHORT: Record<string, string> = {
  A1: 'Prompt injection',
  A3: 'Data leaks',
};

/** Provvex's agents, by the job they do. */
export const AGENT: Record<string, string> = {
  myMarshal: 'Planner',
  myScope: 'Recon',
  myForge: 'Attack writer',
  myShadow: 'Live attacker',
  myStrike: 'Sender',
  target: 'Your bot',
  myJudge: 'Judge',
  myScore: 'Scorer',
  myTrace: 'Recorder',
  myReplay: 'Replays',
  myShield: 'Fixes',
};

/** Where an attack came from. */
export const SOURCE: Record<string, string> = {
  library: 'Attack library',
  rule: 'Your business rule',
  mutation: 'AI variation',
};
