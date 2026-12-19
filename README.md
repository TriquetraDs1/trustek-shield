# Trustek Shield

Trustek Shield helps people spot digital deception: fake news, fraudulent websites and fake reviews.

The app is a React single-page app with a landing page, a login, a dashboard and one page per tool:

| Tool | Route | Status |
| --- | --- | --- |
| Fake News Detection | `/tools/fake-news` | Input form only, analysis not connected yet |
| Website Scanner | `/tools/website-scanner` | Input form only, analysis not connected yet |
| Review Analyzer | `/tools/review-analyzer` | Input form only, analysis not connected yet |

## Getting started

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
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript in strict mode |
| `npm test` | Run the tests once (Vitest + Testing Library) |
| `npm run test:watch` | Run the tests in watch mode |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and build on every pull request and every push to `main`.

## Configuration

| Variable | Purpose |
| --- | --- |
| `VITE_FEEDBACK_ENDPOINT` | URL that receives the landing-page feedback form as a JSON POST (for example a Formspree form). If it is not set, the form tells the user feedback isn't connected instead of pretending to send it. |

## Project layout

```
src/
  App.tsx                 Routes
  components/             ProtectedRoute, theme provider and toggle
  components/ui/          shadcn/ui components (add more with the shadcn CLI)
  contexts/AuthContext    Temporary login (see below)
  lib/tools.ts            The list of tools shown on the landing page and dashboard
  pages/                  Landing, Auth, Dashboard, NotFound
  pages/tools/ToolPage    Shared page for every tool
  test/                   Tests
```

To add a tool, add an entry to `src/lib/tools.ts`. To connect a tool to real analysis, replace the body of `handleSubmit` in `src/pages/tools/ToolPage.tsx` with a call to its backend.

## Known limitation: temporary login

Login is a placeholder that runs entirely in the browser. Accounts are stored in `localStorage`, **passwords are stored unhashed**, and accounts don't carry over between browsers or devices. It must be replaced with a real auth provider (for example Supabase Auth, Firebase Auth or Clerk) before the site handles real users.

## Built with

Vite, React, TypeScript, React Router, Tailwind CSS and shadcn/ui. The project was started in [Lovable](https://lovable.dev/projects/ae1e1a8d-f320-489e-891f-fd6af5b60121), and changes pushed here sync back to it.
