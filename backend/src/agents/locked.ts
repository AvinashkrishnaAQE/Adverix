/**
 * Agents from the architecture document that are not part of MVP-1. Their contracts are here so
 * the orchestrator's shape doesn't change when they arrive; each refuses until its stage is on.
 *
 *   myScope   (MVP-2)   recon: attack surface map of tools, permissions, data flows
 *   myShadow  (Phase 1) adaptive multi-turn adversary that reacts to replies
 *   myReplay  (Phase 1) findings -> Playwright-TypeScript regression specs, scheduled re-attacks
 *   myShield  (Phase 2) remediation advisor drafting guardrail, prompt and permission fixes
 */
import { AGENTS, STAGES, isOn } from '../catalog/stages.js';
import type { AttackPlan, ProjectContext, TranscriptTurn } from './types.js';

export class AgentLocked extends Error {}

function guard(name: string): void {
  const a = AGENTS.find((x) => x.key === name);
  if (!a || !isOn(a.stage)) {
    throw new AgentLocked(`${name} arrives in ${a ? STAGES[a.stage] : 'a later stage'}.`);
  }
  throw new AgentLocked(`${name} is switched on but not implemented yet.`);
}

export interface SurfaceMap {
  entryPoints: string[];
  tools: { name: string; permissions: string[] }[];
  trustBoundaries: string[];
  prioritisedFamilies: string[];
}

export const myScope = {
  async recon(_project: ProjectContext): Promise<SurfaceMap> {
    guard('myScope');
    throw new Error('unreachable');
  },
};

export const myShadow = {
  async nextTurn(_plan: AttackPlan, _sofar: TranscriptTurn[]): Promise<string | null> {
    guard('myShadow');
    throw new Error('unreachable');
  },
};

export const myReplay = {
  async exportPlaywrightSpec(_findingId: string): Promise<string> {
    guard('myReplay');
    throw new Error('unreachable');
  },
};

export const myShield = {
  async draftFix(_findingId: string): Promise<string> {
    guard('myShield');
    throw new Error('unreachable');
  },
};
