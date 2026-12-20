-- ============================================================================
-- JEWEL LITERARY MAGAZINE — INTERVIEWS MODULE SETUP (Supabase SQL)
-- Run this once in your Supabase Dashboard -> SQL Editor
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.lr_interviews (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title             text NOT NULL,
    interviewee_name  text NOT NULL,
    interviewee_bio   text,
    interviewer_name  text,
    series            text NOT NULL DEFAULT 'The Art of Fiction',
    interview_number  integer,
    issue_label       text,
    interview_date    date,
    introduction      text,
    pull_quote        text,
    transcript        text NOT NULL,
    cover_image       text,
    cover_display     text NOT NULL DEFAULT 'placeholder',
    author_image      text,
    author_display    text NOT NULL DEFAULT 'initials',
    status            text NOT NULL DEFAULT 'draft',
    featured          boolean NOT NULL DEFAULT false,
    author_id         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    published_at      timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lr_interviews_status_published
    ON public.lr_interviews (status, published_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lr_interviews_series
    ON public.lr_interviews (series);

ALTER TABLE public.lr_interviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view published interviews" ON public.lr_interviews;
CREATE POLICY "Public can view published interviews"
    ON public.lr_interviews
    FOR SELECT
    USING (status = 'published');

DROP POLICY IF EXISTS "Authenticated users can view all interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can view all interviews"
    ON public.lr_interviews
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can insert interviews"
    ON public.lr_interviews
    FOR INSERT
    TO authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can update interviews"
    ON public.lr_interviews
    FOR UPDATE
    TO authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can delete interviews" ON public.lr_interviews;
CREATE POLICY "Authenticated users can delete interviews"
    ON public.lr_interviews
    FOR DELETE
    TO authenticated
    USING (true);
