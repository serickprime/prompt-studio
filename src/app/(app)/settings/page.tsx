import { createClient } from "@/lib/supabase/server";
import { getSetupStatus } from "@/lib/secrets/actions";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const setupStatus = await getSetupStatus();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-sm font-medium">Settings</h1>
      <SettingsForm email={user?.email ?? ""} setupStatus={setupStatus} />
    </div>
  );
}
