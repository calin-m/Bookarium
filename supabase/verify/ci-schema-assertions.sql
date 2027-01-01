-- ============================================================================
-- Bookarium — Ephemeral CI Schema Behavioral Assertions (10 Groups)
-- Description: Live PostgreSQL 17 verification suite executed after applying
--              supabase/verify/ci-auth-shim.sql and double-applying
--              supabase/schema.sql. Fails loudly on any regression.
-- ============================================================================

-- Seed 3 synthetic users & active sessions (Alice public, Bob public, Carol private)
INSERT INTO auth.users (id, raw_user_meta_data) VALUES
  ('11111111-1111-4111-8111-111111111111', '{"display_name": "  Alice Scholar  "}'),
  ('22222222-2222-4222-8222-222222222222', '{"full_name": "Bob Reader"}'),
  ('33333333-3333-4333-8333-333333333333', '{"name": "Carol Private"}');

INSERT INTO auth.sessions (id, user_id, user_agent, ip, created_at, updated_at, refreshed_at) VALUES
  ('aaaa1111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'Bookarium-CI/1.0', '198.51.100.42'::inet, now(), now(), now()),
  ('aaaa2222-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'Bookarium-CI-Old/1.0', '203.0.113.7'::inet, now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour'),
  ('bbbb1111-2222-4222-8222-222222222222', '22222222-2222-4222-8222-222222222222', 'Bookarium-CI/1.0', '198.51.100.88'::inet, now(), now(), now()),
  ('cccc1111-3333-4333-8333-333333333333', '33333333-3333-4333-8333-333333333333', 'Bookarium-CI/1.0', '198.51.100.99'::inet, now(), now(), now());

-- Group 1: handle_new_user() profile + default 'General' bookshelf provisioning
DO $$
DECLARE
  v_profile_count INTEGER;
  v_default_shelves INTEGER;
  v_alice_name TEXT;
BEGIN
  SELECT COUNT(*) INTO v_profile_count FROM public.profiles;
  IF v_profile_count <> 3 THEN
    RAISE EXCEPTION 'Group 1 failed: expected 3 provisioned profiles, got %', v_profile_count;
  END IF;

  SELECT display_name INTO v_alice_name FROM public.profiles WHERE id = '11111111-1111-4111-8111-111111111111';
  IF v_alice_name <> 'Alice Scholar' THEN
    RAISE EXCEPTION 'Group 1 failed: expected trimmed Alice Scholar, got %', v_alice_name;
  END IF;

  SELECT COUNT(*) INTO v_default_shelves FROM public.bookshelves WHERE is_default = true AND name = 'General';
  IF v_default_shelves <> 3 THEN
    RAISE EXCEPTION 'Group 1 failed: expected 3 default General shelves, got %', v_default_shelves;
  END IF;
END $$;

-- Seed visibility flags & reading habits for subsequent checks
UPDATE public.profiles SET is_public = true, show_streak = true, show_challenge = false, preferences = '{"readerTheme":"sepia"}'::jsonb
  WHERE id = '11111111-1111-4111-8111-111111111111';
UPDATE public.profiles SET is_public = true, show_streak = false, show_challenge = true
  WHERE id = '22222222-2222-4222-8222-222222222222';
UPDATE public.profiles SET is_public = false
  WHERE id = '33333333-3333-4333-8333-333333333333';

INSERT INTO public.user_reading_habits (user_id, annual_goal, completed_books_count, active_dates)
VALUES ('11111111-1111-4111-8111-111111111111', 24, 5, ARRAY[CURRENT_DATE - 1, CURRENT_DATE]);

-- Group 2: profiles column-level GRANT/REVOKE & invite_rate_limit_events RLS denial
DO $$
DECLARE
  v_denied BOOLEAN;
BEGIN
  -- anon cannot read profiles.preferences
  v_denied := false;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM preferences FROM public.profiles LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  RESET ROLE;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Group 2 failed: anon must not read profiles.preferences';
  END IF;

  -- anon cannot read invite_rate_limit_events
  v_denied := false;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM id FROM public.invite_rate_limit_events LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  RESET ROLE;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Group 2 failed: anon must not read invite_rate_limit_events';
  END IF;

  -- authenticated cannot UPDATE profiles.username directly
  v_denied := false;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);
  BEGIN
    UPDATE public.profiles SET username = 'direct_bypass' WHERE id = '11111111-1111-4111-8111-111111111111';
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  RESET ROLE;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Group 2 failed: authenticated must not directly UPDATE profiles.username';
  END IF;

  -- authenticated cannot SELECT invite_rate_limit_events
  v_denied := false;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);
  BEGIN
    PERFORM id FROM public.invite_rate_limit_events LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  RESET ROLE;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'Group 2 failed: authenticated must not read invite_rate_limit_events';
  END IF;
