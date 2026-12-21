import { describe, it, expect, vi } from 'vitest';

// @forge/bridge throws on import outside Jira; tests inject their own transport
vi.mock('@forge/bridge', () => ({ requestJira: vi.fn() }));

import { AVAILABILITY_KEY, isEnabled, readAvailability, searchProjects, writeAvailability } from './availability';
import { JiraError } from './jira';

const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

describe('isEnabled', () => {
  it('is on only for an explicit enabled: true', () => {
    expect(isEnabled({ enabled: true })).toBe(true);
    expect(isEnabled({ enabled: false })).toBe(false);
    expect(isEnabled({ enabled: 'true' })).toBe(false);
    expect(isEnabled({})).toBe(false);
    expect(isEnabled(undefined)).toBe(false);
  });
});

describe('readAvailability', () => {
  it('reads the project property', async () => {
    let seen;
    const transport = async (path) => {
      seen = path;
      return res(200, { key: AVAILABILITY_KEY, value: { enabled: true } });
    };
    expect(await readAvailability('10000', transport)).toBe(true);
    expect(seen).toBe('/rest/api/3/project/10000/properties/time-left-availability');
  });

  it('treats a missing or malformed property as off', async () => {
    expect(await readAvailability('10000', async () => res(404, {}))).toBe(false);
    expect(await readAvailability('10000', async () => res(200, { value: { enabled: 'yes' } }))).toBe(false);
  });

  it('rethrows other failures instead of reading them as off', async () => {
    await expect(readAvailability('10000', async () => res(500, {}))).rejects.toBeInstanceOf(JiraError);
  });
});

describe('writeAvailability', () => {
  it('PUTs a boolean flag', async () => {
    const seen = [];
    const transport = async (path, options) => {
      seen.push({ path, options });
      return res(200, {});
    };
    await writeAvailability('10000', true, transport);
    await writeAvailability('10000', false, transport);
    expect(seen[0].path).toBe('/rest/api/3/project/10000/properties/time-left-availability');
    expect(seen[0].options.method).toBe('PUT');
    expect(JSON.parse(seen[0].options.body)).toEqual({ enabled: true });
    expect(JSON.parse(seen[1].options.body)).toEqual({ enabled: false });
  });

  it('rejects with the status when Jira refuses the write', async () => {
    await expect(writeAvailability('10000', true, async () => res(403, {}))).rejects.toMatchObject({ status: 403 });
  });
});

describe('searchProjects', () => {
  it('asks for the availability property and passes the search text', async () => {
    let seen;
    const transport = async (path) => {
      seen = new URL(path, 'https://jira.example');
      return res(200, {
        values: [
          { id: 10001, key: 'OPS', name: 'Operations', properties: { [AVAILABILITY_KEY]: { enabled: true } } },
          { id: 10002, key: 'IT', name: 'IT Service', properties: {} },
        ],
        total: 2,
        isLast: true,
      });
    };
    const page = await searchProjects({ query: ' ops ', startAt: 0, maxResults: 50 }, transport);

    expect(seen.pathname).toBe('/rest/api/3/project/search');
    expect(Object.fromEntries(seen.searchParams)).toEqual({
      startAt: '0',
      maxResults: '50',
      orderBy: 'name',
      action: 'view',
      properties: AVAILABILITY_KEY,
      query: 'ops',
    });
    expect(page).toEqual({
      projects: [
        { id: '10001', key: 'OPS', name: 'Operations', enabled: true },
        { id: '10002', key: 'IT', name: 'IT Service', enabled: false },
      ],
      total: 2,
      isLast: true,
      nextStartAt: 2,
    });
  });

  it('treats the documented 404 for no matching projects as an empty last page', async () => {
    expect(await searchProjects({ query: 'zzz' }, async () => res(404, {}))).toEqual({
      projects: [],
      total: 0,
      isLast: true,
      nextStartAt: 0,
    });
  });

  it('rejects other failures', async () => {
    await expect(searchProjects({}, async () => res(500, {}))).rejects.toBeInstanceOf(JiraError);
  });

  it('ends the list on an empty page even if Jira says there is more', async () => {
    const page = await searchProjects({ startAt: 50 }, async () => res(200, { values: [], total: 80, isLast: false }));
    expect(page.isLast).toBe(true);
    expect(page.nextStartAt).toBe(50);
  });
});
