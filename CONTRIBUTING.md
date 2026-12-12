# Contributing to pageprobe

Thank you for considering contributing to **pageprobe**! Whether you're fixing a bug, adding a new audit check, improving documentation, or proposing a feature, your help is welcome.

## Development Setup

Requirements:
- **Node.js** >= 20.0.0
- **npm** >= 10.0.0

```bash
git clone https://github.com/kayo-benjamin/pageprobe.git
cd pageprobe
npm install
npm run typecheck
npm run build
npm test
```

You can test the CLI locally after building:

```bash
node dist/cli.js https://example.com
```

## Project Architecture

- `src/html.ts` — Zero-dependency HTML parser & entity decoder.
- `src/fetcher.ts` — HTTP client with redirect tracking, timeouts, and concurrency control.
- `src/checks/` — Individual audit suites (`security.ts`, `seo.ts`, `social.ts`, `accessibility.ts`, `links.ts`, `performance.ts`).
- `src/scoring.ts` — Category and overall weighted scoring + letter grades.
- `src/reporters/` — Output formatters (`terminal.ts`, `json.ts`, `markdown.ts`, `html.ts`).
- `src/auditor.ts` — Main `auditUrl` orchestrator.
- `src/cli.ts` — CLI entrypoint.
- `tests/` — Unit and integration test suites using Vitest.

## Design Principles

1. **Zero runtime dependencies**: Keep `dependencies` empty in `package.json`. Use Node.js built-ins and native `fetch`.
2. **ESM NodeNext imports**: All relative imports inside `src/` must use the `.js` extension.
3. **Deterministic tests**: Unit and integration tests should never depend on live external internet hosts; use local `node:http` test servers or mocked `fetchImpl`.
4. **Actionable recommendations**: Every `warn` or `fail` check should explain both *what* was found and *how* to fix it.

## Adding a New Check

1. Add your check function to the appropriate module under `src/checks/`.
2. Assign a unique `id`, clear `title`, `status` (`pass` | `warn` | `fail` | `info`), `weight`, concise `message`, and helpful `recommendation` when not passing.
3. Add unit tests covering pass, warn/fail, and edge cases in `tests/checks.test.ts`.
4. Run `npm run typecheck`, `npm run build`, and `npm test`.

## Pull Request Process

1. Fork the repository and create a branch from `main` (`feat/my-feature` or `fix/my-fix`).
2. Keep pull requests focused and include tests for new behavior.
3. Ensure CI checks pass (`typecheck`, `build`, `test`).
4. Follow [Conventional Commits](https://www.conventionalcommits.org/) for commit messages when possible.