END $$;

-- Group 3: update_scholar_username() validation & case-insensitive uniqueness
DO $$
DECLARE
  v_status TEXT;
  v_uname TEXT;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);

  SELECT status, username INTO v_status, v_uname FROM public.update_scholar_username('!!bad!!');
  IF v_status <> 'invalid_handle' THEN
    RAISE EXCEPTION 'Group 3 failed: expected invalid_handle, got %', v_status;
  END IF;

  SELECT status, username INTO v_status, v_uname FROM public.update_scholar_username('Alice_Scholar');
  IF v_status <> 'updated' OR v_uname <> 'alice_scholar' THEN
    RAISE EXCEPTION 'Group 3 failed: expected updated alice_scholar, got % / %', v_status, v_uname;
  END IF;

  SELECT status INTO v_status FROM public.update_scholar_username('ALICE_SCHOLAR');
  IF v_status <> 'unchanged' THEN
    RAISE EXCEPTION 'Group 3 failed: expected unchanged, got %', v_status;
  END IF;

  -- Bob cannot claim Alice's handle (case-insensitive)
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbb1111-2222-4222-8222-222222222222"}', true);
  SELECT status INTO v_status FROM public.update_scholar_username('ALICE_SCHOLAR');
  IF v_status <> 'taken' THEN
    RAISE EXCEPTION 'Group 3 failed: expected taken, got %', v_status;
  END IF;

  SELECT status, username INTO v_status, v_uname FROM public.update_scholar_username('bob_reader');
  IF v_status <> 'updated' OR v_uname <> 'bob_reader' THEN
    RAISE EXCEPTION 'Group 3 failed: expected updated bob_reader, got % / %', v_status, v_uname;
  END IF;

  -- Carol gets a private handle
  PERFORM set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","session_id":"cccc1111-3333-4333-8333-333333333333"}', true);
  SELECT status INTO v_status FROM public.update_scholar_username('carol_private');
  IF v_status <> 'updated' THEN
    RAISE EXCEPTION 'Group 3 failed: expected updated carol_private, got %', v_status;
  END IF;
  RESET ROLE;
END $$;

-- Group 4: Bookshelf default-shelf delete guard & immutability trigger
DO $$
DECLARE
  v_deleted INTEGER;
  v_blocked BOOLEAN := false;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);

  DELETE FROM public.bookshelves
    WHERE user_id = '11111111-1111-4111-8111-111111111111' AND is_default = true;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted <> 0 THEN
    RAISE EXCEPTION 'Group 4 failed: default shelf must not be deletable, deleted %', v_deleted;
  END IF;

  BEGIN
    UPDATE public.bookshelves
      SET is_default = false
      WHERE user_id = '11111111-1111-4111-8111-111111111111' AND is_default = true;
  EXCEPTION WHEN raise_exception THEN
    v_blocked := true;
  END;
  RESET ROLE;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Group 4 failed: immutability trigger must block altering is_default';
  END IF;
END $$;

-- Group 5: enforce_user_row_quota() statement transition table + ON CONFLICT DO UPDATE
DO $$
DECLARE
  v_quota_hit BOOLEAN := false;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);

  INSERT INTO public.user_favorites (user_id, book_id) VALUES
    ('11111111-1111-4111-8111-111111111111', 1342),
    ('11111111-1111-4111-8111-111111111111', 84),
    ('11111111-1111-4111-8111-111111111111', 2701);

  -- ON CONFLICT DO UPDATE produces an empty inserted_rows transition table
  INSERT INTO public.user_favorites (user_id, book_id)
    VALUES ('11111111-1111-4111-8111-111111111111', 1342)
    ON CONFLICT (user_id, book_id) DO UPDATE SET created_at = EXCLUDED.created_at;

  -- Exceeding 50 bookshelves (1 default + 50 custom = 51) raises P0001
  BEGIN
    INSERT INTO public.bookshelves (user_id, name, is_default)
    SELECT '11111111-1111-4111-8111-111111111111', 'Shelf ' || g::text, false
    FROM generate_series(1, 50) AS g;
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    v_quota_hit := true;
  END;
  RESET ROLE;
  IF NOT v_quota_hit THEN
    RAISE EXCEPTION 'Group 5 failed: expected P0001 quota error when exceeding 50 bookshelves';
  END IF;
