import { useEffect, useRef, useState } from 'react';
import { APP_NAME } from '../appInfo';
import { readAvailability } from '../lib/availability';
import { NO_START, readConfig, validateConfig, writeConfig } from '../lib/config';
import { JiraError, jiraGet } from '../lib/jira';
import Message from '../ui/Message';

const DEFAULTS = {
  version: 1,
  deadlineFieldId: '',
  startFieldId: null,
  warning: { type: 'hours', value: 4 },
  pauseStatusIds: [],
  timeZone: null,
};

const PROFILE_ZONE = { label: "Viewer's time zone (default)", value: '' };
// Some systems write a fixed offset all year, with no daylight saving. IANA spells UTC+2 as Etc/GMT-2 (inverted sign)
const FIXED_ZONES = Array.from({ length: 27 }, (_, i) => i - 12).map((h) => {
  const sign = h < 0 ? '-' : '+';
  const hh = String(Math.abs(h)).padStart(2, '0');
  return { label: `UTC${sign}${hh}:00 (fixed, no daylight saving)`, value: h === 0 ? 'UTC' : `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}` };
});
const ZONE_OPTIONS = [
  PROFILE_ZONE,
  ...FIXED_ZONES,
  ...Intl.supportedValuesOf('timeZone').map((z) => ({ label: z, value: z })),
];

/**
 * A saved value missing from the options (a field deleted in Jira, or a time zone this browser lists under
 * another name) gets its own option, so the select shows what Save writes instead of falling back to the first one.
 */
const isMissing = (options, value) => Boolean(value) && !options.some((o) => o.value === value);
const withSaved = (options, value, label) => (isMissing(options, value) ? [...options, { label: label(value), value }] : options);

