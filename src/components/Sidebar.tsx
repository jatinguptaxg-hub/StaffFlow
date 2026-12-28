import Link from "next/link";
import {
  LayoutDashboard,
  Clock,
  Calendar,
  Users,
  LogOut,
  UserCircle2,
} from "lucide-react";
import { getSessionUser } from "@/lib/session";
import { logout } from "@/app/actions/auth";

export async function Sidebar() {
  const user = await getSessionUser();

  if (!user) return null;

  return (
    <aside className="w-64 border-r bg-zinc-50 dark:bg-black dark:border-zinc-800 hidden md:flex flex-col h-screen sticky top-0">
      <div className="p-6 border-b dark:border-zinc-800">
        <h1 className="text-xl font-bold tracking-tight">stafflow</h1>
      </div>
      <nav className="flex-1 p-4 space-y-2">
        <Link
          href="/"
          className="flex items-center gap-3 px-3 py-2 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-900 transition-colors"
        >
          <LayoutDashboard className="h-5 w-5 text-zinc-500" />
          <span className="font-medium text-sm">Dashboard</span>
        </Link>
        <Link
          href="/timesheets"
          className="flex items-center gap-3 px-3 py-2 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-900 transition-colors"
        >
          <Clock className="h-5 w-5 text-zinc-500" />
          <span className="font-medium text-sm">Timesheets</span>
        </Link>
        <Link
          href="/leave"
          className="flex items-center gap-3 px-3 py-2 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-900 transition-colors"
        >
          <Calendar className="h-5 w-5 text-zinc-500" />
          <span className="font-medium text-sm">Leave Requests</span>
        </Link>
        {user.role !== "EMPLOYEE" && user.role !== "CONTRACTOR" && (
          <Link
            href="/team"
            className="flex items-center gap-3 px-3 py-2 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-900 transition-colors"
          >
            <Users className="h-5 w-5 text-zinc-500" />
            <span className="font-medium text-sm">Team</span>
          </Link>
        )}
      </nav>
      <div className="p-4 border-t dark:border-zinc-800 space-y-4">
        <div className="flex items-center gap-3 px-3">
          <UserCircle2 className="w-8 h-8 text-zinc-400" />
          <div className="flex flex-col overflow-hidden">
            <span className="text-sm font-semibold truncate">{user.name}</span>
            <span className="text-[10px] text-zinc-500 uppercase tracking-wider">
              {user.role}
            </span>
          </div>
        </div>
        <form action={logout}>
          <button
            type="submit"
            className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            <LogOut className="h-5 w-5" />
            <span className="font-medium text-sm">Log out</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
