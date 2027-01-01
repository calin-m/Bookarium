-- ============================================================================
-- Bookarium — Supabase PostgreSQL Schema & Security Policies (Idempotent DDL)
-- Description: Complete idempotent DDL for profiles, custom bookshelves, items,
--              reading progress, Row Level Security (RLS), and triggers.
-- Safe to re-run multiple times without data loss or policy collision errors.
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- Supabase Studio CLI Migration Tracker (Prevents 42P01 dashboard warnings)
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS supabase_migrations;

CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version TEXT PRIMARY KEY,
  statements TEXT[],
  name TEXT
);

ALTER TABLE supabase_migrations.schema_migrations ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 1. Profiles Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  username TEXT,
  bio TEXT,
  bio_book_id INTEGER,
  bio_book_title TEXT,
  bio_book_author TEXT,
  is_public BOOLEAN NOT NULL DEFAULT false,
  show_in_directory BOOLEAN NOT NULL DEFAULT false,
  show_streak BOOLEAN NOT NULL DEFAULT true,
  show_challenge BOOLEAN NOT NULL DEFAULT true,
  show_bookshelves BOOLEAN NOT NULL DEFAULT true,
  show_saved_books BOOLEAN NOT NULL DEFAULT true,
  show_custom_shelves BOOLEAN NOT NULL DEFAULT true,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  deletion_requested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent column additions for existing installations
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS bio_book_id INTEGER,
  ADD COLUMN IF NOT EXISTS bio_book_title TEXT,
  ADD COLUMN IF NOT EXISTS bio_book_author TEXT,
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_in_directory BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_streak BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_challenge BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_bookshelves BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_saved_books BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_custom_shelves BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ;

-- Drop redundant case-sensitive UNIQUE constraint superseded by unique_profile_username_lower
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_username_key;

-- Case-insensitive unique index for public scholar handles
CREATE UNIQUE INDEX IF NOT EXISTS unique_profile_username_lower
  ON public.profiles (lower(trim(username)))
  WHERE username IS NOT NULL;

-- Partial index for double-opt-in public scholar directory listing (max 10 Edge-cached pages)
CREATE INDEX IF NOT EXISTS idx_profiles_public_directory
  ON public.profiles (updated_at DESC, id ASC)
  WHERE is_public = true AND show_in_directory = true AND username IS NOT NULL;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Public profiles are viewable by everyone when is_public is true" ON public.profiles;
DROP POLICY IF EXISTS "Public profiles or connected fellow profiles are viewable" ON public.profiles;
DROP POLICY IF EXISTS "Public profiles or own profile are viewable" ON public.profiles;
CREATE POLICY "Public profiles or own profile are viewable"
  ON public.profiles FOR SELECT
  USING (
    is_public = true
    OR (select auth.uid()) = id
  );

-- Column-level privacy boundary: protect profiles.preferences JSONB from anon & cross-user PostgREST reads
-- Owners hydrate their own full row (including preferences) via public.get_own_profile().
REVOKE SELECT ON public.profiles FROM anon;
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (
  id,
  username,
  display_name,
  bio,
  bio_book_id,
  bio_book_title,
  bio_book_author,
  is_public,
  show_in_directory,
  show_streak,
  show_challenge,
  show_bookshelves,
  show_saved_books,
  show_custom_shelves,
  created_at,
  updated_at
) ON public.profiles TO anon, authenticated;

-- Lock profile row lifecycle to SECURITY DEFINER RPCs (handle_new_user / delete_current_user)
-- and restrict authenticated updates strictly to 14 non-username mutable scholar profile/preference columns.
-- Scholar handle (username) mutations route strictly through rate-limited public.update_scholar_username(TEXT).
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (
  display_name,
  bio,
  bio_book_id,
  bio_book_title,
  bio_book_author,
  is_public,
  show_in_directory,
  show_streak,
  show_challenge,
  show_bookshelves,
  show_saved_books,
  show_custom_shelves,
  preferences,
  updated_at
) ON public.profiles TO authenticated;

-- Owner-Scoped Profile Hydration RPC (returns full profile row including private preferences JSONB)
CREATE OR REPLACE FUNCTION public.get_own_profile()
RETURNS SETOF public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_caller
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT p.*
  FROM public.profiles p
  WHERE p.id = v_caller
  LIMIT 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_own_profile() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_own_profile() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_own_profile() TO authenticated;

-- Rate-Limited Anti-Enumeration Scholar Handle Mutation RPC (commits throttle row before update to block 23505 probing)
CREATE OR REPLACE FUNCTION public.update_scholar_username(new_username TEXT)
RETURNS TABLE (
  status TEXT,
  username TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
  v_clean TEXT := lower(btrim(COALESCE(new_username, '')));
  v_current_username TEXT;
  v_recent_attempts BIGINT := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_caller
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('update_username:' || v_caller::TEXT));

  DELETE FROM public.invite_rate_limit_events
  WHERE requester_id = v_caller
    AND created_at < NOW() - INTERVAL '7 days';

  SELECT p.username
    INTO v_current_username
  FROM public.profiles p
  WHERE p.id = v_caller
  LIMIT 1;

  IF v_clean = '' THEN
    IF v_current_username IS NULL THEN
      RETURN QUERY SELECT 'unchanged'::TEXT, NULL::TEXT;
      RETURN;
    END IF;
    UPDATE public.profiles
    SET username = NULL,
        updated_at = NOW()
    WHERE id = v_caller;
    RETURN QUERY SELECT 'cleared'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_clean !~ '^[a-z0-9_-]{3,40}$' THEN
    RETURN QUERY SELECT 'invalid_handle'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_current_username IS NOT NULL AND lower(trim(v_current_username)) = v_clean THEN
    RETURN QUERY SELECT 'unchanged'::TEXT, v_current_username;
    RETURN;
  END IF;

  SELECT COUNT(*)
    INTO v_recent_attempts
  FROM public.invite_rate_limit_events
  WHERE requester_id = v_caller
    AND created_at >= NOW() - INTERVAL '15 minutes'
    AND target_username_norm LIKE 'uname:%';

  IF v_recent_attempts >= 10 THEN
    RETURN QUERY SELECT 'rate_limited'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  -- Record attempt ahead of update so unique_violation returns 'taken' with committed rate-limit accounting
  INSERT INTO public.invite_rate_limit_events (requester_id, target_username_norm)
  VALUES (v_caller, 'uname:' || v_clean);

  BEGIN
    UPDATE public.profiles
    SET username = v_clean,
        updated_at = NOW()
    WHERE id = v_caller;
  EXCEPTION WHEN unique_violation THEN
    RETURN QUERY SELECT 'taken'::TEXT, NULL::TEXT;
    RETURN;
  END;

  RETURN QUERY SELECT 'updated'::TEXT, v_clean;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_scholar_username(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.update_scholar_username(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_scholar_username(TEXT) TO authenticated;

-- Indexed Public Scholar Profile Lookup RPC (uses unique_profile_username_lower B-Tree index; excludes preferences & deletion_requested_at)
CREATE OR REPLACE FUNCTION public.get_public_profile_by_username(target_username TEXT)
RETURNS TABLE (
  id UUID,
  display_name TEXT,
  username TEXT,
  bio TEXT,
  bio_book_id INTEGER,
  bio_book_title TEXT,
  bio_book_author TEXT,
  is_public BOOLEAN,
  show_streak BOOLEAN,
  show_challenge BOOLEAN,
  show_bookshelves BOOLEAN,
  show_saved_books BOOLEAN,
  show_custom_shelves BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean TEXT := lower(btrim(COALESCE(target_username, '')));
BEGIN
  IF v_clean !~ '^[a-z0-9_-]{1,40}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.display_name,
    p.username,
    p.bio,
    p.bio_book_id,
    p.bio_book_title,
    p.bio_book_author,
    p.is_public,
    p.show_streak,
    p.show_challenge,
    p.show_bookshelves,
    p.show_saved_books,
    p.show_custom_shelves,
    p.created_at
  FROM public.profiles p
  WHERE lower(trim(p.username)) = v_clean
    AND p.is_public = true
  LIMIT 1;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_public_profile_by_username(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile_by_username(TEXT) TO anon, authenticated;

-- Explicit Server-Side Account Deletion Challenge RPC (binds delete_current_user() amr verification to deletion intent)
CREATE OR REPLACE FUNCTION public.request_account_deletion_challenge()
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_caller
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('bookarium.allow_deletion_challenge_write', '1', true);

  UPDATE public.profiles
  SET deletion_requested_at = v_now
  WHERE id = v_caller;

  RETURN v_now;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.request_account_deletion_challenge() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.request_account_deletion_challenge() FROM anon;
GRANT EXECUTE ON FUNCTION public.request_account_deletion_challenge() TO authenticated;

-- Explicit Server-Side Account Deletion Cancellation RPC (clears pending deletion_requested_at marker)
CREATE OR REPLACE FUNCTION public.cancel_account_deletion_challenge()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_caller
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('bookarium.allow_deletion_challenge_write', '1', true);

  UPDATE public.profiles
  SET deletion_requested_at = NULL
  WHERE id = v_caller
    AND deletion_requested_at IS NOT NULL;

  PERFORM set_config('bookarium.allow_deletion_challenge_write', '0', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cancel_account_deletion_challenge() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cancel_account_deletion_challenge() FROM anon;
GRANT EXECUTE ON FUNCTION public.cancel_account_deletion_challenge() TO authenticated;

-- Profile row creation and deletion are owned exclusively by handle_new_user() and delete_current_user().
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;

-- ============================================================================
-- 2. Bookshelves Table (Master 'General' + Custom Shelves)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bookshelves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_public BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent column additions for existing installations
ALTER TABLE public.bookshelves
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT true;

-- Unique constraints per user
CREATE UNIQUE INDEX IF NOT EXISTS unique_user_default_bookshelf 
  ON public.bookshelves(user_id) 
  WHERE is_default = true;

CREATE UNIQUE INDEX IF NOT EXISTS unique_user_shelf_name 
  ON public.bookshelves(user_id, lower(trim(name)));

ALTER TABLE public.bookshelves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own bookshelves" ON public.bookshelves;
DROP POLICY IF EXISTS "Users can view their own bookshelves" ON public.bookshelves;
DROP POLICY IF EXISTS "Public bookshelves viewable when owner profile is public" ON public.bookshelves;
CREATE POLICY "Public bookshelves viewable when owner profile is public"
  ON public.bookshelves FOR SELECT
  USING (
    (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = bookshelves.user_id
          AND profiles.is_public = true
          AND profiles.show_bookshelves = true
          AND (
            (bookshelves.is_default = true AND profiles.show_saved_books = true AND bookshelves.is_public = true)
            OR
            (bookshelves.is_default = false AND profiles.show_custom_shelves = true AND bookshelves.is_public = true)
          )
      )
    )
    OR (select auth.uid()) = user_id
  );

DROP POLICY IF EXISTS "Users can insert their own bookshelves" ON public.bookshelves;
CREATE POLICY "Users can insert their own bookshelves"
  ON public.bookshelves FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own bookshelves" ON public.bookshelves;
CREATE POLICY "Users can update their own bookshelves"
  ON public.bookshelves FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own bookshelves" ON public.bookshelves;
CREATE POLICY "Users can delete their own bookshelves"
  ON public.bookshelves FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id AND is_default = false);

-- ============================================================================
-- 3. Bookshelf Items Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bookshelf_items (
  bookshelf_id UUID NOT NULL REFERENCES public.bookshelves(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (bookshelf_id, book_id)
);

-- Idempotent column additions for existing installations
ALTER TABLE public.bookshelf_items
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Widen legacy single-column (user_id) index to composite (user_id, book_id) for O(log N) executeMoveBookToShelf lookups
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'idx_bookshelf_items_user_id'
      AND i.indnatts = 1
  ) THEN
    DROP INDEX public.idx_bookshelf_items_user_id;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bookshelf_items_user_id
  ON public.bookshelf_items(user_id, book_id);

ALTER TABLE public.bookshelf_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own bookshelf items" ON public.bookshelf_items;
DROP POLICY IF EXISTS "Users can view their own bookshelf items" ON public.bookshelf_items;
DROP POLICY IF EXISTS "Public bookshelf items viewable when owner profile is public" ON public.bookshelf_items;
CREATE POLICY "Public bookshelf items viewable when owner profile is public"
  ON public.bookshelf_items FOR SELECT
  USING (
    (
      EXISTS (
        SELECT 1 FROM public.bookshelves
        JOIN public.profiles ON profiles.id = bookshelves.user_id
        WHERE bookshelves.id = bookshelf_items.bookshelf_id
          AND profiles.is_public = true
          AND profiles.show_bookshelves = true
          AND bookshelves.is_public = true
          AND (
            (bookshelves.is_default = true AND profiles.show_saved_books = true)
            OR
            (bookshelves.is_default = false AND profiles.show_custom_shelves = true)
          )
      )
    )
    OR (select auth.uid()) = user_id
  );

DROP POLICY IF EXISTS "Users can insert their own bookshelf items" ON public.bookshelf_items;
CREATE POLICY "Users can insert their own bookshelf items"
  ON public.bookshelf_items FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.bookshelves
      WHERE bookshelves.id = bookshelf_items.bookshelf_id
        AND bookshelves.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update their own bookshelf items" ON public.bookshelf_items;
CREATE POLICY "Users can update their own bookshelf items"
  ON public.bookshelf_items FOR UPDATE
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.bookshelves
      WHERE bookshelves.id = bookshelf_items.bookshelf_id
        AND bookshelves.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.bookshelves
      WHERE bookshelves.id = bookshelf_items.bookshelf_id
        AND bookshelves.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete their own bookshelf items" ON public.bookshelf_items;
CREATE POLICY "Users can delete their own bookshelf items"
  ON public.bookshelf_items FOR DELETE
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    OR EXISTS (
      SELECT 1 FROM public.bookshelves
      WHERE bookshelves.id = bookshelf_items.bookshelf_id
        AND bookshelves.user_id = (select auth.uid())
    )
  );

-- ============================================================================
-- 4. User Favorites Table (Cross-Device Liked Books Sync)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_favorites (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book_id)
);

ALTER TABLE public.user_favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own favorites" ON public.user_favorites;
DROP POLICY IF EXISTS "Users can view their own favorites" ON public.user_favorites;
CREATE POLICY "Users can view their own favorites"
  ON public.user_favorites FOR SELECT
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert their own favorites" ON public.user_favorites;
CREATE POLICY "Users can insert their own favorites"
  ON public.user_favorites FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own favorites" ON public.user_favorites;
CREATE POLICY "Users can update their own favorites"
  ON public.user_favorites FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own favorites" ON public.user_favorites;
CREATE POLICY "Users can delete their own favorites"
  ON public.user_favorites FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. Reading Progress Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reading_progress (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL,
  current_chapter_index INTEGER NOT NULL DEFAULT 0,
  progress_percent NUMERIC NOT NULL DEFAULT 0,
  scroll_offset NUMERIC NOT NULL DEFAULT 0,
  bookmark_text TEXT,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, book_id)
);

