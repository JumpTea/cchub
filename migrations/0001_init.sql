CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO app_state(key, value, updated_at) VALUES
  ('target_repo_created_at', '2026-10-25T08:09:52Z', '2026-10-25T08:09:52Z'),
  ('dsh_go_fallback_stars', '84205', '2026-12-29T00:00:00Z'),
  ('dsh_tui_fallback_stars', '9929', '2026-12-29T00:00:00Z');

CREATE TABLE IF NOT EXISTS star_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo TEXT NOT NULL,
  stars INTEGER NOT NULL CHECK (stars >= 0),
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_repo_time ON star_snapshots(repo, recorded_at);
CREATE INDEX IF NOT EXISTS snapshots_repo_peak ON star_snapshots(repo, stars);

INSERT INTO star_snapshots(repo, stars, recorded_at)
SELECT 'ccch1mneyyy/dsh-Go', 0, '2026-10-25T08:09:52Z'
WHERE NOT EXISTS (
  SELECT 1 FROM star_snapshots WHERE repo = 'ccch1mneyyy/dsh-Go' AND recorded_at = '2026-10-25T08:09:52Z'
);
INSERT INTO star_snapshots(repo, stars, recorded_at)
SELECT 'ccch1mneyyy/dsh-TUI', 0, '2026-08-13T12:49:31Z'
WHERE NOT EXISTS (
  SELECT 1 FROM star_snapshots WHERE repo = 'ccch1mneyyy/dsh-TUI' AND recorded_at = '2026-08-13T12:49:31Z'
);

CREATE TABLE IF NOT EXISTS users (
  github_id TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  name TEXT,
  avatar_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  user_github_id TEXT NOT NULL REFERENCES users(github_id),
  user_login TEXT NOT NULL,
  user_avatar TEXT,
  codename TEXT NOT NULL,
  caption TEXT NOT NULL,
  style_tag TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'hidden')),
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK(likes_count >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS submissions_ranking ON submissions(status, likes_count DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS submissions_owner ON submissions(user_github_id, status);
CREATE INDEX IF NOT EXISTS submissions_sealed ON submissions(status, created_at DESC, id);

CREATE TABLE IF NOT EXISTS submission_likes (
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  user_github_id TEXT NOT NULL REFERENCES users(github_id),
  created_at TEXT NOT NULL,
  PRIMARY KEY (submission_id, user_github_id)
);

CREATE TABLE IF NOT EXISTS flags (
  id TEXT PRIMARY KEY,
  user_github_id TEXT NOT NULL REFERENCES users(github_id),
  user_login TEXT NOT NULL,
  user_avatar TEXT,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS flags_recent ON flags(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO counters(name, count, updated_at) VALUES
  ('avatar_pokes', 0, '2026-12-29T00:00:00Z'),
  ('pressure_hits', 0, '2026-12-29T00:00:00Z');
