"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { csrfFetch } from "@/lib/client";

type Tenant = { tenantId: string; name: string; role: "admin" | "user"; active: boolean };
type Member = { userId: string; email: string; role: "admin" | "user"; disabledAt: string | null };

async function readError(response: Response) {
  const payload = await response.json().catch(() => null);
  return payload?.error?.message ?? "Request failed. Please try again.";
}

export function WorkspaceSettings({ userId, role }: { userId: string; role: "admin" | "user" }) {
  const router = useRouter();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await csrfFetch("/api/tenants", { cache: "no-store" });
    if (!response.ok) throw new Error(await readError(response));
    const payload = await response.json();
    setTenants(payload.tenants);
    if (role === "admin") {
      const memberResponse = await csrfFetch("/api/tenant/members", { cache: "no-store" });
      if (!memberResponse.ok) throw new Error(await readError(memberResponse));
      setMembers((await memberResponse.json()).members);
    }
  }, [role]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try { await load(); }
      catch (e: unknown) { if (active) setError(e instanceof Error ? e.message : "Unable to load workspace settings"); }
    };
    void refresh();
    return () => { active = false; };
  }, [load]);

  async function switchTenant(tenantId: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await csrfFetch("/api/auth/switch-tenant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId }) });
      if (!response.ok) throw new Error(await readError(response));
      setTenants((current) => current.map((tenant) => ({ ...tenant, active: tenant.tenantId === tenantId })));
      router.refresh();
      setMessage("Workspace switched.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to switch workspace"); }
    finally { setBusy(false); }
  }

  async function createTenant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await csrfFetch("/api/tenants",  { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: form.get("tenantName") }) });
      if (!response.ok) throw new Error(await readError(response));
      const { tenant } = await response.json();
      await load();
      await switchTenant(tenant.tenantId);
      formElement.reset();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create workspace"); }
    finally { setBusy(false); }
  }

  async function createMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await csrfFetch("/api/tenant/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: form.get("email"), password: form.get("password") || undefined, role: form.get("role") }) });
      if (!response.ok) throw new Error(await readError(response));
      const { member } = await response.json();
      formElement.reset();
      await load();
      setMessage(member.existingAccount ? "Existing account added to this workspace." : "Member created. Share the initial password through a separate secure channel.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to add member"); }
    finally { setBusy(false); }
  }

  async function removeMember(memberId: string) {
    if (!window.confirm("Remove this member from the current workspace? Their sessions here will be revoked.")) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await csrfFetch(`/api/tenant/members?userId=${encodeURIComponent(memberId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await readError(response));
      await load();
      setMessage("Member removed from this workspace; its sessions were revoked.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to remove member"); }
    finally { setBusy(false); }
  }

  return <div className="space-y-6">
    <section className="rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Your workspaces</h2>
      <div className="mt-4 space-y-2">
        {tenants.map((tenant) => <div key={tenant.tenantId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <div><p className="font-medium">{tenant.name}</p><p className="text-xs text-muted-foreground">{tenant.tenantId} · {tenant.role}</p></div>
          {tenant.active ? <span className="text-sm text-muted-foreground">Current workspace</span> : <Button variant="outline" size="sm" disabled={busy} onClick={() => switchTenant(tenant.tenantId)}>Switch</Button>}
        </div>)}
      </div>
      {role === "admin" && <form onSubmit={createTenant} className="mt-5 flex flex-wrap items-end gap-3 border-t pt-5">
        <label className="min-w-56 flex-1 text-sm font-medium">New workspace name<input name="tenantName" required minLength={2} maxLength={100} className="mt-1 w-full rounded-lg border bg-background px-3 py-2" /></label>
        <Button disabled={busy}>Create workspace</Button>
      </form>}
    </section>
    {role === "admin" && <section className="rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Workspace members</h2>
      <p className="mt-1 text-sm text-muted-foreground">Accounts are provisioned directly; no invitation email is sent.</p>
      <div className="mt-4 divide-y rounded-lg border">
        {members.map((member) => <div key={member.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"><span>{member.email}{member.userId === userId ? " · you" : ""}{member.disabledAt ? " · disabled" : ""}</span><div className="flex items-center gap-3"><span className="text-muted-foreground">{member.role}</span>{member.userId !== userId && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => removeMember(member.userId)}>Remove</Button>}</div></div>)}
        {!members.length && <p className="p-3 text-sm text-muted-foreground">No members found.</p>}
      </div>
      <form onSubmit={createMember} className="mt-5 grid gap-3 border-t pt-5 sm:grid-cols-2">
        <label className="text-sm font-medium">Email<input name="email" type="email" required maxLength={254} className="mt-1 w-full rounded-lg border bg-background px-3 py-2" /></label>
        <label className="text-sm font-medium">Initial password (new account only)<input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" className="mt-1 w-full rounded-lg border bg-background px-3 py-2" /></label>
        <label className="text-sm font-medium">Role<select name="role" className="mt-1 w-full rounded-lg border bg-background px-3 py-2"><option value="user">User</option><option value="admin">Admin</option></select></label>
        <div className="flex items-end"><Button disabled={busy}>Add member</Button></div>
      </form>
    </section>}
    {(error || message) && <p role={error ? "alert" : "status"} className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{error || message}</p>}
  </div>;
}
