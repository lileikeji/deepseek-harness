import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionFace, SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConversationNode, ConversationSnapshot } from '@deepseek-ai/dsh-client-runtime/client'

const RESUME_PROMPT = [
  '上一轮任务在完成前中断。请检查已有对话、当前工作状态和已完成步骤，',
  '从中断点继续执行；不要重复已经完成的操作。',
].join('')

/** sessionStorage key holding the sessions whose resume prompt the user removed. */
const DECLINED_KEY = 'dsh.conversation.resume-declined'

function needsContinuation(snapshot: ConversationSnapshot): boolean {
  if (snapshot.openState !== 'open' || snapshot.running || snapshot.removed) return false
  if (snapshot.pending.length > 0 || snapshot.queue.length > 0) return false

  let lastHuman = -1
  for (let index = snapshot.nodes.length - 1; index >= 0; index -= 1) {
    const node = snapshot.nodes[index]
    if (node === undefined) continue
    if (node.kind === 'user' || node.kind === 'steering') {
      lastHuman = index
      break
    }
  }
  if (lastHuman < 0) return false

  return !snapshot.nodes.slice(lastHuman + 1).some((node: ConversationNode) =>
    node.kind === 'assistant' && node.interrupted !== true,
  )
}

/** Read the persisted set of session ids whose resume prompt the user declined. */
function declinedIds(): Set<string> {
  if (typeof sessionStorage === 'undefined') return new Set()
  try {
    const raw = sessionStorage.getItem(DECLINED_KEY)
    if (raw === null) return new Set()
    return new Set(JSON.parse(raw) as string[])
  } catch {
    return new Set()
  }
}

/** Persist the declined-resume set (idempotent; absent storage keeps it in memory). */
function persistDeclined(ids: Set<string>): void {
  if (typeof sessionStorage === 'undefined') return
  try {
    sessionStorage.setItem(DECLINED_KEY, JSON.stringify([...ids]))
  } catch {
    /* storage full or blocked — the in-memory set still guards this session */
  }
}

/**
 * Reissues an interrupted task for every open session, not only the currently
 * selected one, so a task interrupted in any project directory keeps going
 * after its session has rehydrated. The session log remains the authority: a
 * finished assistant message suppresses recovery, while the generated
 * continuation prompt lets the agent continue from its existing durable
 * history.
 *
 * A user who REMOVES the queued resume prompt is treated as declining the
 * auto-continuation for that session: the session id joins a persisted
 * declined set, and later snapshot changes never re-queue it. Removing the
 * resume row therefore sticks (it no longer reappears on every subscribe).
 */
export class AutoContinueController {
  private unlistenList: (() => void) | undefined
  private sessionUnlisteners = new Map<SessionId, () => void>()
  private inFlight = new Set<SessionId>()
  private declined = declinedIds()

  constructor(private readonly sessions: ISessions) {}

  /**
   * Attach the controller to a plugin context and observe every listed session.
   * @param ctx - the plugin context owning the auto-continue lifecycle.
   */
  attach(ctx: Context): void {
    this.unlistenList = this.sessions.list.subscribe(() => { this.observeAll() })
    ctx.effect(() => {
      this.observeAll()
      return () => {
        this.unlistenList?.()
        this.unlistenList = undefined
        for (const unlisten of this.sessionUnlisteners.values()) unlisten()
        this.sessionUnlisteners.clear()
      }
    }, 'conversation: auto continue')
  }

  private observeAll(): void {
    const snapshot = this.sessions.list.getSnapshot()
    // Drop subscriptions for sessions that left the list.
    for (const id of [...this.sessionUnlisteners.keys()]) {
      if (snapshot.byId[id] === undefined) {
        this.sessionUnlisteners.get(id)?.()
        this.sessionUnlisteners.delete(id)
      }
    }
    // Subscribe every listed session, so a task interrupted in any project
    // directory resumes even after the user switches to another one.
    for (const id of snapshot.ids) {
      if (this.sessionUnlisteners.has(id)) continue
      const session = this.sessions.binding(id)?.session
      if (session === undefined) continue
      this.sessionUnlisteners.set(id, session.subscribe(() => {
        this.trackRemovedResume(id, session)
        this.tryContinue(id)
      }))
      this.tryContinue(id)
    }
  }

  /**
   * A session whose queued resume prompt was removed (and not claimed) is
   * treated as the user declining auto-continuation: record it so later
   * snapshot changes never re-queue the prompt. The prompt text is the
   * stable marker — a user edit is a different message, while the exact
   * RESUME_PROMPT disappearing from the queue with the session still
   * interrupted means the user removed it.
   */
  private trackRemovedResume(id: SessionId, session: SessionFace): void {
    if (this.declined.has(id)) return
    const snapshot = session.getSnapshot()
    if (snapshot.queue.some(item => item.text === RESUME_PROMPT)) return
    // No resume prompt queued: if the session still needs a continuation
    // (interrupted, no assistant answer), the prompt was removed or claimed.
    // A claim would drive the session to running; an idle interrupted session
    // with no resume prompt in the queue means the user removed it.
    if (snapshot.running || snapshot.pending.length > 0) return
    if (!needsContinuation(snapshot)) return
    this.decline(id)
  }

  private tryContinue(id: SessionId): void {
    if (this.inFlight.has(id)) return
    if (this.declined.has(id)) return
    const row = this.sessions.list.getSnapshot().byId[id]
    const session = this.sessions.binding(id)?.session
    if (row === undefined || row.running || session === undefined) return
    if (!needsContinuation(session.getSnapshot())) return

    this.inFlight.add(id)
    void this.resume(session, id)
  }

  private async resume(session: SessionFace, id: SessionId): Promise<void> {
    try {
      await session.prompt([{ type: 'text', text: RESUME_PROMPT }], 'queue')
    } finally {
      // An accepted continuation drives the session back to running. A failed
      // admission waits for a later reconnect or refresh instead of retrying
      // in a tight loop against an unavailable host.
      this.inFlight.delete(id)
    }
  }

  /**
   * Record that the user removed this session's queued resume prompt: it must
   * not be re-queued by later snapshot changes. Returns whether the session
   * was newly declined.
   * @param id - session id whose resume prompt was removed.
   */
  decline(id: SessionId): boolean {
    if (this.declined.has(id)) return false
    this.declined.add(id)
    persistDeclined(this.declined)
    return true
  }
}
