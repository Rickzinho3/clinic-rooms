import { Redirect } from "expo-router";

import { BootScreen } from "../src/components/BootScreen";
import { useAuth } from "../src/lib/auth";
import { isSupabaseConfigured } from "../src/lib/config";

/** Porta de entrada: decide entre configuração, login e área logada. */
export default function Index() {
  const { loading, session } = useAuth();

  if (!isSupabaseConfigured) return <Redirect href="/configuracao" />;
  if (loading) return <BootScreen />;
  return <Redirect href={session ? "/(tabs)" : "/(auth)/login"} />;
}
