# ADR 003 · Customer record ownership and retention

Leads, contacts and companies belong to an organization. Each endpoint uses the authenticated account and a fresh membership check for the organization in the route. Organization selection remains a session preference. Record, cursor, company and assignee lookups stay within the authorized organization.

Owners and administrators can update, assign, archive and restore customer records. Members can create records assigned to themselves and update their own active records. A record with no assignee remains available to managers. The assignee refers to a membership. Removing that membership clears its customer assignments in the same organization transaction.

Contacts and leads can reference a company. PostgreSQL checks the organization and related identifier together in the foreign key for both the company relationship and assignment. Archiving a company preserves existing links and prevents new links to it. Archive and restore preserve record identifiers and history. The API exposes archive instead of permanent deletion.

Each explicit create, update, archive or restore commits together with its activity entry. Activity records store the actor, organization, action and affected record identifier. Customer notes and other field values stay out of these entries. Membership removal clears assignments as part of membership maintenance, without one activity entry per affected record.
