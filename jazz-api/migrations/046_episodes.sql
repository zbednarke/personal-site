CREATE TABLE IF NOT EXISTS wb_episodes (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 brief jsonb NOT NULL,
 episode jsonb,
 status text NOT NULL CHECK (status IN ('researching','narrating','ready','failed')),
 problem text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wb_episodes_library ON wb_episodes(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS wb_episode_agents (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 label text NOT NULL,
 digest bytea NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);
