-- Production migration for MARK AI V6 task metadata.
-- Preserves existing task rows and adds only nullable/defaulted metadata columns.
ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE tasks ADD COLUMN depends_on TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_tasks_status_updated
  ON tasks(status, updated_at DESC);
