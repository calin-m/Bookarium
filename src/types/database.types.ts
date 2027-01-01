/**
 * @module src/types/database.types
 * @scope TypeScript mirror (`Database`, `Json`) of all Supabase PostgreSQL `public` tables, composite PKs, lean JSONB payloads, and `Functions` RPC signatures.
 * @invariant Keep `Database['public']['Tables']` 1:1 with `supabase/schema.sql` (omitting retired `books.{content, media_type, formats}`, duplicated user snapshot columns, and `active_dates` JSONB in favor of `string[]` `DATE[]`) and match all RPC arg/return signatures.
 * @rationale Enforcing compile-time parity between `supabase/schema.sql` (`Pass 5`) and Supabase client queries prevents accidental writes to retired columns from returning PostgREST errors in production.
 * @adr ADR-073, ADR-084, ADR-087
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          username: string | null;
          bio: string | null;
          bio_book_id?: number | null;
          bio_book_title?: string | null;
          bio_book_author?: string | null;
          is_public: boolean;
          show_in_directory?: boolean;
          show_streak: boolean;
          show_challenge: boolean;
          show_bookshelves: boolean;
          show_saved_books?: boolean;
          show_custom_shelves?: boolean;
          preferences?: Json;
          deletion_requested_at?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name?: string | null;
          username?: string | null;
          bio?: string | null;
          bio_book_id?: number | null;
          bio_book_title?: string | null;
          bio_book_author?: string | null;
          is_public?: boolean;
          show_in_directory?: boolean;
          show_streak?: boolean;
          show_challenge?: boolean;
          show_bookshelves?: boolean;
          show_saved_books?: boolean;
          show_custom_shelves?: boolean;
          preferences?: Json;
          deletion_requested_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string | null;
          username?: string | null;
          bio?: string | null;
          bio_book_id?: number | null;
          bio_book_title?: string | null;
          bio_book_author?: string | null;
          is_public?: boolean;
          show_in_directory?: boolean;
          show_streak?: boolean;
          show_challenge?: boolean;
          show_bookshelves?: boolean;
          show_saved_books?: boolean;
          show_custom_shelves?: boolean;
          preferences?: Json;
          deletion_requested_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bookshelves: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          is_default: boolean;
          is_public?: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          is_default?: boolean;
          is_public?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          is_default?: boolean;
          is_public?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bookshelf_items: {
        Row: {
          bookshelf_id: string;
          user_id: string;
          book_id: number;
          created_at: string;
        };
        Insert: {
          bookshelf_id: string;
          user_id: string;
          book_id: number;
          created_at?: string;
        };
        Update: {
          bookshelf_id?: string;
          user_id?: string;
          book_id?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      reading_progress: {
        Row: {
          user_id: string;
          book_id: number;
          current_chapter_index: number;
          progress_percent: number;
          scroll_offset: number;
          bookmark_text: string | null;
          last_read_at: string;
        };
        Insert: {
          user_id: string;
          book_id: number;
          current_chapter_index?: number;
          progress_percent?: number;
          scroll_offset?: number;
          bookmark_text?: string | null;
          last_read_at?: string;
        };
        Update: {
          user_id?: string;
          book_id?: number;
          current_chapter_index?: number;
          progress_percent?: number;
          scroll_offset?: number;
          bookmark_text?: string | null;
          last_read_at?: string;
        };
        Relationships: [];
      };
      user_favorites: {
        Row: {
          user_id: string;
          book_id: number;
          created_at: string;
        };
        Insert: {
          user_id: string;
          book_id: number;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          book_id?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      user_annotations: {
        Row: {
          id: string;
          user_id: string;
          book_id: number;
          chapter_index: number;
          chapter_page: number;
          selected_text: string;
          color: string;
          note: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          book_id: number;
          chapter_index: number;
          chapter_page: number;
          selected_text: string;
          color: string;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          book_id?: number;
          chapter_index?: number;
          chapter_page?: number;
          selected_text?: string;
          color?: string;
          note?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_book_curation: {
        Row: {
          user_id: string;
          book_id: number;
          rating: number | null;
          reading_status: 'want_to_read' | 'currently_reading' | 'finished' | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          book_id: number;
          rating?: number | null;
          reading_status?: 'want_to_read' | 'currently_reading' | 'finished' | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          book_id?: number;
          rating?: number | null;
          reading_status?: 'want_to_read' | 'currently_reading' | 'finished' | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_reading_habits: {
        Row: {
          user_id: string;
          annual_goal: number;
          annual_goal_year: number;
          active_dates: string[];
          total_reading_seconds: number;
          total_listening_seconds: number;
          completed_books_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          annual_goal?: number;
          annual_goal_year?: number;
          active_dates?: string[];
          total_reading_seconds?: number;
          total_listening_seconds?: number;
          completed_books_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          annual_goal?: number;
          annual_goal_year?: number;
          active_dates?: string[];
          total_reading_seconds?: number;
          total_listening_seconds?: number;
          completed_books_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_accolades: {
        Row: {
          id: string;
          user_id: string;
          accolade_id: string;
          unlocked_at: string;
          is_pinned: boolean;
          metadata: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          accolade_id: string;
          unlocked_at?: string;
          is_pinned?: boolean;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          accolade_id?: string;
          unlocked_at?: string;
          is_pinned?: boolean;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      books: {
        Row: {
          id: number;
          title: string;
          authors: Json;
          translators: Json;
          subjects: string[];
          bookshelves: string[];
          languages: string[];
          copyright: boolean;
          download_count: number;
          max_author_death_year: number | null;
          min_author_birth_year: number | null;
          content_format: 'txt' | 'epub' | 'html_zip' | 'none';
          quotes?: Json | null;
          search_vector?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: number;
          title: string;
          authors?: Json;
          translators?: Json;
          subjects?: string[];
          bookshelves?: string[];
          languages?: string[];
          copyright?: boolean;
          download_count?: number;
          max_author_death_year?: number | null;
          min_author_birth_year?: number | null;
          content_format?: 'txt' | 'epub' | 'html_zip' | 'none';
          quotes?: Json | null;
          search_vector?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          title?: string;
          authors?: Json;
          translators?: Json;
          subjects?: string[];
          bookshelves?: string[];
          languages?: string[];
          copyright?: boolean;
          download_count?: number;
          max_author_death_year?: number | null;
          min_author_birth_year?: number | null;
          content_format?: 'txt' | 'epub' | 'html_zip' | 'none';
          quotes?: Json | null;
          search_vector?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      book_translations: {
        Row: {
          work_id: string;
          book_id: number;
          language: string;
          is_original: boolean;
        };
        Insert: {
          work_id: string;
          book_id: number;
          language: string;
          is_original?: boolean;
        };
        Update: {
          work_id?: string;
          book_id?: number;
          language?: string;
          is_original?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'book_translations_book_id_fkey';
            columns: ['book_id'];
            isOneToOne: false;
            referencedRelation: 'books';
            referencedColumns: ['id'];
          },
        ];
      };
      reader_circles: {
        Row: {
          id: string;
          requester_id: string;
          recipient_id: string;
          status: 'pending' | 'accepted';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          requester_id: string;
          recipient_id: string;
          status?: 'pending' | 'accepted';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          requester_id?: string;
          recipient_id?: string;
          status?: 'pending' | 'accepted';
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      symposium_sessions: {
        Row: {
          id: string;
          book_id: number;
          book_title: string;
          host_id: string;
          fellow_id: string;
          status: 'pending' | 'active' | 'completed';
          host_chapter: number;
          host_progress: number;
          fellow_chapter: number;
          fellow_progress: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          book_id: number;
          book_title?: string;
          host_id: string;
          fellow_id: string;
          status?: 'pending' | 'active' | 'completed';
          host_chapter?: number;
          host_progress?: number;
          fellow_chapter?: number;
          fellow_progress?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          book_id?: number;
          book_title?: string;
          host_id?: string;
          fellow_id?: string;
          status?: 'pending' | 'active' | 'completed';
          host_chapter?: number;
          host_progress?: number;
          fellow_chapter?: number;
          fellow_progress?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      invite_rate_limit_events: {
        Row: {
          id: number;
          requester_id: string;
          target_username_norm: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          requester_id: string;
          target_username_norm: string;
          created_at?: string;
        };
        Update: {
          id?: number;
          requester_id?: string;
          target_username_norm?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      catalog_taxonomies: {
        Row: {
          kind: 'category' | 'reading_list' | 'author' | 'genre' | 'language' | 'era' | 'corpus';
          slug: string;
          raw_value: string;
          label: string;
          book_count: number;
          us_book_count: number;
          birth_year: number | null;
          death_year: number | null;
          stats: Json | null;
          updated_at: string;
        };
        Insert: {
          kind: 'category' | 'reading_list' | 'author' | 'genre' | 'language' | 'era' | 'corpus';
          slug: string;
          raw_value: string;
          label: string;
          book_count?: number;
          us_book_count?: number;
          birth_year?: number | null;
          death_year?: number | null;
          stats?: Json | null;
          updated_at?: string;
        };
        Update: {
          kind?: 'category' | 'reading_list' | 'author' | 'genre' | 'language' | 'era' | 'corpus';
          slug?: string;
          raw_value?: string;
          label?: string;
          book_count?: number;
          us_book_count?: number;
          birth_year?: number | null;
          death_year?: number | null;
          stats?: Json | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      cancel_account_deletion_challenge: {
        Args: Record<string, never>;
        Returns: void;
      };
      delete_current_user: {
        Args: Record<string, never>;
        Returns: void;
      };
      get_active_sessions: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          user_agent: string | null;
          ip_address: string | null;
          created_at: string | null;
          updated_at: string | null;
          refreshed_at: string | null;
          not_after: string | null;
          is_current: boolean;
        }[];
      };
      get_fellow_profiles: {
        Args: {
          target_user_ids: string[];
        };
        Returns: {
          id: string;
          username: string | null;
          display_name: string | null;
          is_public: boolean;
        }[];
      };
      get_own_profile: {
        Args: Record<string, never>;
        Returns: Database['public']['Tables']['profiles']['Row'][];
      };
      get_public_profile_by_username: {
        Args: {
          target_username: string;
        };
        Returns: {
          id: string;
          display_name: string | null;
          username: string | null;
          bio: string | null;
          bio_book_id: number | null;
          bio_book_title: string | null;
          bio_book_author: string | null;
          is_public: boolean;
          show_streak: boolean;
          show_challenge: boolean;
          show_bookshelves: boolean;
          show_saved_books: boolean;
          show_custom_shelves: boolean;
          created_at: string;
        }[];
      };
      get_public_reading_habits: {
        Args: {
          target_user_id: string;
        };
        Returns: {
          current_streak: number | null;
          longest_streak: number | null;
          active_days: number | null;
          annual_goal: number | null;
          completed_books_count: number | null;
        }[];
      };
      get_public_scholar_directory: {
        Args: {
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          username: string | null;
          display_name: string | null;
          bio_book_id: number | null;
          bio_book_title: string | null;
          bio_book_author: string | null;
          pinned_accolade_ids: string[];
          public_shelf_count: number;
          updated_at: string;
          total_count: number;
        }[];
      };
      invite_scholar_by_username: {
        Args: {
          target_username: string;
        };
        Returns: {
          status: string;
          circle_id: string | null;
          recipient_id: string | null;
          username: string | null;
          display_name: string | null;
        }[];
      };
      query_books_by_facet: {
        Args: {
          p_languages?: string[] | null;
          p_bookshelves?: string[] | null;
          p_max_death_year?: number | null;
          p_min_death_year?: number | null;
          p_max_birth_year?: number | null;
          p_content_formats?: string[] | null;
          p_sort?: string | null;
          p_limit?: number | null;
          p_offset?: number | null;
          p_include_total?: boolean | null;
        };
        Returns: {
          id: number;
          title: string;
          authors: Json;
          translators: Json;
          subjects: string[];
          bookshelves: string[];
          languages: string[];
          copyright: boolean;
          download_count: number;
          content_format: 'txt' | 'epub' | 'html_zip' | 'none';
          total_count: number | null;
        }[];
      };
      request_account_deletion_challenge: {
        Args: Record<string, never>;
        Returns: string;
      };
      revoke_user_session: {
        Args: {
          target_session_id: string;
        };
        Returns: boolean;
      };
      update_scholar_username: {
        Args: {
          new_username: string | null;
        };
        Returns: {
          status: string;
          username: string | null;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type Bookshelf = Database['public']['Tables']['bookshelves']['Row'];
export type BookshelfItem = Database['public']['Tables']['bookshelf_items']['Row'];
export type UserFavorite = Database['public']['Tables']['user_favorites']['Row'];
export type ReadingProgress = Database['public']['Tables']['reading_progress']['Row'];
export type UserAnnotation = Database['public']['Tables']['user_annotations']['Row'];
export type UserBookCuration = Database['public']['Tables']['user_book_curation']['Row'];
export type UserReadingHabits = Database['public']['Tables']['user_reading_habits']['Row'];
export type UserAccolade = Database['public']['Tables']['user_accolades']['Row'];
export type DatabaseBook = Database['public']['Tables']['books']['Row'];
export type DatabaseCatalogTaxonomy = Database['public']['Tables']['catalog_taxonomies']['Row'];
export type BookTranslationRow = Database['public']['Tables']['book_translations']['Row'];
export type BookTranslationInsert = Database['public']['Tables']['book_translations']['Insert'];
export type BookTranslationUpdate = Database['public']['Tables']['book_translations']['Update'];
export type ReaderCircleDbRow = Database['public']['Tables']['reader_circles']['Row'];
export type SymposiumSessionDbRow = Database['public']['Tables']['symposium_sessions']['Row'];

/**
 * Client-hydrated Reader Circle row joining normalized `public.reader_circles`
 * with live scholar identities from `public.profiles`.
 */
export interface ReaderCircleRow extends ReaderCircleDbRow {
  requester_username: string;
  requester_display_name: string;
  requester_is_public?: boolean;
  recipient_username: string;
  recipient_display_name: string;
  recipient_is_public?: boolean;
}

/**
 * Client-hydrated Literary Symposium row joining normalized `public.symposium_sessions`
 * with live scholar identities from `public.profiles`.
 */
export interface SymposiumSessionRow extends SymposiumSessionDbRow {
  host_username: string;
  host_display_name: string;
  host_is_public?: boolean;
  fellow_username: string;
  fellow_display_name: string;
  fellow_is_public?: boolean;
}