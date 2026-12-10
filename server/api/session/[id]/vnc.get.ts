// server/api/session/[id]/vnc.get.ts — noVNC WebSocket 反代
//
// 浏览器 ←(同源 ws)→ 本服务 ←(wss + access_token)→ 沙箱 websockify
// 令牌只在服务端拼接，前端不接触；同时规避跨站 iframe 的第三方 cookie 问题。
import { defineWebSocketHandler } from "h3"
import type { Peer, Message } from "crossws"
import { getSession } from "../../../services/agent/session"
import { sandboxes } from "../../../services/sandbox/manager"
import { websockifyUrl } from "../../../services/sandbox/urls"

/** 每个 peer 一条上游连接；open 前到达的帧先排队 */
interface Bridge {
  upstream: WebSocket
  queue: Array<Uint8Array | string>
  upstreamOpen: boolean
}
const bridges = new WeakMap<object, Bridge>()

/** 从请求路径提取会话 id：/api/session/<id>/vnc */
function sessionIdFromUrl(url: string | undefined | null): string | null {
  const m = (url ?? "").match(/\/api\/session\/([^/]+)\/vnc/)
  return m ? (m[1] ?? null) : null
}

export default defineWebSocketHandler({
  open(peer) {
    const sid = sessionIdFromUrl(peer.request?.url)
    const session = sid ? getSession(sid) : undefined
    const sb = session ? sandboxes.get(session.state.sandboxID) : undefined
    if (!sb) {
      peer.send(JSON.stringify({ error: "会话或沙箱不存在" }))
      peer.close()
      return
    }

    const upstream = new WebSocket(websockifyUrl(sb))
    upstream.binaryType = "arraybuffer"
    const bridge: Bridge = { upstream, queue: [], upstreamOpen: false }
    bridges.set(peer as unknown as object, bridge)

    upstream.addEventListener("open", () => {
      bridge.upstreamOpen = true
      for (const chunk of bridge.queue) upstream.send(chunk)
      bridge.queue.length = 0
    })
    upstream.addEventListener("message", (e) => {
      // 上游 → 浏览器：二进制帧（RFB）原样转发
      const d = e.data as ArrayBuffer | string
      peer.send(typeof d === "string" ? d : new Uint8Array(d))
    })
    upstream.addEventListener("close", () => peer.close())
    upstream.addEventListener("error", () => peer.close())
  },

  message(_peer: Peer, message: Message) {
    const bridge = bridges.get(_peer as unknown as object)
    if (!bridge) return
    // 浏览器 → 上游：RFB 帧用二进制，控制帧用文本
    const isText = typeof message.rawData === "string"
    const data = isText ? (message.rawData as string) : message.uint8Array()
    if (bridge.upstreamOpen) {
      bridge.upstream.send(data)
    } else {
      bridge.queue.push(data)
    }
  },

  close(peer) {
    const bridge = bridges.get(peer as unknown as object)
    try {
      bridge?.upstream.close()
    } catch {
      /* ignore */
    }
    bridges.delete(peer as unknown as object)
  },

  error(peer) {
    const bridge = bridges.get(peer as unknown as object)
    try {
      bridge?.upstream.close()
    } catch {
      /* ignore */
    }
    bridges.delete(peer as unknown as object)
  },
})
