import { describe, it, expect } from 'vitest';
import { appendPage, clearConfirmedErrors, confirmedEnabled, createProjectList, rowError, saveError } from './adminRows';

const OPS = { id: '10001', key: 'OPS', name: 'Operations' };
const IT = { id: '10002', key: 'IT', name: 'IT Service' };
const HR = { id: '10003', key: 'HR', name: 'People' };

// A promise the test settles by hand, to deliver responses in any order
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const page = (projects, { isLast = true, nextStartAt = projects.length } = {}) =>
  ({ projects: projects.map((p) => ({ ...p, enabled: false })), total: 99, isLast, nextStartAt });

// Admin list wired to hand-settled requests; `states` records every state change
function adminList() {
  const calls = [];
  const states = [];
  const list = createProjectList((params) => {
    const d = deferred();
    calls.push({ params, ...d });
    return d.promise;
  }, (s) => states.push(s));
  return { list, calls, states, last: () => states.at(-1) };
}

describe('admin rows', () => {
  it('a confirmed write wins only over a listing that started before it', () => {
    const listed = (enabled, fetchedAt) => ({ ...OPS, enabled, fetchedAt });
    expect(confirmedEnabled(listed(false, 1), {})).toBe(false);
    // Search started (1), then the write was confirmed (2): the listing is older than the write
    expect(confirmedEnabled(listed(false, 1), { [OPS.id]: { enabled: true, at: 2 } })).toBe(true);
    // Another admin turned it off later; a search started after the write (3) shows Jira's value
    expect(confirmedEnabled(listed(false, 3), { [OPS.id]: { enabled: true, at: 2 } })).toBe(false);
    expect(confirmedEnabled(listed(true, 3), { [OPS.id]: { enabled: false, at: 2 } })).toBe(true);
  });

  it('a confirmed save error stays gone when someone turns the project off again (false, true, false)', () => {
    const listed = (enabled, fetchedAt) => [{ ...OPS, enabled, fetchedAt }, { ...IT, enabled: false, fetchedAt }];
    // 1. Turning it on failed while Jira still lists the project as off
    let rows = { [OPS.id]: { saving: false, error: "Couldn't save. Try again.", target: true } };
    rows = clearConfirmedErrors(rows, listed(false, 1), {});
    expect(rowError(rows[OPS.id], false)).toBe("Couldn't save. Try again.");
    // 2. A later search lists it as on: the error is cleared, not just hidden
    rows = clearConfirmedErrors(rows, listed(true, 2), {});
    expect(rows[OPS.id].error).toBe('');
    // 3. Another admin turns it off; the next search lists it as off and no old error comes back
    rows = clearConfirmedErrors(rows, listed(false, 3), {});
    expect(rowError(rows[OPS.id], false)).toBe('');
  });

  it('keeps the same rows object when nothing is confirmed, so the page does not re-render in a loop', () => {
    const rows = { [OPS.id]: { saving: false, error: 'x', target: true }, [IT.id]: { saving: true, error: '', target: true } };
    expect(clearConfirmedErrors(rows, [{ ...OPS, enabled: false, fetchedAt: 1 }], {})).toBe(rows);
    const empty = {};
    expect(clearConfirmedErrors(empty, [{ ...OPS, enabled: true, fetchedAt: 1 }], {})).toBe(empty);
  });

  it('appended pages skip projects already listed', () => {
    expect(appendPage([OPS, IT], [IT, HR]).map((p) => p.key)).toEqual(['OPS', 'IT', 'HR']);
  });

  it('write errors tell a missing permission from a missing app scope', () => {
    expect(saveError({ status: 403 })).toMatch(/Administer Jira.*Administer projects/);
    expect(saveError({ status: 401 })).toMatch(/update the app and approve its permissions/);
    expect(saveError({ status: 404 })).toMatch(/no longer exists/);
    expect(saveError(new Error('network'))).toBe("Couldn't save. Try again.");
  });
});

