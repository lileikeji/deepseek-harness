import type { Context } from '@deepseek-ai/cordis'
import type { ISessions, SessionFace, SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConversationNode, ConversationSnapshot } from '@deepseek-ai/dsh-client-runtime/client'

const RESUME_PROMPT = [
  '上一轮任务在完成前中断。请检查已有对话、当前工作状态和已完成步骤，',
  '从中断点继续执行；不要重复已经完成的操作。',
].join('')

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

/**
 * Reissues an interrupted foreground task after its session has fully
 * rehydrated. The session log remains the authority: a finished assistant
 * message suppresses recovery, while the generated continuation prompt lets
 * the agent continue from its existing durable history.
 */
export class AutoContinueController {
  private currentId: SessionId | undefined
  private unlistenSession: (() => void) | undefined
  private inFlight = new Set<SessionId>()

  constructor(private readonly sessions: ISessions) {}

  attach(ctx: Context): void {
    const unlistenList = this.sessions.list.subscribe(() => { this.observeCurrent() })
    ctx.effect(() => {
      this.observeCurrent()
      return () => {
        unlistenList()
        this.unlistenSession?.()
        this.unlistenSession = undefined
        this.currentId = undefined
      }
    }, 'conversation: auto continue')
  }

  private observeCurrent(): void {
    const currentId = this.sessions.list.getSnapshot().current
    if (currentId === this.currentId) {
      this.tryContinue(currentId)
      return
    }

    this.unlistenSession?.()
    this.unlistenSession = undefined
    this.currentId = currentId
    if (currentId === undefined) return

    const session = this.sessions.binding(currentId)?.session
    if (session === undefined) return
    this.unlistenSession = session.subscribe(() => { this.tryContinue(currentId) })
    this.tryContinue(currentId)
  }

  private tryContinue(id: SessionId | undefined): void {
    if (id === undefined || this.inFlight.has(id)) return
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
}
