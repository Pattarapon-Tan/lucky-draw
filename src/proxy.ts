import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, hashPassword } from "@/lib/auth";

/** ถ้าตั้งค่า APP_PASSWORD ไว้ ต้องเข้าสู่ระบบก่อนใช้งาน */
export async function proxy(req: NextRequest) {
  const pw = process.env.APP_PASSWORD;
  if (!pw) return NextResponse.next();
  if (req.cookies.get(AUTH_COOKIE)?.value === (await hashPassword(pw))) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|login|api/login).*)"],
};
