"use client";

import {
  ClipboardCheck,
  Dumbbell,
  Home,
  TrendingUp,
  Utensils,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useLang, type TKey } from "@/lib/i18n";

const tabs = [
  { href: "/home", label: "navHome" as TKey, icon: Home },
  { href: "/workout", label: "navWorkout" as TKey, icon: Dumbbell },
  { href: "/diet", label: "navDiet" as TKey, icon: Utensils },
  { href: "/progress", label: "navProgress" as TKey, icon: TrendingUp },
  { href: "/checkin", label: "navCheckin" as TKey, icon: ClipboardCheck },
];

export default function ClientBottomNav() {
  const { t } = useLang();
  const pathname = usePathname();
  const router = useRouter();

  if (pathname === "/checkin" || pathname.startsWith("/onboarding")) {
    return null;
  }

  const handleTabClick = (href: string) => {
    if (typeof window !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(12);
      } catch {}
    }
    router.push(href);
  };

  return (
    <nav className="fixed bottom-[18px] left-4 right-4 max-w-[398px] mx-auto bg-[rgba(30,26,23,0.94)] rounded-[33px] px-3 py-2 flex justify-between items-center shadow-[0_8px_32px_rgba(0,0,0,0.5)] z-50 select-none">
      {tabs.map(({ href, label, icon: Icon }) => {
        const isActive = pathname === href || pathname.startsWith(href + "/");
        return (
          <button
            key={href}
            onClick={() => handleTabClick(href)}
            className="flex-1 relative flex flex-col items-center justify-center py-1.5 min-h-[48px] text-xs font-semibold focus:outline-none cursor-pointer"
          >
            <span
              className={`relative z-10 flex flex-col items-center gap-1 transition-colors duration-200 ${
                isActive
                  ? "text-[#FF6A1A]"
                  : "text-[#9A918A]"
              }`}
            >
              <Icon className="w-5 h-5 transition-transform duration-200" />
              <span className="text-[11px] tracking-tight font-medium">
                {t(label)}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
