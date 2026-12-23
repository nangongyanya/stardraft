// Verifies migration 0010 (v1.2.1 chapter-drafter enums) against a copy of a real library database.
// Usage: node scripts/verify-migration-0010.mjs [path-to-library.db]
// The source file is never modified: it is copied into a temp directory (with -wal/-shm),
// migrated, then row counts, foreign keys and the new CHECK constraint are checked.
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = process.argv[2] ?? join(repoRoot, '.dev-data', 'library.db')
if (!existsSync(source)) {
  console.error(`source database not found: ${source}`)
  process.exit(2)
}

const dir = mkdtempSync(join(tmpdir(), 'stardraft-mig-'))
const target = join(dir, 'library.db')
for (const suffix of ['', '-wal', '-shm']) {
  try { copyFileSync(source + suffix, target + suffix) } catch { /* wal/shm may be absent */ }
}

const tables = [
  'works', 'chapters', 'creation_runs', 'creation_candidates', 'creation_candidate_scenes',
  'creation_review_findings', 'creation_memory_proposals', 'creation_plan_proposals', 'creation_carry_packs',
]
const sqlite = new Database(target)
sqlite.pragma('journal_mode = WAL')
const snapshot = (label) => {
  const out = {}
  for (const table of tables) out[table] = sqlite.prepare(`select count(*) as n from ${table}`).get().n
  out.holdTablesLeft = sqlite.prepare("select count(*) as n from sqlite_master where type = 'table' and name like 'hold_%'").get().n
  console.log(label, JSON.stringify(out))
  return out
}

const before = snapshot('before')
console.log('migrations before:', sqlite.prepare('select count(*) as n from __drizzle_migrations').get().n)
migrate(drizzle(sqlite), { migrationsFolder: join(repoRoot, 'drizzle') })
console.log('migrations after:', sqlite.prepare('select count(*) as n from __drizzle_migrations').get().n)
const after = snapshot('after')

let failures = 0
const fail = (message) => { failures += 1; console.error('FAIL:', message) }
for (const table of tables) if (before[table] !== after[table]) fail(`${table}: ${before[table]} -> ${after[table]}`)
if (after.holdTablesLeft !== 0) fail(`hold_* tables left behind: ${after.holdTablesLeft}`)
const fkIssues = sqlite.prepare('pragma foreign_key_check').all()
if (fkIssues.length > 0) fail(`foreign_key_check reported ${fkIssues.length} issue(s)`)

const candidate = sqlite.prepare('select work_id, chapter_id from creation_candidates limit 1').get()
const work = sqlite.prepare('select id from works limit 1').get()
if (candidate !== undefined) {
  sqlite.prepare(`insert into creation_candidates (id, work_id, chapter_id, kind, scene_id, scene_title_snapshot, version, content_text, origin_skill, status, created_at, updated_at) values ('mig-check-ok', ?, ?, 'chapter', null, '', 999, 'migration check', 'chapter-drafter', 'active', 1, 1)`).run(candidate.work_id, candidate.chapter_id)
  let rejected = false
  try {
    sqlite.prepare(`insert into creation_candidates (id, work_id, chapter_id, kind, scene_id, scene_title_snapshot, version, content_text, origin_skill, status, created_at, updated_at) values ('mig-check-bad', ?, ?, 'chapter', null, '', 999, 'bad', 'not-a-real-origin', 'active', 1, 1)`).run(candidate.work_id, candidate.chapter_id)
  } catch { rejected = true }
  if (!rejected) fail('candidate origin CHECK no longer rejects unknown values')
  sqlite.prepare("delete from creation_candidates where id in ('mig-check-ok','mig-check-bad')").run()
} else {
  console.log('no existing candidate row; skipped enum smoke insert')
}
if (work !== undefined) {
  sqlite.prepare(`insert into creation_runs (id, work_id, skill, status, stage, processed, total, scope_json, interrupted, created_at, updated_at) values ('mig-check-run', ?, 'chapter-drafter', 'completed', 'done', 1, 1, '{}', 0, 1, 1)`).run(work.id)
  let rejected = false
  try {
    sqlite.prepare(`insert into creation_runs (id, work_id, skill, status, stage, processed, total, scope_json, interrupted, created_at, updated_at) values ('mig-check-run-bad', ?, 'not-a-skill', 'completed', 'done', 1, 1, '{}', 0, 1, 1)`).run(work.id)
  } catch { rejected = true }
  if (!rejected) fail('run skill CHECK no longer rejects unknown values')
  sqlite.prepare("delete from creation_runs where id in ('mig-check-run','mig-check-run-bad')").run()
}

sqlite.close()
rmSync(dir, { recursive: true, force: true })
if (failures > 0) { console.error(`migration 0010 verification failed (${failures} problem(s))`); process.exit(1) }
console.log('migration 0010 verification passed: no row loss, foreign keys clean, new enums accepted, unknown enums rejected')
