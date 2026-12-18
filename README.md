# Total Sports Shift Desk

A small-team pilot app built with Next.js, Supabase Auth, and Postgres. It has manager/employee sign-in, branch-scoped access, a weekly roster, employee invitations, and server-time clock-in/out. Supabase Row Level Security is the access boundary; the browser uses only the publishable key. The service-role key is read only by server-side invitation code.

This first slice is for validating the workflow with one branch. It deliberately does not auto-send WhatsApp/SMS/email, calculate payroll, or implement jurisdiction-specific overtime, leave, correction approvals, or reports. Schedule publication currently changes visibility and does not send messages.

## Get started

Use the step-by-step [SETUP.md](SETUP.md) first. The SQL migration is timestamped under `supabase/migrations/`; review the linked Supabase project and run a dry-run before applying it.

## Open in your editor

Open this folder in VS Code or PyCharm. In VS Code, open the integrated Terminal from the project folder. In PyCharm, open the built-in Terminal. Then install packages with `npm install` and start the development server with `npm run dev`.

## Included paths

- `src/app/`: login, roster, team, time clock, and server actions.
- `src/lib/supabase/`: browser-safe server client and server-only admin client.
- `proxy.ts`: refreshes Supabase auth cookies for Next.js 16.
- `supabase/migrations/`: versioned Postgres schema, indexes, functions, and RLS policies.
- `.env.local.example`: local environment variable template. Copy it to `.env.local` and keep the actual file private.

## Before a real pilot

Configure a real email sender and production redirect URLs in Supabase Auth, disable public registration after the first admin is set up, add automated database backups, and test restore. Confirm the company's branch structure, labour/payroll rules, data retention, and employee privacy notice before collecting staff records. The Behance artwork discussed earlier had a non-commercial/no-derivatives license; use an approved logo asset for a commercial deployment.
