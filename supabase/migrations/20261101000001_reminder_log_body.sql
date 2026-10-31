-- Aman 31 Oct: keep the text of "Message any number" sends so the Messages page can show them with ticks
ALTER TABLE public.reminder_log ADD COLUMN IF NOT EXISTS body TEXT;
