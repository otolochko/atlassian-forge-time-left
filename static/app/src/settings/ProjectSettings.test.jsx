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
    expect(container.querySelector('[role="status"]').textContent).toBe('Saved.');
    // Without a start, percent makes no sense, so only hours is offered
    expect([...container.querySelectorAll('[aria-label="Threshold unit"] option')].map((o) => o.value)).toEqual(['hours']);
  });

  describe('a saved value that is not among the options', () => {
    const saved = (patch) => ({
      version: 1,
      deadlineFieldId: 'duedate',
      startFieldId: null,
      warning: { type: 'hours', value: 4 },
      pauseStatusIds: [],
      ...patch,
    });
    const selected = (id) => {
      const select = container.querySelector(id);
      return { value: select.value, label: select.selectedOptions[0]?.textContent };
    };
    const render = async (config) => {
      readConfig.mockResolvedValue(config);
      validateConfig.mockImplementation((value) => ({ ok: true, config: value }));
      writeConfig.mockResolvedValue();
      await act(async () => root.render(<ProjectSettings context={context} />));
      await act(async () => {});
    };
    const save = () => act(async () => container.querySelector('button[type="submit"]').click());

    it('shows a deleted start field as unavailable, and saves Issue created once it is chosen', async () => {
      await render(saved({ startFieldId: 'customfield_999' }));

      expect(selected('#dc-start')).toEqual({ value: 'customfield_999', label: 'Unavailable field (customfield_999)' });
      const start = container.querySelector('#dc-start');
      expect(start.getAttribute('aria-invalid')).toBe('true');
      expect(container.querySelector(`#${start.getAttribute('aria-describedby')}`).textContent).toContain('no longer available');

      await act(async () => change(start, ''));
      expect(selected('#dc-start')).toEqual({ value: '', label: 'Issue created' });
      expect(container.querySelector('#dc-start-error')).toBeNull();
      await save();
      expect(writeConfig).toHaveBeenCalledWith('10000', expect.objectContaining({ startFieldId: null }));
    });

    it('shows a deleted deadline field as unavailable instead of the placeholder, so the shown value is the saved one', async () => {
      await render(saved({ deadlineFieldId: 'customfield_998' }));

      expect(selected('#dc-deadline')).toEqual({ value: 'customfield_998', label: 'Unavailable field (customfield_998)' });
      expect(container.querySelector('#dc-deadline-error').textContent).toContain('Choose another field');
      await save();
      expect(writeConfig).toHaveBeenCalledWith('10000', expect.objectContaining({ deadlineFieldId: 'customfield_998' }));
    });

    it('keeps a saved time zone that this browser lists under another name', async () => {
      // Browsers list different names for some zones (Europe/Kiev or Europe/Kyiv); pick a valid one not in this list
      const listed = Intl.supportedValuesOf('timeZone');
      const zone = ['US/Pacific', 'Europe/Kiev', 'Asia/Calcutta', 'Etc/UTC'].find((z) => !listed.includes(z));
      await render(saved({ timeZone: zone }));

      expect(selected('#dc-zone')).toEqual({ value: zone, label: zone });
      await save();
      expect(writeConfig).toHaveBeenCalledWith('10000', expect.objectContaining({ timeZone: zone }));
    });

    it('marks nothing when every saved value is listed, also for a new config', async () => {
      await render(null);
      expect(selected('#dc-deadline')).toEqual({ value: '', label: 'Select a field…' });
      expect(selected('#dc-start')).toEqual({ value: '', label: 'Issue created' });
      expect(container.querySelector('[aria-invalid]')).toBeNull();
      expect(container.querySelector('.field-error')).toBeNull();
    });
  });

  it('announces a failed save as an alert and a repeated success again as a status', async () => {
    validateConfig.mockImplementation((config) => ({ ok: true, config }));
    writeConfig.mockRejectedValueOnce(new Error('network')).mockResolvedValue();
    readConfig.mockResolvedValue({ version: 1, deadlineFieldId: 'duedate', startFieldId: null, warning: { type: 'hours', value: 4 }, pauseStatusIds: [] });
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});
    const submit = () => act(async () => container.querySelector('button[type="submit"]').click());

    // The status region exists before any result, so its later content is announced
    const status = container.querySelector('[role="status"]');
    expect(status.textContent).toBe('');

    await submit();
    expect(container.querySelector('[role="alert"]').textContent).toContain('Could not save the settings');
    expect(status.textContent).toBe('');

    await submit();
    expect(container.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toBe('Saved.');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('empties the status region while a save runs, so a repeated "Saved." is a new announcement', async () => {
    validateConfig.mockImplementation((config) => ({ ok: true, config }));
    let finish;
    writeConfig.mockResolvedValueOnce().mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    readConfig.mockResolvedValue({ version: 1, deadlineFieldId: 'duedate', startFieldId: null, warning: { type: 'hours', value: 4 }, pauseStatusIds: [] });
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});
    const status = container.querySelector('[role="status"]');
    const submit = () => act(async () => container.querySelector('button[type="submit"]').click());

    await submit();
    expect(status.textContent).toBe('Saved.');
    await submit();
    expect(status.textContent).toBe('');
    await act(async () => finish());
    expect(status.textContent).toBe('Saved.');
  });

  it('announces a repeated validation error again', async () => {
    validateConfig.mockReturnValue({ ok: false, error: 'Deadline field is required.' });
    await act(async () => root.render(<ProjectSettings context={context} />));
    await act(async () => {});
    const submit = () => act(async () => container.querySelector('button[type="submit"]').click());

    await submit();
    const first = container.querySelector('[role="alert"]');
    expect(first.textContent).toBe('Deadline field is required.');
    await submit();
    expect(container.querySelector('[role="alert"]').textContent).toBe('Deadline field is required.');
    expect(container.querySelector('[role="alert"]')).not.toBe(first);
    expect(writeConfig).not.toHaveBeenCalled();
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
