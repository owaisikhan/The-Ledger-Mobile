/**
 * The gate.
 *
 * Three states, decided in this order because each one only makes sense once
 * the one before it is true: nobody has set the committee up, nobody is signed
 * in, or you are in.
 */
import { Redirect } from "expo-router";
import { useSession } from "../src/lib/session.js";
import { getSetupState } from "../src/db/data-service.js";

export default function Index() {
  const { user } = useSession();
  const setup = getSetupState();

  if (!setup.isReady) return <Redirect href="/setup" />;
  if (!user) return <Redirect href="/login" />;
  return <Redirect href="/(app)" />;
}
