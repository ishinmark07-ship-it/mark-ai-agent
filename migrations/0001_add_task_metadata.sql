-- Production migration for MARK AI V6 task metadata.
-- The live production database already contains priority and depends_on.
-- Create the complete table only for a fresh database; never ALTER an existing table.
-- Existing task rows and columns are preserved.
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  project TEXT DEFAULT '',
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  due_date TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  depends_on TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_tasks_status_updated
  ON tasks(status, updated_at DESC);
