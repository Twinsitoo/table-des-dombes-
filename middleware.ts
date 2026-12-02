import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { ROLE_HOME, canAccess, isRole, moduleFromPath, type Role } from "@/lib/auth/roles";

/** Pages et routes accessibles sans connexion. */
const PUBLIC_PREFIXES = [
  "/login",
  "/auth",
  "/menu",          // carte digitale (QR code)
  "/reserver",      // module de réservation + widget
  "/commander",     // click & collect, précommandes au kilo
  "/devis",         // demande de privatisation (V2)
  "/carte-cadeau",
  "/api/public",
  "/api/webhooks",
  "/api/cron",
];

const DEMO_ROLE_COOKIE = "ltd_demo_role";

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Redirige vers l'accueil du rôle si le module n'est pas autorisé. */
function guardModule(request: NextRequest, role: Role | null): NextResponse | null {
  const module = moduleFromPath(request.nextUrl.pathname);
  if (!module || !role || canAccess(role, module)) return null;
  return NextResponse.redirect(new URL(ROLE_HOME[role], request.url));
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Le chemin courant est transmis aux layouts serveur (contrôle d'accès par rôle)
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname);
  const next = () => NextResponse.next({ request: { headers } });

  const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  if (!supabaseConfigured) {
    // Mode démo : session simulée par cookie
    if (isPublic(pathname)) return next();
    const demoRole = request.cookies.get(DEMO_ROLE_COOKIE)?.value;
    if (!demoRole) {
      const url = new URL("/login", request.url);
      if (pathname !== "/") url.searchParams.set("next", pathname + search);
      return NextResponse.redirect(url);
    }
    return guardModule(request, isRole(demoRole) ? demoRole : "gerant") ?? next();
  }

  const { user, response } = await updateSession(request, next);
  if (!user && !isPublic(pathname)) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  if (user && pathname === "/login") {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (user) {
    // Le rôle est recopié dans app_metadata par un trigger (migration 0014) : pas de requête ici
    const role = user.app_metadata?.role;
    const blocked = guardModule(request, isRole(role) ? role : null);
    if (blocked) return blocked;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)"],
};
