import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "next-runtime-env";

export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    if (env("NEXT_PUBLIC_KAN_ENV") !== "cloud") {
      // coraggio: with a session cookie, go straight to the boards instead of flashing the
      // login page (a stale cookie still ends up at /login, via the app's own redirect)
      const hasSession =
        request.cookies.has("kan.session_token") ||
        request.cookies.has("__Secure-kan.session_token");
      if (hasSession) return NextResponse.redirect(new URL("/boards", request.url));

      const loginUrl = new URL("/login", request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/"],
};
