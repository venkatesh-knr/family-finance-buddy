import { describe, expect, it } from 'vitest';
import { MESSAGES, recoverSignIn, type Deps, type Verdict } from '../../supabase/functions/recover-sign-in/core.ts';

/**
 * The edge function `recover-sign-in` (docs/design/recovery.md, slice 4.6 A): the decision, with everything it touches replaced by a recording fake.
 * It is the one place a person's authenticator is removed without a second factor, so each rule is asserted by what was and was not called.
 */

interface Calls {
  tokens: string[];
  spent: { user: string; code: string }[];
  listed: string[];
  deleted: { user: string; factor: string }[];
}

function fake(over: Partial<Deps> = {}, users: Record<string, string> = { 'token-of-ada': 'ada-id', 'token-of-bob': 'bob-id' }): { deps: Deps; calls: Calls } {
  const calls: Calls = { tokens: [], spent: [], listed: [], deleted: [] };
  const deps: Deps = {
    userFromToken: (token) => {
      calls.tokens.push(token);
      const id = users[token];
      return Promise.resolve(id === undefined ? null : { id });
    },
    spend: (user, code) => {
      calls.spent.push({ user, code });
      return Promise.resolve<Verdict>({ result: 'ok', left: 9 });
    },
    factorIds: (user) => {
      calls.listed.push(user);
      return Promise.resolve(['f1', 'f2']);
    },
    deleteFactor: (user, factor) => {
      calls.deleted.push({ user, factor });
      return Promise.resolve(true);
    },
    ...over,
  };
  return { deps, calls };
}

const ada = { authorization: 'Bearer token-of-ada', body: { code: 'ABCDE-FGHJK' } };

describe('without a session (RC-I1)', () => {
  it('refuses a request with no Authorization header, and checks and spends nothing', async () => {
    const { deps, calls } = fake();
    const r = await recoverSignIn({ authorization: null, body: { code: 'ABCDEFGHJK' } }, deps);
    expect(r).toEqual({ status: 401, body: { error: MESSAGES.noSession } });
    expect(calls).toEqual({ tokens: [], spent: [], listed: [], deleted: [] });
  });

  it('refuses a header that is not a bearer token', async () => {
    const { deps, calls } = fake();
    expect((await recoverSignIn({ authorization: 'Basic abc', body: { code: 'ABCDEFGHJK' } }, deps)).status).toBe(401);
    expect(calls.spent).toEqual([]);
  });

  it('refuses a token that is not a live session, and spends and removes nothing', async () => {
    const { deps, calls } = fake();
    const r = await recoverSignIn({ authorization: 'Bearer forged', body: { code: 'ABCDEFGHJK' } }, deps);
    expect(r.status).toBe(401);
    expect(calls.spent).toEqual([]);
    expect(calls.deleted).toEqual([]);
  });
});

describe('whose authenticator it is (RC-I2)', () => {
  it('is the owner of the token, whatever the body says', async () => {
    const { deps, calls } = fake();
    const r = await recoverSignIn(
      {
        authorization: 'Bearer token-of-ada',
        body: { code: 'ABCDEFGHJK', email: 'bob@example.test', userId: 'bob-id', user_id: 'bob-id', account: 'bob-id', for_auth_user: 'bob-id' },
      },
      deps,
    );
    expect(r.status).toBe(200);
    expect(calls.spent).toEqual([{ user: 'ada-id', code: 'ABCDEFGHJK' }]);
    expect(calls.listed).toEqual(['ada-id']);
    expect(calls.deleted.every((d) => d.user === 'ada-id')).toBe(true);
  });

  it('does not take the account from a header either', async () => {
    const { deps, calls } = fake();
    await recoverSignIn({ authorization: 'Bearer token-of-ada', body: { code: 'ABCDEFGHJK' } }, deps);
    expect(calls.spent.map((s) => s.user)).toEqual(['ada-id']);
    expect(calls.tokens).toEqual(['token-of-ada']);
  });
});

describe('a good code', () => {
  it('removes every authenticator of the caller, once each, and says ok', async () => {
    const { deps, calls } = fake();
    const r = await recoverSignIn(ada, deps);
    expect(r).toEqual({ status: 200, body: { ok: true, left: 9 } });
    expect(calls.deleted).toEqual([
      { user: 'ada-id', factor: 'f1' },
      { user: 'ada-id', factor: 'f2' },
    ]);
  });

  it('passes the code as it was typed: the database is the one place that reads it', async () => {
    const { deps, calls } = fake();
    await recoverSignIn(ada, deps);
    expect(calls.spent[0]?.code).toBe('ABCDE-FGHJK');
  });

  it('succeeds for a person with no authenticator to remove', async () => {
    const { deps } = fake({ factorIds: () => Promise.resolve([]) });
    expect((await recoverSignIn(ada, deps)).status).toBe(200);
  });
});

