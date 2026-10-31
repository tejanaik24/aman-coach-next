-- Aman 31 Oct: macros tracker rows he types himself (sent diet plans fill the rest automatically)
CREATE TABLE IF NOT EXISTS public.macro_log (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  logged_on DATE NOT NULL DEFAULT CURRENT_DATE,
  kcal TEXT, protein TEXT, carbs TEXT, fats TEXT, fiber TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_macro_log_client ON public.macro_log(client_id, logged_on DESC);
ALTER TABLE public.macro_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Coach manages macro_log" ON public.macro_log;
CREATE POLICY "Coach manages macro_log" ON public.macro_log
  FOR ALL TO authenticated USING (public.is_coach()) WITH CHECK (public.is_coach());
