# ADR 004 · Sales pipeline and work records

## Pipeline and deal lifecycle

Each organization has one pipeline with ordered Prospecting, Qualified, Proposal, Won and Lost stages. The application creates this default atomically when the organization first opens its pipeline. Stage definitions remain fixed for the current release.

A stage determines whether a deal is open, won or lost. Open deals can move between open stages or close as won or lost. Closed deals must reopen into an open stage before changing their closing outcome. A stage move checks the current membership, record assignment, tenant-qualified stage and expected record version. Its activity entry commits in the same transaction.

Deal values travel as decimal strings and use PostgreSQL numeric storage. Supported currencies are USD, EUR, GBP, BDT and JPY. JPY accepts whole values. Other supported currencies allow two fractional places. Values are nonnegative, with at most twelve integral digits. Each record retains its currency.

## Tasks, notes and relationships

Tasks have open or done status and low, normal or high priority. Notes retain their account author and store plain text. Assignment uses an organization membership independently of note authorship. A task or note can link to one lead, contact, company or deal.

New relationships require active records in the same tenant. Existing links survive archival. Owners and admins manage all records, including assignment and archival. Members create self-assigned records and edit their own active records. Removing a member clears assignments while retaining authorship and record relationships.

A deal with both contact and company must use the contact's current company when that contact has one. Contact reassignment is rejected while it would conflict with an active deal. Restoring an archived deal checks the pair again before making it active.

Expected close dates and task due dates are calendar dates in YYYY-MM-DD form. They carry no time zone or instant. The browser keeps the entered date without converting through a local or UTC timestamp.

## Conflicts and retention

Deals, tasks and notes have a version counter. Mutations require the version read by the caller and return HTTP 409 when another operation changed it. Writes and activity entries are atomic under the established tenant mutation lock. Archive and restore retain identifiers and relationships.

Record write payloads stay in page-local operations. Account, tenant and role changes release protected queries and suppress stale completions. Notes render as plain text.
