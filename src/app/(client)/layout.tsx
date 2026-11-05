import ClientBottomNav from "@/components/shared/ClientBottomNav"

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="px-5 pb-28">{children}</div>
      <ClientBottomNav />
    </>
  )
}
