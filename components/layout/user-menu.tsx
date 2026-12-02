"use client";

import { useRouter } from "next/navigation";
import { LogOut, UserCog, Check } from "lucide-react";
import { useSession } from "@/lib/auth/session-context";
import { ROLES, ROLE_LABELS, ROLE_HOME, type Role } from "@/lib/auth/roles";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((p) => /\p{L}/u.test(p))
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function UserMenu() {
  const user = useSession();
  const router = useRouter();

  const switchRole = (role: Role) => {
    document.cookie = `ltd_demo_role=${role}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    router.push(ROLE_HOME[role]);
    router.refresh();
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2.5 rounded-xl border border-glass-border bg-glass py-1 pr-3 pl-1 text-left outline-none transition-colors hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-ring/40"
        aria-label="Menu utilisateur"
      >
        <span className="grid size-7 place-items-center rounded-lg bg-brand/15 text-xs font-semibold text-brand">
          {initials(user.fullName)}
        </span>
        <span className="hidden flex-col leading-tight sm:flex">
          <span className="text-xs font-medium">{user.fullName}</span>
          <span className="text-[10px] text-muted-foreground">{ROLE_LABELS[user.role]}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <p className="text-sm font-medium text-foreground">{user.fullName}</p>
            <p className="text-xs font-normal text-muted-foreground">{user.restaurantName}</p>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        {user.demo && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center gap-1.5 text-xs">
                <UserCog className="size-3.5" /> Mode démo : voir en tant que
              </DropdownMenuLabel>
              {ROLES.map((r) => (
                <DropdownMenuItem key={r} onClick={() => switchRole(r)}>
                  <span className="flex-1">{ROLE_LABELS[r]}</span>
                  {r === user.role && <Check className="size-4 text-brand" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={async () => {
            await fetch("/auth/signout", { method: "POST" });
            router.push("/login");
            router.refresh();
          }}
        >
          <LogOut className="size-4" /> Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
