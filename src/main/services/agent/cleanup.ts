import { eq } from 'drizzle-orm'
import type { Db } from '../../db/repositories'
import * as schema from '../../db/schema'

/**
 * 删除一个助手会话：消息、任务、步骤都随外键级联（`agent_messages` / `agent_runs` →
 * `agent_steps`），这里只显式删一层根，避免依赖「PRAGMA foreign_keys 刚好开着」。
 */
export function deleteSessionCascade(db: Db, sessionId: string): void {
  db.transaction((tx) => {
    const runs = tx
      .select({ id: schema.agentRuns.id })
      .from(schema.agentRuns)
      .where(eq(schema.agentRuns.sessionId, sessionId))
      .all()
    for (const run of runs) {
      tx.delete(schema.agentSteps).where(eq(schema.agentSteps.runId, run.id)).run()
    }
    tx.delete(schema.agentRuns).where(eq(schema.agentRuns.sessionId, sessionId)).run()
    tx.delete(schema.agentMessages).where(eq(schema.agentMessages.sessionId, sessionId)).run()
    tx.delete(schema.agentSessions).where(eq(schema.agentSessions.id, sessionId)).run()
  })
}
