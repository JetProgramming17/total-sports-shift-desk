import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signIn, signUp } from "./actions";

type Props = { searchParams: Promise<{ error?: string; message?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/schedule");
  const params = await searchParams;

  return (
    <main className="login-shell">
      <div className="login-card">
        <div className="brand" style={{ color: "var(--navy)" }}>
          <div className="brand-mark">TS</div>
          <div>Total <span>Sports</span><small style={{ display: "block", color: "var(--muted)", fontSize: 11, letterSpacing: ".12em" }}>SHIFT DESK</small></div>
        </div>
        <h1>Welcome back</h1>
        <p className="muted">Sign in to view your team schedule and time records.</p>
        {params.error && <p className="error" role="alert">{params.error === "profile" ? "Your account needs to be set up by a manager." : "Please check your details and try again."}</p>}
        {params.message === "check-email" && <p className="success" role="status">Check your email to confirm the account. A manager must assign your role and branch before you can use the workspace.</p>}

        <form action={signIn} className="stack" style={{ marginTop: 20 }}>
          <label className="field">Email address<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
          <label className="field">Password<input type="password" name="password" autoComplete="current-password" required maxLength={128} /></label>
          <button className="button" type="submit">Sign in</button>
        </form>

        <details style={{ marginTop: 22 }}>
          <summary className="muted" style={{ cursor: "pointer" }}>Create the first admin account</summary>
          <p className="footnote">Use this once for your own account. After email confirmation, promote it to admin and assign the pilot branch using the one-time SQL in SETUP.md. Turn off public sign-ups in Supabase after setup.</p>
          <form action={signUp} className="stack" style={{ marginTop: 12 }}>
            <label className="field">Your name<input name="full_name" required minLength={2} maxLength={120} /></label>
            <label className="field">Email address<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
            <label className="field">Password (12 characters minimum)<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
            <button className="button secondary" type="submit">Create account</button>
          </form>
        </details>
        <p className="footnote">Demo and pilot data only until your company approves the workflow and privacy terms.</p>
      </div>
    </main>
  );
}
