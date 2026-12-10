// server/services/sandbox/manager.ts — 沙箱生命周期管理（单例）
import type { SandboxHandle, SandboxPublic, SessionState } from "../../../shared/types"
import { getSettings } from "../config"
import { KboxClient, type KboxCreateResult } from "./kbox"
import { buildUrls, DEFAULT_PORTS } from "./urls"

function toPublic(h: SandboxHandle): SandboxPublic {
  const { sandboxID, domain, state, startedAt, endAt, timeoutSec, novncUrl, lastError } = h
  return { sandboxID, domain, state, startedAt, endAt, timeoutSec, novncUrl, lastError }
}

class SandboxManager {
  private boxes = new Map<string, SandboxHandle>()
  private sweeper: ReturnType<typeof setInterval> | null = null

  private client(): KboxClient {
    const k = getSettings().kbox
    return new KboxClient(k.apiBase, k.apiKey, k.templateId, k.timeoutSec)
  }

  async create(sessionId: string): Promise<SandboxHandle> {
    const s = getSettings().kbox
    const r: KboxCreateResult = await this.client().createSandbox()
    const urls = buildUrls({
      sandboxID: r.sandboxID,
      domain: r.domain,
      accessKey: s.accessKey,
      envdAccessToken: r.envdAccessToken,
      ports: DEFAULT_PORTS,
    })
    const handle: SandboxHandle = {
      sandboxID: r.sandboxID,
      domain: r.domain,
      state: "running",
      startedAt: r.startedAt,
      endAt: r.endAt,
      timeoutSec: s.timeoutSec,
      novncUrl: urls.novncUrl,
      envdAccessToken: r.envdAccessToken,
      accessKey: s.accessKey,
      mcpUrl: urls.mcpUrl,
      cdpHttpUrl: urls.cdpHttpUrl,
      envdUrl: urls.envdUrl,
      sessionId,
      lastActivityAt: Date.now(),
    }
    this.boxes.set(r.sandboxID, handle)
    this.startSweeper()
    return handle
  }

  get(sandboxID: string): SandboxHandle | undefined {
    return this.boxes.get(sandboxID)
  }

  list(): SandboxPublic[] {
    return [...this.boxes.values()].map(toPublic)
  }

  touch(sandboxID: string): void {
    const h = this.boxes.get(sandboxID)
    if (h) h.lastActivityAt = Date.now()
  }

  async destroy(sandboxID: string): Promise<void> {
    const h = this.boxes.get(sandboxID)
    if (!h) return
    this.boxes.delete(sandboxID)
    h.state = "dead"
    await this.client().destroySandbox(sandboxID).catch(() => {})
    if (this.boxes.size === 0 && this.sweeper) {
      clearInterval(this.sweeper)
      this.sweeper = null
    }
  }

  /**
   * 巡检：
   *  - 快到期（<5min）→ 尝试续期，失败则标记 expired（由会话层重建）
   *  - 超过 30min 无活动 → 回收
   */
  private startSweeper(): void {
    if (this.sweeper) return
    this.sweeper = setInterval(() => {
      void this.sweep()
    }, 60_000)
  }

  private async sweep(): Promise<void> {
    const now = Date.now()
    for (const [id, h] of [...this.boxes]) {
      const endAt = new Date(h.endAt).getTime()
      const idleMs = now - h.lastActivityAt

      if (idleMs > 30 * 60_000) {
        await this.destroy(id)
        continue
      }
      if (endAt - now < 5 * 60_000) {
        try {
          // kbox 若无续期接口则重建；这里先尽力查询状态
          const fresh = await this.client().getSandbox(id)
          h.endAt = fresh.endAt
          h.state = "running"
        } catch {
          h.state = "expired"
        }
      }
    }
  }
}

export const sandboxes = new SandboxManager()
export { toPublic }
