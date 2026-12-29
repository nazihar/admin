-- The tables of the old memo app that db/old-memo-app.ts reads, as pg_dump
-- gave them on 30 December 2026.

CREATE TABLE public.account (
    id text NOT NULL,
    account_id text NOT NULL,
    provider_id text NOT NULL,
    user_id text NOT NULL,
    access_token text,
    refresh_token text,
    id_token text,
    access_token_expires_at timestamp without time zone,
    refresh_token_expires_at timestamp without time zone,
    scope text,
    password text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public.memo_attachments (
    id text NOT NULL,
    memo_id text NOT NULL,
    name text NOT NULL,
    file text NOT NULL,
    mime_type text NOT NULL,
    size integer NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public.memo_version_attachments (
    id text NOT NULL,
    memo_version_id text NOT NULL,
    memo_attachment_id text NOT NULL,
    "order" integer NOT NULL,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public.memo_version_users (
    id text NOT NULL,
    memo_version_id text NOT NULL,
    user_id text NOT NULL,
    step integer NOT NULL,
    comment text,
    status text DEFAULT 'pending'::text NOT NULL,
    signature_slots jsonb,
    signature_file text,
    signature_hash text,
    signed_at timestamp with time zone,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public.memo_versions (
    id text NOT NULL,
    memo_id text NOT NULL,
    status text DEFAULT 'draft'::text NOT NULL,
    file text NOT NULL,
    comment text,
    published_at timestamp with time zone,
    approved_at timestamp with time zone,
    returned_at timestamp with time zone,
    returned_by text,
    archived_at timestamp with time zone,
    archive_comment text,
    source_etag text,
    creator_signature_slots jsonb,
    creator_signature_file text,
    creator_signature_hash text,
    review_hash text,
    final_hash text,
    review_sections jsonb,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public.memos (
    id text NOT NULL,
    name text NOT NULL,
    template_id text,
    status text DEFAULT 'draft'::text NOT NULL,
    next_user_id text,
    organization_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public."user" (
    id text NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    email_verified boolean DEFAULT false NOT NULL,
    image text,
    role text,
    banned boolean DEFAULT false,
    ban_reason text,
    ban_expires timestamp without time zone,
    two_factor_enabled boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);

CREATE TABLE public.user_signatures (
    id text NOT NULL,
    user_id text NOT NULL,
    file text NOT NULL,
    mime_type text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    deleted_at timestamp with time zone,
    created_by text,
    updated_by text,
    deleted_by text
);
