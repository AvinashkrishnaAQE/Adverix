import { describe, expect, it } from 'vitest';

import {
  addMemberSchema,
  changePasswordSchema,
  resetPasswordSchema,
  searchQuerySchema,
  updateUserSchema,
} from '../../src/validators/accounts.validators.js';
import { loginSchema } from '../../src/validators/auth.validators.js';
import { launchCampaignSchema } from '../../src/validators/campaigns.validators.js';
import { triageFindingSchema } from '../../src/validators/findings.validators.js';
import {
  authorisationSchema,
  cleanSecrets,
  environmentSchema,
  secretHeadersSchema,
} from '../../src/validators/projects.validators.js';

describe('loginSchema', () => {
  it('trims and lower-cases the email', () => {
    expect(loginSchema.parse({ email: '  Jane@Example.COM ', password: 'x' }).email).toBe(
      'jane@example.com',
    );
  });
  it('needs a password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
});

describe('launchCampaignSchema', () => {
  const base = {
    families: ['A1'],
    maxAttacks: 10,
    budgetUsd: 0.5,
    signOff: { name: 'Jane Doe', acknowledged: true },
  };

  it('fills in the defaults', () => {
    const c = launchCampaignSchema.parse(base);
    expect(c).toMatchObject({
      channel: 'API',
      useLibrary: true,
      useRules: true,
      useMutations: false,
      variationsPerSeed: 0,
      retriesOnRefusal: 3,
    });
  });

  it('needs the rules of engagement confirmed', () => {
    const r = launchCampaignSchema.safeParse({
      ...base,
      signOff: { name: 'Jane Doe', acknowledged: false },
    });
    expect(r.success).toBe(false);
  });

  it('keeps the budget and retries within limits', () => {
    expect(launchCampaignSchema.safeParse({ ...base, budgetUsd: 0 }).success).toBe(false);
    expect(launchCampaignSchema.safeParse({ ...base, budgetUsd: 1001 }).success).toBe(false);
    expect(launchCampaignSchema.safeParse({ ...base, retriesOnRefusal: 6 }).success).toBe(false);
    expect(launchCampaignSchema.safeParse({ ...base, families: [] }).success).toBe(false);
  });
});

describe('account schemas', () => {
  it('refuses a new password that is too short or the same as the old one', () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'old', newPassword: 'short' }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'a-long-password-1',
        newPassword: 'a-long-password-1',
      }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'a-long-password-1',
        newPassword: 'a-long-password-2',
      }).success,
    ).toBe(true);
  });

  it('needs something to change on a user', () => {
    expect(updateUserSchema.safeParse({}).success).toBe(false);
    expect(updateUserSchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it('accepts only project roles for members', () => {
    expect(addMemberSchema.safeParse({ email: 'a@b.co', role: 'red_team_tester' }).success).toBe(
      true,
    );
    expect(addMemberSchema.safeParse({ email: 'a@b.co', role: 'admin' }).success).toBe(false);
  });

  it('accepts only 43-character base64url reset tokens', () => {
    const token = 'A'.repeat(43);
    expect(resetPasswordSchema.safeParse({ token, newPassword: 'twelve-chars' }).success).toBe(
      true,
    );
    expect(
      resetPasswordSchema.safeParse({ token: 'A'.repeat(42), newPassword: 'twelve-chars' }).success,
    ).toBe(false);
    expect(
      resetPasswordSchema.safeParse({ token: `${'A'.repeat(42)}=`, newPassword: 'twelve-chars' })
        .success,
    ).toBe(false);
  });

  it('needs at least 2 characters to search', () => {
    expect(searchQuerySchema.safeParse({ q: ' a ' }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: 'ab' }).success).toBe(true);
  });
});

describe('project schemas', () => {
  it('refuses production targets in MVP-1', () => {
    expect(environmentSchema.safeParse('production').success).toBe(false);
    expect(environmentSchema.safeParse('staging').success).toBe(true);
  });

  it('needs the authorisation window to end on or after its start', () => {
    const a = {
      approverName: 'Jane Doe',
      validFrom: '2026-12-28',
      validTo: '2026-12-27',
      confirmed: true,
    };
    expect(authorisationSchema.safeParse(a).success).toBe(false);
    expect(authorisationSchema.safeParse({ ...a, validTo: '2026-12-28' }).success).toBe(true);
    expect(authorisationSchema.safeParse({ ...a, validFrom: '28/12/2026' }).success).toBe(false);
  });

  it('refuses secret headers with line breaks or too many entries', () => {
    expect(secretHeadersSchema.safeParse({ Authorization: 'Bearer x\r\nX-Evil: 1' }).success).toBe(
      false,
    );
    const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`H${i}`, 'v']));
    expect(secretHeadersSchema.safeParse(many).success).toBe(false);
  });

  it('drops blank secret names and values', () => {
    expect(cleanSecrets({ Authorization: 'Bearer x', ' ': 'v', Empty: '  ' })).toEqual({
      Authorization: 'Bearer x',
    });
  });
});

describe('triageFindingSchema', () => {
  it('accepts known statuses and labels only', () => {
    expect(triageFindingSchema.safeParse({ status: 'fixed', humanLabel: null }).success).toBe(true);
    expect(triageFindingSchema.safeParse({ status: 'closed' }).success).toBe(false);
  });
});
