// Module keys from manifest.yml; one bundle serves all three
export const MODULE_KEYS = {
  'time-left-panel': 'panel',
  'time-left-settings': 'settings',
  'time-left-admin': 'admin',
};

/** Which page to render for a Forge context; an unknown module gets the panel */
export const moduleFor = (context) => MODULE_KEYS[context?.moduleKey] ?? 'panel';
