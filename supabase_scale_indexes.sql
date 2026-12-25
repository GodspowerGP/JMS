-- ============================================================================
-- JEWEL LITERARY MAGAZINE — SCALABILITY & SEARCH INDEXES (Supabase SQL)
-- Run this once in your Supabase Dashboard -> SQL Editor
-- Optimizes filtering, pagination, and ILIKE search for thousands of entries
-- ============================================================================

-- 1. Enable pg_trgm extension for fast substring (ILIKE '%term%') search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. B-tree indexes for fast public listing, genre filtering & spotlight lookup
CREATE INDEX IF NOT EXISTS idx_lr_works_status_published
    ON public.lr_works (status, published_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lr_works_status_genre_published
    ON public.lr_works (status, genre, published_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lr_works_featured
    ON public.lr_works (status, featured, published_at DESC)
    WHERE featured = true;

-- 3. GIN trigram indexes for fast search across thousands of works
CREATE INDEX IF NOT EXISTS idx_lr_works_title_trgm
    ON public.lr_works USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lr_works_author_trgm
    ON public.lr_works USING gin (author_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lr_works_excerpt_trgm
    ON public.lr_works USING gin (excerpt gin_trgm_ops);

-- 4. B-tree & GIN trigram indexes for lr_interviews
CREATE INDEX IF NOT EXISTS idx_lr_interviews_status_series_published
    ON public.lr_interviews (status, series, published_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lr_interviews_interviewee_trgm
    ON public.lr_interviews USING gin (interviewee_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lr_interviews_title_trgm
    ON public.lr_interviews USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lr_interviews_interviewer_trgm
    ON public.lr_interviews USING gin (interviewer_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_lr_interviews_pull_quote_trgm
    ON public.lr_interviews USING gin (pull_quote gin_trgm_ops);