END $$;

-- Group 6: extensions.unaccent weighted FTS trigger + query_books_by_facet()
INSERT INTO public.books (id, title, authors, subjects, bookshelves, languages, copyright, download_count, content_format)
VALUES (
  135,
  'Les Misérables',
  '[{"name": "Hugo, Victor"}]'::jsonb,
  ARRAY['Historical fiction'],
  ARRAY['Category: Novels'],
  ARRAY['en'],
  false,
  50000,
  'txt'
);

DO $$
DECLARE
  v_fts_match BOOLEAN;
  v_facet_count INTEGER;
BEGIN
  SELECT (
    position('A' in search_vector::text) > 0
    AND search_vector @@ plainto_tsquery(
      'pg_catalog.english'::pg_catalog.regconfig,
      extensions.unaccent('extensions.unaccent'::pg_catalog.regdictionary, 'miserables')
    )
  )
  INTO v_fts_match
  FROM public.books
  WHERE id = 135;

  IF NOT COALESCE(v_fts_match, false) THEN
    RAISE EXCEPTION 'Group 6 failed: unaccent weighted FTS did not match Les Misérables';
  END IF;

  SET LOCAL ROLE anon;
  SELECT COUNT(*) INTO v_facet_count
  FROM public.query_books_by_facet(
    p_languages => ARRAY['en'],
    p_bookshelves => ARRAY['Category: Novels'],
    p_limit => 10,
    p_offset => 0,
    p_include_total => true
  )
  WHERE id = 135;
  RESET ROLE;

  IF v_facet_count <> 1 THEN
    RAISE EXCEPTION 'Group 6 failed: query_books_by_facet expected 1 row, got %', v_facet_count;
  END IF;
END $$;

-- Group 7: Fellowship privacy RLS & dual-100% symposium auto-complete
DO $$
DECLARE
  v_status TEXT;
  v_display_name TEXT;
  v_circle_id UUID;
  v_sym_id UUID;
  v_sym_status TEXT;
  v_downgrade_blocked BOOLEAN := false;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);

  -- Unconnected private handle returns not_found
  SELECT status INTO v_status FROM public.invite_scholar_by_username('carol_private');
  IF v_status <> 'not_found' THEN
    RAISE EXCEPTION 'Group 7 failed: private profile invite must return not_found, got %', v_status;
  END IF;

  -- Public handle returns invited with NULL display_name
  SELECT status, circle_id, display_name INTO v_status, v_circle_id, v_display_name
    FROM public.invite_scholar_by_username('bob_reader');
  IF v_status <> 'invited' OR v_circle_id IS NULL OR v_display_name IS NOT NULL THEN
    RAISE EXCEPTION 'Group 7 failed: expected invited with NULL display_name, got % / %', v_status, v_display_name;
  END IF;

  -- Bob accepts reader_circles link
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbb1111-2222-4222-8222-222222222222"}', true);
  UPDATE public.reader_circles SET status = 'accepted' WHERE id = v_circle_id;

  -- Alice opens a symposium session
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);
  INSERT INTO public.symposium_sessions (book_id, book_title, host_id, fellow_id, status)
    VALUES (135, 'Les Misérables', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'pending')
    RETURNING id INTO v_sym_id;

  -- Bob accepts symposium
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbb1111-2222-4222-8222-222222222222"}', true);
  UPDATE public.symposium_sessions SET status = 'active' WHERE id = v_sym_id;

  -- Alice hits 100%, Bob hits 100% -> trigger auto-completes session
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);
  UPDATE public.symposium_sessions SET host_progress = 100 WHERE id = v_sym_id;

  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","session_id":"bbbb1111-2222-4222-8222-222222222222"}', true);
  UPDATE public.symposium_sessions SET fellow_progress = 100 WHERE id = v_sym_id;

  SELECT status INTO v_sym_status FROM public.symposium_sessions WHERE id = v_sym_id;
  IF v_sym_status <> 'completed' THEN
    RAISE EXCEPTION 'Group 7 failed: expected dual-100%% auto-completion, got %', v_sym_status;
  END IF;

  -- Completed session cannot be downgraded back to active
  BEGIN
    UPDATE public.symposium_sessions SET status = 'active' WHERE id = v_sym_id;
  EXCEPTION WHEN raise_exception THEN
    v_downgrade_blocked := true;
  END;
  RESET ROLE;
  IF NOT v_downgrade_blocked THEN
    RAISE EXCEPTION 'Group 7 failed: update guard must block downgrading completed symposium';
  END IF;
