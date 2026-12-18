import Link from "next/link";
import { addShift, publishWeek } from "@/app/(desk)/actions";
import { canManage, getProfileOrRedirect } from "@/lib/auth";

type Props = { searchParams: Promise<{ week?: string; error?: string; message?: string }> };

function mondayOf(date: Date) {
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}
function todayInPilotTimezone() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return new Date(`${values.year}-${values.month}-${values.day}T00:00:00.000Z`);
}
function addDays(value: string, amount: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
function dayLabel(value: string) {
  return new Intl.DateTimeFormat("en-ZA", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${value}T12:00:00.000Z`));
}
function timeLabel(value: string) {
  return value.slice(0, 5);
}

export default async function SchedulePage({ searchParams }: Props) {
  const { supabase, profile } = await getProfileOrRedirect();
  const params = await searchParams;
  const currentWeek = mondayOf(todayInPilotTimezone());
  const weekStart = params.week && /^\d{4}-\d{2}-\d{2}$/.test(params.week) ? mondayOf(new Date(`${params.week}T00:00:00.000Z`)) : currentWeek;
  const weekEnd = addDays(weekStart, 7);
  const manager = canManage(profile);

  let week: { id: string; status: string; published_at: string | null } | null = null;
  if (profile.branch_id) {
    const { data } = await supabase.from("schedule_weeks").select("id, status, published_at")
      .eq("branch_id", profile.branch_id).eq("week_start", weekStart).maybeSingle();
    week = data;
  }

  const { data: shifts = [] } = week
    ? await supabase.from("shifts")
      .select("id, work_date, employees!inner(id, full_name), shift_types!inner(name, starts_at, ends_at)")
      .eq("week_id", week.id).order("work_date")
    : { data: [] };

  let employees: { id: string; full_name: string }[] = [];
  let shiftTypes: { id: string; name: string; starts_at: string; ends_at: string }[] = [];
  if (manager && profile.branch_id) {
    const [employeeResult, typeResult] = await Promise.all([
      supabase.from("employees").select("id, full_name").eq("branch_id", profile.branch_id).eq("active", true).order("full_name"),
      supabase.from("shift_types").select("id, name, starts_at, ends_at").eq("branch_id", profile.branch_id).order("starts_at"),
    ]);
    employees = employeeResult.data ?? [];
    shiftTypes = typeResult.data ?? [];
  }

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const prev = addDays(weekStart, -7);
  const next = addDays(weekStart, 7);
  const errorMessages: Record<string, string> = {
    forbidden: "Your account does not have permission to edit this schedule.",
    invalid: "Check the shift details and try again.",
    published: "This week is published. Start a new draft to make changes.",
    week: "Could not create the schedule week.",
    shift: "Could not add the shift. Check for a duplicate employee/day or a branch mismatch.",
    publish: "Could not publish this week.",
  };

  return (
    <>
      <div className="pagehead">
        <div><h1>Schedule</h1><p className="muted">Week starting {dayLabel(weekStart)} · {week?.status === "published" ? <span className="badge">Published</span> : <span className="badge" style={{ background: "#fff2d9", color: "#80540c" }}>Draft</span>}</p></div>
        <div className="toolbar"><Link className="button secondary small" href={`/schedule?week=${prev}`}>← Previous</Link><Link className="button secondary small" href={`/schedule?week=${next}`}>Next →</Link></div>
      </div>
      {params.error && <p className="notice error" role="alert">{errorMessages[params.error] ?? "Something went wrong."}</p>}
      {params.message && <p className="notice" role="status">{params.message === "published" ? "Schedule published. This pilot does not send notifications yet." : "Shift saved."}</p>}
      {!profile.branch_id && <p className="noticebar">A manager must assign your account to a branch before schedules appear.</p>}

      <section className="card">
        <div className="pagehead"><div><h2>{week?.status === "published" ? "Published roster" : "Draft roster"}</h2><p className="muted">Employees only see their own shifts after publication.</p></div>
          {manager && week?.status === "draft" && <form action={publishWeek}><input type="hidden" name="week_id" value={week.id} /><button className="button" type="submit">Publish week</button></form>}
        </div>
        <div className="tablewrap"><table><thead><tr><th>Employee</th>{days.map(day => <th key={day}>{dayLabel(day)}</th>)}</tr></thead><tbody>
          {manager ? employees.map(employee => <tr key={employee.id}><th>{employee.full_name}</th>{days.map(day => {
            const assigned = (shifts ?? []).filter((shift: any) => shift.work_date === day && shift.employees.id === employee.id);
            return <td key={day}>{assigned.map((shift: any) => <span className="shiftchip" key={shift.id}>{shift.shift_types.name}<br />{timeLabel(shift.shift_types.starts_at)}–{timeLabel(shift.shift_types.ends_at)}</span>)}</td>;
          })}</tr>) : <tr><th>{profile.full_name || "My shifts"}</th>{days.map(day => {
            const assigned = (shifts ?? []).filter((shift: any) => shift.work_date === day);
            return <td key={day}>{assigned.map((shift: any) => <span className="shiftchip" key={shift.id}>{shift.shift_types.name}<br />{timeLabel(shift.shift_types.starts_at)}–{timeLabel(shift.shift_types.ends_at)}</span>)}</td>;
          })}</tr>}
          {(!shifts || shifts.length === 0) && <tr><td colSpan={8} className="empty">No shifts for this week yet.</td></tr>}
        </tbody></table></div>
      </section>

      {manager && week?.status !== "published" && employees.length > 0 && shiftTypes.length > 0 && <section className="card" style={{ marginTop: 16 }}>
        <h2>Add a shift</h2><p className="muted">Times use the branch timezone.</p>
        <form action={addShift} className="formgrid">
          <label className="field">Employee<select name="employee_id" required>{employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></label>
          <label className="field">Shift<select name="shift_type_id" required>{shiftTypes.map(t => <option key={t.id} value={t.id}>{t.name} · {timeLabel(t.starts_at)}–{timeLabel(t.ends_at)}</option>)}</select></label>
          <label className="field">Date<input type="date" name="work_date" min={weekStart} max={addDays(weekEnd, -1)} defaultValue={weekStart} required /></label>
          <div><button className="button" type="submit">Save shift</button></div>
        </form>
      </section>}
      {manager && employees.length === 0 && <p className="noticebar">Add employee accounts in Team before building this schedule.</p>}
      {manager && shiftTypes.length === 0 && <p className="noticebar">Add shift types in Supabase before scheduling employees.</p>}
    </>
  );
}
