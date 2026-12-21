# Changelog

## Unreleased

- Time left is now off in every project until a Jira administrator turns it on. The new admin page (Jira settings, Apps, Time left) lists all projects with search and paging and has one On/Off switch per project; it saves the project property `time-left-availability`.
- When a project is off, the countdown panel and the project's Time left settings page are hidden. The panel shows only in projects that are on and have saved settings.
- The Enabled switch is gone from the project settings. Projects that were enabled there are off after this update until an administrator turns them on; their saved settings are kept.
- Needs a deploy: the manifest has a new module and new display conditions. No new scopes.
