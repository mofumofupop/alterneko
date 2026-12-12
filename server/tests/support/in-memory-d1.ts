import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const migrationsDir = join(import.meta.dirname, "../../migrations");

/**
 * server/migrations を流したメモリー上の SQLite を、D1Database の一部 (prepare、bind、first、all、run、batch) として返す。
 * D1 も SQLite なので、組み立てた SQL の結果をテストで確かめられる。同時に呼ばれたときの振る舞いは確かめられない。
 *
 * @example
 * const { db, sqlite } = createInMemoryD1();
 * await startEncounter(db, avatarId);
 */
export const createInMemoryD1 = (
  beforeMigration?: (sqlite: DatabaseSync, filename: string) => void,
) => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    beforeMigration?.(sqlite, file);
    sqlite.exec(readFileSync(join(migrationsDir, file), "utf8"));
  }

  const createStatement = (sql: string, params: SQLInputValue[]) => {
    // batch はトランザクションの中で順に流すので、Promise を介さずに結果を返す口も持たせる。
    const execute = () => ({
      results: sqlite.prepare(sql).all(...params),
      success: true,
      meta: {},
    });
    return {
      execute,
      bind: (...values: SQLInputValue[]) => createStatement(sql, values),
      first: async () => sqlite.prepare(sql).get(...params) ?? null,
      all: async () => execute(),
      run: async () => execute(),
    };
  };

  const db = {
    prepare: (sql: string) => createStatement(sql, []),
    batch: async (statements: ReturnType<typeof createStatement>[]) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };

  // テストに要る D1Database のメソッドだけを実装している。
  return { db: db as unknown as D1Database, sqlite };
};
