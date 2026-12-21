import { cookies } from 'next/headers'
import { DashboardPage } from '@/components/dashboard-page'
import { PublicHomePage } from '@/components/public-home-page'
import { RentersShell } from '@/components/renters-shell'
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/session'

export default async function Page() {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value
  const { valid } = await verifySessionToken(token)

  if (!valid) {
    return <PublicHomePage />
  }

  return (
    <RentersShell currentPath="/" title="Building Overview & Rooms">
      <DashboardPage />
    </RentersShell>
  )
}
