import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const AUTH_COOKIE_NAMES = ['hrms_auth_token', 'bearerToken', 'accessToken'] as const;

export function proxy(request: NextRequest) {
  const hasAuthCookie = AUTH_COOKIE_NAMES.some((name) => {
    const value = request.cookies.get(name)?.value;
    return typeof value === 'string' && value.trim().length > 0;
  });

  if (!hasAuthCookie) {
    const loginUrl = new URL('/login', request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/employees/:path*',
    '/attendance/:path*',
    '/leaves/:path*',
    '/payroll/:path*',
    '/payslips/:path*',
    '/tasks/:path*',
    '/meetings/:path*',
    '/calendar/:path*',
    '/notifications/:path*',
    '/documents/:path*',
    '/announcements/:path*',
    '/resignations/:path*',
    '/organization/:path*',
    '/reports/:path*',
    '/settings/:path*',
    '/companies/:path*',
    '/plans/:path*',
    '/orders/:path*',
    '/support/:path*',
    '/profile/:path*',
    '/chat/:path*',
    '/team-directory/:path*',
    '/face-clock/:path*',
  ],
};
