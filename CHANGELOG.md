# Changelog

## Unreleased

- Time left is now off in every project until a Jira administrator turns it on. The new admin page (Jira settings, Apps, Time left) lists all projects with search and paging and has one On/Off switch per project; it saves the project property `time-left-availability`.
- When a project is off, the countdown panel and the project's Time left settings page are hidden. The panel shows only in projects that are on and have saved settings.
- The Enabled switch is gone from the project settings. Projects that were enabled there are off after this update until an administrator turns them on; their saved settings are kept.
- Needs a deploy: the manifest has a new module and new display conditions. No new scopes.
- The UI no longer uses Atlaskit components: the panel, the settings and the admin page are plain HTML with Atlassian design tokens. The settings use native dropdowns (type the first letters to jump; there is no search box any more). The JS bundle drops from about 1.1 MB to about 330 KB, and the manifest no longer needs the `unsafe-inline` styles exception.
- In the project settings, a saved field that no longer exists in Jira shows as Unavailable field (its ID) with a prompt to choose another, instead of looking like the first option. A saved time zone that the browser lists under another name is kept and shown.