-- Idempotent column migrations for existing instances:
ALTER TABLE public.reading_progress ADD COLUMN IF NOT EXISTS bookmark_text TEXT;

-- Tighten autovacuum/autoanalyze thresholds on high-churn progress writes to bound MVCC dead tuples
ALTER TABLE public.reading_progress SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

-- Retire legacy duplicate index superseded by reading_progress_pkey (user_id, book_id)
DROP INDEX IF EXISTS public.idx_reading_progress_user_book;

ALTER TABLE public.reading_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own reading progress" ON public.reading_progress;
DROP POLICY IF EXISTS "Users can view their own reading progress" ON public.reading_progress;
CREATE POLICY "Users can view their own reading progress"
  ON public.reading_progress FOR SELECT
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert their own reading progress" ON public.reading_progress;
CREATE POLICY "Users can insert their own reading progress"
  ON public.reading_progress FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own reading progress" ON public.reading_progress;
CREATE POLICY "Users can update their own reading progress"
  ON public.reading_progress FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own reading progress" ON public.reading_progress;
CREATE POLICY "Users can delete their own reading progress"
  ON public.reading_progress FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 6. User Annotations Table (Highlights & Scholarly Notes)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_annotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL,
  chapter_index INTEGER NOT NULL,
  chapter_page INTEGER NOT NULL,
  selected_text TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('yellow', 'amber', 'mint', 'rose', 'sky', 'lavender', 'indigo')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.user_annotations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own annotations" ON public.user_annotations;

DROP POLICY IF EXISTS "Users can insert their own annotations" ON public.user_annotations;
CREATE POLICY "Users can insert their own annotations"
  ON public.user_annotations FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own annotations" ON public.user_annotations;
CREATE POLICY "Users can update their own annotations"
  ON public.user_annotations FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own annotations" ON public.user_annotations;
CREATE POLICY "Users can delete their own annotations"
  ON public.user_annotations FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE INDEX IF NOT EXISTS idx_user_annotations_user_book 
  ON public.user_annotations(user_id, book_id);

CREATE INDEX IF NOT EXISTS idx_user_annotations_book_user
  ON public.user_annotations(book_id, user_id);

-- ============================================================================
-- 7. User Book Curation Table (Personal 1-5 Star Ratings & Reading Statuses)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_book_curation (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL,
  rating SMALLINT CHECK (rating >= 1 AND rating <= 5),
  reading_status TEXT CHECK (reading_status IN ('want_to_read', 'currently_reading', 'finished')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  PRIMARY KEY (user_id, book_id)
);

ALTER TABLE public.user_book_curation ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own book curation" ON public.user_book_curation;
CREATE POLICY "Users can view their own book curation"
  ON public.user_book_curation FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert their own book curation" ON public.user_book_curation;
CREATE POLICY "Users can insert their own book curation"
  ON public.user_book_curation FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own book curation" ON public.user_book_curation;
CREATE POLICY "Users can update their own book curation"
  ON public.user_book_curation FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own book curation" ON public.user_book_curation;
CREATE POLICY "Users can delete their own book curation"
  ON public.user_book_curation FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- Note: idx_user_book_curation_user_book is dropped because UNIQUE(user_id, book_id) already backs an identical B-Tree index
DROP INDEX IF EXISTS public.idx_user_book_curation_user_book;

-- ============================================================================
-- 8. Auto-Provisioning User Trigger (Profile + Default General Shelf)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER 
LANGUAGE plpgsql 
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- 1. Create user profile
  INSERT INTO public.profiles (id, display_name)
  VALUES (
    NEW.id,
    LEFT(
      COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
        'Reader'
      ),
      120
    )
  )
  ON CONFLICT (id) DO NOTHING;

  -- 2. Create master default General bookshelf
  INSERT INTO public.bookshelves (user_id, name, is_default)
  VALUES (
    NEW.id,
    'General',
    true
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

-- Security hardening: Trigger functions should never be executable via PostgREST RPC
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 9. RPC Function: Delete Current User Account
-- ============================================================================
CREATE OR REPLACE FUNCTION public.delete_current_user()
RETURNS VOID 
LANGUAGE plpgsql 
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_uid UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
  v_now_epoch BIGINT := EXTRACT(EPOCH FROM now())::BIGINT;
  v_deletion_requested_at TIMESTAMPTZ;
  v_min_amr_epoch BIGINT;
  v_has_fresh_otp BOOLEAN := false;
BEGIN
  -- Enforce active authenticated session
  IF target_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = target_uid
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  -- Require an explicit server-recorded deletion challenge requested within the last 30 minutes
  SELECT p.deletion_requested_at
    INTO v_deletion_requested_at
  FROM public.profiles p
  WHERE p.id = target_uid
  LIMIT 1;

  IF v_deletion_requested_at IS NULL
     OR v_deletion_requested_at < (now() - INTERVAL '30 minutes') THEN
    RAISE EXCEPTION 'Fresh email link verification is required to delete your account.'
      USING ERRCODE = '42501';
  END IF;

  v_min_amr_epoch := GREATEST(
    v_now_epoch - 1800,
    FLOOR(EXTRACT(EPOCH FROM v_deletion_requested_at))::BIGINT
  );

  -- Enforce fresh email OTP/magic-link re-authentication issued after deletion challenge via signed JWT amr claim
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(auth.jwt() -> 'amr', '[]'::jsonb)) AS elem
    WHERE elem ->> 'method' IN ('otp', 'magiclink')
      AND (elem ->> 'timestamp') ~ '^\d+$'
      AND (elem ->> 'timestamp')::BIGINT >= v_min_amr_epoch
      AND (elem ->> 'timestamp')::BIGINT <= (v_now_epoch + 60)
  ) INTO v_has_fresh_otp;

  IF NOT v_has_fresh_otp THEN
    RAISE EXCEPTION 'Fresh email link verification is required to delete your account.'
      USING ERRCODE = '42501';
  END IF;

  -- 1. Explicitly purge all shared and personal relational rows across all 12 user tables
  PERFORM set_config('bookarium.account_erasure', '1', true);
  DELETE FROM public.symposium_sessions WHERE host_id = target_uid OR fellow_id = target_uid;
  DELETE FROM public.reader_circles WHERE requester_id = target_uid OR recipient_id = target_uid;
  DELETE FROM public.user_accolades WHERE user_id = target_uid;
  DELETE FROM public.user_annotations WHERE user_id = target_uid;
  DELETE FROM public.reading_progress WHERE user_id = target_uid;
  DELETE FROM public.user_favorites WHERE user_id = target_uid;
  DELETE FROM public.user_book_curation WHERE user_id = target_uid;
  DELETE FROM public.user_reading_habits WHERE user_id = target_uid;
  DELETE FROM public.bookshelf_items WHERE user_id = target_uid;
  DELETE FROM public.bookshelves WHERE user_id = target_uid;
  DELETE FROM public.profiles WHERE id = target_uid;
  DELETE FROM public.invite_rate_limit_events
  WHERE requester_id = target_uid
     OR target_username_norm = 'uid:' || target_uid::TEXT
     OR target_username_norm = 'decline:uid:' || target_uid::TEXT
     OR target_username_norm LIKE 'sym:%:' || target_uid::TEXT
     OR target_username_norm LIKE 'decline:sym:%:' || target_uid::TEXT;

  -- 2. Purge any user-owned objects in Supabase Storage if storage.objects exists
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage' AND c.relname = 'objects'
  ) THEN
    EXECUTE 'DELETE FROM storage.objects WHERE owner = $1 OR owner_id = $1::text'
      USING target_uid;
  END IF;

  -- 3. Delete root authentication account (cascades auth.identities, sessions, refresh_tokens)
  DELETE FROM auth.users WHERE id = target_uid;
END;
$$;

-- Security hardening: Disallow anonymous execution; allow authenticated users to self-delete
REVOKE EXECUTE ON FUNCTION public.delete_current_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.delete_current_user() FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_current_user() TO authenticated;