async function loadOptions(projectKey) {
  const [fields, byType] = await Promise.all([
    jiraGet('/rest/api/3/field'),
    jiraGet(`/rest/api/3/project/${encodeURIComponent(projectKey)}/statuses`),
  ]);
  const dateFields = fields
    // Custom text fields (including read only ones) can hold dates written by other systems, like "2026-11-23 12:00:00"
    .filter(
      (f) =>
        f.schema &&
        (f.schema.type === 'datetime' || f.schema.type === 'date' || (f.schema.type === 'string' && f.schema.custom))
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  // Flatten and deduplicate statuses across issue types
  const statuses = new Map();
  for (const type of byType) for (const s of type.statuses) statuses.set(s.id, s.name);
  return {
    dateFields,
    statuses: [...statuses].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function Summary({ config, options }) {
  const fieldName = (id) => options.dateFields.find((f) => f.id === id)?.name ?? id;
  const statusName = (id) => options.statuses.find((s) => s.id === id)?.name ?? id;
  const w = config.warning;
  return (
    <dl className="summary">
      <dt>Deadline field</dt>
      <dd>{fieldName(config.deadlineFieldId)}</dd>
      <dt>Clock starts</dt>
      <dd>{config.startFieldId === NO_START ? 'None' : config.startFieldId ? fieldName(config.startFieldId) : 'Issue created'}</dd>
      <dt>Due soon</dt>
      <dd>{w.type === 'hours' ? `less than ${w.value} h left` : `less than ${w.value}% left`}</dd>
      <dt>Time zone for values without an offset</dt>
      <dd>{config.timeZone ?? "Viewer's time zone"}</dd>
      <dt>Pause statuses</dt>
      <dd>{config.pauseStatusIds.length ? config.pauseStatusIds.map(statusName).join(', ') : 'None'}</dd>
    </dl>
  );
}

const THRESHOLD_UNITS = [
  { label: 'Hours left', value: 'hours' },
  { label: 'Percent of total time left', value: 'percent' },
];

export default function ProjectSettings({ context }) {
  const { project } = context.extension;
  const { id: projectId, key: projectKey } = project;
  const [available, setAvailable] = useState(null);
  const [options, setOptions] = useState(null);
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(DEFAULTS);
  const [message, setMessage] = useState(null); // { type: 'error' | 'ok', text, id }
  const messageId = useRef(0);
  // Each result gets a new id, so its Message mounts afresh: a repeated error alert is announced again
  const show = (type, text) => setMessage({ type, text, id: ++messageId.current });
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    Promise.all([loadOptions(projectKey), readConfig(projectId), readAvailability(projectId)])
      .then(([opts, config, on]) => {
        setAvailable(on);
        setOptions(opts);
        setSaved(config);
        if (config) setForm(config);
      })
      .catch(() => setLoadFailed(true));
  }, [projectId, projectKey]);

  if (loadFailed) {
    return <Message appearance="danger" role="alert">Could not load the settings. Try reloading the page.</Message>;
  }
  if (!options) return <p className="muted">Loading…</p>;
  // The display condition hides this page for projects that are off; this also covers a stale page or a direct link
  if (!available) {
    return (
      <div className="settings">
        <h2>{APP_NAME}</h2>
        <Message title={`${APP_NAME} is turned off for this project`}>
          <p>A Jira administrator can turn it on in Jira settings, under Apps, {APP_NAME}.</p>
        </Message>
      </div>
    );
  }

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const toggleStatus = (id) =>
    set({
      pauseStatusIds: form.pauseStatusIds.includes(id)
        ? form.pauseStatusIds.filter((s) => s !== id)
        : [...form.pauseStatusIds, id],
    });

  const fieldOptions = options.dateFields.map((f) => ({ label: `${f.name} (${f.id})`, value: f.id }));
  const unavailable = (id) => `Unavailable field (${id})`;
  const startBase = [{ label: 'Issue created', value: '' }, { label: 'None (deadline only)', value: NO_START }, ...fieldOptions];
  const deadlineMissing = isMissing(fieldOptions, form.deadlineFieldId);
  const startMissing = isMissing(startBase, form.startFieldId);
  const deadlineOptions = withSaved(fieldOptions, form.deadlineFieldId, unavailable);
  const startOptions = withSaved(startBase, form.startFieldId, unavailable);
  const zoneOptions = withSaved(ZONE_OPTIONS, form.timeZone, (zone) => zone);
  const unitOptions = form.startFieldId === NO_START ? THRESHOLD_UNITS.slice(0, 1) : THRESHOLD_UNITS;

  const setStart = (value) =>
    set({
      startFieldId: value || null,
      // Percent needs a start to measure against
      ...(value === NO_START && form.warning.type === 'percent' ? { warning: { type: 'hours', value: 4 } } : {}),
    });

  const save = async (e) => {
    e.preventDefault();
    setMessage(null); // the previous result is out of date while this save runs
    const check = validateConfig(form);
    if (!check.ok) return show('error', check.error);
    try {
      await writeConfig(project.id, check.config);
      setSaved(check.config);
      show('ok', 'Saved.');
    } catch (err) {
      const text =
        err instanceof JiraError && err.status === 403
          ? 'Only Jira administrators can change these settings.'
          : `Could not save the settings. Try again.${err instanceof JiraError ? ` (HTTP ${err.status})` : ''}`;
      show('error', text);
    }
  };

  return (
    <form className="settings" onSubmit={save}>
      <h2>{APP_NAME}</h2>

      <div className="field">
        <label htmlFor="dc-deadline" className="field-label">Deadline field</label>
        <select id="dc-deadline" value={form.deadlineFieldId} onChange={(e) => set({ deadlineFieldId: e.target.value })}
          aria-invalid={deadlineMissing || undefined} aria-describedby={deadlineMissing ? 'dc-deadline-error' : undefined}>
          <option value="" disabled>Select a field…</option>
          {deadlineOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {deadlineMissing && (
          <p className="field-error" id="dc-deadline-error">
            This field is no longer available in Jira, so the panel shows a warning instead of the countdown. Choose another field.
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor="dc-start" className="field-label">Start of the clock</label>
        <select id="dc-start" value={form.startFieldId ?? ''} onChange={(e) => setStart(e.target.value)}
          aria-invalid={startMissing || undefined} aria-describedby={startMissing ? 'dc-start-error' : undefined}>
          {startOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {startMissing && (
          <p className="field-error" id="dc-start-error">
            This field is no longer available in Jira, so the clock starts when the issue was created. Choose another start.
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor="dc-zone" className="field-label">Time zone for values without an offset</label>
        <select id="dc-zone" value={form.timeZone ?? ''} aria-describedby="dc-zone-help" onChange={(e) => set({ timeZone: e.target.value || null })}>
          {zoneOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <p className="muted" id="dc-zone-help">
          For text fields such as 2026-11-23 12:00:00. Values with an offset or a date only are not affected. Set the zone the other system writes in; otherwise each viewer&apos;s own zone is used.
        </p>
      </div>

      <fieldset>
        <legend>Due soon threshold</legend>
        <div className="threshold">
          <select
            aria-label="Threshold unit"
            value={form.warning.type}
            onChange={(e) => set({ warning: { type: e.target.value, value: e.target.value === 'hours' ? 4 : 20 } })}
          >
            {unitOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <input
            type="number"
            aria-label="Threshold value"
            min={form.warning.type === 'hours' ? 0.5 : 1}
            max={form.warning.type === 'percent' ? 99 : undefined}
            step={form.warning.type === 'hours' ? 0.5 : 1}
            value={form.warning.value}
            onChange={(e) => set({ warning: { ...form.warning, value: e.target.valueAsNumber } })}
          />
        </div>
      </fieldset>

      <fieldset>
        <legend>Pause statuses</legend>
        <div className="statuses">
          {options.statuses.map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={form.pauseStatusIds.includes(s.id)} onChange={() => toggleStatus(s.id)} />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>

      <button type="submit" className="primary">Save</button>
      {message?.type === 'error' && <Message key={message.id} appearance="danger" role="alert">{message.text}</Message>}
      {/* Always mounted, so screen readers announce "Saved." as a change inside an existing live region */}
      <div role="status">
        {message?.type === 'ok' && <Message key={message.id} appearance="success">{message.text}</Message>}
      </div>

      <h3>Current saved settings</h3>
      {saved ? <Summary config={saved} options={options} /> : <p className="muted">Not configured.</p>}
    </form>
  );
}