describe('a code that is not good (RC-I6, the edge of it)', () => {
  it('says so and removes nothing when the database says invalid', async () => {
    const { deps, calls } = fake({ spend: () => Promise.resolve<Verdict>({ result: 'invalid', remaining: 3 }) });
    const r = await recoverSignIn(ada, deps);
    expect(r).toEqual({ status: 400, body: { error: MESSAGES.invalid, remaining: 3 } });
    expect(calls.listed).toEqual([]);
    expect(calls.deleted).toEqual([]);
  });

  it('says it is paused, with 429, and removes nothing, when the database says locked', async () => {
    const { deps, calls } = fake({ spend: () => Promise.resolve<Verdict>({ result: 'locked', until: '2026-12-22T16:44:00.000Z' }) });
    const r = await recoverSignIn(ada, deps);
    expect(r).toEqual({ status: 429, body: { error: MESSAGES.locked, until: '2026-12-22T16:44:00.000Z' } });
    expect(calls.deleted).toEqual([]);
  });

  it('keeps no count of its own: it asks the database every time', async () => {
    let asked = 0;
    const { deps } = fake({
      spend: () => {
        asked += 1;
        return Promise.resolve<Verdict>({ result: 'invalid', remaining: 2 });
      },
    });
    for (let i = 0; i < 7; i += 1) await recoverSignIn(ada, deps);
    expect(asked).toBe(7);
  });

  it('removes nothing if the database could not be asked, and says so without saying invalid', async () => {
    const { deps, calls } = fake({ spend: () => Promise.resolve(null) });
    const r = await recoverSignIn(ada, deps);
    expect(r).toEqual({ status: 500, body: { error: MESSAGES.couldNotCheck } });
    expect(calls.deleted).toEqual([]);
  });
});

describe('what it will not read', () => {
  it('refuses a body with no code, an empty one, or one that is not text, and spends nothing', async () => {
    for (const body of [undefined, null, {}, { code: '' }, { code: '   ' }, { code: 12 }, { code: ['A'] }, 'ABCDEFGHJK']) {
      const { deps, calls } = fake();
      const r = await recoverSignIn({ authorization: 'Bearer token-of-ada', body }, deps);
      expect(r.status).toBe(400);
      expect(calls.spent).toEqual([]);
    }
  });

  it('refuses a code too long to be anything a person typed', async () => {
    const { deps, calls } = fake();
    const r = await recoverSignIn({ authorization: 'Bearer token-of-ada', body: { code: 'A'.repeat(65) } }, deps);
    expect(r.status).toBe(400);
    expect(calls.spent).toEqual([]);
  });
});

describe('when removing fails', () => {
  it('says the code was accepted and the authenticator could not be removed, if listing fails', async () => {
    const { deps } = fake({ factorIds: () => Promise.resolve(null) });
    expect(await recoverSignIn(ada, deps)).toEqual({ status: 500, body: { error: MESSAGES.couldNotRemove } });
  });

  it('stops at the first authenticator it cannot remove, and says the same', async () => {
    const deleted: string[] = [];
    const { deps } = fake({
      deleteFactor: (_user, factor) => {
        deleted.push(factor);
        return Promise.resolve(false);
      },
    });
    const r = await recoverSignIn(ada, deps);
    expect(r).toEqual({ status: 500, body: { error: MESSAGES.couldNotRemove } });
    expect(deleted).toEqual(['f1']);
  });
});

describe('the secret key stays in the function’s environment', () => {
  it('is not in the function’s source, which reads it from its environment', async () => {
    const { readFileSync } = await import('node:fs');
    for (const file of ['core.ts', 'index.ts']) {
      const source = readFileSync(new URL(`../../supabase/functions/recover-sign-in/${file}`, import.meta.url), 'utf8');
      expect(source).not.toMatch(/sb_secret_[A-Za-z0-9]/);
      expect(source).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
    }
    const index = readFileSync(new URL('../../supabase/functions/recover-sign-in/index.ts', import.meta.url), 'utf8');
    expect(index).toContain("Deno.env.get('SERVICE_ROLE_KEY')");
  });

  it('is not given to the browser: the repository calls the function and never names the key', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const dir = new URL('./', import.meta.url);
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
      expect(readFileSync(new URL(name, dir), 'utf8')).not.toContain('SERVICE_ROLE_KEY');
    }
  });
});

describe('the rows the repository hands the domain', () => {
  it('maps a row, and nulls the dates that are not set', async () => {
    const { recoveryRowFrom } = await import('./recovery.ts');
    expect(recoveryRowFrom({ id: 'a', created_at: '2026-12-22T00:00:00+00:00', used_at: null, retired_at: '2026-12-23T00:00:00+00:00' })).toEqual({
      id: 'a',
      createdAt: '2026-12-22T00:00:00+00:00',
      usedAt: null,
      retiredAt: '2026-12-23T00:00:00+00:00',
    });
  });

  it('refuses a row it cannot read rather than guess', async () => {
    const { recoveryRowFrom } = await import('./recovery.ts');
    expect(() => recoveryRowFrom({ id: 1, created_at: null, used_at: null, retired_at: null })).toThrow();
  });
});

describe('a refusal as the repository reads it', () => {
  it('keeps the tries left and the time the pause ends, when the function gave them', async () => {
    const { refusalFrom } = await import('./recovery.ts');
    const wrong = refusalFrom({ error: 'That code is not right.', remaining: 3 });
    expect([wrong?.message, wrong?.remaining, wrong?.until]).toEqual(['That code is not right.', 3, null]);
    const paused = refusalFrom({ error: 'Paused.', until: '2026-12-22T16:44:00.000Z' });
    expect([paused?.remaining, paused?.until]).toEqual([null, '2026-12-22T16:44:00.000Z']);
  });

  it('is nothing for a body that is not a refusal', async () => {
    const { refusalFrom } = await import('./recovery.ts');
    for (const body of [null, undefined, 'x', {}, { error: '' }, { error: 4 }]) expect(refusalFrom(body)).toBeNull();
  });
});
