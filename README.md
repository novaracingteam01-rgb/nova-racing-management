# NOVA Racing — Team Control

A responsive, browser-based prototype for managing NOVA Racing's team operations.

## Run locally

Open `index.html` in a modern browser, or serve this folder with any static web server.

## Included in v0.1

- Dashboard with roster, activity, upcoming race and application summaries
- Driver roster with search, status filtering, create/edit/delete
- Race calendar with event details and status
- Team results recording
- Recruitment application tracking and decisions
- Staff role guide and demo role switcher
- JSON export/import backup
- Responsive purple / black / white NOVA styling

## Important: prototype status

This version is a **single-browser demo**, not a production multi-user application.

- Data is stored in the browser's localStorage on the device where it is used.
- There is no shared cloud database or synchronization between staff members.
- The role selector is a demonstration only; it does not enforce authorization.
- There is no real login, password reset, or secure account management.
- Do not enter sensitive personal information or real passwords.

## Recommended production next steps

1. Add a hosted database and server-side API.
2. Implement secure authentication, password reset, and role-based authorization.
3. Add audit history, validation, backups, and access controls.
4. Deploy behind HTTPS and test with NOVA staff before wider use.

## Privacy

Keep this repository private. Never commit credentials, API keys, or personal driver data.