-- Security hardening: Protect rls_auto_enable if provisioned on remote database
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable'
  ) THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;';
    EXECUTE 'ALTER FUNCTION public.rls_auto_enable() SET search_path = ''''';
  END IF;
END $$;

-- ============================================================================
-- 10. User Reading Habits Table (Streaks, Active Days & Annual Goals)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_reading_habits (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  annual_goal INTEGER NOT NULL DEFAULT 12,
  annual_goal_year INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE),
  active_dates DATE[] NOT NULL DEFAULT '{}'::date[],
  total_reading_seconds BIGINT NOT NULL DEFAULT 0,
  total_listening_seconds BIGINT NOT NULL DEFAULT 0,
  completed_books_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Idempotent migration: convert legacy JSONB active_dates string arrays to native PostgreSQL DATE[] (ADR-087 Item 8)
DO $$
DECLARE
  v_data_type TEXT;
BEGIN
  SELECT data_type INTO v_data_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'user_reading_habits'
    AND column_name = 'active_dates';

  IF v_data_type = 'jsonb' THEN
    ALTER TABLE public.user_reading_habits
      DROP CONSTRAINT IF EXISTS chk_user_reading_habits_active_dates_bound;
    ALTER TABLE public.user_reading_habits
      ADD COLUMN IF NOT EXISTS active_dates_migrated DATE[] NOT NULL DEFAULT '{}'::date[];
    UPDATE public.user_reading_habits
    SET active_dates_migrated = COALESCE(
      (
        SELECT ARRAY(
          SELECT elem::date
          FROM jsonb_array_elements_text(active_dates) AS elem
          WHERE elem ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
          ORDER BY elem
        )
      ),
      '{}'::date[]
    )
    WHERE jsonb_typeof(active_dates) = 'array';
    ALTER TABLE public.user_reading_habits DROP COLUMN active_dates;
    ALTER TABLE public.user_reading_habits RENAME COLUMN active_dates_migrated TO active_dates;
  END IF;
END $$;

ALTER TABLE public.user_reading_habits
  ADD COLUMN IF NOT EXISTS total_listening_seconds BIGINT NOT NULL DEFAULT 0;

-- Tighten autovacuum/autoanalyze thresholds on high-churn habit duration flushes
ALTER TABLE public.user_reading_habits SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

ALTER TABLE public.user_reading_habits
  ADD COLUMN IF NOT EXISTS completed_books_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.user_reading_habits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own reading habits" ON public.user_reading_habits;
DROP POLICY IF EXISTS "Public reading habits viewable when owner profile is public" ON public.user_reading_habits;
CREATE POLICY "Users can view their own reading habits"
  ON public.user_reading_habits FOR SELECT
  USING ((select auth.uid()) = user_id);

-- Privacy-Gated Public Reading Habits RPC (honors show_streak & show_challenge independently without exposing active_dates or duration telemetry)
CREATE OR REPLACE FUNCTION public.get_public_reading_habits(target_user_id UUID)
RETURNS TABLE (
  current_streak INTEGER,
  longest_streak INTEGER,
  active_days INTEGER,
  annual_goal INTEGER,
  completed_books_count INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_show_streak BOOLEAN := false;
  v_show_challenge BOOLEAN := false;
  v_active_dates DATE[];
  v_annual_goal INTEGER;
  v_completed INTEGER;
  v_current_streak INTEGER := 0;
  v_longest_streak INTEGER := 0;
  v_active_days INTEGER := 0;
BEGIN
  IF target_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT p.show_streak, p.show_challenge
    INTO v_show_streak, v_show_challenge
  FROM public.profiles p
  WHERE p.id = target_user_id
    AND p.is_public = true
    AND (p.show_streak = true OR p.show_challenge = true)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT h.active_dates, h.annual_goal, h.completed_books_count
    INTO v_active_dates, v_annual_goal, v_completed
  FROM public.user_reading_habits h
  WHERE h.user_id = target_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_show_streak AND COALESCE(array_ndims(v_active_dates), 0) <= 1 THEN
    WITH distinct_dates AS (
      SELECT DISTINCT d
      FROM unnest(COALESCE(v_active_dates, '{}'::date[])) AS d
      WHERE d IS NOT NULL
        AND d >= DATE '1970-01-01'
        AND d <= CURRENT_DATE + 1
    ),
    islands AS (
      SELECT
        d,
        d - (ROW_NUMBER() OVER (ORDER BY d))::INTEGER AS grp
      FROM distinct_dates
    ),
    streaks AS (
      SELECT
        COUNT(*)::INTEGER AS streak_len,
        MAX(d) AS max_d
      FROM islands
      GROUP BY grp
    )
    SELECT
      COALESCE((SELECT COUNT(*)::INTEGER FROM distinct_dates), 0),
      COALESCE((SELECT MAX(streak_len) FROM streaks), 0),
      COALESCE((SELECT streak_len FROM streaks WHERE max_d >= CURRENT_DATE - 1 ORDER BY max_d DESC LIMIT 1), 0)
    INTO v_active_days, v_longest_streak, v_current_streak;
  END IF;

  RETURN QUERY
  SELECT
    CASE WHEN v_show_streak THEN v_current_streak ELSE NULL END,
    CASE WHEN v_show_streak THEN v_longest_streak ELSE NULL END,
    CASE WHEN v_show_streak THEN v_active_days ELSE NULL END,
    CASE WHEN v_show_challenge THEN v_annual_goal ELSE NULL END,
    CASE WHEN v_show_challenge THEN v_completed ELSE NULL END;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_public_reading_habits(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_reading_habits(UUID) TO anon, authenticated;

-- Double-Opt-In Public Scholar Directory RPC (quota-bounded 1..24 limit, 0..216 offset, omits free-text bio & preferences)
CREATE OR REPLACE FUNCTION public.get_public_scholar_directory(
  p_limit INTEGER DEFAULT 24,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  username TEXT,
  display_name TEXT,
  bio_book_id INTEGER,
  bio_book_title TEXT,
  bio_book_author TEXT,
  pinned_accolade_ids TEXT[],
  public_shelf_count INTEGER,
  updated_at TIMESTAMPTZ,
  total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 24), 1), 24);
  v_offset INTEGER := LEAST(GREATEST(COALESCE(p_offset, 0), 0), 216);
  v_total BIGINT := 0;
BEGIN
  SELECT COUNT(*)::BIGINT
    INTO v_total
  FROM public.profiles p
  WHERE p.is_public = true
    AND p.show_in_directory = true
    AND p.username IS NOT NULL
    AND btrim(p.username) <> '';

  RETURN QUERY
  SELECT
    p.username,
    p.display_name,
    p.bio_book_id,
    p.bio_book_title,
    p.bio_book_author,
    COALESCE(
      ARRAY(
        SELECT ua.accolade_id
        FROM public.user_accolades ua
        WHERE ua.user_id = p.id
          AND ua.is_pinned = true
        ORDER BY ua.unlocked_at DESC, ua.accolade_id ASC
        LIMIT 3
      ),
      '{}'::TEXT[]
    ) AS pinned_accolade_ids,
    (
      CASE
        WHEN p.show_bookshelves = true AND p.show_custom_shelves = true THEN
          (
            SELECT COUNT(*)::INTEGER
            FROM public.bookshelves b
            WHERE b.user_id = p.id
              AND b.is_public = true
              AND b.is_default = false
          )
        ELSE 0
      END
    ) AS public_shelf_count,
    p.updated_at,
    v_total AS total_count
  FROM public.profiles p
  WHERE p.is_public = true
    AND p.show_in_directory = true
    AND p.username IS NOT NULL
    AND btrim(p.username) <> ''
  ORDER BY p.updated_at DESC, p.id ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_public_scholar_directory(INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_scholar_directory(INTEGER, INTEGER) TO anon, authenticated;

DROP POLICY IF EXISTS "Users can insert their own reading habits" ON public.user_reading_habits;
CREATE POLICY "Users can insert their own reading habits"
  ON public.user_reading_habits FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own reading habits" ON public.user_reading_habits;
CREATE POLICY "Users can update their own reading habits"
  ON public.user_reading_habits FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own reading habits" ON public.user_reading_habits;
CREATE POLICY "Users can delete their own reading habits"
  ON public.user_reading_habits FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP INDEX IF EXISTS public.idx_user_reading_habits_user;

-- ============================================================================
-- 9. User Accolades Table (Literary Accolades & Ex-Libris Bookplates)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_accolades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  accolade_id TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS unique_user_accolade 
  ON public.user_accolades(user_id, accolade_id);

DROP INDEX IF EXISTS public.idx_user_accolades_user;

ALTER TABLE public.user_accolades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own accolades" ON public.user_accolades;
DROP POLICY IF EXISTS "Public accolades viewable when owner profile is public" ON public.user_accolades;
DROP POLICY IF EXISTS "Public pinned accolades viewable when owner profile is public" ON public.user_accolades;
CREATE POLICY "Public pinned accolades viewable when owner profile is public"
  ON public.user_accolades FOR SELECT
  USING (
    (
      is_pinned = true AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = user_accolades.user_id
          AND profiles.is_public = true
      )
    )
    OR (select auth.uid()) = user_id
  );

DROP POLICY IF EXISTS "Users can insert their own accolades" ON public.user_accolades;
CREATE POLICY "Users can insert their own accolades"
  ON public.user_accolades FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own accolades" ON public.user_accolades;
CREATE POLICY "Users can update their own accolades"
  ON public.user_accolades FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own accolades" ON public.user_accolades;
CREATE POLICY "Users can delete their own accolades"
  ON public.user_accolades FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- ============================================================================
-- 9. Books Table (Dedicated Public Domain Catalog)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.books (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  authors JSONB NOT NULL DEFAULT '[]'::jsonb,
  translators JSONB NOT NULL DEFAULT '[]'::jsonb,
  subjects TEXT[] NOT NULL DEFAULT '{}'::text[],
  bookshelves TEXT[] NOT NULL DEFAULT '{}'::text[],
  languages TEXT[] NOT NULL DEFAULT '{en}'::text[],
  copyright BOOLEAN NOT NULL DEFAULT false,
  download_count INTEGER NOT NULL DEFAULT 0,
  -- Joint-authorship invariant (Berne Convention Art. 7bis): NULL if any contributor has unlisted dates
  max_author_death_year INTEGER,
  min_author_birth_year INTEGER,
  content_format TEXT NOT NULL DEFAULT 'txt' CHECK (content_format IN ('txt', 'epub', 'html_zip', 'none')),
  quotes JSONB NOT NULL DEFAULT '[]'::jsonb,
  search_vector TSVECTOR,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent column evolution for existing public.books tables
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS quotes JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.books ADD COLUMN IF NOT EXISTS content_format TEXT NOT NULL DEFAULT 'txt';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint c
    JOIN pg_catalog.pg_class t ON t.oid = c.conrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'books' AND c.conname = 'chk_books_content_format'
  ) THEN
    ALTER TABLE public.books
      ADD CONSTRAINT chk_books_content_format
      CHECK (content_format IN ('txt', 'epub', 'html_zip', 'none'));
  END IF;
END $$;

-- Tighten autovacuum/autoanalyze thresholds on the 78k+ catalog table to prevent MVCC heap bloat
-- and keep planner n_live_tup estimates accurate after weekly catalog syncs.
ALTER TABLE public.books SET (
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.02
);

-- Provision extensions.unaccent idempotently for accent-insensitive full-text search
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_extension e
    JOIN pg_catalog.pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = 'unaccent' AND n.nspname <> 'extensions'
  ) THEN
    ALTER EXTENSION unaccent SET SCHEMA extensions;
  END IF;
END $$;

-- Trigger to automatically populate and maintain search_vector on insert/update
-- Guards UPDATE with IS DISTINCT FROM so download_count-only upserts never recompute
-- to_tsvector() or dirty the idx_books_search_vector GIN index.
-- Uses 2-arg extensions.unaccent('extensions.unaccent'::regdictionary, ...) for SET search_path = '' safety.
-- Preserves exact phrase positions on title (weight A) while stripping unneeded positions from
-- authors & translators (weight B) and subjects & bookshelves (weight C).
CREATE OR REPLACE FUNCTION public.books_search_vector_trigger()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_author_names TEXT;
  v_translator_names TEXT;
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.search_vector IS NULL
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.authors IS DISTINCT FROM OLD.authors
     OR NEW.translators IS DISTINCT FROM OLD.translators
     OR NEW.subjects IS DISTINCT FROM OLD.subjects
     OR NEW.bookshelves IS DISTINCT FROM OLD.bookshelves
  THEN
    SELECT pg_catalog.string_agg(COALESCE(elem->>'name', ''), ' ')
      INTO v_author_names
      FROM pg_catalog.jsonb_array_elements(COALESCE(NEW.authors, '[]'::jsonb)) AS elem;

    SELECT pg_catalog.string_agg(COALESCE(elem->>'name', ''), ' ')
      INTO v_translator_names
      FROM pg_catalog.jsonb_array_elements(COALESCE(NEW.translators, '[]'::jsonb)) AS elem;

    NEW.search_vector :=
      pg_catalog.setweight(
        pg_catalog.to_tsvector(
          'pg_catalog.english'::pg_catalog.regconfig,
          extensions.unaccent('extensions.unaccent'::pg_catalog.regdictionary, COALESCE(NEW.title, ''))
        ),
        'A'
      ) || pg_catalog.setweight(
        pg_catalog.strip(
          pg_catalog.to_tsvector(
            'pg_catalog.english'::pg_catalog.regconfig,
            extensions.unaccent(
              'extensions.unaccent'::pg_catalog.regdictionary,
              COALESCE(v_author_names, '') || ' ' || COALESCE(v_translator_names, '')
            )
          )
        ),
        'B'
      ) || pg_catalog.setweight(
        pg_catalog.strip(
          pg_catalog.to_tsvector(
            'pg_catalog.english'::pg_catalog.regconfig,
            extensions.unaccent(
              'extensions.unaccent'::pg_catalog.regdictionary,
              COALESCE(pg_catalog.array_to_string(NEW.subjects, ' '), '') || ' ' ||
              COALESCE(pg_catalog.array_to_string(NEW.bookshelves, ' '), '')
            )
          )
        ),
        'C'
      );
  END IF;
  RETURN NEW;
END;
$$;

-- Security hardening: Trigger functions should never be executable via PostgREST RPC
REVOKE EXECUTE ON FUNCTION public.books_search_vector_trigger() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.books_search_vector_trigger() FROM anon;
REVOKE EXECUTE ON FUNCTION public.books_search_vector_trigger() FROM authenticated;

DROP TRIGGER IF EXISTS trigger_books_search_vector ON public.books;
CREATE TRIGGER trigger_books_search_vector
  BEFORE INSERT OR UPDATE OF title, authors, translators, subjects, bookshelves ON public.books
  FOR EACH ROW EXECUTE FUNCTION public.books_search_vector_trigger();

-- One-time idempotent backfill: recompute search_vector for any legacy unweighted rows
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.books
    WHERE search_vector IS NULL
       OR (btrim(title) <> '' AND position('A' in search_vector::text) = 0)
    LIMIT 1
  ) THEN
    UPDATE public.books
    SET title = title,
        search_vector = NULL
    WHERE search_vector IS NULL
       OR (btrim(title) <> '' AND position('A' in search_vector::text) = 0);
  END IF;
END $$;

-- Full-text search and query performance indexes
-- Note: idx_books_subjects (0005_unused_index) is dropped because topic/subject searches query search_vector via idx_books_search_vector
DROP INDEX IF EXISTS public.idx_books_subjects;
-- Upgrade legacy full era B-Tree indexes to compact partial indexes (<= / >= never match NULL)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'idx_books_author_death_year' AND i.indpred IS NULL
  ) THEN
    DROP INDEX public.idx_books_author_death_year;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class c ON c.oid = i.indexrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'idx_books_author_birth_year' AND i.indpred IS NULL
  ) THEN
    DROP INDEX public.idx_books_author_birth_year;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_books_search_vector ON public.books USING GIN(search_vector);
CREATE INDEX IF NOT EXISTS idx_books_bookshelves ON public.books USING GIN(bookshelves);
CREATE INDEX IF NOT EXISTS idx_books_languages ON public.books USING GIN(languages);
-- Note: idx_books_download_count is retired (Expand-and-Contract Step 2 [RUN AFTER PUSH]) because all catalog & quote-pool queries now filter copyright = false AND content_format <> 'none' (covered by idx_books_readable_download_count) or quotes <> '[]'::jsonb (covered by idx_books_with_quotes_popular)
DROP INDEX IF EXISTS public.idx_books_download_count;
CREATE INDEX IF NOT EXISTS idx_books_author_death_year ON public.books(max_author_death_year) WHERE max_author_death_year IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_author_birth_year ON public.books(min_author_birth_year) WHERE min_author_birth_year IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_with_quotes_popular ON public.books(download_count DESC) WHERE quotes <> '[]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_books_readable_download_count ON public.books(download_count DESC) WHERE copyright = false AND content_format <> 'none';
CREATE INDEX IF NOT EXISTS idx_books_readable_id ON public.books(id DESC) WHERE copyright = false AND content_format <> 'none';
CREATE INDEX IF NOT EXISTS idx_books_non_txt_format ON public.books(content_format, download_count DESC) WHERE copyright = false AND content_format <> 'txt';

-- Row Level Security (RLS)
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;

-- Allow public read access to catalog books (Zero API Key Requirement)
DROP POLICY IF EXISTS "Allow public read access to catalog books" ON public.books;
CREATE POLICY "Allow public read access to catalog books"
  ON public.books FOR SELECT
  USING (true);

-- Mutations restricted to service_role (Admin / Ingestion Script)
-- Anonymous and standard authenticated clients cannot mutate the catalog
DROP POLICY IF EXISTS "Service role can manage catalog books" ON public.books;
CREATE POLICY "Service role can manage catalog books"
  ON public.books FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Adaptive B-Tree / GIN-First Facet Query RPC (eliminates SQLSTATE 57014 statement timeouts on both
-- rare languages/small bookshelves AND massive categories like Category: Novels [23,919 rows])
-- For large categories/lists (>= 3,000 rows in public.catalog_taxonomies, shallow offset < 500, no narrow
-- language/era/format filters), uses native B-Tree ORDER BY (idx_books_readable_download_count /
-- idx_books_readable_id) returning pre-aggregated book_count when p_include_total = true.
-- Otherwise forces idx_books_bookshelves / idx_books_languages Bitmap Index Scan via (+ 0) sort barrier.
-- SECURITY INVOKER honors public.books RLS directly and produces zero 0028/0029 SECURITY DEFINER warnings.
CREATE OR REPLACE FUNCTION public.query_books_by_facet(
  p_languages TEXT[] DEFAULT NULL,
  p_bookshelves TEXT[] DEFAULT NULL,
  p_max_death_year INTEGER DEFAULT NULL,
  p_min_death_year INTEGER DEFAULT NULL,
  p_max_birth_year INTEGER DEFAULT NULL,
  p_content_formats TEXT[] DEFAULT NULL,
  p_sort TEXT DEFAULT 'popular',
  p_limit INTEGER DEFAULT 24,
  p_offset INTEGER DEFAULT 0,
  p_include_total BOOLEAN DEFAULT false
)
RETURNS TABLE (
  id INTEGER,
  title TEXT,
  authors JSONB,
  translators JSONB,
  subjects TEXT[],
  bookshelves TEXT[],
  languages TEXT[],
  copyright BOOLEAN,
  download_count INTEGER,
  content_format TEXT,
  total_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
SET statement_timeout = '2s'
AS $$
DECLARE
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_limit, 24), 1), 101);
  v_offset INTEGER := GREATEST(COALESCE(p_offset, 0), 0);
  v_sort TEXT := CASE
    WHEN p_sort IN ('descending', 'ascending') THEN p_sort
    ELSE 'popular'
  END;
  v_languages TEXT[] := CASE
    WHEN p_languages IS NOT NULL AND COALESCE(array_ndims(p_languages), 0) = 1 THEN p_languages[1:5]
    ELSE NULL
  END;
  v_bookshelves TEXT[] := CASE
    WHEN p_bookshelves IS NOT NULL AND COALESCE(array_ndims(p_bookshelves), 0) = 1 THEN p_bookshelves[1:5]
    ELSE NULL
  END;
  v_formats TEXT[] := CASE
    WHEN p_content_formats IS NOT NULL AND COALESCE(array_ndims(p_content_formats), 0) = 1 THEN p_content_formats[1:5]
    ELSE NULL
  END;
  v_has_languages BOOLEAN := COALESCE(cardinality(v_languages), 0) > 0;
  v_has_bookshelves BOOLEAN := COALESCE(cardinality(v_bookshelves), 0) > 0;
  v_has_formats BOOLEAN := COALESCE(cardinality(v_formats), 0) > 0;
  v_include_total BOOLEAN := COALESCE(p_include_total, false);
  v_estimated_shelf_rows BIGINT := 0;
  v_max_shelf_rows BIGINT := 0;
  v_sum_shelf_rows BIGINT := 0;
  v_sample_union BIGINT := 0;
  v_sample_sum BIGINT := 0;
  v_sample_filtered BIGINT := 0;
  v_sample_total BIGINT := 0;
  v_rel_rows BIGINT := 0;
  v_estimated_lang_rows BIGINT := 0;
  v_use_btree_fast_path BOOLEAN := false;
BEGIN
  IF v_offset > 2400 THEN
    RETURN;
  END IF;
  IF v_has_bookshelves THEN
    SELECT
      COALESCE(MAX(CASE WHEN ct.us_book_count > 0 OR ct.book_count = 0 THEN ct.us_book_count ELSE ct.book_count END), 0)::BIGINT,
      COALESCE(SUM(CASE WHEN ct.us_book_count > 0 OR ct.book_count = 0 THEN ct.us_book_count ELSE ct.book_count END), 0)::BIGINT
    INTO v_max_shelf_rows, v_sum_shelf_rows
    FROM public.catalog_taxonomies ct
    WHERE ct.kind IN ('category', 'reading_list')
      AND ct.raw_value = ANY(v_bookshelves);

    v_use_btree_fast_path :=
      v_max_shelf_rows >= 3000
      AND v_offset < 500
      AND (NOT v_has_languages OR 'en' = ANY(v_languages))
      AND p_min_death_year IS NULL
      AND p_max_birth_year IS NULL
      AND NOT v_has_formats;

    IF v_max_shelf_rows >= 3000 AND v_offset > 1200 THEN
      RETURN;
    END IF;
    IF v_max_shelf_rows >= 3000 AND NOT v_use_btree_fast_path THEN
      v_include_total := false;
    END IF;

    IF v_use_btree_fast_path THEN
      IF NOT v_include_total THEN
        v_estimated_shelf_rows := 0;
      ELSIF COALESCE(cardinality(v_bookshelves), 0) = 1
        AND NOT v_has_languages
        AND p_max_death_year IS NULL
      THEN
        v_estimated_shelf_rows := v_max_shelf_rows;
      ELSE
        -- Bounded 600-row sample over idx_books_readable_download_count avoids SQLSTATE 57014
        -- while calibrating multi-shelf union overlap and jurisdictional/language retention.
        SELECT
          COUNT(*) FILTER (WHERE s.bookshelves && v_bookshelves),
          COALESCE(SUM((SELECT COUNT(*) FROM pg_catalog.unnest(v_bookshelves) AS req WHERE req = ANY(s.bookshelves))), 0),
          COUNT(*) FILTER (
            WHERE s.bookshelves && v_bookshelves
              AND (NOT v_has_languages OR s.languages && v_languages)
              AND (p_max_death_year IS NULL OR s.max_author_death_year <= p_max_death_year)
          )
        INTO v_sample_union, v_sample_sum, v_sample_filtered
        FROM (
          SELECT b.bookshelves, b.languages, b.max_author_death_year
          FROM public.books b
          WHERE b.copyright = false
            AND b.content_format <> 'none'
          ORDER BY b.download_count DESC
          LIMIT 600
        ) s;

        IF v_sample_union > 0 THEN
          v_estimated_shelf_rows := GREATEST(
            0,
            ROUND(
              LEAST(
                v_sum_shelf_rows::NUMERIC,
                GREATEST(
                  v_max_shelf_rows::NUMERIC,
                  v_sum_shelf_rows::NUMERIC * (v_sample_union::NUMERIC / GREATEST(v_sample_sum, 1)::NUMERIC)
                )
              ) * (v_sample_filtered::NUMERIC / v_sample_union::NUMERIC)
            )::BIGINT
          );
        ELSE
          v_estimated_shelf_rows := v_max_shelf_rows;
        END IF;
      END IF;
      IF v_sort = 'popular' THEN
        RETURN QUERY
        SELECT
          b.id,
          b.title,
          b.authors,
          b.translators,
          b.subjects,
          b.bookshelves,
          b.languages,
          b.copyright,
          b.download_count,
          b.content_format,
          CASE WHEN v_include_total THEN v_estimated_shelf_rows ELSE NULL::BIGINT END AS total_count
        FROM public.books b
        WHERE b.copyright = false
          AND b.content_format <> 'none'
          AND b.bookshelves && v_bookshelves
          AND (NOT v_has_languages OR b.languages && v_languages)
          AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        ORDER BY b.download_count DESC
        LIMIT v_limit
        OFFSET v_offset;
      ELSIF v_sort = 'descending' THEN
        RETURN QUERY
        SELECT
          b.id,
          b.title,
          b.authors,
          b.translators,
          b.subjects,
          b.bookshelves,
          b.languages,
          b.copyright,
          b.download_count,
          b.content_format,
          CASE WHEN v_include_total THEN v_estimated_shelf_rows ELSE NULL::BIGINT END AS total_count
        FROM public.books b
        WHERE b.copyright = false
          AND b.content_format <> 'none'
          AND b.bookshelves && v_bookshelves
          AND (NOT v_has_languages OR b.languages && v_languages)
          AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        ORDER BY b.id DESC
        LIMIT v_limit
        OFFSET v_offset;
      ELSE
        RETURN QUERY
        SELECT
          b.id,
          b.title,
          b.authors,
          b.translators,
          b.subjects,
          b.bookshelves,
          b.languages,
          b.copyright,
          b.download_count,
          b.content_format,
          CASE WHEN v_include_total THEN v_estimated_shelf_rows ELSE NULL::BIGINT END AS total_count
        FROM public.books b
        WHERE b.copyright = false
          AND b.content_format <> 'none'
          AND b.bookshelves && v_bookshelves
          AND (NOT v_has_languages OR b.languages && v_languages)
          AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        ORDER BY b.id ASC
        LIMIT v_limit
        OFFSET v_offset;
      END IF;
    ELSIF v_include_total THEN
      RETURN QUERY
      SELECT
        b.id,
        b.title,
        b.authors,
        b.translators,
        b.subjects,
        b.bookshelves,
        b.languages,
        b.copyright,
        b.download_count,
        b.content_format,
        COUNT(*) OVER() AS total_count
      FROM public.books b
      WHERE b.copyright = false
        AND b.content_format <> 'none'
        AND b.bookshelves && v_bookshelves
        AND (NOT v_has_languages OR b.languages && v_languages)
        AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
        AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
        AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
      ORDER BY
        CASE WHEN v_sort = 'popular' THEN (b.download_count + 0) END DESC,
        CASE WHEN v_sort = 'descending' THEN (b.id + 0) END DESC,
        CASE WHEN v_sort = 'ascending' THEN (b.id + 0) END ASC
      LIMIT v_limit
      OFFSET v_offset;
    ELSE
      RETURN QUERY
      SELECT
        b.id,
        b.title,
        b.authors,
        b.translators,
        b.subjects,
        b.bookshelves,
        b.languages,
        b.copyright,
        b.download_count,
        b.content_format,
        NULL::BIGINT AS total_count
      FROM public.books b
      WHERE b.copyright = false
        AND b.content_format <> 'none'
        AND b.bookshelves && v_bookshelves
        AND (NOT v_has_languages OR b.languages && v_languages)
        AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
        AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
        AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
      ORDER BY
        CASE WHEN v_sort = 'popular' THEN (b.download_count + 0) END DESC,
        CASE WHEN v_sort = 'descending' THEN (b.id + 0) END DESC,
        CASE WHEN v_sort = 'ascending' THEN (b.id + 0) END ASC
      LIMIT v_limit
      OFFSET v_offset;
    END IF;
  ELSIF v_has_languages THEN
    IF 'en' = ANY(v_languages) THEN
      IF v_offset >= 500 THEN
        RETURN;
      END IF;

      IF v_include_total
        AND p_min_death_year IS NULL
        AND p_max_birth_year IS NULL
        AND NOT v_has_formats
      THEN
        SELECT GREATEST(COALESCE(c.reltuples, 0)::BIGINT, 0)
          INTO v_rel_rows
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'idx_books_readable_download_count';

        IF COALESCE(v_rel_rows, 0) <= 0 THEN
          SELECT GREATEST(COALESCE(c.reltuples, 0)::BIGINT, 0)
            INTO v_rel_rows
          FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relname = 'books';
        END IF;

        SELECT
          COUNT(*),
          COUNT(*) FILTER (
            WHERE s.languages && v_languages
              AND (p_max_death_year IS NULL OR s.max_author_death_year <= p_max_death_year)
          )
        INTO v_sample_total, v_sample_filtered
        FROM (
          SELECT b.languages, b.max_author_death_year
          FROM public.books b
          WHERE b.copyright = false
            AND b.content_format <> 'none'
          ORDER BY b.download_count DESC
          LIMIT 600
        ) s;

        v_estimated_lang_rows := CASE
          WHEN COALESCE(v_rel_rows, 0) > 0 THEN
            GREATEST(
              v_sample_filtered,
              ROUND(
                v_rel_rows::NUMERIC * (v_sample_filtered::NUMERIC / GREATEST(v_sample_total, 1)::NUMERIC)
              )::BIGINT
            )
          ELSE
            v_sample_filtered
        END;
      ELSE
        v_estimated_lang_rows := NULL::BIGINT;
      END IF;

      IF v_sort = 'popular' THEN
        RETURN QUERY
        SELECT
          b.id,
          b.title,
          b.authors,
          b.translators,
          b.subjects,
          b.bookshelves,
          b.languages,
          b.copyright,
          b.download_count,
          b.content_format,
          CASE WHEN v_include_total THEN v_estimated_lang_rows ELSE NULL::BIGINT END AS total_count
        FROM public.books b
        WHERE b.copyright = false
          AND b.content_format <> 'none'
          AND b.languages && v_languages
          AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
          AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
          AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
          AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
        ORDER BY b.download_count DESC
        LIMIT v_limit
        OFFSET v_offset;
      ELSIF v_sort = 'descending' THEN
        RETURN QUERY
        SELECT
          b.id,
          b.title,
          b.authors,
          b.translators,
          b.subjects,
          b.bookshelves,
          b.languages,
          b.copyright,
          b.download_count,
          b.content_format,
          CASE WHEN v_include_total THEN v_estimated_lang_rows ELSE NULL::BIGINT END AS total_count
        FROM public.books b
        WHERE b.copyright = false
          AND b.content_format <> 'none'
          AND b.languages && v_languages
          AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
          AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
          AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
          AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
        ORDER BY b.id DESC
        LIMIT v_limit
        OFFSET v_offset;
      ELSE
        RETURN QUERY
        SELECT
          b.id,
          b.title,
          b.authors,
          b.translators,
          b.subjects,
          b.bookshelves,
          b.languages,
          b.copyright,
          b.download_count,
          b.content_format,
          CASE WHEN v_include_total THEN v_estimated_lang_rows ELSE NULL::BIGINT END AS total_count
        FROM public.books b
        WHERE b.copyright = false
          AND b.content_format <> 'none'
          AND b.languages && v_languages
          AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
          AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
          AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
          AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
        ORDER BY b.id ASC
        LIMIT v_limit
        OFFSET v_offset;
      END IF;
    ELSIF v_include_total THEN
      RETURN QUERY
      SELECT
        b.id,
        b.title,
        b.authors,
        b.translators,
        b.subjects,
        b.bookshelves,
        b.languages,
        b.copyright,
        b.download_count,
        b.content_format,
        COUNT(*) OVER() AS total_count
      FROM public.books b
      WHERE b.copyright = false
        AND b.content_format <> 'none'
        AND b.languages && v_languages
        AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
        AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
        AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
      ORDER BY
        CASE WHEN v_sort = 'popular' THEN (b.download_count + 0) END DESC,
        CASE WHEN v_sort = 'descending' THEN (b.id + 0) END DESC,
        CASE WHEN v_sort = 'ascending' THEN (b.id + 0) END ASC
      LIMIT v_limit
      OFFSET v_offset;
    ELSE
      RETURN QUERY
      SELECT
        b.id,
        b.title,
        b.authors,
        b.translators,
        b.subjects,
        b.bookshelves,
        b.languages,
        b.copyright,
        b.download_count,
        b.content_format,
        NULL::BIGINT AS total_count
      FROM public.books b
      WHERE b.copyright = false
        AND b.content_format <> 'none'
        AND b.languages && v_languages
        AND (p_max_death_year IS NULL OR b.max_author_death_year <= p_max_death_year)
        AND (p_min_death_year IS NULL OR b.max_author_death_year >= p_min_death_year)
        AND (p_max_birth_year IS NULL OR b.min_author_birth_year <= p_max_birth_year)
        AND (NOT v_has_formats OR b.content_format = ANY(v_formats))
      ORDER BY
        CASE WHEN v_sort = 'popular' THEN (b.download_count + 0) END DESC,
        CASE WHEN v_sort = 'descending' THEN (b.id + 0) END DESC,
        CASE WHEN v_sort = 'ascending' THEN (b.id + 0) END ASC
      LIMIT v_limit
      OFFSET v_offset;
    END IF;
  ELSE
    RETURN;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.query_books_by_facet(TEXT[], TEXT[], INTEGER, INTEGER, INTEGER, TEXT[], TEXT, INTEGER, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.query_books_by_facet(TEXT[], TEXT[], INTEGER, INTEGER, INTEGER, TEXT[], TEXT, INTEGER, INTEGER, BOOLEAN) TO anon, authenticated;

-- ============================================================================
-- 9b. Pre-Aggregated Catalog Taxonomies (Categories, Reading Lists, Authors, Fixed Hubs & Global Corpus)
-- Updated weekly during GitHub Actions catalog:sync (< 150 KB, zero runtime GROUP BY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.catalog_taxonomies (
  kind TEXT NOT NULL CHECK (kind IN ('category', 'reading_list', 'author', 'genre', 'language', 'era', 'corpus')),
  slug TEXT NOT NULL,
  raw_value TEXT NOT NULL,
  label TEXT NOT NULL,
  book_count INTEGER NOT NULL DEFAULT 0,
  us_book_count INTEGER NOT NULL DEFAULT 0,
  birth_year INTEGER,
  death_year INTEGER,
  stats JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (kind, slug)
);

-- Idempotent additive migration for existing instances (populated weekly for author/category/reading_list/corpus; NULL for genre/language/era)
ALTER TABLE public.catalog_taxonomies ADD COLUMN IF NOT EXISTS stats JSONB;

-- Idempotent CHECK constraint expansion supporting weekly hub counts ('genre', 'language', 'era') and global snapshot ('corpus')
ALTER TABLE public.catalog_taxonomies DROP CONSTRAINT IF EXISTS catalog_taxonomies_kind_check;
ALTER TABLE public.catalog_taxonomies DROP CONSTRAINT IF EXISTS chk_catalog_taxonomies_kind_valid;
ALTER TABLE public.catalog_taxonomies
  ADD CONSTRAINT chk_catalog_taxonomies_kind_valid
  CHECK (kind IN ('category', 'reading_list', 'author', 'genre', 'language', 'era', 'corpus'));

CREATE INDEX IF NOT EXISTS idx_catalog_taxonomies_kind_count
  ON public.catalog_taxonomies (kind, book_count DESC);

ALTER TABLE public.catalog_taxonomies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read access for catalog taxonomies" ON public.catalog_taxonomies;
CREATE POLICY "Public read access for catalog taxonomies"
  ON public.catalog_taxonomies FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Service role can manage catalog taxonomies" ON public.catalog_taxonomies;
CREATE POLICY "Service role can manage catalog taxonomies"
  ON public.catalog_taxonomies FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 10. Book Translations Junction Table (Relational Multilingual Catalog)
-- Strictly relational: stores lightweight routing metadata (< 2.5 MB total for 75,000 books)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.book_translations (
  work_id TEXT NOT NULL,
  book_id INTEGER NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  language VARCHAR(10) NOT NULL,
  is_original BOOLEAN DEFAULT false,
  PRIMARY KEY (work_id, book_id)
);

-- Note: idx_book_translations_work_id and idx_book_translations_work_lang are dropped because work_id is the leading column of PRIMARY KEY (work_id, book_id) and runtime queries never filter by (work_id, language) in SQL
DROP INDEX IF EXISTS public.idx_book_translations_work_id;
DROP INDEX IF EXISTS public.idx_book_translations_work_lang;
CREATE INDEX IF NOT EXISTS idx_book_translations_book_id ON public.book_translations (book_id);

ALTER TABLE public.book_translations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read access for book translations" ON public.book_translations;
CREATE POLICY "Public read access for book translations"
  ON public.book_translations FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Service role can manage book translations" ON public.book_translations;
CREATE POLICY "Service role can manage book translations"
  ON public.book_translations FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 11. Reader Circles & Literary Symposiums (Dual Reading — Milestone 7)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reader_circles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(requester_id, recipient_id),
  CHECK (requester_id <> recipient_id)
);

-- Safe idempotent deduplication of any pre-existing symmetric (A->B / B->A) pairs before enforcing undirected uniqueness
DO $$
BEGIN
  DELETE FROM public.reader_circles a
  USING public.reader_circles b
  WHERE a.ctid <> b.ctid
    AND LEAST(a.requester_id, a.recipient_id) = LEAST(b.requester_id, b.recipient_id)
    AND GREATEST(a.requester_id, a.recipient_id) = GREATEST(b.requester_id, b.recipient_id)
    AND (
      (a.status = 'pending' AND b.status = 'accepted')
      OR (a.status = b.status AND (a.created_at > b.created_at OR (a.created_at = b.created_at AND a.id > b.id)))
    );
END $$;

-- Note: idx_reader_circles_requester is dropped because requester_id is the leading column of UNIQUE(requester_id, recipient_id)
DROP INDEX IF EXISTS public.idx_reader_circles_requester;
CREATE INDEX IF NOT EXISTS idx_reader_circles_recipient ON public.reader_circles(recipient_id);
CREATE UNIQUE INDEX IF NOT EXISTS unique_reader_circles_pair
  ON public.reader_circles (LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id));

ALTER TABLE public.reader_circles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view their reader circle connections" ON public.reader_circles;
CREATE POLICY "Participants can view their reader circle connections"
  ON public.reader_circles FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = recipient_id);

DROP POLICY IF EXISTS "Scholars can send reader circle invitations" ON public.reader_circles;
CREATE POLICY "Scholars can send reader circle invitations"
  ON public.reader_circles FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = requester_id
    AND requester_id <> recipient_id
    AND status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = recipient_id AND p.is_public = true
    )
  );

DROP POLICY IF EXISTS "Participants can update their reader circle status" ON public.reader_circles;
CREATE POLICY "Participants can update their reader circle status"
  ON public.reader_circles FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = recipient_id)
  WITH CHECK (
    ((select auth.uid()) = recipient_id)
    OR ((select auth.uid()) = requester_id AND status = 'pending')
  );

DROP POLICY IF EXISTS "Participants can remove reader circle connections" ON public.reader_circles;
CREATE POLICY "Participants can remove reader circle connections"
  ON public.reader_circles FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = requester_id OR (select auth.uid()) = recipient_id);

-- Literary Symposium Sessions (Per-Volume Shared Reading Pacts)
CREATE TABLE IF NOT EXISTS public.symposium_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id INTEGER NOT NULL,
  book_title TEXT NOT NULL DEFAULT '',
  host_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fellow_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed')),
  host_chapter INTEGER NOT NULL DEFAULT 0,
  host_progress INTEGER NOT NULL DEFAULT 0 CHECK (host_progress >= 0 AND host_progress <= 100),
  fellow_chapter INTEGER NOT NULL DEFAULT 0,
  fellow_progress INTEGER NOT NULL DEFAULT 0 CHECK (fellow_progress >= 0 AND fellow_progress <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(book_id, host_id, fellow_id),
  CHECK (host_id <> fellow_id)
);

ALTER TABLE public.symposium_sessions ADD COLUMN IF NOT EXISTS book_title TEXT NOT NULL DEFAULT '';
ALTER TABLE public.symposium_sessions ADD COLUMN IF NOT EXISTS host_chapter INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.symposium_sessions ADD COLUMN IF NOT EXISTS host_progress INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.symposium_sessions ADD COLUMN IF NOT EXISTS fellow_chapter INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.symposium_sessions ADD COLUMN IF NOT EXISTS fellow_progress INTEGER NOT NULL DEFAULT 0;

-- Safe idempotent deduplication of any pre-existing symmetric (book_id, A->B / B->A) pacts before enforcing undirected uniqueness
DO $$
BEGIN
  DELETE FROM public.symposium_sessions a
  USING public.symposium_sessions b
  WHERE a.ctid <> b.ctid
    AND a.book_id = b.book_id
    AND LEAST(a.host_id, a.fellow_id) = LEAST(b.host_id, b.fellow_id)
    AND GREATEST(a.host_id, a.fellow_id) = GREATEST(b.host_id, b.fellow_id)
    AND (
      (CASE a.status WHEN 'completed' THEN 3 WHEN 'active' THEN 2 ELSE 1 END)
        < (CASE b.status WHEN 'completed' THEN 3 WHEN 'active' THEN 2 ELSE 1 END)
      OR (a.status = b.status AND (a.created_at > b.created_at OR (a.created_at = b.created_at AND a.id > b.id)))
    );
END $$;

CREATE INDEX IF NOT EXISTS idx_symposium_sessions_host ON public.symposium_sessions(host_id);
CREATE INDEX IF NOT EXISTS idx_symposium_sessions_fellow ON public.symposium_sessions(fellow_id);
CREATE UNIQUE INDEX IF NOT EXISTS unique_symposium_sessions_pair
  ON public.symposium_sessions (book_id, LEAST(host_id, fellow_id), GREATEST(host_id, fellow_id));
-- Note: idx_symposium_sessions_book is dropped because book_id is the leading column of UNIQUE(book_id, host_id, fellow_id)
DROP INDEX IF EXISTS public.idx_symposium_sessions_book;

ALTER TABLE public.symposium_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Participants can view their symposium sessions" ON public.symposium_sessions;
CREATE POLICY "Participants can view their symposium sessions"
  ON public.symposium_sessions FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = host_id OR (select auth.uid()) = fellow_id);

DROP POLICY IF EXISTS "Hosts can create symposium invitations" ON public.symposium_sessions;
CREATE POLICY "Hosts can create symposium invitations"
  ON public.symposium_sessions FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) = host_id
    AND host_id <> fellow_id
    AND status = 'pending'
    AND fellow_chapter = 0
    AND fellow_progress = 0
    AND EXISTS (
      SELECT 1 FROM public.reader_circles rc
      WHERE rc.status = 'accepted'
        AND (
          (rc.requester_id = host_id AND rc.recipient_id = fellow_id)
          OR (rc.requester_id = fellow_id AND rc.recipient_id = host_id)
        )
    )
  );

DROP POLICY IF EXISTS "Participants can update their symposium progress and status" ON public.symposium_sessions;
CREATE POLICY "Participants can update their symposium progress and status"
  ON public.symposium_sessions FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = host_id OR (select auth.uid()) = fellow_id)
  WITH CHECK ((select auth.uid()) = host_id OR (select auth.uid()) = fellow_id);

DROP POLICY IF EXISTS "Participants can leave or delete symposium sessions" ON public.symposium_sessions;
CREATE POLICY "Participants can leave or delete symposium sessions"
  ON public.symposium_sessions FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = host_id OR (select auth.uid()) = fellow_id);

-- Scoped Marginalia Visibility: Allow Fellow Scholars to read annotations ONLY in shared Symposium volumes
DROP POLICY IF EXISTS "Fellows can view annotations in active symposiums" ON public.user_annotations;
CREATE POLICY "Fellows can view annotations in active symposiums"
  ON public.user_annotations FOR SELECT
  TO authenticated
  USING (
    (select auth.uid()) = user_id
    OR EXISTS (
      SELECT 1 FROM public.symposium_sessions s
      WHERE s.book_id = user_annotations.book_id
        AND s.status IN ('active', 'completed')
        AND (
          (s.host_id = (select auth.uid()) AND s.fellow_id = user_annotations.user_id)
          OR (s.fellow_id = (select auth.uid()) AND s.host_id = user_annotations.user_id)
        )
    )
  );

-- Retire legacy unthrottled private handle lookup RPC (superseded by invite_scholar_by_username + get_fellow_profiles)
DROP FUNCTION IF EXISTS public.lookup_scholar_by_username(TEXT);

-- Append-Only Invite Rate-Limit Telemetry Table (RLS-locked, zero client access; prevents DELETE-reset throttle bypasses)
CREATE TABLE IF NOT EXISTS public.invite_rate_limit_events (
  id BIGSERIAL PRIMARY KEY,
  requester_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_username_norm TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invite_rate_limit_events_requester_created
  ON public.invite_rate_limit_events (requester_id, created_at DESC);

ALTER TABLE public.invite_rate_limit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invite_rate_limit_events FROM anon, authenticated;

-- Privacy-Scoped Fellow Identity Hydration RPC (rejects 2D UUID arrays; masks private display_name & renamed private handles on outbound pending invites; projects is_public for safe UI linking)
DROP FUNCTION IF EXISTS public.get_fellow_profiles(UUID[]);
CREATE OR REPLACE FUNCTION public.get_fellow_profiles(target_user_ids UUID[])
RETURNS TABLE (
  id UUID,
  username TEXT,
  display_name TEXT,
  is_public BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
  v_ids UUID[];
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_caller
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  IF target_user_ids IS NULL
     OR COALESCE(array_ndims(target_user_ids), 0) <> 1
     OR COALESCE(cardinality(target_user_ids), 0) = 0 THEN
    RETURN;
  END IF;

  v_ids := target_user_ids[1:200];

  RETURN QUERY
  SELECT
    p.id,
    CASE WHEN rel.can_reveal THEN p.username ELSE NULL END AS username,
    CASE WHEN rel.can_reveal THEN p.display_name ELSE NULL END AS display_name,
    CASE WHEN rel.can_reveal THEN COALESCE(p.is_public, false) ELSE false END AS is_public
  FROM public.profiles p
  CROSS JOIN LATERAL (
    SELECT
      (
        p.id = v_caller
        OR p.is_public = true
        OR EXISTS (
          SELECT 1 FROM public.reader_circles rc
          WHERE rc.status = 'accepted'
            AND ((rc.requester_id = v_caller AND rc.recipient_id = p.id)
              OR (rc.recipient_id = v_caller AND rc.requester_id = p.id))
        )
        OR EXISTS (
          SELECT 1 FROM public.reader_circles rc
          WHERE rc.status = 'pending'
            AND rc.recipient_id = v_caller
            AND rc.requester_id = p.id
        )
        OR EXISTS (
          SELECT 1 FROM public.symposium_sessions ss
          WHERE ss.status IN ('active', 'completed')
            AND ((ss.host_id = v_caller AND ss.fellow_id = p.id)
              OR (ss.fellow_id = v_caller AND ss.host_id = p.id))
        )
      ) AS can_reveal,
      (
        p.id = v_caller
        OR p.is_public = true
        OR EXISTS (
          SELECT 1 FROM public.reader_circles rc
          WHERE (rc.requester_id = v_caller AND rc.recipient_id = p.id)
             OR (rc.recipient_id = v_caller AND rc.requester_id = p.id)
        )
        OR EXISTS (
          SELECT 1 FROM public.symposium_sessions ss
          WHERE (ss.host_id = v_caller AND ss.fellow_id = p.id)
             OR (ss.fellow_id = v_caller AND ss.host_id = p.id)
        )
      ) AS is_related
  ) AS rel
  WHERE p.id = ANY(v_ids)
    AND rel.is_related;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_fellow_profiles(UUID[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_fellow_profiles(UUID[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_fellow_profiles(UUID[]) TO authenticated;

-- Rate-Limited Anti-Enumeration Reader Circle Invite RPC (Option A: append-only 10/15m & 3/15m per-target throttle; strips display_name is_public oracle on unaccepted invites)
CREATE OR REPLACE FUNCTION public.invite_scholar_by_username(target_username TEXT)
RETURNS TABLE (
  status TEXT,
  circle_id UUID,
  recipient_id UUID,
  username TEXT,
  display_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
  v_clean TEXT := lower(btrim(COALESCE(target_username, '')));
  v_recent_attempts BIGINT := 0;
  v_target_attempts BIGINT := 0;
  v_declined_recently BIGINT := 0;
  v_rate_key TEXT;
  v_target_id UUID;
  v_target_username TEXT;
  v_target_display_name TEXT;
  v_target_is_public BOOLEAN := false;
  v_existing_id UUID;
  v_existing_status TEXT;
  v_existing_recipient_id UUID;
  v_can_reveal BOOLEAN := false;
  v_inserted_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_caller
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean !~ '^[a-z0-9_-]{1,40}$' THEN
    RETURN QUERY SELECT 'invalid_handle'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('invite_scholar:' || v_caller::TEXT));

  -- Opportunistic 7-day TTL cleanup keeps invite_rate_limit_events bounded while preserving 24h decline cooldowns
  DELETE FROM public.invite_rate_limit_events
  WHERE requester_id = v_caller
    AND created_at < NOW() - INTERVAL '7 days';

  SELECT p.id, p.username, p.display_name, COALESCE(p.is_public, false)
    INTO v_target_id, v_target_username, v_target_display_name, v_target_is_public
  FROM public.profiles p
  WHERE lower(trim(p.username)) = v_clean
  LIMIT 1;

  IF v_target_id IS NOT NULL AND v_target_id <> v_caller THEN
    SELECT rc.id, rc.status, rc.recipient_id
      INTO v_existing_id, v_existing_status, v_existing_recipient_id
    FROM public.reader_circles rc
    WHERE LEAST(rc.requester_id, rc.recipient_id) = LEAST(v_caller, v_target_id)
      AND GREATEST(rc.requester_id, rc.recipient_id) = GREATEST(v_caller, v_target_id)
    LIMIT 1;
  END IF;

  -- Mirror get_fellow_profiles() visibility predicate so private renamed handles cannot be probed via status or shared uid: rate bucket
  v_can_reveal := (v_target_id IS NOT NULL) AND (
    v_target_is_public
    OR v_existing_status = 'accepted'
    OR v_existing_recipient_id = v_caller
  );

  v_rate_key := CASE WHEN v_can_reveal THEN 'uid:' || v_target_id::TEXT ELSE v_clean END;

  -- Unify per-target rate-limit key with enforce_invite_rate_limit() ('uid:' || target_id) only when visibility permits
  SELECT
    COUNT(*) FILTER (
      WHERE created_at >= NOW() - INTERVAL '15 minutes'
        AND target_username_norm NOT LIKE 'decline:%'
        AND target_username_norm NOT LIKE 'sym:%'
        AND target_username_norm NOT LIKE 'uname:%'
    ),
    COUNT(*) FILTER (
      WHERE created_at >= NOW() - INTERVAL '15 minutes'
        AND target_username_norm = v_rate_key
    ),
    COUNT(*) FILTER (
      WHERE v_can_reveal
        AND created_at >= NOW() - INTERVAL '24 hours'
        AND target_username_norm = 'decline:uid:' || v_target_id::TEXT
    )
    INTO v_recent_attempts, v_target_attempts, v_declined_recently
  FROM public.invite_rate_limit_events
  WHERE requester_id = v_caller
    AND created_at >= NOW() - INTERVAL '24 hours';

  IF v_recent_attempts >= 10 OR v_target_attempts >= 3 THEN
    RETURN QUERY SELECT 'rate_limited'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_can_reveal AND v_existing_id IS NULL AND v_declined_recently > 0 THEN
    RETURN QUERY SELECT 'rate_limited'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  -- Record every valid-format attempt (including 'not_found' and private profiles) so DELETE on reader_circles cannot reset throttle
  INSERT INTO public.invite_rate_limit_events (requester_id, target_username_norm)
  VALUES (v_caller, v_rate_key);

  IF v_target_id IS NULL THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_target_id = v_caller THEN
    RETURN QUERY SELECT 'self_invite'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_existing_id IS NOT NULL THEN
    IF NOT v_can_reveal THEN
      RETURN QUERY SELECT 'not_found'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
      RETURN;
    END IF;
    RETURN QUERY
    SELECT
      CASE WHEN v_existing_status = 'accepted' THEN 'already_connected'::TEXT ELSE 'already_pending'::TEXT END,
      v_existing_id,
      v_target_id,
      v_target_username,
      CASE WHEN v_existing_status = 'accepted' THEN v_target_display_name ELSE NULL::TEXT END;
    RETURN;
  END IF;

  -- Close private-profile invite bypass and enumeration oracle: unconnected private handles behave identically to 'not_found'
  IF NOT v_target_is_public THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::UUID, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  PERFORM set_config('bookarium.invite_rpc_checked', '1', true);

  INSERT INTO public.reader_circles (requester_id, recipient_id, status)
  VALUES (v_caller, v_target_id, 'pending')
  RETURNING id INTO v_inserted_id;

  PERFORM set_config('bookarium.invite_rpc_checked', '0', true);

  -- Return NULL display_name before acceptance to close is_public privacy-state oracle
  RETURN QUERY
  SELECT
    'invited'::TEXT,
    v_inserted_id,
    v_target_id,
    v_target_username,
    NULL::TEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invite_scholar_by_username(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.invite_scholar_by_username(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.invite_scholar_by_username(TEXT) TO authenticated;

-- Append-Only Direct INSERT Rate-Limit & 24h Post-Decline Cooldown Trigger on reader_circles and symposium_sessions
CREATE OR REPLACE FUNCTION public.enforce_invite_rate_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_attempts BIGINT := 0;
  v_target_attempts BIGINT := 0;
  v_declined_recently BIGINT := 0;
  v_owner_id UUID;
  v_target_key TEXT;
  v_decline_key TEXT;
BEGIN
  IF TG_TABLE_NAME = 'reader_circles' THEN
    IF pg_trigger_depth() > 1
       OR auth.uid() IS NULL
       OR current_setting('bookarium.invite_rpc_checked', true) = '1' THEN
      RETURN NEW;
    END IF;

    v_owner_id := NEW.requester_id;
    v_target_key := 'uid:' || NEW.recipient_id::TEXT;
    v_decline_key := 'decline:uid:' || NEW.recipient_id::TEXT;

    PERFORM pg_advisory_xact_lock(hashtext('invite_scholar:' || v_owner_id::TEXT));

    DELETE FROM public.invite_rate_limit_events
    WHERE requester_id = v_owner_id
      AND created_at < NOW() - INTERVAL '7 days';

    SELECT
      COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '15 minutes'
          AND target_username_norm NOT LIKE 'decline:%'
          AND target_username_norm NOT LIKE 'sym:%'
          AND target_username_norm NOT LIKE 'uname:%'
      ),
      COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '15 minutes'
          AND target_username_norm = v_target_key
      ),
      COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '24 hours'
          AND target_username_norm = v_decline_key
      )
      INTO v_recent_attempts, v_target_attempts, v_declined_recently
    FROM public.invite_rate_limit_events
    WHERE requester_id = v_owner_id
      AND created_at >= NOW() - INTERVAL '24 hours';

    IF v_recent_attempts >= 10 OR v_target_attempts >= 3 OR v_declined_recently > 0 THEN
      RAISE EXCEPTION 'Too many Reader Circle invitations sent recently. Please wait before inviting this scholar again.'
        USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.invite_rate_limit_events (requester_id, target_username_norm)
    VALUES (v_owner_id, v_target_key);

  ELSIF TG_TABLE_NAME = 'symposium_sessions' THEN
    IF pg_trigger_depth() > 1 OR auth.uid() IS NULL THEN
      RETURN NEW;
    END IF;

    v_owner_id := NEW.host_id;
    v_target_key := 'sym:' || NEW.book_id::TEXT || ':' || NEW.fellow_id::TEXT;
    v_decline_key := 'decline:sym:' || NEW.book_id::TEXT || ':' || NEW.fellow_id::TEXT;

    PERFORM pg_advisory_xact_lock(hashtext('invite_symposium:' || v_owner_id::TEXT));

    DELETE FROM public.invite_rate_limit_events
    WHERE requester_id = v_owner_id
      AND created_at < NOW() - INTERVAL '7 days';

    SELECT
      COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '15 minutes'
          AND target_username_norm LIKE 'sym:%'
      ),
      COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '15 minutes'
          AND target_username_norm = v_target_key
      ),
      COUNT(*) FILTER (
        WHERE created_at >= NOW() - INTERVAL '24 hours'
          AND target_username_norm = v_decline_key
      )
      INTO v_recent_attempts, v_target_attempts, v_declined_recently
    FROM public.invite_rate_limit_events
    WHERE requester_id = v_owner_id
      AND created_at >= NOW() - INTERVAL '24 hours';

    IF v_recent_attempts >= 10 OR v_target_attempts >= 3 OR v_declined_recently > 0 THEN
      RAISE EXCEPTION 'Too many Symposium invitations sent recently. Please wait before inviting this scholar again.'
        USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.invite_rate_limit_events (requester_id, target_username_norm)
    VALUES (v_owner_id, v_target_key);
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_invite_rate_limit() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_invite_rate_limit() FROM anon;
REVOKE EXECUTE ON FUNCTION public.enforce_invite_rate_limit() FROM authenticated;

DROP TRIGGER IF EXISTS trg_reader_circles_invite_rate_limit ON public.reader_circles;
CREATE TRIGGER trg_reader_circles_invite_rate_limit
  BEFORE INSERT ON public.reader_circles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_invite_rate_limit();

DROP TRIGGER IF EXISTS trg_symposium_sessions_invite_rate_limit ON public.symposium_sessions;
CREATE TRIGGER trg_symposium_sessions_invite_rate_limit
  BEFORE INSERT ON public.symposium_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_invite_rate_limit();

-- Retire legacy profile identity cascade trigger (ADR-087 Item 7):
-- Scholar usernames and display names are hydrated live from public.profiles via companion RLS.
DROP TRIGGER IF EXISTS trg_profile_identity_sync ON public.profiles;
DROP FUNCTION IF EXISTS public.handle_profile_identity_sync();

-- ============================================================================
-- 12. Security Hardening: Participant Update Guards & Payload Ceiling Constraints
-- ============================================================================

-- Participant Column-Lock Guard: Restricts mutations in reader_circles and symposium_sessions
CREATE OR REPLACE FUNCTION public.enforce_fellowship_update_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  -- Allow nested triggers and service-role / maintenance queries without JWT
  IF pg_trigger_depth() > 1 OR current_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'reader_circles' THEN
    -- Immutable relational keys
    IF NEW.id <> OLD.id OR NEW.requester_id <> OLD.requester_id OR NEW.recipient_id <> OLD.recipient_id OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Immutable fields in reader_circles cannot be altered.';
    END IF;

    -- Monotonic state machine: accepted reader circle connections cannot be downgraded back to pending
    IF OLD.status = 'accepted' AND NEW.status <> 'accepted' THEN
      RAISE EXCEPTION 'Accepted reader circle invitations cannot be reverted to pending.';
    END IF;

    -- Only the recipient can accept a pending invitation
    IF OLD.status = 'pending' AND NEW.status = 'accepted' AND current_user_id <> OLD.recipient_id THEN
      RAISE EXCEPTION 'Only the recipient may accept a reader circle invitation.';
    END IF;

  ELSIF TG_TABLE_NAME = 'symposium_sessions' THEN
    -- Immutable relational keys
    IF NEW.id <> OLD.id OR NEW.book_id <> OLD.book_id OR NEW.host_id <> OLD.host_id OR NEW.fellow_id <> OLD.fellow_id OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Immutable fields in symposium_sessions cannot be altered.';
    END IF;

    -- Monotonic state machine: active/completed symposiums cannot be downgraded to earlier states
    IF OLD.status IN ('active', 'completed') AND NEW.status = 'pending' THEN
      RAISE EXCEPTION 'Active or completed symposium sessions cannot be reverted to pending.';
    END IF;
    IF OLD.status = 'completed' AND NEW.status <> 'completed' THEN
      RAISE EXCEPTION 'Completed symposium sessions cannot be downgraded.';
    END IF;
    IF OLD.status = 'completed' AND (NEW.host_progress < OLD.host_progress OR NEW.fellow_progress < OLD.fellow_progress) THEN
      RAISE EXCEPTION 'Reading progress cannot be reduced on a completed symposium session.';
    END IF;
    IF OLD.status <> 'pending' AND NEW.book_title IS DISTINCT FROM OLD.book_title THEN
      RAISE EXCEPTION 'Shared book title cannot be modified after symposium acceptance.';
    END IF;
    IF OLD.status = 'active' AND NEW.status = 'completed' AND (NEW.host_progress < 100 OR NEW.fellow_progress < 100) THEN
      RAISE EXCEPTION 'Symposium completion requires both participants to reach 100%% progress.';
    END IF;

    -- Host-scoped permissions
    IF current_user_id = OLD.host_id THEN
      -- Host cannot mutate fellow reading progress or chapter
      IF NEW.fellow_chapter <> OLD.fellow_chapter OR NEW.fellow_progress <> OLD.fellow_progress THEN
        RAISE EXCEPTION 'Host cannot modify fellow reading progress.';
      END IF;
      -- Host cannot accept or complete their own pending invitation
      IF OLD.status = 'pending' AND NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'Host cannot self-accept or complete a pending symposium invitation.';
      END IF;

    -- Fellow-scoped permissions
    ELSIF current_user_id = OLD.fellow_id THEN
      -- Fellow cannot mutate host reading progress or chapter
      IF NEW.host_chapter <> OLD.host_chapter OR NEW.host_progress <> OLD.host_progress THEN
        RAISE EXCEPTION 'Fellow cannot modify host reading progress.';
      END IF;
      -- Fellow cannot change book title
      IF NEW.book_title <> OLD.book_title THEN
        RAISE EXCEPTION 'Fellow cannot modify shared book title.';
      END IF;
      -- Pending symposium must be accepted ('active') before completion
      IF OLD.status = 'pending' AND NEW.status NOT IN ('pending', 'active') THEN
        RAISE EXCEPTION 'Pending symposium invitations must transition to active before completion.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Unauthorized symposium update.';
    END IF;

    -- Server-side dual-100% auto-completion prevents stale companion caches from leaving sessions in 'active'
    IF OLD.status = 'active' AND NEW.host_progress >= 100 AND NEW.fellow_progress >= 100 THEN
      NEW.status := 'completed';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_fellowship_update_guard() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_fellowship_update_guard() FROM anon;
REVOKE EXECUTE ON FUNCTION public.enforce_fellowship_update_guard() FROM authenticated;

DROP TRIGGER IF EXISTS trg_reader_circles_update_guard ON public.reader_circles;
CREATE TRIGGER trg_reader_circles_update_guard
  BEFORE UPDATE ON public.reader_circles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_fellowship_update_guard();

DROP TRIGGER IF EXISTS trg_symposium_sessions_update_guard ON public.symposium_sessions;
CREATE TRIGGER trg_symposium_sessions_update_guard
  BEFORE UPDATE ON public.symposium_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_fellowship_update_guard();

-- Atomic Server-Side Symposium Cascade & 24h Post-Decline Cooldown Recorder:
-- Revokes shared marginalia whenever a Reader Circle link is removed and records 24h decline markers
-- on recipient/fellow pending rejections (skipped during delete_current_user() account erasure).
CREATE OR REPLACE FUNCTION public.cascade_delete_symposium_on_circle_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'reader_circles' THEN
    DELETE FROM public.symposium_sessions
    WHERE (host_id = OLD.requester_id AND fellow_id = OLD.recipient_id)
       OR (host_id = OLD.recipient_id AND fellow_id = OLD.requester_id);

    IF COALESCE(current_setting('bookarium.account_erasure', true), '') <> '1'
       AND OLD.status = 'pending'
       AND auth.uid() = OLD.recipient_id THEN
      INSERT INTO public.invite_rate_limit_events (requester_id, target_username_norm)
      VALUES (OLD.requester_id, 'decline:uid:' || OLD.recipient_id::TEXT);
    END IF;
  ELSIF TG_TABLE_NAME = 'symposium_sessions' THEN
    IF pg_trigger_depth() = 1
       AND COALESCE(current_setting('bookarium.account_erasure', true), '') <> '1'
       AND OLD.status = 'pending'
       AND auth.uid() = OLD.fellow_id THEN
      INSERT INTO public.invite_rate_limit_events (requester_id, target_username_norm)
      VALUES (OLD.host_id, 'decline:sym:' || OLD.book_id::TEXT || ':' || OLD.fellow_id::TEXT);
    END IF;
  END IF;

  RETURN OLD;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cascade_delete_symposium_on_circle_removal() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.cascade_delete_symposium_on_circle_removal() FROM anon;
REVOKE EXECUTE ON FUNCTION public.cascade_delete_symposium_on_circle_removal() FROM authenticated;

DROP TRIGGER IF EXISTS trg_reader_circles_cascade_symposiums ON public.reader_circles;
CREATE TRIGGER trg_reader_circles_cascade_symposiums
  AFTER DELETE ON public.reader_circles
  FOR EACH ROW
  EXECUTE FUNCTION public.cascade_delete_symposium_on_circle_removal();

DROP TRIGGER IF EXISTS trg_symposium_sessions_decline_cooldown ON public.symposium_sessions;
CREATE TRIGGER trg_symposium_sessions_decline_cooldown
  AFTER DELETE ON public.symposium_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.cascade_delete_symposium_on_circle_removal();

-- Idempotent Payload & Array Size Ceiling CHECK Constraints:
-- Protects against storage exhaustion and memory amplification from direct PostgREST calls
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_display_name_length') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_display_name_length CHECK (char_length(display_name) <= 120);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_bio_length') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_bio_length CHECK (bio IS NULL OR char_length(bio) <= 1000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_bio_book_id_positive') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_bio_book_id_positive CHECK (bio_book_id IS NULL OR bio_book_id > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_bio_book_title_length') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_bio_book_title_length CHECK (bio_book_title IS NULL OR char_length(bio_book_title) <= 300);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_bio_book_author_length') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_bio_book_author_length CHECK (bio_book_author IS NULL OR char_length(bio_book_author) <= 200);
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_bookshelves_name_length'
      AND conrelid = 'public.bookshelves'::regclass
      AND pg_get_constraintdef(oid) LIKE '%btrim%'
  ) THEN
    ALTER TABLE public.bookshelves DROP CONSTRAINT IF EXISTS chk_bookshelves_name_length;
    ALTER TABLE public.bookshelves ADD CONSTRAINT chk_bookshelves_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 100) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_reading_progress_bookmark_length') THEN
    ALTER TABLE public.reading_progress ADD CONSTRAINT chk_reading_progress_bookmark_length CHECK (bookmark_text IS NULL OR char_length(bookmark_text) <= 2000);
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_annotations_selected_text_length'
      AND conrelid = 'public.user_annotations'::regclass
      AND pg_get_constraintdef(oid) LIKE '%btrim%'
  ) THEN
    ALTER TABLE public.user_annotations DROP CONSTRAINT IF EXISTS chk_user_annotations_selected_text_length;
    ALTER TABLE public.user_annotations ADD CONSTRAINT chk_user_annotations_selected_text_length CHECK (char_length(btrim(selected_text)) BETWEEN 1 AND 5000) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_annotations_note_length'
      AND conrelid = 'public.user_annotations'::regclass
      AND pg_get_constraintdef(oid) LIKE '%2000%'
  ) THEN
    ALTER TABLE public.user_annotations DROP CONSTRAINT IF EXISTS chk_user_annotations_note_length;
    ALTER TABLE public.user_annotations ADD CONSTRAINT chk_user_annotations_note_length CHECK (note IS NULL OR char_length(note) <= 2000) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_annotations_color_valid'
      AND conrelid = 'public.user_annotations'::regclass
      AND pg_get_constraintdef(oid) LIKE '%indigo%'
  ) THEN
    ALTER TABLE public.user_annotations DROP CONSTRAINT IF EXISTS user_annotations_color_check;
    ALTER TABLE public.user_annotations DROP CONSTRAINT IF EXISTS chk_user_annotations_color_valid;
    ALTER TABLE public.user_annotations
      ADD CONSTRAINT chk_user_annotations_color_valid
      CHECK (color IN ('yellow', 'amber', 'mint', 'rose', 'sky', 'lavender', 'indigo'));
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_reading_habits_active_dates_bound'
      AND conrelid = 'public.user_reading_habits'::regclass
      AND pg_get_constraintdef(oid) LIKE '%array_ndims%'
      AND pg_get_constraintdef(oid) LIKE '%cardinality%'
  ) THEN
    ALTER TABLE public.user_reading_habits DROP CONSTRAINT IF EXISTS chk_user_reading_habits_active_dates_bound;
    ALTER TABLE public.user_reading_habits
      ADD CONSTRAINT chk_user_reading_habits_active_dates_bound
      CHECK (COALESCE(array_ndims(active_dates), 0) <= 1 AND cardinality(active_dates) <= 5000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_symposium_sessions_chapter_bounds') THEN
    ALTER TABLE public.symposium_sessions ADD CONSTRAINT chk_symposium_sessions_chapter_bounds CHECK (host_chapter >= 0 AND fellow_chapter >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_annotations_position_bounds') THEN
    ALTER TABLE public.user_annotations ADD CONSTRAINT chk_user_annotations_position_bounds CHECK (chapter_index >= 0 AND chapter_page >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_preferences_bound') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_preferences_bound CHECK (preferences IS NULL OR octet_length(preferences::text) <= 32768) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_accolades_metadata_bound') THEN
    ALTER TABLE public.user_accolades ADD CONSTRAINT chk_user_accolades_metadata_bound CHECK (metadata IS NULL OR octet_length(metadata::text) <= 8192) NOT VALID;
  END IF;
  ALTER TABLE public.bookshelf_items DROP CONSTRAINT IF EXISTS chk_bookshelf_items_payload_bound;
  ALTER TABLE public.user_favorites DROP CONSTRAINT IF EXISTS chk_user_favorites_payload_bound;
  ALTER TABLE public.reading_progress DROP CONSTRAINT IF EXISTS chk_reading_progress_payload_bound;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_symposium_sessions_title_length') THEN
    ALTER TABLE public.symposium_sessions ADD CONSTRAINT chk_symposium_sessions_title_length CHECK (book_title IS NULL OR char_length(book_title) <= 1000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_username_format') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_username_format CHECK (username IS NULL OR username ~ '^[A-Za-z0-9_-]{1,40}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_accolades_id_length') THEN
    ALTER TABLE public.user_accolades ADD CONSTRAINT chk_user_accolades_id_length CHECK (char_length(accolade_id) BETWEEN 1 AND 80) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_reading_progress_bounds'
      AND conrelid = 'public.reading_progress'::regclass
      AND pg_get_constraintdef(oid) LIKE '%10000000%'
  ) THEN
    ALTER TABLE public.reading_progress DROP CONSTRAINT IF EXISTS chk_reading_progress_bounds;
    ALTER TABLE public.reading_progress ADD CONSTRAINT chk_reading_progress_bounds CHECK (progress_percent >= 0 AND progress_percent <= 100 AND current_chapter_index >= 0 AND current_chapter_index <= 100000 AND scroll_offset >= 0 AND scroll_offset <= 10000000 AND scroll_offset <> 'NaN'::numeric) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_reading_habits_bounds') THEN
    ALTER TABLE public.user_reading_habits ADD CONSTRAINT chk_user_reading_habits_bounds CHECK (annual_goal >= 0 AND annual_goal <= 10000 AND completed_books_count >= 0 AND total_reading_seconds >= 0 AND total_listening_seconds >= 0) NOT VALID;
  END IF;
  -- RF-15: Bounded book_id (1..10,000,000) and annual_goal_year (1970..2100) checks
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_bookshelf_items_book_id_range' AND conrelid = 'public.bookshelf_items'::regclass) THEN
    ALTER TABLE public.bookshelf_items ADD CONSTRAINT chk_bookshelf_items_book_id_range CHECK (book_id > 0 AND book_id <= 10000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_favorites_book_id_range' AND conrelid = 'public.user_favorites'::regclass) THEN
    ALTER TABLE public.user_favorites ADD CONSTRAINT chk_user_favorites_book_id_range CHECK (book_id > 0 AND book_id <= 10000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_reading_progress_book_id_range' AND conrelid = 'public.reading_progress'::regclass) THEN
    ALTER TABLE public.reading_progress ADD CONSTRAINT chk_reading_progress_book_id_range CHECK (book_id > 0 AND book_id <= 10000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_annotations_book_id_range' AND conrelid = 'public.user_annotations'::regclass) THEN
    ALTER TABLE public.user_annotations ADD CONSTRAINT chk_user_annotations_book_id_range CHECK (book_id > 0 AND book_id <= 10000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_book_curation_book_id_range' AND conrelid = 'public.user_book_curation'::regclass) THEN
    ALTER TABLE public.user_book_curation ADD CONSTRAINT chk_user_book_curation_book_id_range CHECK (book_id > 0 AND book_id <= 10000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_symposium_sessions_book_id_range' AND conrelid = 'public.symposium_sessions'::regclass) THEN
    ALTER TABLE public.symposium_sessions ADD CONSTRAINT chk_symposium_sessions_book_id_range CHECK (book_id > 0 AND book_id <= 10000000) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_reading_habits_annual_goal_year' AND conrelid = 'public.user_reading_habits'::regclass) THEN
    ALTER TABLE public.user_reading_habits ADD CONSTRAINT chk_user_reading_habits_annual_goal_year CHECK (annual_goal_year IS NULL OR annual_goal_year BETWEEN 1970 AND 2100) NOT VALID;
  END IF;
END $$;

-- RF-15: Idempotently validate all 20 bounded CHECK constraints (non-blocking SHARE UPDATE EXCLUSIVE; instant no-op when already validated)
DO $$
DECLARE
  v_entry RECORD;
BEGIN
  FOR v_entry IN
    SELECT tbl, con
    FROM (VALUES
      ('bookshelves', 'chk_bookshelves_name_length'),
      ('profiles', 'chk_profiles_preferences_bound'),
      ('profiles', 'chk_profiles_username_format'),
      ('reading_progress', 'chk_reading_progress_bounds'),
      ('reading_progress', 'chk_reading_progress_book_id_range'),
      ('symposium_sessions', 'chk_symposium_sessions_chapter_bounds'),
      ('symposium_sessions', 'chk_symposium_sessions_title_length'),
      ('symposium_sessions', 'chk_symposium_sessions_book_id_range'),
      ('user_accolades', 'chk_user_accolades_id_length'),
      ('user_accolades', 'chk_user_accolades_metadata_bound'),
      ('user_annotations', 'chk_user_annotations_selected_text_length'),
      ('user_annotations', 'chk_user_annotations_note_length'),
      ('user_annotations', 'chk_user_annotations_position_bounds'),
      ('user_annotations', 'chk_user_annotations_book_id_range'),
      ('user_reading_habits', 'chk_user_reading_habits_active_dates_bound'),
      ('user_reading_habits', 'chk_user_reading_habits_bounds'),
      ('user_reading_habits', 'chk_user_reading_habits_annual_goal_year'),
      ('bookshelf_items', 'chk_bookshelf_items_book_id_range'),
      ('user_favorites', 'chk_user_favorites_book_id_range'),
      ('user_book_curation', 'chk_user_book_curation_book_id_range')
    ) AS checks(tbl, con)
  LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint c
      JOIN pg_catalog.pg_class r ON r.oid = c.conrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace
      WHERE n.nspname = 'public'
        AND r.relname = v_entry.tbl
        AND c.conname = v_entry.con
        AND c.convalidated = false
    ) THEN
      EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', v_entry.tbl, v_entry.con);
    END IF;
  END LOOP;
END $$;

-- Profile Immutability Guard: Locks primary key, server challenge timestamp & creation timestamp on INSERT/UPDATE
CREATE OR REPLACE FUNCTION public.enforce_profile_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.deletion_requested_at := NULL;
    NEW.created_at := NOW();
    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable profile fields (id, created_at) cannot be altered.';
  END IF;

  IF NEW.deletion_requested_at IS DISTINCT FROM OLD.deletion_requested_at
     AND current_setting('bookarium.allow_deletion_challenge_write', true) IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'Server-managed profile field (deletion_requested_at) cannot be altered directly.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_profile_immutability() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_profile_immutability() FROM anon;
REVOKE EXECUTE ON FUNCTION public.enforce_profile_immutability() FROM authenticated;

DROP TRIGGER IF EXISTS trg_profiles_immutability_guard ON public.profiles;
CREATE TRIGGER trg_profiles_immutability_guard
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_immutability();

-- Bookshelf Immutability Guard: Locks immutable identity/ownership fields against direct client tampering
CREATE OR REPLACE FUNCTION public.enforce_bookshelf_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.user_id <> OLD.user_id
     OR NEW.is_default IS DISTINCT FROM OLD.is_default
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable bookshelf fields (id, user_id, is_default, created_at) cannot be altered.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_bookshelf_immutability() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_bookshelf_immutability() FROM anon;
REVOKE EXECUTE ON FUNCTION public.enforce_bookshelf_immutability() FROM authenticated;

DROP TRIGGER IF EXISTS trg_bookshelves_immutability_guard ON public.bookshelves;
CREATE TRIGGER trg_bookshelves_immutability_guard
  BEFORE UPDATE ON public.bookshelves
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_bookshelf_immutability();

-- Shared Per-User Storage Quota Trigger (Statement-level O(N) via transition tables; wrapped atomically so live inserts never see missing transition table)
BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_user_row_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_max_rows INTEGER := COALESCE(NULLIF(TG_ARGV[0], '')::INTEGER, 0);
  v_current_count BIGINT := 0;
  v_owner_id UUID;
BEGIN
  IF pg_trigger_depth() > 1 OR v_max_rows <= 0 THEN
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'bookshelves' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.bookshelves WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'bookshelf_items' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.bookshelf_items WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'user_favorites' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.user_favorites WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'user_annotations' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.user_annotations WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'user_accolades' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.user_accolades WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'reading_progress' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.reading_progress WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'user_book_curation' THEN
    FOR v_owner_id IN
      SELECT DISTINCT user_id FROM inserted_rows WHERE user_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.user_book_curation WHERE user_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'reader_circles' THEN
    FOR v_owner_id IN
      SELECT DISTINCT requester_id FROM inserted_rows WHERE requester_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.reader_circles WHERE requester_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  ELSIF TG_TABLE_NAME = 'symposium_sessions' THEN
    FOR v_owner_id IN
      SELECT DISTINCT host_id FROM inserted_rows WHERE host_id IS NOT NULL ORDER BY 1
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('row_quota:' || TG_TABLE_NAME || ':' || v_owner_id::TEXT));
      SELECT COUNT(*) INTO v_current_count FROM public.symposium_sessions WHERE host_id = v_owner_id;
      IF v_current_count > v_max_rows THEN
        RAISE EXCEPTION 'Per-user storage quota (% rows) exceeded on table %', v_max_rows, TG_TABLE_NAME
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  END IF;

  -- AFTER INSERT includes newly inserted rows in COUNT(*), so enforce strict > v_max_rows once per distinct owner.
  -- FOR EACH STATEMENT AFTER INSERT still fires on ON CONFLICT DO UPDATE with an empty inserted_rows transition table (0 loop iterations, 0 advisory locks, 0 COUNT(*) probes).
  RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_user_row_quota() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_user_row_quota() FROM anon;
REVOKE EXECUTE ON FUNCTION public.enforce_user_row_quota() FROM authenticated;

DROP TRIGGER IF EXISTS trg_bookshelves_row_quota ON public.bookshelves;
CREATE TRIGGER trg_bookshelves_row_quota
  AFTER INSERT ON public.bookshelves
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('50');

DROP TRIGGER IF EXISTS trg_bookshelf_items_row_quota ON public.bookshelf_items;
CREATE TRIGGER trg_bookshelf_items_row_quota
  AFTER INSERT ON public.bookshelf_items
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('2000');

DROP TRIGGER IF EXISTS trg_user_favorites_row_quota ON public.user_favorites;
CREATE TRIGGER trg_user_favorites_row_quota
  AFTER INSERT ON public.user_favorites
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('2000');

DROP TRIGGER IF EXISTS trg_user_annotations_row_quota ON public.user_annotations;
CREATE TRIGGER trg_user_annotations_row_quota
  AFTER INSERT ON public.user_annotations
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('5000');

DROP TRIGGER IF EXISTS trg_user_accolades_row_quota ON public.user_accolades;
CREATE TRIGGER trg_user_accolades_row_quota
  AFTER INSERT ON public.user_accolades
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('200');

DROP TRIGGER IF EXISTS trg_reading_progress_row_quota ON public.reading_progress;
CREATE TRIGGER trg_reading_progress_row_quota
  AFTER INSERT ON public.reading_progress
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('5000');

DROP TRIGGER IF EXISTS trg_user_book_curation_row_quota ON public.user_book_curation;
CREATE TRIGGER trg_user_book_curation_row_quota
  AFTER INSERT ON public.user_book_curation
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('5000');

DROP TRIGGER IF EXISTS trg_reader_circles_row_quota ON public.reader_circles;
CREATE TRIGGER trg_reader_circles_row_quota
  AFTER INSERT ON public.reader_circles
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('500');

DROP TRIGGER IF EXISTS trg_symposium_sessions_row_quota ON public.symposium_sessions;
CREATE TRIGGER trg_symposium_sessions_row_quota
  AFTER INSERT ON public.symposium_sessions
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('200');

COMMIT;

-- Pinned Accolades Showcase Cap Trigger (enforces max 3 pinned accolades per user server-side, matching client UI cap)
CREATE OR REPLACE FUNCTION public.enforce_pinned_accolade_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pinned_count BIGINT := 0;
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.is_pinned IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('pinned_accolades:' || NEW.user_id::TEXT));

  SELECT COUNT(*) INTO v_pinned_count
  FROM public.user_accolades
  WHERE user_id = NEW.user_id
    AND is_pinned = true
    AND id IS DISTINCT FROM NEW.id;

  IF v_pinned_count >= 3 THEN
    RAISE EXCEPTION 'At most 3 accolades may be pinned on your scholar showcase.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.enforce_pinned_accolade_limit() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.enforce_pinned_accolade_limit() FROM anon;
REVOKE EXECUTE ON FUNCTION public.enforce_pinned_accolade_limit() FROM authenticated;

DROP TRIGGER IF EXISTS trg_user_accolades_pinned_limit ON public.user_accolades;
CREATE TRIGGER trg_user_accolades_pinned_limit
  BEFORE INSERT OR UPDATE OF is_pinned ON public.user_accolades
  FOR EACH ROW
  WHEN (NEW.is_pinned = true)
  EXECUTE FUNCTION public.enforce_pinned_accolade_limit();

-- Owner-Scoped Active Device Session Inspector (Account Security)
CREATE OR REPLACE FUNCTION public.get_active_sessions()
RETURNS TABLE (
  id UUID,
  user_agent TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  refreshed_at TIMESTAMPTZ,
  not_after TIMESTAMPTZ,
  is_current BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_user_id
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.user_agent,
    CASE
      WHEN s.ip IS NULL THEN NULL
      WHEN s.ip = '::ffff:127.0.0.1'::INET THEN '127.0.0.1'
      WHEN s.ip IN ('127.0.0.1'::INET, '::1'::INET) THEN HOST(s.ip)
      WHEN HOST(s.ip) ~ '^[0-9]{1,3}([.][0-9]{1,3}){3}$' THEN regexp_replace(HOST(s.ip), '[.][0-9]+$', '.x')
      WHEN HOST(s.ip) ~* '^::ffff:[0-9]{1,3}([.][0-9]{1,3}){3}$' THEN regexp_replace(regexp_replace(HOST(s.ip), '^::ffff:', '', 'i'), '[.][0-9]+$', '.x')
      ELSE HOST(network(set_masklen(s.ip, 48))) || 'x'
    END AS ip_address,
    s.created_at::TIMESTAMPTZ,
    s.updated_at::TIMESTAMPTZ,
    s.refreshed_at::TIMESTAMPTZ,
    s.not_after::TIMESTAMPTZ,
    (v_current_session_id IS NOT NULL AND s.id = v_current_session_id) AS is_current
  FROM auth.sessions s
  WHERE s.user_id = v_user_id
    AND (s.not_after IS NULL OR s.not_after > now())
  ORDER BY
    (v_current_session_id IS NOT NULL AND s.id = v_current_session_id) DESC,
    COALESCE(s.refreshed_at::TIMESTAMPTZ, s.updated_at::TIMESTAMPTZ, s.created_at::TIMESTAMPTZ) DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_active_sessions() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_active_sessions() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_active_sessions() TO authenticated;

-- Owner-Scoped Individual Session Revocation RPC (Account Security)
CREATE OR REPLACE FUNCTION public.revoke_user_session(target_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_session_claim TEXT := COALESCE(auth.jwt() ->> 'session_id', '');
  v_current_session_id UUID;
  v_deleted_count INTEGER := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_session_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  v_current_session_id := v_session_claim::UUID;
  IF NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = v_current_session_id
      AND s.user_id = v_user_id
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RAISE EXCEPTION 'Session is no longer active.'
      USING ERRCODE = '42501';
  END IF;

  IF target_session_id IS NULL THEN
    RETURN FALSE;
  END IF;

  DELETE FROM auth.sessions
  WHERE id = target_session_id
    AND user_id = v_user_id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count > 0;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.revoke_user_session(UUID) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.revoke_user_session(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.revoke_user_session(UUID) TO authenticated;

-- Historical one-time ADR-087 Phase-2 contraction DDL archived in supabase/archive/adr-087-phase2-contraction.sql.



