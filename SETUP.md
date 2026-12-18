# Set up Shift Desk on your Mac

Follow these in order. This project folder already contains a Next.js starter and a Supabase CLI config, so **do not run `create-next-app` or `supabase init` again inside it**.

## 1. Install the tools once

Open Terminal and run:

```bash
xcode-select --install
brew install git fnm supabase/tap/supabase
fnm install --lts
fnm default lts-latest
```

Add fnm to zsh if it is not already in `~/.zshrc`:

```bash
echo 'eval "$(fnm env --use-on-cd)"' >> ~/.zshrc
source ~/.zshrc
```

Check the tools:

```bash
node -v
npm -v
git --version
supabase --version
```

## 2. Open this project folder

In VS Code or PyCharm, open this folder:

```text
/Users/tshedzamathada/Documents/Codex/2026-12-13/i-l/outputs/total-sports-shift-desk
```

Use the editor's Terminal so commands run from the folder containing `package.json`.

## 3. Create the accounts and a fresh pilot project

Create a private GitHub repository when you're ready to back up the code. Create a new Supabase project for this pilot, choose a region close to the staff, and save its database password in a password manager.

The earlier terminal output showed a linked project named `voltly_shift_manager`. Do not push to that project unless you have checked that it is the intended, empty Total Sports pilot database. A fresh project is safer while learning.

## 4. Install app packages and configure Supabase

In the project Terminal:

```bash
npm install
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

Replace `YOUR_PROJECT_REF` with the reference ID from the Supabase project URL or Project Settings. The repository already has `supabase/config.toml` and a migration in `supabase/migrations/`.

The migration creates nine public tables, starter branch/shift types, clock functions, audit records, and RLS policies. Before applying it to the hosted project, preview it:

```bash
supabase db push --dry-run --remote
```

Read the `Target:` line and confirm it names the new pilot project. If it names the wrong project or anything in the change list looks unexpected, stop here. If the target and migration are right, apply it:

```bash
supabase db push --remote
```

The `--remote` flag matters: without it, Supabase CLI targets a local database and may ask you to start Docker. For this pilot we are deliberately using the hosted Supabase database.

Check that it worked:

```bash
supabase migration list --remote
```

Then in Supabase Dashboard → **Table Editor**, confirm these tables exist and show RLS enabled: `branches`, `profiles`, `employees`, `shift_types`, `schedule_weeks`, `shifts`, `time_entries`, `time_entry_audits`, and `notifications`. The `shift_types` table should have Open, Mid, and Close rows; `branches` should have Main branch.

## 5. Set local environment values

In Supabase Dashboard → **Project Settings → API**, copy the Project URL and publishable key. In this project folder, make your local environment file:

```bash
cp .env.local.example .env.local
```

Open `.env.local` in your editor and fill in:

```ini
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
NEXT_PUBLIC_SITE_URL=http://localhost:3000
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

The service-role key is only needed for manager invitations. Keep it in `.env.local` on the server; never add a `NEXT_PUBLIC_` prefix to it, paste it into browser code, commit it, or send it in chat. The `.gitignore` excludes `.env.local`.

## 6. Set the Supabase email redirect

In Supabase Dashboard → **Authentication → URL Configuration**, set the local Site URL to `http://localhost:3000` and add this allowed redirect URL:

```text
http://localhost:3000/auth/callback
```

Invitations and email confirmation need an email sender. Supabase's default sender is for development/testing; configure SMTP before inviting real staff. Add the production domain and callback URL here when you deploy.

## 7. Create the first admin account

Start the app:

```bash
npm run dev
```

Open `http://localhost:3000/login`. Use **Create the first admin account**, enter your own name/email, and choose a unique password of at least 12 characters. Confirm the email if Supabase asks you to.

In Supabase Dashboard → **SQL Editor**, run the following once, replacing the email with the address you registered:

```sql
update public.profiles
set role = 'admin',
    branch_id = (select id from public.branches order by created_at limit 1)
where id = (
  select id from auth.users where email = lower('you@example.com')
);
```

Sign out and back in. The Team link should appear. After you finish first-time setup, disable public sign-ups in Supabase Authentication settings; managers can still invite staff through the app.

## 8. Start working locally

If the development server is not already running:

```bash
npm run dev
```

The app is at `http://localhost:3000`. Create employee accounts from **Team**, build a draft in **Schedule**, publish it, and try the employee clock-in/out from an invited employee account.

## First GitHub backup

Create a private empty GitHub repository, then run these from the project root, replacing the GitHub owner:

```bash
git init
git add -A
git commit -m "Start Total Sports Shift Desk pilot"
git branch -M main
git remote add origin git@github.com:YOUR_GITHUB_NAME/total-sports-shift-desk.git
git push -u origin main
```

Check `git status` before pushing. `.env.local` and database secrets must not appear in the staged files.

## If anything fails

Stop and copy the full command output, but remove database passwords, API keys, and service-role keys before sharing it. Do not run `supabase migration repair`, `supabase db reset --remote`, or push the schema a second time to fix an error; first inspect `supabase migration list --remote` and identify the mismatch.
