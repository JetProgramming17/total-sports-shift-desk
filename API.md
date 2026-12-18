# App and database API

The pilot uses Supabase Auth and the PostgREST API through the Supabase JavaScript client. Row Level Security policies scope every table query to the signed-in user's role and branch.

| Capability | API surface | Notes |
|---|---|---|
| Sign in / sign out / email confirmation | Supabase Auth | SSR cookies are refreshed by Next.js `proxy.ts` |
| Read schedules, employees, and time entries | Supabase PostgREST | RLS limits employee data and branch access |
| Create a shift and publish a week | Next.js Server Actions + Supabase PostgREST | Manager role is checked in the server action and again by RLS |
| Invite an employee | Server Action + Supabase Admin Auth + server-only RPC | Service-role key is never sent to the browser; branch permission is checked before the private operation |
| Clock in / clock out | `public.clock_in()` / `public.clock_out()` | Database uses `now()`; unique partial index prevents multiple open entries |
| Time corrections and audit records | `time_entries` update trigger | Requires a reason and records old/new rows; employee/branch reassignment is blocked |

Schedule messages are not sent by this pilot. Publishing changes schedule visibility only. Add WhatsApp/SMS/email delivery after the branch validates the workflow and selects a provider.
