import { LogsAndAccountsPage } from '@/components/logs-and-accounts-page'
import { RentersShell } from '@/components/renters-shell'

export default function LogsPage() {
  return (
    <RentersShell currentPath="/logs" title="Activity Logs & Accounts">
      <LogsAndAccountsPage />
    </RentersShell>
  )
}
