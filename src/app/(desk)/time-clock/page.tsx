import { clockIn, clockOut } from "@/app/(desk)/actions";
import { getProfileOrRedirect } from "@/lib/auth";

type Props = { searchParams: Promise<{ error?: string; message?: string }> };

export default async function TimeClockPage({ searchParams }: Props) {
  const { supabase, user, profile } = await getProfileOrRedirect();
  const params = await searchParams;
  const { data: employee } = await supabase.from("employees")
    .select("id, full_name, employee_number, active").eq("user_id", user.id).maybeSingle();

  let entries: { id: string; clock_in: string; clock_out: string | null; source: string }[] = [];
  if (employee) {
    const { data } = await supabase.from("time_entries").select("id, clock_in, clock_out, source")
      .eq("employee_id", employee.id).order("clock_in", { ascending: false }).limit(20);
    entries = data ?? [];
  }
  const activeEntry = entries.find(entry => !entry.clock_out);
  const errors: Record<string, string> = {
    "employee-only": "Only an employee account can clock in or out.",
    punch: "The clock action could not be completed. Check if you are already clocked in or out.",
  };

  return (
    <>
      <div className="pagehead"><div><h1>Time clock</h1><p className="muted">Your clock time is recorded by the database in UTC.</p></div></div>
      {params.error && <p className="notice error" role="alert">{errors[params.error] ?? "Something went wrong."}</p>}
      {params.message && <p className="notice" role="status">{params.message === "clocked-in" ? "Clock-in recorded." : "Clock-out recorded."}</p>}

      {profile.role !== "employee" && <p className="noticebar">Manager clock corrections and employee time-clock kiosk mode are not part of this pilot build.</p>}
      {profile.role === "employee" && !employee && <p className="noticebar">Your login is not linked to an active employee profile yet. Ask your manager to finish your invitation.</p>}
      {employee && <section className="card">
        <div className="pagehead"><div><h2>{employee.full_name}</h2><p className="muted">Employee {employee.employee_number}</p></div>
          {employee.active && (activeEntry
            ? <form action={clockOut}><button className="button danger" type="submit">Clock out</button></form>
            : <form action={clockIn}><button className="button" type="submit">Clock in</button></form>)}
        </div>
        <p className="muted">{activeEntry ? `Currently clocked in since ${new Date(activeEntry.clock_in).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}` : "Not currently clocked in."}</p>
      </section>}

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Recent time entries</h2>
        <div className="tablewrap"><table><thead><tr><th>Clock in</th><th>Clock out</th><th>Status</th></tr></thead><tbody>
          {entries.map(entry => <tr key={entry.id}>
            <td>{new Date(entry.clock_in).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</td>
            <td>{entry.clock_out ? new Date(entry.clock_out).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" }) : "—"}</td>
            <td>{entry.clock_out ? "Complete" : <span className="badge">Open</span>}</td>
          </tr>)}
          {entries.length === 0 && <tr><td colSpan={3} className="empty">No time entries yet.</td></tr>}
        </tbody></table></div>
      </section>
    </>
  );
}
