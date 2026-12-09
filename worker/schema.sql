-- Roundabout Lab API (docs/architecture.md). Apply with:
--   npx wrangler d1 execute roundaboutlab --local --file worker/schema.sql     (local)
--   npx wrangler d1 execute roundaboutlab --remote --file worker/schema.sql    (Cloudflare)
CREATE TABLE IF NOT EXISTS junctions (
  id TEXT PRIMARY KEY,            -- OSM way id 'w123' or a pack's own id
  name TEXT, city TEXT, state TEXT DEFAULT 'WA', zip3 TEXT, lat REAL, lng REAL,
  status TEXT NOT NULL DEFAULT 'wished',   -- wished | selected | building | live | rejected
  slug TEXT, note TEXT,
  created INTEGER NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS votes (
  junction_id TEXT NOT NULL, device_id TEXT NOT NULL,
  created INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
  peak TEXT, issue TEXT,
  PRIMARY KEY (junction_id, device_id)
);
CREATE INDEX IF NOT EXISTS votes_device ON votes (device_id, created);
CREATE TABLE IF NOT EXISTS ip_hits (hash TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (hash, hour));
CREATE TABLE IF NOT EXISTS daycount (day TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, kind));
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, day TEXT NOT NULL, created INTEGER NOT NULL,
  lang TEXT, rel TEXT, pack TEXT, browser TEXT, entry TEXT,
  ttff_ms INTEGER, fps INTEGER, webgl_fail INTEGER, onb TEXT, controls TEXT,
  switches INTEGER, verdict INTEGER, share TEXT, poster INTEGER, vote INTEGER,
  err TEXT, dur_s INTEGER, why TEXT
);
