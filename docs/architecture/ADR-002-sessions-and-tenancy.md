# ADR 002 · Sessions and tenant authorization

## Account and browser boundary

Signup normalizes email and creates the user, the first organization, its Owner membership and a session in a transaction. Passwords are salted and hashed with scrypt. Credential requests have a bounded hashing concurrency and a process-local attempt budget keyed by socket address and normalized email. Forwarded addresses are ignored. Login failures share one response for unknown email and incorrect password. Immediate signup can return a conflict when an email is already registered.

The API issues a 256-bit opaque session token and stores its SHA-256 hash. Sessions have a seven-day absolute lifetime. Replacing a presented session and signing out revoke its server-side record. Cookies use HttpOnly, SameSite=Lax and Path=/, with Secure and a host-only prefix for HTTPS. Production configuration requires an HTTPS browser origin. The local HTTP exception applies only to a loopback origin.

Unsafe API methods require the exact configured browser origin and the `X-Relavix-Request: 1` header. The application uses a same-origin proxy and sends no cross-origin permission headers. API responses disable HTTP caching. Reading the session computes a valid fallback organization when needed. Explicit organization selection is persisted after checking membership.

The local attempt budgets are per process. A reverse proxy can group multiple clients behind one socket address. Account recovery, verified email delivery, shared admission controls and retention of expired session records require operational decisions before public deployment.

## Tenant roles

Membership is checked using the authenticated user and the tenant in the route. The active organization is a session preference. Role decisions use current server-side membership, and related membership and invitation IDs are scoped to the same organization. An unavailable tenant returns HTTP 404. A known member without permission receives HTTP 403.

| Action                                     | Owner | Admin | Member |
| ------------------------------------------ | ----- | ----- | ------ |
| Read organization identity and own role    | Yes   | Yes   | Yes    |
| Read roster and invitation history         | Yes   | Yes   |        |
| Rename organization                        | Yes   |       |        |
| Manage member roles and Member invitations | Yes   | Yes   |        |
| Manage Admin roles and Admin invitations   | Yes   |       |        |
| Transfer ownership                         | Yes   |       |        |

Tenant mutations check membership before acquiring an organization row lock and check permission again inside the transaction. Removing a membership clears that user's selections for the organization in the same transaction. Ownership transfer demotes the previous owner and promotes the selected same-tenant member together. A partial unique index protects each organization from multiple owners.

Roster and invitation listings return up to 50 records ordered by creation time and ID. To load the next page, pass the last returned ID as `after`. The server checks the cursor within the authorized organization. If a record used as the cursor was removed, reload the list from the first page.

## Invitation lifecycle

An invitation is a 256-bit token stored as a SHA-256 hash, bound to its organization and normalized invitee email. The role authorized when issuing it remains valid until acceptance, expiry or explicit revocation. Managers can revoke invitations within their role. Acceptance verifies the signed-in account's email and takes the organization lock. Membership creation and token consumption commit together.

The invitation is valid for 48 hours. The browser link carries the token in its fragment and clears it after successful acceptance. The raw token appears in the creation response so the person issuing it can share it privately. Invitation listings contain only lifecycle metadata. The local account model uses the token and matching account email together and has no external email delivery.
