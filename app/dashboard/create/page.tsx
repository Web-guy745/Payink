"use client";
import DashboardShell from "../../../components/DashboardShell";
import CreateLink from "../../../components/CreateLink";

/* Create lives in the dashboard, reached from the single nav
   (sidebar on desktop, raised centre Create on mobile). */
export default function CreatePage() {
  return (
    <DashboardShell active="create">
      <main className="dash-main minimal create-main">
        <CreateLink />
      </main>
    </DashboardShell>
  );
}