END $$;

-- Group 9: Public & session RPCs (executed before Group 8 deletes Alice)
DO $$
DECLARE
  v_public_count INTEGER;
  v_private_count INTEGER;
  v_pref_theme TEXT;
  v_current_streak INTEGER;
  v_annual_goal INTEGER;
  v_session_count INTEGER;
  v_masked_ip TEXT;
  v_revoked BOOLEAN;
BEGIN
  SET LOCAL ROLE anon;
  SELECT COUNT(*) INTO v_public_count FROM public.get_public_profile_by_username('alice_scholar');
  SELECT COUNT(*) INTO v_private_count FROM public.get_public_profile_by_username('carol_private');
  IF v_public_count <> 1 OR v_private_count <> 0 THEN
    RAISE EXCEPTION 'Group 9 failed: public/private profile lookup returned % / %', v_public_count, v_private_count;
  END IF;

  SELECT current_streak, annual_goal INTO v_current_streak, v_annual_goal
    FROM public.get_public_reading_habits('11111111-1111-4111-8111-111111111111');
  IF v_current_streak IS NULL OR v_current_streak < 2 OR v_annual_goal IS NOT NULL THEN
    RAISE EXCEPTION 'Group 9 failed: habits privacy gate returned streak=% goal=%', v_current_streak, v_annual_goal;
  END IF;
  RESET ROLE;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);

  SELECT preferences->>'readerTheme' INTO v_pref_theme FROM public.get_own_profile();
  IF v_pref_theme <> 'sepia' THEN
    RAISE EXCEPTION 'Group 9 failed: get_own_profile expected sepia, got %', v_pref_theme;
  END IF;

  SELECT COUNT(*) INTO v_session_count FROM public.get_active_sessions();
  SELECT ip_address INTO v_masked_ip FROM public.get_active_sessions() WHERE is_current = true;
  IF v_session_count <> 2 OR v_masked_ip <> '198.51.100.x' THEN
    RAISE EXCEPTION 'Group 9 failed: active sessions count=% masked_ip=%', v_session_count, v_masked_ip;
  END IF;

  SELECT public.revoke_user_session('aaaa2222-1111-4111-8111-111111111111') INTO v_revoked;
  IF v_revoked IS NOT TRUE THEN
    RAISE EXCEPTION 'Group 9 failed: revoke_user_session did not revoke secondary session';
  END IF;
  RESET ROLE;
END $$;

-- Group 10: Double-opt-in public scholar directory RPC (default excluded, opt-in pinned accolades & shelf count, is_public=false override)
DO $$
DECLARE
  v_default_count INTEGER;
  v_opt_in_count INTEGER;
  v_pinned TEXT[];
  v_shelf_count INTEGER;
  v_hidden_after_private INTEGER;
