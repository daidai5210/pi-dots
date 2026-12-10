<template>
  <div class="app">
    <header class="topbar">
      <div class="brand">
        <span class="dot-logo">☁</span>
        <strong>金山云 Agentkit自定义沙箱镜像实战演练</strong>
      </div>
      <div class="topbar-right">
        <StatusDot :state="sandbox?.state" />
        <button class="btn ghost" @click="showSettings = true">⚙ 设置</button>
        <button class="btn primary" :disabled="creating" @click="createSession">
          {{ creating ? "创建中…" : "＋ 新建沙箱" }}
        </button>
      </div>
    </header>

    <main class="layout">
      <!-- 左：对话 -->
      <section class="pane chat-pane">
        <ChatPanel :session="session" :busy="busy" @send="sendMessage" @stop="stopAgent" />
      </section>

      <!-- 右：浏览器画面（上）+ 调用轨迹（下） -->
      <section class="pane live-pane">
        <SandboxView :sandbox="sandbox" :session-id="session?.id ?? null" :view-only="false" />
        <ToolTimeline :messages="session?.messages ?? []" />
      </section>
    </main>

    <SettingsDialog v-if="showSettings" @close="showSettings = false" />
  </div>
</template>

<script setup lang="ts">
import type { SessionState, SandboxPublic, StreamEvent, ToolCallRecord, ChatMessage } from "~~/shared/types"

useHead({ title: "金山云 Agentkit自定义沙箱镜像实战演练" })

const showSettings = ref(false)
const creating = ref(false)
const busy = ref(false)

const session = ref<SessionState | null>(null)
const sandbox = ref<SandboxPublic | null>(null)

// ---------- 创建会话 ----------
async function createSession() {
  creating.value = true
  try {
    const res = await $fetch<{ session: SessionState; sandbox: SandboxPublic }>("/api/sandbox", {
      method: "POST",
      body: {},
    })
    session.value = res.session
    sandbox.value = res.sandbox
    subscribeEvents(res.session.id)
  } catch (e: unknown) {
    alert("创建失败: " + (e instanceof Error ? e.message : String(e)))
  } finally {
    creating.value = false
  }
}

// ---------- 对话 ----------
let es: EventSource | null = null

function subscribeEvents(sessionId: string) {
  es?.close()
  es = new EventSource(`/api/session/${sessionId}/events`)
  es.onmessage = (m) => {
    const e = JSON.parse(m.data) as StreamEvent
    handleEvent(e)
  }
}

/** 当前流式中的 assistant 消息（文本/思考共用一条）；须持有响应式代理 */
let streamMsg: ChatMessage | null = null

function getStreamMsg(s: SessionState): ChatMessage {
  if (streamMsg && s.messages.includes(streamMsg)) return streamMsg
  s.messages.push({ id: crypto.randomUUID(), role: "assistant", text: "", ts: Date.now(), thinking: "", thinkingActive: true })
  streamMsg = s.messages[s.messages.length - 1] ?? null
  return streamMsg!
}

function handleEvent(e: StreamEvent) {
  const s = session.value
  if (!s) return
  switch (e.type) {
    case "thinking_delta": {
      const m = getStreamMsg(s)
      m.thinking = (m.thinking ?? "") + e.text
      m.thinkingActive = true
      break
    }
    case "assistant_delta": {
      const m = getStreamMsg(s)
      m.thinkingActive = false
      m.text += e.text
      break
    }
    case "tool_call":
      if (streamMsg) streamMsg.thinkingActive = false
      streamMsg = null // 工具调用后新一轮文本独立成条
      s.messages.push({
        id: e.callId,
        role: "tool",
        text: e.name,
        ts: Date.now(),
        tool: { name: e.name, args: e.args, ok: true, text: "", images: [], durationMs: 0, ts: Date.now() },
      })
      break
    case "tool_result": {
      const idx = s.messages.findIndex((m) => m.id === e.callId)
      const rec: ToolCallRecord = {
        name: e.name, args: undefined, ok: e.ok,
        text: e.text, images: e.images, durationMs: e.durationMs, ts: Date.now(),
      }
      if (idx >= 0) {
        const old = s.messages[idx]
        if (old) s.messages[idx] = { id: old.id, role: old.role, text: e.text, ts: old.ts, tool: rec }
      } else {
        s.messages.push({ id: e.callId, role: "tool", text: e.text, ts: Date.now(), tool: rec })
      }
      break
    }
    case "human_input":
      s.messages.push({ id: crypto.randomUUID(), role: "human", text: e.summary, ts: Date.now() })
      break
    case "agent_state":
      s.agentState = e.state
      busy.value = e.state === "running"
      break
    case "takeover":
      s.mode = e.mode
      break
    case "sandbox_status":
      sandbox.value = e.sandbox
      break
    case "agent_end":
      busy.value = false
      if (streamMsg) streamMsg.thinkingActive = false
      streamMsg = null
      if (e.reason === "error") {
        s.messages.push({ id: crypto.randomUUID(), role: "system", text: `出错: ${e.error ?? "未知"}`, ts: Date.now() })
      }
      break
    case "error":
      s.messages.push({ id: crypto.randomUUID(), role: "system", text: e.message, ts: Date.now() })
      break
  }
}

async function sendMessage(text: string) {
  const s = session.value
  if (!s || busy.value) return
  // 用户消息立即上屏
  s.messages.push({ id: crypto.randomUUID(), role: "user", text, ts: Date.now() })
  streamMsg = null
  busy.value = true
  try {
    await $fetch(`/api/session/${s.id}/chat`, { method: "POST", body: { message: text } })
  } catch (e: unknown) {
    busy.value = false
    s.messages.push({
      id: crypto.randomUUID(), role: "system",
      text: "发送失败: " + (e instanceof Error ? e.message : String(e)), ts: Date.now(),
    })
  }
}

async function stopAgent() {
  if (!session.value) return
  await $fetch(`/api/session/${session.value.id}/stop`, { method: "POST" })
  busy.value = false
}

onUnmounted(() => es?.close())
</script>

<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  --bg: #0f1115; --panel: #171a21; --border: #262b36;
  --text: #e6e9ef; --muted: #8b93a5; --accent: #4f8cff; --green: #34c98e; --red: #f2555a;
}
html, body, #__nuxt { height: 100%; }
body {
  background: var(--bg); color: var(--text);
  font-family: -apple-system, "PingFang SC", "Segoe UI", sans-serif; font-size: 14px;
}
.app { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }
.topbar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 16px; border-bottom: 1px solid var(--border); background: var(--panel);
}
.brand { display: flex; align-items: center; gap: 8px; }
.dot-logo { color: var(--accent); }
.topbar-right { display: flex; align-items: center; gap: 10px; }
.btn {
  padding: 6px 14px; border-radius: 8px; border: 1px solid var(--border);
  background: var(--panel); color: var(--text); cursor: pointer; font-size: 13px;
}
.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn.ghost { background: transparent; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.layout { display: flex; flex: 1; min-height: 0; }
.pane { display: flex; flex-direction: column; min-width: 0; }
.chat-pane { flex: 1.05; border-right: 1px solid var(--border); }
.live-pane { flex: 1; }
</style>
