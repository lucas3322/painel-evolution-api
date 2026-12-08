import { isAdmin } from "@/lib/auth";
import Login from "@/components/login";
import Workspace from "@/components/workspace";
export const dynamic = "force-dynamic";
export default async function Home() {
  return (await isAdmin()) ? <Workspace /> : <Login />;
}
