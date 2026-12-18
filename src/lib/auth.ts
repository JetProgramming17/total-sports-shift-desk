import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Profile = {
  id: string;
  full_name: string;
  role: "admin" | "manager" | "employee";
  branch_id: string | null;
};

export async function getProfileOrRedirect() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, branch_id")
    .eq("id", user.id)
    .single();

  if (error || !profile) redirect("/login?error=profile");
  return { supabase, user, profile: profile as Profile };
}

export function canManage(profile: Profile) {
  return profile.role === "admin" || profile.role === "manager";
}
