import { JiraError, jiraGet, jiraPut } from './jira';

/**
 * Jira project property that turns the app on for a project: `{ "enabled": true }` or `{ "enabled": false }`.
 * Only `true` turns it on, so projects without the property are off. Jira administrators set it on the admin
 * page. The manifest display conditions of the panel and the settings page read the same key and field.
 */
export const AVAILABILITY_KEY = 'time-left-availability';

const propertyPath = (projectId) =>
  `/rest/api/3/project/${encodeURIComponent(projectId)}/properties/${AVAILABILITY_KEY}`;

/** On only for `enabled: true`; a missing or malformed value means off */
export const isEnabled = (value) => value?.enabled === true;

/** @returns {Promise<boolean>} false when the property is missing; other failures throw, so "unknown" never reads as "off" */
export async function readAvailability(projectId, transport) {
  try {
    const prop = await jiraGet(propertyPath(projectId), transport);
    return isEnabled(prop.value);
  } catch (e) {
    if (e instanceof JiraError && e.status === 404) return false;
    throw e;
  }
}

/** Turning off writes `false`; nothing is deleted. Needs `manage:jira-project` and Jira or project admin rights. */
export async function writeAvailability(projectId, enabled, transport) {
  await jiraPut(propertyPath(projectId), { enabled: enabled === true }, transport);
}

/**
 * One page of projects with their availability, sorted by name. `action=view` also lists projects the user
 * only administers. Returns { projects: [{ id, key, name, enabled }], total, isLast, nextStartAt }.
 */
export async function searchProjects({ query = '', startAt = 0, maxResults = 50 } = {}, transport) {
  const params = new URLSearchParams({
    startAt: String(startAt),
    maxResults: String(maxResults),
    orderBy: 'name',
    action: 'view',
    properties: AVAILABILITY_KEY,
  });
  if (query.trim()) params.set('query', query.trim());

  let data;
  try {
    data = await jiraGet(`/rest/api/3/project/search?${params}`, transport);
  } catch (e) {
    // Jira documents 404 for "no projects match the search criteria": an empty page, not an error
    if (!(e instanceof JiraError && e.status === 404)) throw e;
    data = { values: [], total: 0, isLast: true };
  }
  const values = data?.values ?? [];
  const nextStartAt = startAt + values.length;
  return {
    projects: values.map((p) => ({
      id: String(p.id),
      key: p.key,
      name: p.name,
      enabled: isEnabled(p.properties?.[AVAILABILITY_KEY]),
    })),
    total: data?.total ?? nextStartAt,
    // An empty page also ends the list, so a wrong `isLast` cannot loop forever
    isLast: values.length === 0 || data?.isLast !== false,
    nextStartAt,
  };
}
