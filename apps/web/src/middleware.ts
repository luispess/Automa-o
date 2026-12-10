import { NextResponse, type NextRequest } from "next/server";
import { verifyCsrfToken } from "@automator/shared";
import { auth } from "./lib/auth.js";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function verifyCronBearer(authHeader: string | null, expectedSecret?: string): boolean {
  const secret = expectedSecret ?? process.env.CRON_SECRET ?? "";
  if (!secret || !authHeader) return false;
  return authHeader === `Bearer ${secret}`;
}

export default auth((req: NextRequest & { auth?: { user?: { id?: string; email?: string | null } } | null }) => {
  const { pathname } = req.nextUrl;

  if (pathname === "/login" || pathname.startsWith("/api/auth/")) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/v1/cron/")) {
    if (!verifyCronBearer(req.headers.get("authorization"))) {
      return NextResponse.json({ error: "UNAUTHORIZED_CRON" }, { status: 401 });
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/v1/")) {
    const userId = req.auth?.user?.id;
    if (!userId) {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }

    if (MUTATING_METHODS.has(req.method.toUpperCase())) {
      const csrfHeader = req.headers.get("x-csrf-token") ?? "";
      const csrfCookie = req.cookies.get("automator_csrf")?.value ?? "";
      const csrfSecret = process.env.CSRF_SECRET ?? "";

      if (
        !csrfHeader ||
        csrfHeader !== csrfCookie ||
        !verifyCsrfToken(csrfHeader, userId, csrfSecret)
      ) {
        return NextResponse.json({ error: "INVALID_CSRF_TOKEN" }, { status: 403 });
      }
    }

    return NextResponse.next();
  }

  // Redireciona qualquer rota do dashboard sem sessão ativa para /login
  if (!req.auth?.user?.id) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
