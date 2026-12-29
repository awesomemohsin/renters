import { NextResponse, type NextRequest } from 'next/server'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/session'

// Public routes that do not require authentication
const PUBLIC_PATHS = new Set([
  '/login',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/me',
  '/api/cron/reminders',
])

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Allow static files, Next.js internal files, PWA manifest, well-known, and favicon through immediately
  // Never bypass auth for /api/* routes even if a path ends with a static-looking extension
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/.well-known') ||
    pathname.startsWith('/favicon.ico') ||
    (!pathname.startsWith('/api/') &&
      pathname.match(/\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|webmanifest)$/))
  ) {
    return NextResponse.next()
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value
  const { valid } = await verifySessionToken(token)

  // If already logged in and visiting /login, redirect to homepage
  if (pathname === '/login') {
    if (valid) {
      return NextResponse.redirect(new URL('/', request.url))
    }
    return NextResponse.next()
  }

  // Allow public portfolio homepage on / (renders Dashboard when signed in, Landing Page when signed out)
  if (pathname === '/') {
    return NextResponse.next()
  }

  // Allow public auth API endpoints
  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next()
  }

  // If not authenticated
  if (!valid) {
    // For API routes: Return strict JSON 401 Unauthorized
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Unauthorized. Administrator authentication required.' },
        { status: 401 },
      )
    }

    // For web pages: Redirect to login with original target URL in query parameter
    const loginUrl = new URL('/login', request.url)
    if (pathname !== '/') {
      loginUrl.searchParams.set('from', pathname)
    }
    return NextResponse.redirect(loginUrl)
  }

  // Authenticated: proceed
  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
