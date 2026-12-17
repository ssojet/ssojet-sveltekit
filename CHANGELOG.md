# Changelog

All notable changes to this project are documented in this file.
This file is maintained by [release-please](https://github.com/googleapis/release-please)
from [Conventional Commits](https://www.conventionalcommits.org/).

## 0.1.0 (2026-12-17)


### Features

* add framework-free core for the /auth routes, cookies and CSRF ([e80f72a](https://github.com/ssojet/ssojet-sveltekit/commit/e80f72a66fb799c73d41b071527be5be85decd91))
* add handle hook, locals.user and requireUser ([175caa6](https://github.com/ssojet/ssojet-sveltekit/commit/175caa698dba55dd22844e7d90967e43efd55d77))
* add SignInButton, SignOutButton and getSSOJet ([4119228](https://github.com/ssojet/ssojet-sveltekit/commit/411922895449160af21e2fea994784d1c7c4a392))


### Bug Fixes

* align env var names, routes and login params with other SSOJet SDKs ([4d37b79](https://github.com/ssojet/ssojet-sveltekit/commit/4d37b79c788335df73e6d1b5122fbc7b2a02089a))

## [Unreleased] - 0.1.0

### Features

- `createSSOJet()` with a `handle` hook (composes with `sequence()`) serving `GET /auth/login`,
  `GET /auth/callback`, `POST /auth/logout` and `GET /auth/session`.
- `locals.user`, plus `locals.ssojet.getAuthState()`, `getAccessToken()` (with refresh) and
  `getSession()`.
- `requireUser(event)` for server load functions, form actions and endpoints.
- `<SignInButton>`, `<SignOutButton>` (native CSRF-protected form) and `getSSOJet()`.
