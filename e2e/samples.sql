-- A local-only isolated clock sample keeps browser tests independent of GitHub.
INSERT INTO star_snapshots (repo, stars, recorded_at) VALUES
  ('ccch1mneyyy/dsh-Go', 84205, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('ccch1mneyyy/dsh-TUI', 9929, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
INSERT INTO app_state (key, value, updated_at) VALUES
  ('events:ccch1mneyyy', '{}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('contributors:cchub-org/cchub', '[]', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
