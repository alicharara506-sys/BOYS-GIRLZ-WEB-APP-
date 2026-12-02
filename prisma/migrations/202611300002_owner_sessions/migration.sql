BEGIN;

-- Imported allowlist entries keep their UUID. Only the explicit bootstrap command
-- can attach credentials to an unclaimed entry.
ALTER TABLE public.owners
  ADD COLUMN email text,
  ADD COLUMN password_hash text,
  ADD COLUMN role text NOT NULL DEFAULT 'owner' CHECK (role = 'owner'),
  ADD CONSTRAINT owners_credentials CHECK ((email IS NULL) = (password_hash IS NULL)),
  ADD CONSTRAINT owners_normalized_email CHECK (email = lower(trim(email)));
CREATE UNIQUE INDEX owners_email_key ON public.owners(email);

CREATE TABLE public.owner_sessions (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.owners(id) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  expires_at timestamptz(3) NOT NULL,
  revoked_at timestamptz(3),
  CONSTRAINT owner_session_lifetime CHECK (expires_at > created_at)
);
CREATE INDEX owner_sessions_owner_id_idx ON public.owner_sessions(owner_id);
CREATE INDEX owner_sessions_expires_at_idx ON public.owner_sessions(expires_at);

-- Retain consumed hashes until absolute session expiry so replays revoke the family.
CREATE TABLE public.owner_refresh_tokens (
  digest text PRIMARY KEY CHECK (length(digest) = 64),
  session_id uuid NOT NULL REFERENCES public.owner_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  used_at timestamptz(3)
);
CREATE INDEX owner_refresh_tokens_session_id_idx ON public.owner_refresh_tokens(session_id);
CREATE UNIQUE INDEX owner_refresh_active ON public.owner_refresh_tokens(session_id) WHERE used_at IS NULL;

COMMIT;
