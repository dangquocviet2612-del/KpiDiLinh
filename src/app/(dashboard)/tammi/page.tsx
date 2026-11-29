import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Reports from "./reports";
export default async function TammiPage() {
  const session = await auth();
  if (!session) redirect("/login");
  if (!["ADMIN","MANAGER"].includes(session.user.role)) redirect("/prepaid");
  return <Reports/>;
}
