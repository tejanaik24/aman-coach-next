-- Fee reminders page (Aman 5 Dec): Aman picks how many days before / after the due date the automatic
-- fee WhatsApp goes, and can set a custom send date for one fee.
-- Additive only: two new tables, nothing existing is changed or deleted.
CREATE TABLE IF NOT EXISTS public.fee_reminder_settings (
  coach_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  days_before INT NOT NULL DEFAULT 3 CHECK (days_before BETWEEN 0 AND 14),
  days_late INT NOT NULL DEFAULT 7 CHECK (days_late BETWEEN 1 AND 60),
  send_due BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fee_reminder_overrides (
  fee_id UUID PRIMARY KEY REFERENCES public.fees(id) ON DELETE CASCADE,
  coach_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  send_on DATE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.fee_reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_reminder_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Coach manages own fee reminder settings" ON public.fee_reminder_settings;
CREATE POLICY "Coach manages own fee reminder settings" ON public.fee_reminder_settings
  FOR ALL TO authenticated
  USING ((select auth.uid()) = coach_id)
  WITH CHECK ((select auth.uid()) = coach_id);

DROP POLICY IF EXISTS "Coach manages own fee reminder overrides" ON public.fee_reminder_overrides;
CREATE POLICY "Coach manages own fee reminder overrides" ON public.fee_reminder_overrides
  FOR ALL TO authenticated
  USING ((select auth.uid()) = coach_id)
  WITH CHECK ((select auth.uid()) = coach_id);
