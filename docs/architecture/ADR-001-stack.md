# ADR 001 · Application foundation

Accepted for the foundation on 27 November 2026.

## Runtime and tooling

Use Node.js 24 LTS and npm 11 workspaces, verified with Node.js 24.22.3 and npm 11.19.1. The workspace pins resolution in one lockfile, uses TypeScript 5.9 in strict mode, and runs formatting, lint, type checks, tests and builds both locally and in CI. Node.js 24 satisfies the selected framework and ORM requirements and is already installed in the development environment. [Node.js release schedule](https://nodejs.org/en/about/previous-releases) · [NestJS runtime requirements](https://docs.nestjs.com/first-steps) · [Vite 7 runtime requirements](https://v7.vite.dev/guide/) · [Prisma runtime requirements](https://www.prisma.io/docs/orm/reference/system-requirements)

ESLint 10 is the supported linting line for this foundation. The TypeScript and React Hooks plugins support it. [ESLint version support](https://eslint.org/version-support/) · [typescript-eslint dependency versions](https://typescript-eslint.io/users/dependency-versions/)

## Components

- **API** uses NestJS 11 as a modular monolith with REST and an OpenAPI document. Separate liveness and readiness contracts let callers identify database availability without exposing configuration or query errors.
- **Web** uses React 19, React Router 7, TanStack Query 5 and Vite 7. The local dev and preview servers forward relative API paths. Keeping browser requests relative supports a same-origin topology and keeps database credentials on the server.
- **Data** uses PostgreSQL 18 and Prisma ORM 7 with the PostgreSQL driver adapter. Schema changes are reviewed as versioned SQL migrations. The first migration establishes the organization identity table. PostgreSQL can run in a dedicated Windows cluster or via Compose.

```mermaid
flowchart LR
    Browser["React browser shell"] -->|"Same-origin /api requests"| Vite["Local Vite proxy"]
    Vite -->|"Loopback REST"| API["NestJS API"]
    API -->|"Prisma / PostgreSQL adapter"| DB[("PostgreSQL 18")]
```

The production topology and tenant authorization model will be decided and verified in their respective phases.
