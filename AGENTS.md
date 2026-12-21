# AGENTS.md

This file provides guidance to coding agents (Claude Code, etc.) when working with code in this repository.

<!-- standards:start -->
## Shared standards

These rules apply to every Forge app we build. The source is `STANDARDS.md` in `../it-operations-forge-template`, and `scripts/sync.sh` copies it here: edit it there, not here. The app-specific sections of this file add to these rules and win when they conflict.

### Workflow

- After cloning, run `npm run setup` once: it installs dependencies and enables the pre-commit hook. `npm run check` must pass before every commit. The hook runs `npm run check:fast`, CI runs `npm run check` on every push.
- Never run `forge deploy`, `forge install`, `forge uninstall`, `forge register`, `forge variables set` or any other environment change yourself: print the exact commands and let the user run them. `forge lint` needs a login, so the user runs it before a deploy.
- `forge deploy` does not build the UI: build first. The user hard refreshes Jira after a deploy.
- Commit or push only when the user asks. User-visible changes go under `## Unreleased` in `CHANGELOG.md`.
- Shared files (see the template README) change in the template first, then `scripts/sync.sh` copies them into each app.

### Privacy and security

- Frontend only by default: no resolvers, no `@forge/api`, no `asApp()`, no Forge storage, KVS or SQL, no triggers, unless this app's own sections say otherwise. If a call fails as the user, do not switch to `asApp()`.
- No external egress (`permissions.external`), no remote CDNs, fonts or scripts, no analytics or telemetry.
- Never log, store or write to a file tokens (for example `mediaJwtToken`), user `emailAddress` or other personal data. No `console` calls in UI code.
- No `delete:*` scopes and no delete calls unless this app's own sections allow them. Ask for the fewest scopes that work.
- `manifest.yml` is gitignored because it holds the app id. The committed copy is `manifest.yml.example` with `REPLACE_ME`: mirror every other manifest change there. Never commit `.env`; `.env.example` lists the variables.

### Dependencies

- Runtime dependencies: React, `react-dom`, `@forge/bridge`, `@atlaskit/tokens` and `fflate`; apps with resolvers add the `@forge/*` packages they need. Dev tooling: Vite, `@vitejs/plugin-react`, ESLint 9 (pinned major), Vitest. Ask before adding anything else. No UI component libraries in new apps.
- Dependabot opens one monthly PR for minor and patch updates; major updates come as separate PRs (ESLint majors are ignored).
- Use the Node version from `.nvmrc`.

### Code, docs and UI copy

- English for code, comments, docs and commit messages. Reply to the user in Ukrainian.
- Never use the em dash character anywhere: the check fails on it.
- Sentence case in the UI. The display name lives in one place in code (`src/appInfo.js` in new apps) and in the manifest.
- UI follows `../it-operations-forge-template/DESIGN.md`: read it before UI work and finish with its checklist (section 16). Plain HTML components and `var(--ds-...)` tokens with fallbacks, no hard-coded colors.
- Before working with Atlassian APIs read `../it-operations-forge-template/api-notes.md`; add new verified findings there with their source.

### Quality gate

- `npm run check` runs the rules in `scripts/check-rules.mjs`, lint, tests, the build and the bundle size check.
- Never disable a rule, skip a test or raise a limit just to get a green check: fix the cause or tell the user.
<!-- standards:end -->

## What this is

An Atlassian Forge **Custom UI** app (React + Vite) that shows an SLA-like countdown to a Jira date field in the issue view sidebar, plus a per-project settings page and a Jira admin page that turns the app on or off per project. `README.md` has the architecture decisions and the manual test plan. Optional local specifications in `.claude/prompt.md` are git-ignored and are not required to work with the repository.

## Commands

Use **Node 24** (`.nvmrc`) for the Forge CLI and jsdom component tests. With nvm, run `nvm install` and `nvm use` from the repository root before running the commands below.

```bash
npm run setup                                   # once after cloning: npm ci in static/app and enable the pre-commit hook
npm run check                                   # full gate: rules, lint, tests, build, bundle size
npm run check:fast                              # rules and lint (the pre-commit hook)
npm run lint                                    # ESLint for static/app
npm test                                        # vitest run (same as npm --prefix static/app test)
npm --prefix static/app exec vitest run src/lib/clock.test.js   # one file
npm --prefix static/app exec vitest run -t "breached"           # one test by name
npm run build                                   # vite build -> static/app/build
npm run deploy                                  # build, then forge deploy (the user runs it)
```

