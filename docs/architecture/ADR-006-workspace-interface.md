# ADR 006 · Workspace interface and theme

## Decision

The workspace uses semantic CSS custom properties to share indigo actions, focus, text, surfaces and status colors. System appearance follows the operating system. The document applies explicit light or dark appearance before the application mounts, with storage failures falling back to system appearance. Appearance storage contains a theme preference. Organization selection and session state use their existing authenticated server contracts.

The React Router shell groups workspace, sales, insights and administration. Small screens use a modal navigation drawer. The navigation and route gates use current membership and hide manager controls when the active role cannot use them. API scope and authorization remain server-enforced. Native dialogs provide modal focus, Escape handling and trigger restoration. Tables keep native heading semantics and bounded scrolling inside the page. The system font stack and local vector icons require no external runtime assets.

## Data flow

```mermaid
flowchart LR
    A["React workspace"] --> B["Scoped query and action hooks"]
    B --> C["NestJS REST API"]
    C --> D["Prisma and PostgreSQL"]
    D --> E["Organization-scoped records and history"]
```

Membership ties a user to an organization. Lead and contact records can reference a company. Deals reference an organization pipeline stage and can link a company or contact. Tasks and notes can reference a lead, contact, company or deal. Archive preserves those links. Administrative audit and activity entries remain distinct. See ADRs 002–005 for authorization, relationship constraints, event handling and reporting definitions.

List pages retain server cursors and scoped query keys. Detail and editor drawers continue to use existing action handlers, validation and version checks. Pipeline counts describe the deals loaded on each stage page. Reporting charts show stage counts with textual equivalents. Financial values stay separated by currency, and display grouping changes the string without decimal arithmetic.

## Dependencies and verification

Retain React, React Router, TanStack Query and Vite. CSS and existing browser primitives cover the required controls and patterns. Dedicated chart, table and component libraries can be evaluated when a specific workflow requires them. The repository checks and PostgreSQL integration suites continue to verify the underlying behavior. The interface should be reviewed across themes, representative viewport widths and keyboard flows alongside the standard checks.

## Local operation

The loopback setup uses the existing application and database launch instructions in the README. Deploy the committed migrations before starting the application. Use fictional records for a walkthrough and a dedicated scratch database for repeatable verification. Invitation delivery, account recovery and deployment remain subject to the existing operational limits.
