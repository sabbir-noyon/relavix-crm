# System architecture

Relavix CRM is a modular monolith. The browser uses React Router to select a workspace screen and TanStack Query to manage server state. It calls NestJS on the same origin. The API uses Prisma with the PostgreSQL driver. Each module owns its feature logic, while sessions, tenant authorization and validation provide common boundaries.

```mermaid
flowchart LR
    Browser["React workspace and browser session"] --> Edge["Same-origin web server or local Vite proxy"]
    Edge --> Api["NestJS REST and OpenAPI"]
    Api --> Account["Accounts, sessions and organizations"]
    Api --> Work["Customers, sales, tasks and notes"]
    Api --> History["Reporting, activity and audit"]
    Api --> Copilot["Copilot review and approval"]
    Copilot --> Work
    Copilot --> Rules["Local rules or synthetic provider"]
    Copilot -. separate external authorization .-> Responses["OpenAI Responses"]
    Account --> Database[("PostgreSQL via Prisma")]
    Work --> Database
    History --> Database
    Copilot --> Database
```

An opaque cookie identifies a revocable database session. Same-origin writes use an explicit request marker. Organization membership is checked independently of the active browser workspace. Scoped writes acquire the organization lock and recheck current membership, then apply domain changes and activity together. Customer and work archives preserve history. Deal moves validate version and stage semantics. Reports use exact monetary values grouped by currency.

Copilot performs bounded processing for review. Text from the provider is validated before display. An explicit browser approval creates chosen tasks and notes through the regular Work service, alongside activity and a replay receipt. External dispatch is separately governed by server configuration and a daily database counter.

## Persistence relationships

The diagrams show implemented Prisma models and representative stored foreign keys. Optional activity subjects and Copilot related targets use typed references with application validation. Business relations and assignments use composite tenant keys. See the [schema](../../apps/api/prisma/schema.prisma) for all constraints and indexes.

```mermaid
erDiagram
    User ||--o{ Membership : holds
    Organization ||--o{ Membership : has
    User ||--o{ AuthSession : authenticates
    Organization o|--o{ AuthSession : selected_in
    Organization ||--o{ Invitation : issues
    User ||--o{ Invitation : creates
    Organization ||--o{ Company : manages
    Organization ||--o{ Contact : manages
    Organization ||--o{ Lead : manages
    Company o|--o{ Contact : links
    Company o|--o{ Lead : links
    Organization ||--o| Pipeline : owns
    Pipeline ||--o{ PipelineStage : contains
    PipelineStage ||--o{ Deal : groups
    Organization ||--o{ Deal : manages
    Contact o|--o{ Deal : links
    Company o|--o{ Deal : links
    Membership o|--o{ Deal : assigned
    Organization ||--o{ Task : manages
    Organization ||--o{ Note : manages
    Membership o|--o{ Task : assigned
    Membership o|--o{ Note : assigned
    User ||--o{ Note : authors
    Deal o|--o{ Task : links
    Deal o|--o{ Note : links
```

Tasks and notes can link to at most one lead, contact, company or deal. The diagram uses deals as the example. Customer assignees use the same composite membership relation.

```mermaid
erDiagram
    Organization ||--o{ CustomerActivity : records
    Organization ||--o{ SalesActivity : records
    Organization ||--o{ AuditEvent : records
    User ||--o{ CustomerActivity : acts
    User ||--o{ SalesActivity : acts
    User ||--o{ AuditEvent : acts
    Organization ||--o{ CopilotDraft : scopes
    Membership ||--o{ CopilotDraft : scopes
    AuthSession ||--o{ CopilotDraft : scopes
    CopilotExternalUsage {
        date day PK
        integer requests
    }
```

The PostgreSQL daily external request counter is global per database and independent of business records. The [architecture decisions](./) detail the corresponding authorization, workflow, reporting and privacy policies.
