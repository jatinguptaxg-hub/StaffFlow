import { NextResponse, type NextRequest } from "next/server";
export function proxy(request: NextRequest) {
  if (
    !request.cookies.get("staffflow_session") &&
    !["/login", "/forgot-password", "/reset-password"].includes(
      request.nextUrl.pathname,
    )
  )
    return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|icon|manifest.webmanifest|apple-icon).*)",
  ],
};