BEGIN
  -- Existing public profiles (Alice, Bob) default to show_in_directory = false
  SET LOCAL ROLE anon;
  SELECT COUNT(*) INTO v_default_count FROM public.get_public_scholar_directory(24, 0);
  RESET ROLE;
  IF v_default_count <> 0 THEN
    RAISE EXCEPTION 'Group 10 failed: expected 0 default directory rows, got %', v_default_count;
  END IF;

  -- Opt Alice in and seed 1 pinned accolade + 1 public custom shelf
  UPDATE public.profiles SET show_in_directory = true, show_bookshelves = true, show_custom_shelves = true
    WHERE id = '11111111-1111-4111-8111-111111111111';
  INSERT INTO public.user_accolades (user_id, accolade_id, is_pinned)
    VALUES ('11111111-1111-4111-8111-111111111111', 'seasonal-anthologist', true)
    ON CONFLICT (user_id, accolade_id) DO UPDATE SET is_pinned = true;
  INSERT INTO public.bookshelves (user_id, name, is_default, is_public)
    VALUES ('11111111-1111-4111-8111-111111111111', 'Directory Showcase Shelf', false, true);

  SET LOCAL ROLE anon;
  SELECT COUNT(*), MAX(pinned_accolade_ids), MAX(public_shelf_count)
    INTO v_opt_in_count, v_pinned, v_shelf_count
  FROM public.get_public_scholar_directory(24, 0)
  WHERE username = 'alice_scholar';
  RESET ROLE;

  IF v_opt_in_count <> 1 OR NOT ('seasonal-anthologist' = ANY(COALESCE(v_pinned, '{}'::TEXT[]))) OR COALESCE(v_shelf_count, 0) < 1 THEN
    RAISE EXCEPTION 'Group 10 failed: opt-in row count=% pinned=% shelves=%', v_opt_in_count, v_pinned, v_shelf_count;
  END IF;

  -- Setting is_public = false hides Alice even while show_in_directory remains true
  UPDATE public.profiles SET is_public = false WHERE id = '11111111-1111-4111-8111-111111111111';
  SET LOCAL ROLE anon;
  SELECT COUNT(*) INTO v_hidden_after_private FROM public.get_public_scholar_directory(24, 0) WHERE username = 'alice_scholar';
  RESET ROLE;

  IF v_hidden_after_private <> 0 THEN
    RAISE EXCEPTION 'Group 10 failed: is_public=false must hide directory listing even when show_in_directory=true';
  END IF;

  -- Restore Alice's public visibility for Group 8 teardown
  UPDATE public.profiles SET is_public = true, show_in_directory = false WHERE id = '11111111-1111-4111-8111-111111111111';
END $$;

-- Group 8: Deletion challenge RPCs & delete_current_user() cascade
DO $$
DECLARE
  v_rejected BOOLEAN := false;
  v_now_epoch BIGINT := EXTRACT(EPOCH FROM now())::BIGINT;
  v_remaining INTEGER;
  v_claims TEXT;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111"}', true);

  -- delete_current_user() without challenge must fail 42501
  BEGIN
    PERFORM public.delete_current_user();
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Group 8 failed: delete_current_user must fail without deletion challenge';
  END IF;

  -- Request & cancel cycle
  PERFORM public.request_account_deletion_challenge();
  PERFORM public.cancel_account_deletion_challenge();

  -- Direct UPDATE of deletion_requested_at must be rejected
  v_rejected := false;
  BEGIN
    UPDATE public.profiles
      SET deletion_requested_at = now()
      WHERE id = '11111111-1111-4111-8111-111111111111';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'Group 8 failed: authenticated must not directly UPDATE deletion_requested_at';
  END IF;

  -- Re-request and delete with fresh OTP amr timestamp
  PERFORM public.request_account_deletion_challenge();
  v_claims := format(
    '{"sub":"11111111-1111-4111-8111-111111111111","session_id":"aaaa1111-1111-4111-8111-111111111111","amr":[{"method":"otp","timestamp":%s}]}',
    v_now_epoch
  );
  PERFORM set_config('request.jwt.claims', v_claims, true);
  PERFORM public.delete_current_user();
  RESET ROLE;

  SELECT
    (SELECT COUNT(*) FROM auth.users WHERE id = '11111111-1111-4111-8111-111111111111')
    + (SELECT COUNT(*) FROM public.profiles WHERE id = '11111111-1111-4111-8111-111111111111')
    + (SELECT COUNT(*) FROM public.bookshelves WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT COUNT(*) FROM public.user_favorites WHERE user_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT COUNT(*) FROM public.reader_circles WHERE requester_id = '11111111-1111-4111-8111-111111111111' OR recipient_id = '11111111-1111-4111-8111-111111111111')
    + (SELECT COUNT(*) FROM public.symposium_sessions WHERE host_id = '11111111-1111-4111-8111-111111111111' OR fellow_id = '11111111-1111-4111-8111-111111111111')
  INTO v_remaining;

  IF v_remaining <> 0 THEN
    RAISE EXCEPTION 'Group 8 failed: expected 0 remaining rows after delete_current_user, got %', v_remaining;
  END IF;
END $$;
