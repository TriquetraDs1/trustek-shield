# Working on Trustek

Requires Node.js 20.19+ or 22.12+ and npm.

```sh
npm ci
cp .env.example .env.local   # optional, see "Configuration"
npm run dev                  # http://localhost:8080
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on localhost:8080 (add `-- --host` to reach it from other devices) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | ESLint (app, scripts and the browser extension) |
| `npm run typecheck` | TypeScript in strict mode |
| `npm test` | Run the tests once (Vitest + Testing Library) |
| `npm run test:watch` | Run the tests in watch mode |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and build on every pull request and every push to `main`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `VITE_FEEDBACK_ENDPOINT` | URL that receives the landing-page feedback form as a JSON POST (for example a Formspree form). If it is not set, the form tells the user feedback isn't connected instead of pretending to send it. |

## Deploying

See [DEPLOY.md](../DEPLOY.md). Everything runs on free plans, and the Deploy workflow does the work once the secrets are set.

## Project layout

```
src/
  App.tsx                 Routes
  components/             Theme provider and toggle
  components/ui/          Button, inputs, labels, tabs and the progress line
  lib/tools.ts            The list of tools shown on the landing page and dashboard
  pages/                  Landing, Dashboard, NotFound
  pages/tools/ToolPage    Shared page for every tool
  test/                   Tests
```

To add a tool, add an entry to `src/lib/tools.ts`. Then add its component to `CHECKS` in `src/pages/tools/ToolPage.tsx`. The home page leads with links and messages; give anything else `extra: true`.

## No accounts

Every check works without signing in, and Trustek never asks for a password. An earlier version had a placeholder login that kept unhashed passwords in `localStorage`; `src/main.tsx` deletes that data on the next visit. If a feature needs accounts later, use a real provider such as Supabase Auth.

## Built with

Vite, React, TypeScript, React Router, Tailwind CSS and Radix UI (labels and tabs). Type is set in Mukta and Anek Latin by Ek Type. Results use words, not icons, so they don't depend on colour or a symbol being understood. The project was started in [Lovable](https://lovable.dev/projects/ae1e1a8d-f320-489e-891f-fd6af5b60121), and changes pushed here sync back to it.
