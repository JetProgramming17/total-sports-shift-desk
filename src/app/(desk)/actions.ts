"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canManage, getProfileOrRedirect } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const employeeSchema = z.object({
  employee_number: z.string().trim().min(1).max(40),
  full_name: z.string().trim().min(2).max(120),
  email: z.email(),
  contact: z.string().trim().max(40).optional(),
  channel: z.enum(["whatsapp", "sms", "email"]),
  branch_id: z.string().uuid().optional(),
});

export async function createEmployee(formData: FormData) {
  const { supabase, user, profile } = await getProfileOrRedirect();
  if (!canManage(profile)) redirect("/team?error=forbidden");
  const parsed = employeeSchema.safeParse({
    employee_number: formData.get("employee_number"),
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    contact: formData.get("contact"),
    channel: formData.get("channel"),
    branch_id: formData.get("branch_id") || undefined,
  });
  if (!parsed.success) redirect("/team?error=invalid");

  let branchId = profile.branch_id;
  if (profile.role === "admin") branchId = parsed.data.branch_id ?? null;
  if (!branchId) redirect("/team?error=branch");

  const { data: branch } = await supabase.from("branches").select("id").eq("id", branchId).maybeSingle();
  if (!branch) redirect("/team?error=branch");

  const admin = createAdminClient();
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
    parsed.data.email.toLowerCase(),
    {
      data: { full_name: parsed.data.full_name },
      redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}/auth/callback?next=/schedule`,
    },
  );
  if (inviteError || !invited.user) redirect("/team?error=invite");

  const { error } = await admin.rpc("provision_employee_admin", {
    p_user_id: invited.user.id,
    p_branch_id: branchId,
    p_employee_number: parsed.data.employee_number,
    p_full_name: parsed.data.full_name,
    p_email: parsed.data.email.toLowerCase(),
    p_contact: parsed.data.contact ?? "",
    p_channel: parsed.data.channel,
  });
  if (error) redirect("/team?error=provision");

  revalidatePath("/team");
  revalidatePath("/schedule");
  redirect("/team?message=invited");
}

const shiftSchema = z.object({
  employee_id: z.string().uuid(),
  shift_type_id: z.string().uuid(),
  work_date: z.iso.date(),
});

function mondayOf(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  const day = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - day);
  return date.toISOString().slice(0, 10);
}

export async function addShift(formData: FormData) {
  const { supabase, user, profile } = await getProfileOrRedirect();
  if (!canManage(profile) || !profile.branch_id) redirect("/schedule?error=forbidden");
  const parsed = shiftSchema.safeParse({
    employee_id: formData.get("employee_id"),
    shift_type_id: formData.get("shift_type_id"),
    work_date: formData.get("work_date"),
  });
  if (!parsed.success) redirect("/schedule?error=invalid");

  const weekStart = mondayOf(parsed.data.work_date);
  const { data: existing } = await supabase.from("schedule_weeks")
    .select("id, status").eq("branch_id", profile.branch_id).eq("week_start", weekStart).maybeSingle();
  if (existing?.status === "published") redirect(`/schedule?week=${weekStart}&error=published`);

  let weekId = existing?.id;
  if (!weekId) {
    const { data: created, error } = await supabase.from("schedule_weeks")
      .insert({ branch_id: profile.branch_id, week_start: weekStart })
      .select("id").single();
    if (error || !created) redirect(`/schedule?week=${weekStart}&error=week`);
    weekId = created.id;
  }

  const { error } = await supabase.from("shifts").insert({
    branch_id: profile.branch_id,
    week_id: weekId,
    employee_id: parsed.data.employee_id,
    shift_type_id: parsed.data.shift_type_id,
    work_date: parsed.data.work_date,
    created_by: user.id,
  });
  if (error) redirect(`/schedule?week=${weekStart}&error=shift`);
  revalidatePath("/schedule");
  redirect(`/schedule?week=${weekStart}&message=shift-added`);
}

export async function publishWeek(formData: FormData) {
  const { supabase, profile } = await getProfileOrRedirect();
  const weekId = String(formData.get("week_id") ?? "");
  if (!canManage(profile) || !profile.branch_id || !z.string().uuid().safeParse(weekId).success) {
    redirect("/schedule?error=forbidden");
  }
  const { error } = await supabase.from("schedule_weeks").update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", weekId).eq("branch_id", profile.branch_id);
  if (error) redirect("/schedule?error=publish");
  revalidatePath("/schedule");
  redirect("/schedule?message=published");
}

export async function clockIn() {
  const { supabase, profile } = await getProfileOrRedirect();
  if (profile.role !== "employee") redirect("/time-clock?error=employee-only");
  const { error } = await supabase.rpc("clock_in");
  if (error) redirect("/time-clock?error=punch");
  revalidatePath("/time-clock");
  redirect("/time-clock?message=clocked-in");
}

export async function clockOut() {
  const { supabase, profile } = await getProfileOrRedirect();
  if (profile.role !== "employee") redirect("/time-clock?error=employee-only");
  const { error } = await supabase.rpc("clock_out");
  if (error) redirect("/time-clock?error=punch");
  revalidatePath("/time-clock");
  redirect("/time-clock?message=clocked-out");
}
