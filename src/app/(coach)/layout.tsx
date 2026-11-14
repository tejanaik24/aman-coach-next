import CoachBottomNav from "@/components/shared/CoachBottomNav"
import NavigationProgressBar from "@/components/shared/NavigationProgressBar"

export default function CoachLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <NavigationProgressBar />
      <div className="relative min-h-screen pb-28">{children}</div>
      <CoachBottomNav />
    </>
  )
}

