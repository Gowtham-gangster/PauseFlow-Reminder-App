-- One row per user per day: the schedule that applied on that day and how many
-- reminders it expected. Past rows are never rewritten, so changing today's
-- start/end time no longer changes previous days.

CREATE TABLE IF NOT EXISTS public.daily_schedules (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    water_enabled BOOLEAN NOT NULL,
    water_start TIME NOT NULL,
    water_end TIME NOT NULL,
    water_interval_minutes INTEGER NOT NULL,
    water_expected INTEGER NOT NULL,
    look_outside_enabled BOOLEAN NOT NULL,
    look_outside_start TIME NOT NULL,
    look_outside_end TIME NOT NULL,
    look_outside_interval_minutes INTEGER NOT NULL,
    look_outside_expected INTEGER NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, day)
);

-- Clients may only read; rows are written by the functions below
ALTER TABLE public.daily_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own daily schedules" ON public.daily_schedules;
CREATE POLICY "Users can view own daily schedules" ON public.daily_schedules
    FOR SELECT USING (auth.uid() = user_id);

-- Same counting rule as calculateAuthoritativeExpected() in the app
CREATE OR REPLACE FUNCTION public.expected_reminders(
    p_enabled BOOLEAN, p_start TIME, p_end TIME, p_interval INTEGER,
    p_active_days INTEGER[], p_day DATE, p_account_created TIMESTAMP
) RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT CASE
        WHEN NOT p_enabled OR p_day < p_account_created::date THEN 0
        WHEN cardinality(p_active_days) > 0
             AND NOT (EXTRACT(DOW FROM p_day)::int = ANY (p_active_days)) THEN 0
        ELSE (
            SELECT count(*)::int
            FROM generate_series(
                (EXTRACT(EPOCH FROM p_start) / 60)::int,
                (EXTRACT(EPOCH FROM p_end) / 60)::int,
                GREATEST(1, p_interval)
            ) AS m
            WHERE p_day > p_account_created::date
               OR m >= (EXTRACT(HOUR FROM p_account_created) * 60 + EXTRACT(MINUTE FROM p_account_created))::int
        )
    END
$$;

