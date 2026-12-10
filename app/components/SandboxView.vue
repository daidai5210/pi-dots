<template>
  <div class="sandbox-view">
    <div class="sv-head">
      <strong>浏览器实时画面</strong>
      <div class="sv-status">
        <span class="sv-dot" :class="connState"></span>
        <span class="muted">{{ connLabel }}</span>
        <a v-if="sandbox" class="muted" :href="sandbox.novncUrl" target="_blank" rel="noopener">
          独立打开 ↗
        </a>
      </div>
    </div>
    <div class="sv-frame">
      <!-- 方案 A：自绘 noVNC 面板（RFB 直连同源 WS 反代，无 iframe、token 不出服务端） -->
      <div v-show="sandbox" ref="screenEl" class="sv-screen"></div>
      <div v-if="!sandbox" class="placeholder">
        <p>尚未创建沙箱</p>
        <p class="muted">创建后此处实时显示沙箱内 Chromium 桌面</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SandboxPublic } from "~~/shared/types"
// @novnc/novnc 模块顶层访问 window，SSR 不可用 → 仅类型导入 + 运行时动态 import
import type RFB from "@novnc/novnc"

const props = defineProps<{
  sandbox: SandboxPublic | null
  sessionId: string | null
  /** human 模式下画面仍可操作（接管是协调不是锁），此值预留 viewOnly 语义 */
  viewOnly?: boolean
}>()

const screenEl = ref<HTMLElement | null>(null)
const connState = ref<"idle" | "connecting" | "connected" | "error">("idle")
const connLabel = computed(() => {
  switch (connState.value) {
    case "connecting": return "连接中…"
    case "connected": return "已连接"
    case "error": return "连接失败"
    default: return props.sandbox ? "待连接" : "无画面"
  }
})

let rfb: RFB | null = null

function wsUrl(sessionId: string): string {
  const proto = location.protocol === "https:" ? "wss:" : "ws:"
  return `${proto}//${location.host}/api/session/${sessionId}/vnc`
}

async function connect() {
  if (!screenEl.value || !props.sessionId || !props.sandbox) return
  teardown()
  connState.value = "connecting"
  try {
    const RFB = (await import("@novnc/novnc")).default
    rfb = new RFB(screenEl.value, wsUrl(props.sessionId), { shared: true })
    rfb.scaleViewport = true
    rfb.resizeSession = false
    rfb.viewOnly = props.viewOnly ?? false
    rfb.addEventListener("connect", () => {
      connState.value = "connected"
    })
    rfb.addEventListener("disconnect", () => {
      if (connState.value !== "error") connState.value = "idle"
    })
    rfb.addEventListener("securityfailure", () => {
      connState.value = "error"
    })
    rfb.addEventListener("credentialsrequired", () => {
      // 沙箱 Xvnc 使用 SecurityTypes None，理论不会触发；触发即视为配置异常
      connState.value = "error"
    })
  } catch {
    connState.value = "error"
  }
}

function teardown() {
  if (rfb) {
    try {
      rfb.disconnect()
    } catch {
      /* ignore */
    }
    rfb = null
  }
}

watch(
  () => [props.sessionId, props.sandbox?.sandboxID],
  ([sid, sbox], [oldSid, oldSbox]) => {
    if (sid && sbox && (sid !== oldSid || sbox !== oldSbox)) connect()
    if (!sid || !sbox) {
      teardown()
      connState.value = "idle"
    }
  },
)

watch(
  () => props.viewOnly,
  (v) => {
    if (rfb) rfb.viewOnly = v ?? false
  },
)

onMounted(() => {
  if (props.sessionId && props.sandbox) connect()
})
onUnmounted(teardown)
</script>

<style scoped>
.sandbox-view { display: flex; flex-direction: column; min-height: 0; flex: none; }
.sv-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 16px; border-bottom: 1px solid var(--border);
}
.sv-status { display: flex; align-items: center; gap: 10px; }
.sv-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
.sv-dot.connected { background: var(--green); }
.sv-dot.connecting { background: #f5d67b; animation: blink 1s infinite; }
.sv-dot.error { background: var(--red); }
@keyframes blink { 50% { opacity: 0.3; } }
.muted { color: var(--muted); font-size: 12px; text-decoration: none; }
/* 16:9 贴合宽度：画面无上下留黑；轨迹占下方剩余空间 */
.sv-frame {
  width: 100%; aspect-ratio: 16 / 9; background: #000;
  position: relative; flex: none;
}
.sv-screen { position: absolute; inset: 0; overflow: hidden; }
.sv-screen :deep(canvas) { display: block; }
.placeholder {
  position: absolute; inset: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 8px;
}
</style>
