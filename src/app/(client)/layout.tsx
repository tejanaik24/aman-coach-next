import ClientBottomNav from "@/components/shared/ClientBottomNav"
import ClientCareShell from "@/components/shared/ClientCareShell"

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClientCareShell>
      <div className="px-5 pb-28">{children}</div>
      <ClientBottomNav />
    </ClientCareShell>
  )
}
