import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

vi.mock('@forge/bridge', () => ({ requestJira: vi.fn() }));

import { AVAILABILITY_KEY } from './lib/availability';
import { CONFIG_KEY } from './lib/config';
import { MODULE_KEYS, moduleFor } from './modules';

const example = new URL('../../../manifest.yml.example', import.meta.url);
// git tracks only the example; forge deploy reads the local, git-ignored manifest.yml
const local = new URL('../../../manifest.yml', import.meta.url);

// The YAML of one module without comments, whitespace collapsed, so the checks do not depend on indentation
function moduleBlock(manifest, key) {
  const block = manifest.split(`- key: ${key}\n`)[1]?.split(/\n {4}- key:|\n {2}\S|\n\S/)[0];
  return block?.replace(/#.*$/gm, '').replace(/\s+/g, ' ').trim();
}

const onlyWhenOn = `entityPropertyEqualTo: entity: project propertyKey: ${AVAILABILITY_KEY} objectName: enabled value: 'true'`;

describe('manifest.yml.example', () => {
  const manifest = readFileSync(example, 'utf8');

  it('declares every module the app routes to', () => {
    for (const key of Object.keys(MODULE_KEYS)) expect(moduleBlock(manifest, key), key).toBeTruthy();
    expect(moduleFor({ moduleKey: 'time-left-admin' })).toBe('admin');
    expect(moduleFor({ moduleKey: 'time-left-settings' })).toBe('settings');
    expect(moduleFor({ moduleKey: 'other' })).toBe('panel');
  });

  it('shows the panel only in projects that are on and have saved settings', () => {
    const panel = moduleBlock(manifest, 'time-left-panel');
    expect(panel).toContain(`displayConditions: ${onlyWhenOn}`);
    expect(panel).toContain(`entityPropertyExists: entity: project propertyKey: ${CONFIG_KEY}`);
  });

  it('shows the settings page only to Jira administrators in projects that are on', () => {
    expect(moduleBlock(manifest, 'time-left-settings')).toContain(`displayConditions: hasGlobalPermission: ADMINISTER ${onlyWhenOn}`);
  });

  it('keeps the admin page, the write scope and the placeholder app ID', () => {
    expect(manifest).toMatch(/jira:adminPage:\n {4}- key: time-left-admin\n/);
    expect(manifest).toMatch(/- manage:jira-project\b/);
    expect(manifest).not.toMatch(/delete:/);
    // No UI library injects <style> tags any more, so styles need no CSP exception
    expect(manifest).not.toMatch(/unsafe-inline/);
    expect(manifest).toMatch(/app\/REPLACE_ME/);
  });

  it.skipIf(!existsSync(local))('matches the local manifest.yml apart from the app ID', () => {
    const withoutId = (text) => text.replace(/(id: ari:cloud:ecosystem::app\/)\S+/, '$1ID');
    expect(withoutId(readFileSync(local, 'utf8'))).toBe(withoutId(manifest));
  });
});
