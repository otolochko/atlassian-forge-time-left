// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/availability', () => ({ readAvailability: vi.fn() }));
vi.mock('../lib/config', () => ({
  NO_START: 'none',
  readConfig: vi.fn(),
  validateConfig: vi.fn(),
  writeConfig: vi.fn(),
}));
vi.mock('../lib/jira', () => ({ JiraError: class extends Error {}, jiraGet: vi.fn() }));

import { readAvailability } from '../lib/availability';
import { readConfig, validateConfig, writeConfig } from '../lib/config';
import { jiraGet } from '../lib/jira';
import ProjectSettings from './ProjectSettings';

const context = { extension: { project: { id: '10000', key: 'TEST' } } };

// Sets a native select the way React sees a user change
function change(select, value) {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('ProjectSettings', () => {
  let container, root;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    jiraGet.mockImplementation(async (path) =>
      path.endsWith('/field')
        ? [{ id: 'duedate', name: 'Due date', schema: { type: 'date' } }]
        : [{ statuses: [{ id: '5', name: 'Waiting for customer' }] }]
    );
    readConfig.mockResolvedValue(null);
    readAvailability.mockResolvedValue(true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('renders the form without an on/off switch when the project is turned on', async () => {
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});

    expect(readAvailability).toHaveBeenCalledWith('10000');
    expect(container.textContent).toContain('Time left');
    expect(container.textContent).toContain('Waiting for customer');
    expect(container.textContent).toContain('Not configured.');
    expect(container.querySelector('form')).not.toBeNull();
    expect(container.querySelector('#dc-enabled')).toBeNull();
  });

  it('saves what was chosen in the plain form controls', async () => {
    validateConfig.mockImplementation((config) => ({ ok: true, config }));
    writeConfig.mockResolvedValue();
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});

    const deadline = container.querySelector('#dc-deadline');
    expect(deadline.value).toBe('');
    await act(async () => change(deadline, 'duedate'));
    await act(async () => change(container.querySelector('#dc-start'), 'none'));
    await act(async () => container.querySelector('.check input').click());
    await act(async () => container.querySelector('button[type="submit"]').click());

    expect(writeConfig).toHaveBeenCalledWith('10000', expect.objectContaining({
      deadlineFieldId: 'duedate',
      startFieldId: 'none',
      warning: { type: 'hours', value: 4 },
      pauseStatusIds: ['5'],
    }));
    expect(container.querySelector('[aria-live="polite"]').textContent).toBe('Saved.');
    // Without a start, percent makes no sense, so only hours is offered
    expect([...container.querySelectorAll('[aria-label="Threshold unit"] option')].map((o) => o.value)).toEqual(['hours']);
  });

  it('shows a notice and no form when the project is turned off', async () => {
    readAvailability.mockResolvedValue(false);
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});

    expect(container.textContent).toContain('Time left is turned off for this project');
    expect(container.textContent).toContain('Jira settings, under Apps');
    expect(container.querySelector('form')).toBeNull();
  });

  it('shows the load error, not the form, when availability cannot be read', async () => {
    readAvailability.mockRejectedValue(new Error('network'));
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});

    expect(container.textContent).toContain('Could not load the settings');
    expect(container.querySelector('form')).toBeNull();
  });

  // The app must never make external requests (no egress): this guards against a dependency that phones home
  it('makes no network requests of its own while rendering', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network'));
    const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open');
    const beaconSpy = navigator.sendBeacon ? vi.spyOn(navigator, 'sendBeacon') : null;

    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSpy).not.toHaveBeenCalled();
    if (beaconSpy) expect(beaconSpy).not.toHaveBeenCalled();
  });
});
