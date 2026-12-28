-- Historical one-time ADR-087 Phase-2 contraction DDL (already applied in production).
-- Archived out of declarative supabase/schema.sql so routine schema syncs never execute
-- unconditional DROP COLUMN or PRIMARY KEY rewrites while older code revisions may still run.
-- Do NOT run this file against fresh databases built from the current declarative schema.sql.

-- Idempotent Public Books Formats Retirement & Legacy User Cover Cleanup (ADR-087):
-- Run in production strictly AFTER deploying code that omits formats from CATALOG_METADATA_COLUMNS & ingestion.
ALTER TABLE public.books DROP COLUMN IF EXISTS formats;

-- Idempotent Phase-2 Storage & Schema Hygiene Retirement (ADR-087):
-- 1. Backfill any legacy profiles rows that still store preferred_theme/font_size without structured preferences JSONB, then drop both legacy columns.
DO $$
DECLARE
  has_pref_theme BOOLEAN;
  has_font_size BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'preferred_theme'
  ) INTO has_pref_theme;
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'font_size'
  ) INTO has_font_size;

  IF has_pref_theme AND has_font_size THEN
    EXECUTE $backfill$
      UPDATE public.profiles
      SET preferences = jsonb_build_object(
        'active', jsonb_strip_nulls(jsonb_build_object(
          'theme', CASE WHEN preferred_theme IN ('light', 'sepia', 'dark', 'midnight') THEN preferred_theme ELSE NULL END,
          'fontSize', CASE WHEN font_size IS NOT NULL AND font_size BETWEEN 12 AND 36 THEN font_size ELSE NULL END
        )),
        'customDefaults', NULL,
        'updatedAt', to_char(COALESCE(updated_at, NOW()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      )
      WHERE (preferences IS NULL OR preferences = '{}'::jsonb)
        AND (
          (preferred_theme IS NOT NULL AND preferred_theme IN ('light', 'sepia', 'dark', 'midnight'))
          OR (font_size IS NOT NULL AND font_size BETWEEN 12 AND 36)
        )
    $backfill$;
  END IF;
END $$;

ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS preferred_theme,
  DROP COLUMN IF EXISTS font_size;

-- 2. Retire unused books.content (served strictly via private Cloudflare R2 & IndexedDB) and constant books.media_type ('Text')
ALTER TABLE public.books
  DROP COLUMN IF EXISTS content,
  DROP COLUMN IF EXISTS media_type;

-- 3. Retire unread constant metadata columns from public.book_translations
ALTER TABLE public.book_translations
  DROP COLUMN IF EXISTS confidence_score,
  DROP COLUMN IF EXISTS source,
  DROP COLUMN IF EXISTS created_at;

-- 4. Retire duplicated scholar identity columns from fellowship tables (hydrated live from public.profiles, ADR-087 Item 7)
ALTER TABLE public.reader_circles
  DROP COLUMN IF EXISTS requester_username,
  DROP COLUMN IF EXISTS requester_display_name,
  DROP COLUMN IF EXISTS recipient_username,
  DROP COLUMN IF EXISTS recipient_display_name;

ALTER TABLE public.symposium_sessions
  DROP COLUMN IF EXISTS host_username,
  DROP COLUMN IF EXISTS host_display_name,
  DROP COLUMN IF EXISTS fellow_username,
  DROP COLUMN IF EXISTS fellow_display_name;

-- 5. Retire duplicated book metadata snapshot columns across user tables (hydrated live from public.books, ADR-087 Item 8)
ALTER TABLE public.bookshelf_items
  DROP COLUMN IF EXISTS book_title,
  DROP COLUMN IF EXISTS book_authors,
  DROP COLUMN IF EXISTS cover_url;

ALTER TABLE public.user_favorites
  DROP COLUMN IF EXISTS book_title,
  DROP COLUMN IF EXISTS book_authors,
  DROP COLUMN IF EXISTS cover_url;

ALTER TABLE public.reading_progress
  DROP COLUMN IF EXISTS book_title,
  DROP COLUMN IF EXISTS book_authors,
  DROP COLUMN IF EXISTS cover_url;

-- 6. Promote natural composite primary keys & drop redundant surrogate id UUID columns + duplicate UNIQUE constraints (ADR-087 Item 8)
DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bookshelf_items' AND column_name = 'id'
  ) THEN
    FOR v_con IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.bookshelf_items'::regclass AND contype IN ('p', 'u')
    LOOP
      EXECUTE format('ALTER TABLE public.bookshelf_items DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;
    ALTER TABLE public.bookshelf_items DROP COLUMN IF EXISTS id;
    ALTER TABLE public.bookshelf_items ADD PRIMARY KEY (bookshelf_id, book_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reading_progress' AND column_name = 'id'
  ) THEN
    FOR v_con IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.reading_progress'::regclass AND contype IN ('p', 'u')
    LOOP
      EXECUTE format('ALTER TABLE public.reading_progress DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;
    ALTER TABLE public.reading_progress DROP COLUMN IF EXISTS id;
    ALTER TABLE public.reading_progress ADD PRIMARY KEY (user_id, book_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_book_curation' AND column_name = 'id'
  ) THEN
    FOR v_con IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.user_book_curation'::regclass AND contype IN ('p', 'u')
    LOOP
      EXECUTE format('ALTER TABLE public.user_book_curation DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;
    ALTER TABLE public.user_book_curation DROP COLUMN IF EXISTS id;
    ALTER TABLE public.user_book_curation ADD PRIMARY KEY (user_id, book_id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user_reading_habits' AND column_name = 'id'
  ) THEN
    FOR v_con IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.user_reading_habits'::regclass AND contype IN ('p', 'u')
    LOOP
      EXECUTE format('ALTER TABLE public.user_reading_habits DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;
    ALTER TABLE public.user_reading_habits DROP COLUMN IF EXISTS id;
    ALTER TABLE public.user_reading_habits ADD PRIMARY KEY (user_id);
  END IF;
END $$;
