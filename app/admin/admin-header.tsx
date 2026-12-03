import Image from "next/image";
import { chatGPTSignOutPath } from "@/app/chatgpt-auth";

export function AdminHeader({ active }: { active: "dashboard" | "import" | "activity" }) {
  return <>
    <header className="admin-head">
      <a href="/admin" className="admin-brand">
        <Image src="/images/focus-logo.jpg" width={44} height={44} alt="" unoptimized />
        <b>Focus Community Hub</b>
      </a>
      <div className="admin-head-actions">
        <a href="/" className="button button-green">View Public Site <span aria-hidden="true">↗</span></a>
        <a href={chatGPTSignOutPath("/")} className="admin-link">Sign out ↗</a>
      </div>
    </header>
    <nav className="admin-nav" aria-label="Administration">
      <a href="/admin" aria-current={active === "dashboard" ? "page" : undefined}>Dashboard</a>
      <a className="admin-nav-import" href="/admin/import" aria-current={active === "import" ? "page" : undefined}>Import Entries</a>
      <a href="/admin/activity" aria-current={active === "activity" ? "page" : undefined}>Activity Log</a>
    </nav>
  </>;
}
