import { createEmployee } from "@/app/(desk)/actions";
import { canManage, getProfileOrRedirect } from "@/lib/auth";

type Props = { searchParams: Promise<{ error?: string; message?: string }> };

export default async function TeamPage({ searchParams }: Props) {
  const { supabase, profile } = await getProfileOrRedirect();
  if (!canManage(profile)) return <p className="noticebar">Team access is limited to managers.</p>;
  const params = await searchParams;
  const [employeesResult, branchResult] = await Promise.all([
    supabase.from("employees").select("id, employee_number, full_name, email, channel, active, branch_id")
      .order("full_name"),
    supabase.from("branches").select("id, name").order("name"),
  ]);
  const employees = employeesResult.data ?? [];
  const branches = branchResult.data ?? [];
  const errors: Record<string, string> = {
    forbidden: "Your account cannot manage employees.",
    invalid: "Check the employee details and try again.",
    branch: "Choose a valid branch. Managers must be assigned to a branch first.",
    invite: "Supabase could not send the invitation. Check Auth email settings and whether this address already has an account.",
    provision: "The invite was created, but the employee record could not be linked. Ask an admin to review the Supabase logs before inviting again.",
  };

  return (
    <>
      <div className="pagehead"><div><h1>Team</h1><p className="muted">Employee accounts and contact preferences for this branch.</p></div></div>
      {params.error && <p className="notice error" role="alert">{errors[params.error] ?? "Something went wrong."}</p>}
      {params.message === "invited" && <p className="notice" role="status">Invitation sent. The employee must confirm their email before signing in.</p>}
      <section className="card">
        <h2>Employees</h2>
        <div className="tablewrap"><table><thead><tr><th>Name</th><th>Number</th><th>Email</th><th>Notify by</th><th>Status</th></tr></thead>
          <tbody>{employees.map(e => <tr key={e.id}><td>{e.full_name}</td><td>{e.employee_number}</td><td>{e.email || "—"}</td><td>{e.channel}</td><td>{e.active ? <span className="badge">Active</span> : "Inactive"}</td></tr>)}
            {employees.length === 0 && <tr><td colSpan={5} className="empty">No employees added yet.</td></tr>}
          </tbody></table></div>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Invite an employee</h2>
        <p className="muted">Supabase Auth emails the invite link. Configure the Supabase email sender and redirect URL before using this with staff.</p>
        <form action={createEmployee} className="formgrid">
          <label className="field">Full name<input name="full_name" required minLength={2} maxLength={120} /></label>
          <label className="field">Employee number<input name="employee_number" required maxLength={40} /></label>
          <label className="field">Email<input name="email" type="email" required maxLength={254} /></label>
          {profile.role === "admin" && <label className="field">Branch<select name="branch_id" required>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
          <label className="field">Phone / contact<input name="contact" maxLength={40} /></label>
          <label className="field">Preferred notification channel<select name="channel"><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option><option value="email">Email</option></select></label>
          <div className="field wide"><button className="button" type="submit">Send invitation</button></div>
        </form>
      </section>
    </>
  );
}
