import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { repository } from './model.ts';

// Workspace-local preferences and sync metadata. Story revisions remain in Git.
export class ProjectSettings {
  private database?: DatabaseSync;
  private file: string;

  constructor(root: string) {
    this.file = join(root, 'settings.sqlite');
  }

  // Open lazily under the workspace lock. Local editing works without repository settings.
  private get db() {
    if (this.database) return this.database;
    const db = new DatabaseSync(this.file);
    try {
      db.exec(`
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS project_repositories (
          project TEXT NOT NULL,
          repo TEXT NOT NULL,
          PRIMARY KEY (project, repo)
        ) STRICT;
        CREATE TABLE IF NOT EXISTS repository_sync (
          project TEXT NOT NULL,
          repo TEXT NOT NULL,
          branch TEXT NOT NULL,
          revision TEXT NOT NULL,
          digest TEXT NOT NULL,
          PRIMARY KEY (project, repo, branch),
          FOREIGN KEY (project, repo) REFERENCES project_repositories ON DELETE CASCADE
        ) STRICT;
      `);
      this.database = db;
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  repositories(project: string) {
    return this.db
      .prepare('SELECT repo FROM project_repositories WHERE project = ? ORDER BY repo')
      .all(project)
      .map((row) => repository.parse(row.repo));
  }

  connect(project: string, repo: string) {
    this.db
      .prepare('INSERT INTO project_repositories (project, repo) VALUES (?, ?) ON CONFLICT DO NOTHING')
      .run(project, repo);
  }

  disconnect(project: string, repo: string) {
    this.db
      .prepare('DELETE FROM project_repositories WHERE project = ? AND repo = ?')
      .run(project, repo);
  }

  base(project: string, repo: string, branch: string) {
    return this.db
      .prepare(
        'SELECT revision, digest FROM repository_sync WHERE project = ? AND repo = ? AND branch = ?',
      )
      .get(project, repo, branch);
  }

  remember(project: string, repo: string, branch: string, revision: string, digest: string) {
    const db = this.db;
    db.exec('BEGIN');
    try {
      this.connect(project, repo);
      db.prepare(
        `INSERT INTO repository_sync (project, repo, branch, revision, digest)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT (project, repo, branch) DO UPDATE SET
          revision = excluded.revision, digest = excluded.digest`,
      ).run(project, repo, branch, revision, digest);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  close() {
    this.database?.close();
    this.database = undefined;
  }
}
