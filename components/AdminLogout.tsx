"use client";

export default function AdminLogout() {
  return (
    <button
      className="btn ghost btn-small"
      onClick={async () => {
        await fetch("/api/admin/logout", { method: "POST" }).catch(() => undefined);
        location.reload();
      }}
    >
      Sign out
    </button>
  );
}