CREATE OR REPLACE FUNCTION public.user_timezone(p_user UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT COALESCE(
        (SELECT p.timezone FROM public.profiles p
          JOIN pg_catalog.pg_timezone_names z ON z.name = p.timezone
          WHERE p.id = p_user),
        'UTC')
$$;

CREATE OR REPLACE FUNCTION public.write_daily_schedule(
    p_user UUID, p_day DATE,
    w public.water_configurations, s public.look_outside_configurations,
    p_overwrite BOOLEAN
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    created TIMESTAMP;
BEGIN
    SELECT u.created_at AT TIME ZONE public.user_timezone(p_user) INTO created
    FROM auth.users u WHERE u.id = p_user;
    IF created IS NULL OR w.user_id IS NULL OR s.user_id IS NULL THEN RETURN; END IF;

    INSERT INTO public.daily_schedules AS d VALUES (
        p_user, p_day,
        w.enabled, w.start_time, w.end_time, w.interval_minutes,
        public.expected_reminders(w.enabled, w.start_time, w.end_time, w.interval_minutes, w.active_days, p_day, created),
        s.enabled, s.start_time, s.end_time, s.interval_minutes,
        public.expected_reminders(s.enabled, s.start_time, s.end_time, s.interval_minutes, s.active_days, p_day, created),
        NOW()
    )
    ON CONFLICT (user_id, day) DO UPDATE SET
        water_enabled = EXCLUDED.water_enabled,
        water_start = EXCLUDED.water_start,
        water_end = EXCLUDED.water_end,
        water_interval_minutes = EXCLUDED.water_interval_minutes,
        water_expected = EXCLUDED.water_expected,
        look_outside_enabled = EXCLUDED.look_outside_enabled,
        look_outside_start = EXCLUDED.look_outside_start,
        look_outside_end = EXCLUDED.look_outside_end,
        look_outside_interval_minutes = EXCLUDED.look_outside_interval_minutes,
        look_outside_expected = EXCLUDED.look_outside_expected,
        updated_at = NOW()
    WHERE p_overwrite;
END $$;

-- Record every not-yet-recorded day up to p_through with the given schedule
CREATE OR REPLACE FUNCTION public.fill_daily_schedules(
    p_user UUID, w public.water_configurations, s public.look_outside_configurations, p_through DATE
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    d DATE;
BEGIN
    SELECT COALESCE(
        (SELECT max(ds.day) + 1 FROM public.daily_schedules ds WHERE ds.user_id = p_user),
        (SELECT (u.created_at AT TIME ZONE public.user_timezone(p_user))::date FROM auth.users u WHERE u.id = p_user)
    ) INTO d;
    WHILE d <= p_through LOOP
        PERFORM public.write_daily_schedule(p_user, d, w, s, FALSE);
        d := d + 1;
    END LOOP;
END $$;

-- Before a schedule change takes effect, freeze earlier days with the OLD schedule.
-- Runs in the database, so it also covers devices with an older app installed.
CREATE OR REPLACE FUNCTION public.snapshot_on_schedule_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    today DATE := (NOW() AT TIME ZONE public.user_timezone(NEW.user_id))::date;
    w public.water_configurations;
    s public.look_outside_configurations;
BEGIN
    IF TG_TABLE_NAME = 'water_configurations' THEN
        SELECT * INTO s FROM public.look_outside_configurations c WHERE c.user_id = NEW.user_id;
        PERFORM public.fill_daily_schedules(NEW.user_id, OLD, s, today - 1);
        PERFORM public.write_daily_schedule(NEW.user_id, today, NEW, s, TRUE);
    ELSE
        SELECT * INTO w FROM public.water_configurations c WHERE c.user_id = NEW.user_id;
        PERFORM public.fill_daily_schedules(NEW.user_id, w, OLD, today - 1);
        PERFORM public.write_daily_schedule(NEW.user_id, today, w, NEW, TRUE);
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS snapshot_water_schedule ON public.water_configurations;
CREATE TRIGGER snapshot_water_schedule AFTER UPDATE ON public.water_configurations
    FOR EACH ROW EXECUTE FUNCTION public.snapshot_on_schedule_change();

DROP TRIGGER IF EXISTS snapshot_look_outside_schedule ON public.look_outside_configurations;
CREATE TRIGGER snapshot_look_outside_schedule AFTER UPDATE ON public.look_outside_configurations
    FOR EACH ROW EXECUTE FUNCTION public.snapshot_on_schedule_change();

-- Called by the app: records any days since it was last open, plus today
CREATE OR REPLACE FUNCTION public.ensure_daily_schedules()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    uid UUID := auth.uid();
    today DATE;
    w public.water_configurations;
    s public.look_outside_configurations;
BEGIN
    IF uid IS NULL THEN RETURN; END IF;
    today := (NOW() AT TIME ZONE public.user_timezone(uid))::date;
    SELECT * INTO w FROM public.water_configurations c WHERE c.user_id = uid;
    SELECT * INTO s FROM public.look_outside_configurations c WHERE c.user_id = uid;
    PERFORM public.fill_daily_schedules(uid, w, s, today - 1);
    PERFORM public.write_daily_schedule(uid, today, w, s, TRUE);
END $$;

-- Only ensure_daily_schedules() is callable by signed-in users
REVOKE ALL ON FUNCTION public.user_timezone(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.write_daily_schedule(UUID, DATE, public.water_configurations, public.look_outside_configurations, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fill_daily_schedules(UUID, public.water_configurations, public.look_outside_configurations, DATE) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.snapshot_on_schedule_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_daily_schedules() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_daily_schedules() TO authenticated;
