import Link from "next/link";
import type { ReactNode } from "react";
import { getProfileOrRedirect, canManage } from "@/lib/auth";
import { signOut } from "@/app/sign-out/actions";

export default async function DeskLayout({ children }: Readonly<{ children: ReactNode }>) {
  const { user, profile } = await getProfileOrRedirect();
  return (
    <>
      <header className="topbar"><div className="topbar-inner">
        <Link href="/schedule" className="brand" aria-label="Total Sports Shift Desk home">
          <span className="brand-mark">TS</span><span>Total <span>Sports</span></span>
        </Link>
        <div className="topbar-right"><span className="user-email">{user.email}</span><form action={signOut}><button className="linkbutton" type="submit">Sign out</button></form></div>
      </div></header>
      <main className="wrap workspace">
        <aside className="sidebar" aria-label="Main navigation">
          <Link className="navlink" href="/schedule">Schedule</Link>
          <Link className="navlink" href="/time-clock">Time clock</Link>
          {canManage(profile) && <Link className="navlink" href="/team">Team</Link>}
        </aside>
        <section className="main">{children}</section>
      </main>
    </>
  );
}
