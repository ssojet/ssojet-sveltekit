# Changelog

All notable changes to this project are documented in this file.
This file is maintained by [release-please](https://github.com/googleapis/release-please)
from [Conventional Commits](https://www.conventionalcommits.org/).

## [Unreleased] - 0.1.0

### Features

- `createSSOJet()` with a `handle` hook (composes with `sequence()`) serving `GET /auth/login`,
  `GET /auth/callback`, `POST /auth/logout` and `GET /auth/session`.
- `locals.user`, plus `locals.ssojet.getAuthState()`, `getAccessToken()` (with refresh) and
  `getSession()`.
- `requireUser(event)` for server load functions, form actions and endpoints.
- `<SignInButton>`, `<SignOutButton>` (native CSRF-protected form) and `getSSOJet()`.
