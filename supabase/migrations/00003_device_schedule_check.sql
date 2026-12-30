-- Lets a phone look up its owner's schedule in the background without the login
-- session. The phone holds a random 256-bit key; only its hash is stored here, and
-- the key can do nothing except read the schedule and pause state.

CREATE TABLE IF NOT EXISTS public.device_keys (
    key_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_checked_at TIMESTAMPTZ
);

-- No policies: the table is reachable only through the functions below
ALTER TABLE public.device_keys ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.register_device_key(p_key TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF auth.uid() IS NULL OR length(p_key) < 64 THEN
        RAISE EXCEPTION 'not allowed';
    END IF;
    INSERT INTO public.device_keys (key_hash, user_id)
    VALUES (encode(sha256(convert_to(p_key, 'UTF8')), 'hex'), auth.uid())
    ON CONFLICT (key_hash) DO NOTHING;
END $$;

-- Returns the schedule in the shape the Android scheduler stores, or NULL for an unknown key
CREATE OR REPLACE FUNCTION public.get_schedule_for_device(p_key TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    uid UUID;
BEGIN
    UPDATE public.device_keys SET last_checked_at = NOW()
    WHERE key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
    RETURNING user_id INTO uid;
    IF uid IS NULL THEN RETURN NULL; END IF;

    RETURN jsonb_build_object(
        'waterConfig', (
            SELECT jsonb_build_object(
                'enabled', w.enabled,
                'startTime', to_char(w.start_time, 'HH24:MI'),
                'endTime', to_char(w.end_time, 'HH24:MI'),
                'intervalMinutes', w.interval_minutes,
                'durationMinutes', COALESCE(NULLIF(round(w.duration_seconds / 60.0)::int, 0), 2),
                'activeDays', to_jsonb(w.active_days))
            FROM public.water_configurations w WHERE w.user_id = uid),
        'screenBreakConfig', (
            SELECT jsonb_build_object(
                'enabled', s.enabled,
                'startTime', to_char(s.start_time, 'HH24:MI'),
                'endTime', to_char(s.end_time, 'HH24:MI'),
                'screenIntervalMinutes', s.interval_minutes,
                'breakDurationMinutes', COALESCE(NULLIF(round(s.duration_seconds / 60.0)::int, 0), 5),
                'activeDays', to_jsonb(s.active_days))
            FROM public.look_outside_configurations s WHERE s.user_id = uid),
        'pauseState', (
            SELECT jsonb_build_object(
                'isPaused', COALESCE(p.paused_until > NOW(), FALSE),
                'pauseUntil', CASE WHEN p.paused_until > NOW()
                    THEN to_char(p.paused_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END)
            FROM (SELECT 1) one
            LEFT JOIN public.reminder_pause_state p ON p.user_id = uid));
END $$;

REVOKE ALL ON FUNCTION public.register_device_key(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_key(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_schedule_for_device(TEXT) FROM PUBLIC;
-- Called without a login, so the anonymous role needs it; the key is the credential
GRANT EXECUTE ON FUNCTION public.get_schedule_for_device(TEXT) TO anon, authenticated;
