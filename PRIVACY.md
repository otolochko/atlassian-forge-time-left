# Privacy Policy: Time Left for Jira

Last updated: 2026-12-21

Time Left ("the app") is an Atlassian Forge app for Jira Cloud. It shows a live countdown to a date field in the issue view, has a settings page for each project, and has a Jira admin page that turns the app on or off per project.

## Summary

- The app has **no developer-operated backend**. Its interface runs in your browser inside Jira, is hosted on Atlassian Forge, and calls Jira through Forge Bridge.
- The app has no developer-operated data collection endpoint and does not send Jira data to the developer or an external service.
- Installing the app does not give the developer a separate account or access to your Jira site.
- The only data the app stores is whether it is turned on for a project and that project's configuration, as two properties of your Jira project.

## Data the app accesses

The app reads this data from your Jira site, using the permissions of the signed-in user:

| Data | Why |
| --- | --- |
| Issue ID/key, status, created date, resolution date, status-category change date, configured date fields, and field names | To calculate and display the countdown |
| Field metadata returned by Jira, including names, IDs, and schemas | To build the date-field selector; the settings page filters the returned list to date and datetime fields |
| Project statuses and associated issue-type metadata | To build the pause-status selector |
| Project property `time-left-config` | To read and save the project settings |
| Project property `time-left-availability` | To check whether the app is turned on for a project, and to turn it on or off from the admin page |
| Project IDs, keys and names returned by the project search | To list projects on the admin page |
| Forge context, including locale, time zone, issue/project identifiers, and any account/site identifiers provided by Forge | To select the app view, identify the issue and project, and format dates and times |

The app does not separately request issue summaries, descriptions, comments, attachment contents, or user profiles.

## Data the app stores

The app stores up to two records per project, both as Jira project properties:

- `time-left-availability`: whether the app is turned on for the project (`true` or `false`)
- `time-left-config`: the IDs of the deadline and start fields, the "due soon" threshold, the IDs of the pause statuses and the optional time zone

The records live in your Jira site. They contain settings and identifiers, rather than issue contents or user profile details. Uninstalling the app does not delete them automatically. An administrator with the required Jira permissions can delete them through the [Jira project properties API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-project-properties/#api-rest-api-3-project-projectidorkey-properties-propertykey-delete).

Issue data and API responses are processed in browser memory while the app is open. The application code does not persist them to Forge storage, a separate database, cookies, or browser local storage, and does not implement analytics or tracking. The browser may cache the app's static files; Jira and Forge manage their own authentication and platform operations.

## Permissions (scopes)

| Scope | Use |
| --- | --- |
| `read:jira-work` | Read issues, fields, statuses, and the project property |
| `manage:jira-project` | Save the app's configuration and its on/off state as project properties |

All Jira API requests use [Forge Bridge `requestJira`](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestJira/) on behalf of the signed-in user. Access is limited by both the app's declared scopes and that user's Jira permissions. Saving the configuration or the on/off state requires the Administer projects or Administer Jira permission.

## Sharing and third parties

The app does not transmit Jira data to the developer or external services. It does not sell data or use it for advertising. If you contact the maintainer and supply information in a support request, that information is separate from the app's automatic data processing.

Your data is processed by Atlassian (Jira and Forge) under your agreement with Atlassian. See the [Atlassian Privacy Policy](https://www.atlassian.com/legal/privacy-policy).

## Data retention and deletion

The app has no developer-operated data store. Its issue data is held in browser memory during use, and its saved configuration and on/off state remain in the Jira project properties until overwritten or deleted. Atlassian controls retention of Jira data and platform records under your agreement with Atlassian.

To remove the app and its data, have an administrator delete the `time-left-config` and `time-left-availability` properties from each project that has them, then uninstall the app. Uninstalling alone leaves the project properties in Jira. Turning the app off for a project also leaves its saved configuration in place.

## Security

The app calls Jira through Atlassian's Forge Bridge over HTTPS. It has no developer-operated server and does not require users to provide API tokens. Authentication for those requests is managed by Jira and Forge.

## Children

The app is a workplace tool and is not directed at children.

## Changes to this policy

If the app's data handling changes, for example if a backend is added, this policy will be updated and the date above changed.