-- Production migration for MARK AI V6 task metadata.
-- Preserve existing task rows; create the base table only if this is a fresh database.
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  project TEXT DEFAULT '',
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  due_date TEXT
);

ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE tasks ADD COLUMN depends_on TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_tasks_status_updated
  ON tasks(status, updated_at DESC);