`manifest.yml` is **git-ignored** (it holds the app-specific `app.id`). The tracked template is `manifest.yml.example` (with `REPLACE_ME`); a fresh checkout needs `cp manifest.yml.example manifest.yml` and then `forge register`. **Whenever you change `manifest.yml` (modules, scopes, permissions, resources), make the same change in `manifest.yml.example`.** The example must never contain a real `app.id` or any other app/site-specific identifier.

`forge login` and `forge register` are interactive; the user runs them. Full command list: `.claude/deploy-guide.md`.

## Architecture

- **No backend, by decision.** No `function` modules, resolvers, Forge storage, triggers or external fetches. All Jira access is `requestJira` from `@forge/bridge`, as the current user. If something seems to need a backend, stop and ask.
- **One static resource, three modules.** `manifest.yml` points `jira:issueContext` (countdown panel), `jira:projectSettingsPage` and `jira:adminPage` at `static/app/build`. `src/main.jsx` routes on `context.moduleKey` via `src/modules.js` (`time-left-panel` / `time-left-settings` / `time-left-admin`); `src/manifest.test.js` checks that the manifest example matches these keys, the property keys and the display conditions.
- **Availability = Jira project property** `time-left-availability` = `{"enabled": true|false}` (`lib/availability.js`), the same design as Jira Worklog Reports. Only `true` is on; a missing property is off, so every project, including a new one, starts off. Only the admin page (`admin/`) writes it; turning off writes `false` and keeps the config. The panel needs it on and an existing `time-left-config` (`entityPropertyEqualTo` and `entityPropertyExists` at one level, which Jira ANDs); the settings page needs it on and `hasGlobalPermission: ADMINISTER`. Both also read it in the app and show a "turned off" text, and a failed read is an error, never "off". Renaming the key or changing `enabled` away from a boolean breaks the display conditions.
- **Config = Jira project property** `time-left-config` (`lib/config.js`). It is validated on every read and on write; invalid or missing means "not configured". It has no on/off flag: an `enabled` field left by older versions is ignored and dropped on the next save. Jira enforces who can write it (403 shows a friendly message), and the settings page itself is only shown to Jira administrators. This is a UI restriction only: project admins can still write both project properties via REST, so don't describe it as enforced.
- **`lib/clock.js` is the pure core** (no I/O, epoch ms): `parseJiraDate`, `resolveDateField`, `computeClock`. The deadline comes from another system, so pause statuses only add a Paused label and never move it; breached wins over paused; completion stops the clock at `resolutiondate`. UI code (`panel/DeadlinePanel.jsx`) only fetches, calls these, and renders.
- **Panel data flow:** read availability and config in parallel → issue (`expand=names`) → compute. It refetches on the `JIRA_ISSUE_CHANGED` bridge event. `useTicker` ticks every 1s when under a day remains, otherwise every 30s, and stops while the tab is hidden.
- **Field type is inferred from the value** (`YYYY-MM-DD` means date-only, end of day in the user's timezone from the context) so the panel doesn't need an extra `/field` call. A datetime with no offset (`2026-11-23 12:00:00`, text fields filled by other systems) is read in the optional `timeZone` from the config, falling back to the user's zone, never the browser's; values with an offset ignore it.

## Gotchas

- `@forge/bridge` throws on import outside Jira. Tests that import `jira.js`, `config.js` or `availability.js` must `vi.mock('@forge/bridge', ...)` and inject a `transport` argument (see `config.test.js`).
- Jira timestamps look like `+0200` (no colon); always parse with `parseJiraDate`.
- The panel and settings use Atlaskit components (lozenge, button, select, checkbox, textfield, section-message) plus plain CSS with design tokens (`App.css`). The admin page is plain HTML with token-only CSS, plus `SectionMessage` for errors; do not add Atlaskit components to it. Atlaskit injects `<style>` tags, hence `permissions.content.styles: ['unsafe-inline']` in the manifest. Its bundle also contains a Statsig feature-gate client (via `@atlaskit/platform-feature-flags`); the app never initializes it, and `ProjectSettings.test.jsx` guards that rendering makes no network requests. Keep it that way (no external egress). jsdom tests need the `matchMedia` stub in `src/test-setup.js`.
- Scopes are `read:jira-work` and `manage:jira-project`. Saving either project property (`PUT /project/{id}/properties/{key}`) needs `manage:jira-project`; without it Jira answers 401. Adding a scope needs `forge deploy` and then `forge install --upgrade`.
- Consent for non-owner users only works in the `production` Forge environment.

## App-specific rules

- No backend, by decision (see Architecture): the frontend-only default of the shared standards applies unchanged.
- `config.maxBundleKb` is 1100 in `package.json` because the Atlaskit components bundle about 1.1 MB of JS (the main chunk alone is about 840 kB). It should come down, not go up.