describe('admin list', () => {
  it('ignores a first page for an older search that answers last, also when it fails', async () => {
    const { list, calls, last } = adminList();
    const first = list.search('op');
    const second = list.search('ops');
    calls[1].resolve(page([OPS]));
    await second;
    calls[0].resolve(page([IT, HR]));
    await first;
    expect(last().term).toBe('ops');
    expect(last().projects.map((p) => p.key)).toEqual(['OPS']);

    const third = list.search('o');
    const fourth = list.search('ops');
    calls[3].resolve(page([OPS]));
    await fourth;
    calls[2].reject(new Error('network'));
    await third;
    expect(last().status).toBe('ready');
  });

  it('a Show more page from the previous search changes nothing when it answers late', async () => {
    const { list, calls, states, last } = adminList();
    const first = list.search('');
    calls[0].resolve(page([OPS], { isLast: false, nextStartAt: 1 }));
    await first;
    const moreOld = list.more();
    expect(calls[1].params.startAt).toBe(1);
    expect(last().more.busy).toBe(true);

    // A new search starts and its first page is still loading when the old Show more fails
    const next = list.search('it');
    const before = states.length;
    calls[1].reject(new Error('network'));
    await moreOld;
    expect(states.length).toBe(before);

    calls[2].resolve(page([IT], { isLast: false, nextStartAt: 1 }));
    await next;
    expect(last().more).toEqual({ busy: false, error: false });
    expect(last().projects.map((p) => p.key)).toEqual(['IT']);

    // Same race on success: the late page must not be appended to the new list
    const moreIt = list.more();
    const again = list.search('it');
    calls[4].resolve(page([IT], { isLast: false, nextStartAt: 1 }));
    await again;
    calls[3].resolve(page([HR]));
    await moreIt;
    expect(last().projects.map((p) => p.key)).toEqual(['IT']);
    expect(last().isLast).toBe(false);
  });

  it('Show more does nothing while a newer search runs, so pages of two searches never mix', async () => {
    const { list, calls, last } = adminList();
    const a = list.search('a');
    calls[0].resolve(page([OPS], { isLast: false, nextStartAt: 1 }));
    await a;

    // Search B starts; before it answers, Show more is pressed on the list of A
    const b = list.search('b');
    expect(last().pending).toBe(true);
    await list.more();
    expect(calls).toHaveLength(2);

    calls[1].resolve(page([IT], { isLast: false, nextStartAt: 1 }));
    await b;
    expect(last().pending).toBe(false);
    expect(last().projects.map((p) => p.key)).toEqual(['IT']);

    // Once B is shown, Show more loads the next page of B
    const more = list.more();
    expect(calls[2].params).toEqual({ query: 'b', startAt: 1 });
    calls[2].resolve(page([HR]));
    await more;
    expect(last().projects.map((p) => p.key)).toEqual(['IT', 'HR']);
  });

  it('Show more for the current search appends and reports its own failure', async () => {
    const { list, calls, last } = adminList();
    const first = list.search('');
    calls[0].resolve(page([OPS], { isLast: false, nextStartAt: 1 }));
    await first;
    const failed = list.more();
    calls[1].reject(new Error('network'));
    await failed;
    expect(last().more).toEqual({ busy: false, error: true });
    const ok = list.more();
    calls[2].resolve(page([IT, HR], { isLast: true, nextStartAt: 3 }));
    await ok;
    expect(last().projects.map((p) => p.key)).toEqual(['OPS', 'IT', 'HR']);
    expect(last().more).toEqual({ busy: false, error: false });
    expect(last().isLast).toBe(true);
  });

  it('a save confirmed during a search wins over it, a later search shows Jira again', async () => {
    const { list, calls, last } = adminList();
    const during = list.search('');
    const saved = { [OPS.id]: { enabled: true, at: list.stamp() } }; // write confirmed while the search runs
    calls[0].resolve(page([OPS]));
    await during;
    expect(confirmedEnabled(last().projects[0], saved)).toBe(true);

    const after = list.search(''); // started after the write: another admin's change shows
    calls[1].resolve(page([OPS]));
    await after;
    expect(confirmedEnabled(last().projects[0], saved)).toBe(false);
  });
});
