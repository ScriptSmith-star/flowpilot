import { PageHeader } from "@/components/ui-bits";
import { requirePageSession } from "@/lib/auth";
import { WorkspaceSettings } from "./workspace-settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Workspace settings" };

export default async function SettingsPage() {
  const session = await requirePageSession();
  return <>
    <PageHeader title="Workspace settings" description="Manage workspace access and switch between the workspaces you belong to." />
    <WorkspaceSettings userId={session.userId} role={session.role} />
  </>;
}
