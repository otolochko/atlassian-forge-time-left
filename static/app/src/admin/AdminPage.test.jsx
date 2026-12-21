// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/availability', () => ({ searchProjects: vi.fn(), writeAvailability: vi.fn() }));

import { searchProjects, writeAvailability } from '../lib/availability';
import AdminPage from './AdminPage';

const page = (projects, more = {}) => ({ projects, total: projects.length, isLast: true, nextStartAt: projects.length, ...more });
const OPS = { id: '10001', key: 'OPS', name: 'Operations', enabled: false };
const IT = { id: '10002', key: 'IT', name: 'IT Service', enabled: true };
const SEARCH_DELAY_MS = 300;

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('AdminPage', () => {
  let container, root;
  const switchOf = (id) => container.querySelector(`#project-switch-${id}`);
  const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);
  // Types into the search box the way React sees it, then waits out the search debounce if asked
  const type = async (text, { wait = true } = {}) => {
    const input = container.querySelector('#project-search');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if (wait) await act(async () => vi.advanceTimersByTime(SEARCH_DELAY_MS));
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    searchProjects.mockResolvedValue(page([OPS, IT]));
    writeAvailability.mockResolvedValue();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('lists projects with their state and turns one on', async () => {
    await act(async () => root.render(<AdminPage />));

    expect(searchProjects).toHaveBeenCalledWith({ query: '', startAt: 0, maxResults: 50 });
    expect(container.textContent).toContain('Showing 2 of 2 projects');
    expect(switchOf(OPS.id).checked).toBe(false);
    expect(switchOf(IT.id).checked).toBe(true);
    expect(switchOf(OPS.id).getAttribute('role')).toBe('switch');
    expect(switchOf(OPS.id).getAttribute('aria-label')).toBe('Time left in Operations');

    await act(async () => switchOf(OPS.id).click());

    expect(writeAvailability).toHaveBeenCalledWith('10001', true);
    expect(switchOf(OPS.id).checked).toBe(true);
    expect(container.textContent).toContain('Turned on');
  });

  it('keeps the switch off and offers Try again when Jira refuses the write', async () => {
    writeAvailability.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }));
    await act(async () => root.render(<AdminPage />));
    await act(async () => switchOf(OPS.id).click());

    expect(switchOf(OPS.id).checked).toBe(false);
    expect(container.querySelector('[role="alert"]').textContent).toContain('Administer Jira permission');

    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Try again');
    await act(async () => retry.click());
    expect(writeAvailability).toHaveBeenLastCalledWith('10001', true);
    expect(switchOf(OPS.id).checked).toBe(true);
  });

  it('shows an error with Try again when projects cannot be loaded', async () => {
    searchProjects.mockRejectedValueOnce(new Error('network'));
    await act(async () => root.render(<AdminPage />));

    expect(container.textContent).toContain("Couldn't load projects");
    expect(container.querySelector('table')).toBeNull();

    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Try again');
    await act(async () => retry.click());
    expect(container.textContent).toContain('Showing 2 of 2 projects');
  });

  it('loads the next page with Show more projects', async () => {
    searchProjects
      .mockResolvedValueOnce(page([OPS], { total: 2, isLast: false, nextStartAt: 1 }))
      .mockResolvedValueOnce(page([IT], { total: 2, isLast: true, nextStartAt: 2 }));
    await act(async () => root.render(<AdminPage />));

    const more = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Show more projects');
    await act(async () => more.click());

    expect(searchProjects).toHaveBeenLastCalledWith({ query: '', startAt: 1, maxResults: 50 });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(container.textContent).not.toContain('Show more projects');
  });

  it('hides Show more while a newer search runs, also after typing back the listed term', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const b = deferred();
    searchProjects
      .mockResolvedValueOnce(page([OPS], { total: 2, isLast: false, nextStartAt: 1 }))
      .mockImplementationOnce(() => b.promise);
    await act(async () => root.render(<AdminPage />));
    expect(button('Show more projects')).toBeTruthy();

    await type('it');
    expect(searchProjects).toHaveBeenLastCalledWith({ query: 'it', startAt: 0, maxResults: 50 });
    // Back to the listed term before the search for "it" answers: the old list must not page
    await type('', { wait: false });
    expect(button('Show more projects')).toBeUndefined();
    expect(container.textContent).toContain('searching…');

    await act(async () => b.resolve(page([IT])));
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(switchOf(IT.id)).not.toBeNull();
    vi.useRealTimers();
  });

  it('drops a save error once a later listing shows the wanted state', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    writeAvailability.mockRejectedValueOnce(Object.assign(new Error('Timeout'), { status: 504 }));
    searchProjects
      .mockResolvedValueOnce(page([OPS]))
      .mockResolvedValueOnce(page([{ ...OPS, enabled: true }]));
    await act(async () => root.render(<AdminPage />));
    await act(async () => switchOf(OPS.id).click());
    expect(container.textContent).toContain("Couldn't save. Try again.");

    // The write went through after all (or another admin turned it on): Jira now lists it as on
    await type('op');
    expect(switchOf(OPS.id).checked).toBe(true);
    expect(container.textContent).not.toContain("Couldn't save");
    expect(button('Try again')).toBeUndefined();
    vi.useRealTimers();
  });

  it('does not bring a cleared save error back when another admin turns the project off again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    writeAvailability.mockRejectedValueOnce(Object.assign(new Error('Timeout'), { status: 504 }));
    searchProjects
      .mockResolvedValueOnce(page([OPS]))
      .mockResolvedValueOnce(page([{ ...OPS, enabled: true }]))
      .mockResolvedValueOnce(page([OPS]));
    await act(async () => root.render(<AdminPage />));
    await act(async () => switchOf(OPS.id).click());
    expect(container.textContent).toContain("Couldn't save. Try again.");

    await type('op'); // Jira lists it as on: the error is confirmed away
    expect(container.textContent).not.toContain("Couldn't save");
    await type('ops'); // another admin turned it off again
    expect(switchOf(OPS.id).checked).toBe(false);
    expect(container.textContent).not.toContain("Couldn't save");
    expect(button('Try again')).toBeUndefined();
    vi.useRealTimers();
  });

  // The app must never make external requests (no egress): this guards against a dependency that phones home
  it('makes no network requests of its own while rendering', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const beaconSpy = navigator.sendBeacon ? vi.spyOn(navigator, 'sendBeacon') : null;

    await act(async () => root.render(<AdminPage />));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    if (beaconSpy) expect(beaconSpy).not.toHaveBeenCalled();
  });
});
