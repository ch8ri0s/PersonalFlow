# Contributing to PersonalFLOW

Thanks for your interest in PersonalFLOW. This guide covers what you need to
get a change merged.

By taking part in this project you agree to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). To report a security problem, do not open
a public issue: follow [SECURITY.md](SECURITY.md).

## Before you start

- **Bugs and small fixes**: open a pull request directly, or an issue first if
  you are not sure it is a bug.
- **New features or larger changes**: open an issue first and describe the
  problem you want to solve. PersonalFLOW is a local-first, privacy-focused CRM;
  a change that sends user data to a third party by default will not be merged.
- Issues labelled `good first issue` are a good place to start.

## Development setup

Requirements: Node.js 22 (see `.nvmrc`; `package.json` sets the minimum) and
npm. macOS or Windows for running the desktop app.

```bash
git clone https://github.com/<your-user>/PersonalFlow.git
cd PersonalFlow
npm ci
npm run dev
```

Gmail and Google Calendar need your own OAuth client: copy `.env.example` to
`.env.local` and fill in the values. Everything else works without it.

## Branches

The default branch is `dev`. Create your branch from it and open the pull
request against it:

- `feature/<short-name>` for features and bug fixes

`main` holds released versions only; maintainers merge `dev` into it when they
cut a release.

## Coding conventions

The short version (the full guide is [CLAUDE.md](CLAUDE.md) and the nested
`CLAUDE.md` files next to the code):

- **Naming**: the backend (SQL, services, IPC handlers) uses `snake_case`; the
  React frontend uses `camelCase`. Conversion happens in the typed IPC clients
  under `src/renderer/src/ipc/`, never inside services.
- **Data model**: everything is an entity, a relation or an observation in the
  knowledge graph. The schema lives in `src/database/migrations/`.
- **i18n**: every user-facing string goes through `useTranslation()`; no
  hardcoded text.
- **Accessibility**: dialogs include a `DialogDescription`; icon-only buttons
  have an `aria-label`.
- **React keys**: use stable ids, never array indexes.
- **Product name**: write **PersonalFLOW** in user-facing text.

## Checks to run before pushing

```bash
npm run typecheck
npm run lint
npm run test:affected      # tests related to your changes
npm run test:integration   # when you touch services, repositories or migrations
```

Add or update tests for the behaviour you change. CI also enforces coverage on
changed lines; see [tests/CLAUDE.md](tests/CLAUDE.md) for which suites run on
pull requests.

## Sign your commits (DCO)

PersonalFLOW uses the [Developer Certificate of Origin](https://developercertificate.org/)
(DCO) instead of a contributor licence agreement. By adding a `Signed-off-by`
line to a commit, you certify that you wrote the change or otherwise have the
right to submit it under the project's licence:

```
Developer Certificate of Origin
Version 1.1

Copyright (C) 2004, 2006 The Linux Foundation and its contributors.

Everyone is permitted to copy and distribute verbatim copies of this
license document, but changing it is not allowed.


Developer's Certificate of Origin 1.1

By making a contribution to this project, I certify that:

(a) The contribution was created in whole or in part by me and I
    have the right to submit it under the open source license
    indicated in the file; or

(b) The contribution is based upon previous work that, to the best
    of my knowledge, is covered under an appropriate open source
    license and I have the right under that license to submit that
    work with modifications, whether created in whole or in part
    by me, under the same open source license (unless I am
    permitted to submit under a different license), as indicated
    in the file; or

(c) The contribution was provided directly to me by some other
    person who certified (a), (b) or (c) and I have not modified
    it.

(d) I understand and agree that this project and the contribution
    are public and that a record of the contribution (including all
    personal information I submit with it, including my sign-off) is
    maintained indefinitely and may be redistributed consistent with
    this project or the open source license(s) involved.
```

Sign off with `-s`:

```bash
git commit -s -m "fix(contacts): keep the job title when merging duplicates"
```

The line uses your Git name and email, and must match the commit author:

```
Signed-off-by: Jane Doe <jane.doe@example.com>
```

You can use your GitHub `noreply` address if you do not want your email in the
public history.

The **DCO** check fails on a pull request that has an unsigned commit. To sign
commits you already made, run `git rebase --signoff dev` and force-push your
branch.

## Licence

PersonalFLOW is licensed under the
[European Union Public Licence v. 1.2](LICENSE) (EUPL-1.2). Your contributions
are licensed under the same terms; you keep the copyright on what you write.

## Pull requests

- Keep a pull request to one change. Unrelated clean-ups go in a separate one.
- Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org/)
  style: `type(scope): summary`, for example `feat(graph): …` or
  `fix(gmail): …`.
- Fill in the pull request template, including how you tested the change.
- CI runs for contributors from forks only after a maintainer approves it, so
  the first checks can take a while to start.
- A maintainer reviews and merges; pull requests are squash-merged into `dev`.
