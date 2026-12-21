<div align="center">

# ⏳ Time Left

**Live SLA-like countdown to a Jira date field in the issue sidebar.**

Shows a real-time countdown to a configured deadline field (custom Date Time or system Due date) directly in the Jira issue view, with a Paused label for issues sitting in configured statuses.

![Forge](https://img.shields.io/badge/Atlassian-Forge-0052CC?logo=atlassian&logoColor=white)
![Runtime](https://img.shields.io/badge/runtime-nodejs24.x-339933?logo=nodedotjs&logoColor=white)
![UI](https://img.shields.io/badge/UI-React%20%2B%20Vite-61DAFB?logo=react&logoColor=black)
![Storage](https://img.shields.io/badge/storage-Jira%20Project%20Property-6554C0)
![Egress](https://img.shields.io/badge/external%20egress-none-2EA44F)
![Distribution](https://img.shields.io/badge/distribution-private-lightgrey)

</div>

---

## 🎬 Demo

> **Screenshot placeholder** - The panel appears in the issue view sidebar showing the countdown, state badge, and progress bar. The time updates live (1s when < 1 day remaining, 30s otherwise).

---

## ✨ Why

Jira's native date fields show static values. Teams tracking SLAs or internal deadlines need a **live, at-a-glance indicator** that reflects actual time remaining, and updates automatically. Time Left provides this as a lightweight Forge app with **zero backend costs** and **no external dependencies**.

| | |
|---|---|
| 🎯 **Live countdown** | Updates in real-time with sub-second precision, adapts tick rate to remaining time |
| 📊 **Smart states** | On track, Due soon, Paused, Breached, Met, Missed, No deadline - with color-coded badges |
| ⏸️ **Pause label** | Issues in configured pause statuses show a Paused badge; the deadline and the countdown are not changed |
| 🪶 **Zero cost** | Pure frontend, no function modules, no storage, no egress - runs entirely on Atlassian |
| ⚡ **Lightweight** | Single static resource, three modules (panel, project settings, admin page), ~330 kB of JS, no UI library |
| 🎨 **Native look** | Plain HTML with Atlassian design tokens (light/dark) |
| 🔒 **Off by default** | Jira administrators turn the app on per project on one admin page; each project is then configured in its own settings |

---

## 🧭 How it works

```mermaid
flowchart LR
    A[Issue View] -->|context| B[DeadlinePanel]
    B -->|read| C[Project Property: time-left-config]
    B -->|fetch| D[Issue]
    D -->|parse| E[clock.js]
    E -->|compute| F[State + Remaining]
    F -->|render| B
    B -->|events| G[JIRA_ISSUE_CHANGED]
    G -->|refresh| B
```

1. **Panel initialization:** The `time-left-panel` Custom UI module loads in the issue sidebar, reads the project's `time-left-config` property
2. **Data fetch:** Fetches the issue with configured fields (`deadlineFieldId`, `startFieldId`, status, created, resolutiondate)
3. **Clock computation:** Pure functions in `lib/clock.js` parse Jira dates and compute the remaining time
4. **State determination:** Determines state (on-track, warning, paused, breached, met, missed) based on remaining time, pause status, and completion
5. **Live updates:** The `useTicker` hook drives re-computation every 1s (< 1 day remaining) or 30s (longer), pauses when the browser tab is hidden
6. **Event refresh:** Listens for `JIRA_ISSUE_CHANGED` bridge events to refetch after field edits

---

## 🗄️ Stored data

**Both records are Jira project properties, not Forge storage.**

### Availability: `time-left-availability`

- Jira REST API: `PUT /rest/api/3/project/{projectId}/properties/time-left-availability`, written only by the admin page
- Value: `{ "enabled": true }` or `{ "enabled": false }`. Only `true` turns the app on: a project without the property is off, and so is every new project
- Turning a project off writes `false` and keeps its settings, so turning it on again restores them

### Settings: `time-left-config`

- Jira REST API: `PUT /rest/api/3/project/{projectId}/properties/time-left-config`, written by the project settings page
- Both writes need the `manage:jira-project` scope and the Administer projects or Administer Jira permission

### Structure

```json
{
  "version": 1,
  "deadlineFieldId": "customfield_10234",
  "startFieldId": null,
  "warning": { "type": "hours", "value": 4 },
  "pauseStatusIds": ["10005", "10012"]
}
```

### Configuration fields

| Field | Type | Description |
|---|---|---|
| `version` | number | Config schema version (currently 1) |
| `deadlineFieldId` | string | Jira field ID for the deadline (custom Date Time or system Due date) |
| `startFieldId` | string\|null | Jira field ID for the clock start, or `null` for issue created, or `"none"` for deadline-only |
| `warning.type` | string | Threshold type: `"hours"` or `"percent"` |
| `warning.value` | number | Threshold value: hours remaining or percentage of total time |
| `pauseStatusIds` | string[] | Status IDs that show the Paused badge (the deadline is not extended) |
| `timeZone` | string\|absent | Optional IANA zone (for example `Europe/Kyiv`) used to read datetime values that have no offset, such as the text `2026-11-23 12:00:00`. Absent means each viewer's own time zone, so set it for text fields |

Configs saved before the admin page existed also carry `enabled`. The app ignores it and drops it on the next save; only the availability property turns the app on.

> [!WARNING]
> Invalid or missing configuration means the app is "not configured" for that project.

> [!NOTE]
> The panel's display conditions in `manifest.yml` need both `time-left-availability.enabled == 'true'` (`entityPropertyEqualTo`) and an existing `time-left-config` (`entityPropertyExists`), so the panel only appears in projects that are turned on and have saved settings. The settings page needs `hasGlobalPermission: ADMINISTER` and the same availability condition.

---

## 🔑 Scopes

The app requests only the permissions it needs to function:

| Scope | Why |
|---|---|
| `read:jira-work` | Read issues, fields, statuses, and the project property configuration |
| `manage:jira-project` | Write the `time-left-config` (project settings) and `time-left-availability` (admin page) project properties |

> [!IMPORTANT]
> Adding or changing scopes requires `forge deploy` followed by `forge install --upgrade`.

---

## ⚙️ Configuration

### Turning the app on

The app is off in every project until a Jira administrator turns it on in **Jira settings → Apps → Time left**. That admin page lists all projects with search and paging and has one On/Off switch per project; it has no other settings. When a project is off, both the countdown panel and the project's Time left settings page are hidden.

### Project settings

Once a project is on, its settings are managed in **Project settings → Time left** (visible only to Jira administrators, and only in projects that are on). The panel appears after the settings are saved.

| Option | Values | Default |
|---|---|---|
| **Deadline field** | Any Date, Date Time or custom text field (text must look like `2026-11-23 12:00:00`; anything else shows No deadline) | - |
| **Clock starts** | Issue created / None / Any Date, Date Time or custom text field | Issue created |
| **Due soon threshold** | Hours left or Percent of total time | 4 hours |
| **Pause statuses** | Any project statuses (multi-select) | Empty |
| **Time zone for values without an offset** | Any IANA time zone | Viewer's time zone |

### Access control

- **Who can view:** Any user who can view the issue can see the countdown panel
- **Who can turn the app on or off:** Jira administrators, on the admin page (Jira itself limits `jira:adminPage` to them)
- **Who can configure:** Only Jira administrators can access the settings page, and only in projects that are on (manifest display conditions)
- **Who can write config:** Users need `manage:jira-project` scope; Jira returns 403 if the user lacks permission, and the settings page shows a friendly message

> [!NOTE]
> This is a **UI restriction, not a security boundary**: a project admin can still write the `time-left-config` and `time-left-availability` properties via the Jira REST API directly. The panel only displays data the viewing user can already see in Jira.

---

## 🛠️ Development

### Prerequisites

- **Node.js:** 24 (`.nvmrc` provided)
- **Forge CLI:** `npm install -g @forge/cli`
- **Jira Cloud:** A Jira Cloud site where you have administrator access

### Setup

```bash
# Use correct Node version
nvm install
nvm use

# Install Forge CLI and dependencies
npm install -g @forge/cli
cp manifest.yml.example manifest.yml   # manifest.yml is git-ignored
forge login                               # use your Atlassian developer account
forge register                            # interactive; writes app.id into manifest.yml
npm run setup
```

> [!NOTE]
> `manifest.yml` is **not tracked in git** because it contains the app registration (`app.id`). The repository ships `manifest.yml.example` with a placeholder `app.id` (`REPLACE_ME`); replace it by running `forge register`. Whenever you change `manifest.yml` (modules, scopes, permissions, resources), make the same change in `manifest.yml.example` (keeping `REPLACE_ME` instead of the real `app.id`).

### Build commands

```bash
npm run build             # vite build -> static/app/build
npm test                  # vitest (clock, config, format, panel refresh)
npm --prefix static/app exec vitest run src/lib/clock.test.js   # one file
npm --prefix static/app exec vitest run -t "breached"           # one test by name
npm run lint              # ESLint for static/app
npm run check             # rules, lint, tests, build and bundle size
```

### Deploy commands

```bash
# Development environment
forge deploy -e development
forge install -e development --site your-site.atlassian.net --product jira
forge tunnel              # local development with hot reload

# Production environment
forge deploy -e production
forge install -e production --site your-site.atlassian.net --product jira
```

> [!WARNING]
> Users can only grant the app consent in the `production` environment. In `development` and `staging`, only the app owner can use it.

<details>
<summary><b>Project layout</b></summary>

```text
.
├── .nvmrc                         # Node version (24)
├── LICENSE
├── PRIVACY.md                     # Privacy policy
├── AGENTS.md                      # Coding agent guidance
├── manifest.yml                   # Forge manifest (git-ignored)
├── manifest.yml.example           # Template for manifest.yml
├── package.json                   # Root package.json
├── static/
│   └── app/
│       ├── package.json           # App dependencies (React, Vite, Forge bridge)
│       ├── vite.config.js         # Vite configuration
│       ├── src/
│       │   ├── main.jsx           # Entry point, routes by moduleKey
│       │   ├── modules.js         # Module keys from the manifest
│       │   ├── appInfo.js         # Display name in code
│       │   ├── manifest.test.js   # Manifest example matches the code
│       │   ├── App.css            # Styles with design tokens
│       │   ├── ui/
│       │   │   └── Message.jsx     # The one message component (from the template)
│       │   ├── admin/
│       │   │   ├── AdminPage.jsx   # Jira admin page: On/Off per project
│       │   │   └── adminRows.js    # Admin list state (search, paging, races)
│       │   ├── lib/
│       │   │   ├── availability.js # time-left-availability property and project search
│       │   │   ├── clock.js        # Pure core: parse, timeline, compute
│       │   │   ├── clock.test.js   # Unit tests for clock.js
│       │   │   ├── config.js       # Config validation + Jira project property I/O
│       │   │   ├── config.test.js  # Unit tests for config.js
│       │   │   ├── format.js       # Date/time formatting
│       │   │   ├── format.test.js  # Unit tests for format.js
│       │   │   └── jira.js          # requestJira wrapper + JiraError
│       │   ├── panel/
│       │   │   ├── DeadlinePanel.jsx   # Issue sidebar countdown panel
│       │   │   └── useTicker.js     # Tick hook (1s or 30s)
│       │   └── settings/
│       │       └── ProjectSettings.jsx  # Per-project settings page
│       └── index.html
└── build/                          # Vite build output (static/app/build)
```

</details>

---

## 🧪 Manual Test Plan

- [ ] **Create field:** Create a Date Time custom field "Deadline" and add it to a test project's screens
- [ ] **Off by default:** Before turning anything on, the panel and *Project settings → Time left* are hidden in every project, including a new one
- [ ] **Turn on:** In *Jira settings → Apps → Time left*, find the test project and turn it on. *Project settings → Time left* appears; the panel stays hidden until settings are saved
- [ ] **Configure:** In *Project settings → Time left*, choose "Deadline", set threshold to 4 hours, select a pause status like "Waiting for customer", and save
- [ ] **Check states:** Verify deadline in 2 days (On track), in 2 hours (Due soon), in the past (Breached), and empty (No deadline)
- [ ] **Test pauses:** Move the issue to the pause status: the badge says Paused and the countdown keeps running. Move it back: the badge returns to normal
- [ ] **Resolution:** Resolve the issue before and after the deadline to verify *Met* and *Missed* with correct "to spare"/"late" values
- [ ] **System field:** Switch the deadline field to the system *Due date* to check end-of-day behavior in your timezone
- [ ] **Unconfigured project:** Ensure the panel does not appear in a project that is on but has no saved settings
- [ ] **Turn off:** Turn the project off on the admin page: the panel and the settings page disappear after a reload; turn it on again and the saved settings are back
- [ ] **Not an admin:** A user without Administer Jira sees neither the admin page nor the settings page
- [ ] **UI Edge cases:** Test in Dark mode and with a narrow browser window

---

## 📊 Clock States

The clock can be in one of seven states, determined by the `computeClock` function:

| State | Condition | Appearance |
|---|---|---|
| **on-track** | Remaining time > 0, not paused, not in warning | Green (success tone) |
| **warning** | Remaining time below threshold (hours or %) | Yellow/Orange (warning tone) |
| **paused** | Issue is in a configured pause status | Gray (neutral tone) |
| **breached** | Remaining time < 0 (overdue) | Red (danger tone) |
| **met** | Issue completed with remaining time ≥ 0 | Green (success tone) |
| **missed** | Issue completed with remaining time < 0 | Red (danger tone) |
| **no-deadline** | No deadline field configured or field is empty | Gray (neutral tone) |

> [!NOTE]
> *Breached* always wins over *paused*. If an issue is both paused and breached, it shows as Breached.

---

## ⚠️ Known Limitations

| Limitation | Description |
|---|---|
| **Visibility** | Shows only in the issue view sidebar. Lists and boards show the native Deadline field. |
| **JQL & Pauses** | Pauses do not change the deadline, so JQL on the Deadline field matches what the panel shows. |
| **Working hours** | No working-hours calendars in v1; the clock runs 24/7. |
| **Alerts** | Does not send notifications. Use Jira Automation (e.g., scheduled rule with `"Deadline" <= 2h AND statusCategory != Done`). |
| **Collapsed state** | The collapsed issue panel can't show a dynamic state lozenge (would require a function module). |
| **Date-only fields** | Fields like Due date default to end of day (23:59:59.999) in the user's timezone. |

---

## 🔮 Future Work

- 📅 **Working-hours calendars** - Pure math in `clock.js`, configurable per project
- 📊 **Dashboard gadget** - A `jira:dashboardGadget` listing nearest deadlines via JQL (frontend-only)
- 💾 **Store effective deadline** - In an issue property so JQL can use it (needs triggers/billed Forge Functions)
- 🌐 **Multiple timezones** - Support for teams across different timezones

---

## 📜 License

Code is under the [MIT License](LICENSE). Third-party dependencies retain their own licenses.

---

## 🔒 Privacy

See [PRIVACY.md](PRIVACY.md) for detailed data usage, config storage, and deletion policies.

---

*Last updated: 2025-01-15 | Status: Active development, private distribution*
