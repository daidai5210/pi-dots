// server/services/events.ts — 每会话 SSE 事件总线
import type { StreamEvent } from "../../shared/types"

type Listener = (e: StreamEvent) => void

class SessionChannel {
  private listeners = new Set<Listener>()
  private buffer: StreamEvent[] = [] // 最近事件，供历史展示
  private readonly MAX = 200

  publish(e: StreamEvent): void {
    this.buffer.push(e)
    if (this.buffer.length > this.MAX) this.buffer.shift()
    for (const l of this.listeners) {
      try {
        l(e)
      } catch {
        /* 单个订阅者异常不影响其他订阅者 */
      }
    }
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  recent(): StreamEvent[] {
    return [...this.buffer]
  }
}

const channels = new Map<string, SessionChannel>()

export function getChannel(sessionId: string): SessionChannel {
  let ch = channels.get(sessionId)
  if (!ch) {
    ch = new SessionChannel()
    channels.set(sessionId, ch)
  }
  return ch
}

export function publish(sessionId: string, e: StreamEvent): void {
  getChannel(sessionId).publish(e)
}
