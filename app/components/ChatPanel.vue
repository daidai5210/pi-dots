<template>
  <div class="chat">
    <div class="chat-head">
      <div>
        <strong>{{ session?.title ?? "未连接" }}</strong>
        <span v-if="session" class="muted">{{ session.messages.length }} 条消息</span>
      </div>
      <div v-if="busy" class="working">● Agent 执行中…</div>
    </div>

    <div ref="scroller" class="messages">
      <div v-if="!session" class="empty">
        <p>点击右上角「＋ 新建沙箱」开始</p>
        <p class="muted">创建后 Agent 即可操作沙箱中的 Chromium 浏览器</p>
      </div>

      <template v-for="m in session?.messages ?? []" :key="m.id">
        <!-- 用户 -->
        <div v-if="m.role === 'user'" class="row user">
          <div class="bubble" v-html="renderMd(m.text)"></div>
        </div>

        <!-- Agent 文本（含思考过程） -->
        <div v-else-if="m.role === 'assistant'" class="row assistant">
          <div class="bubble-wrap">
            <!-- 思考过程：头部动画 + 实时流式正文 -->
            <div v-if="m.thinkingActive || (m.thinking && m.thinking.trim())" class="thinking" :class="{ active: m.thinkingActive }">
              <div class="thinking-head">
                <span class="think-icon">
                  <span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span>
                </span>
                <span class="think-label">{{ m.thinkingActive ? "思考中…" : "思考过程" }}</span>
              </div>
              <div class="thinking-body" v-html="renderMd(m.thinking ?? '')"></div>
            </div>
            <div v-if="m.text" class="bubble" v-html="renderMd(m.text)"></div>
            <span v-else-if="m.thinkingActive" class="typing-cursor"></span>
          </div>
        </div>

        <!-- 工具调用：默认折叠为一行图标 -->
        <div v-else-if="m.role === 'tool' && m.tool" class="row tool">
          <details class="tool-fold">
            <summary class="tool-line">
              <span class="tool-icon" :class="m.tool.ok ? 'ok' : 'fail'">{{ toolIcon(m.tool.name) }}</span>
              <span class="tool-name">{{ shortName(m.tool.name) }}</span>
              <span class="tool-badge">{{ m.tool.ok ? "成功" : "失败" }}</span>
              <span class="chev">›</span>
            </summary>
            <div class="tool-detail">
              <pre class="tool-text">{{ m.tool.text }}</pre>
              <img v-for="(img, i) in m.tool.images" :key="i" :src="img" class="tool-img" />
            </div>
          </details>
        </div>

        <!-- 人工操作记录 -->
        <div v-else-if="m.role === 'human'" class="row human">
          <div class="bubble">✋ {{ m.text }}</div>
        </div>

        <!-- 系统提示 -->
        <div v-else class="row system">
          <div class="sys-text">{{ m.text }}</div>
        </div>
      </template>
    </div>

    <form class="inputbar" @submit.prevent="onSubmit">
      <input
        v-model="draft"
        :disabled="!session || busy"
        :placeholder="busy ? 'Agent 执行中…' : '告诉 Agent 要做什么，例如：打开金山云官网并截图'"
      />
      <button type="button" class="btn" :disabled="!busy" @click="$emit('stop')">停止</button>
      <button type="submit" class="btn primary" :disabled="!session || busy || !draft.trim()">发送</button>
    </form>
  </div>
</template>

<script setup lang="ts">
import type { SessionState } from "~~/shared/types"

const props = defineProps<{ session: SessionState | null; busy: boolean }>()
const emit = defineEmits<{ send: [text: string]; stop: [] }>()

const { renderMd } = useMarkdown()
const draft = ref("")
const scroller = ref<HTMLElement | null>(null)

function onSubmit() {
  const t = draft.value.trim()
  if (!t) return
  draft.value = ""
  emit("send", t)
}

const ICONS: Record<string, string> = {
  navigate: "🌐", snapshot: "👁", screenshot: "📷", click: "👆",
  type: "⌨", press: "⏎", select: "▾", tab: "🗂", wait: "⏳",
  resize: "⤡", console: "🖥", network: "📡", pdf: "📄", install: "📦",
}
function toolIcon(name: string): string {
  const key = name.replace(/^browser_/, "")
  return ICONS[key] ?? "🔧"
}
function shortName(name: string): string {
  return name.replace(/^browser_/, "")
}

watch(
  () => props.session?.messages.length,
  () => nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: "smooth" })),
)
</script>

<style scoped>
.chat { display: flex; flex-direction: column; height: 100%; }
.chat-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: 12px 16px; border-bottom: 1px solid var(--border);
}
.muted { color: var(--muted); font-size: 12px; margin-left: 8px; }
.working { color: var(--green); font-size: 12px; animation: blink 1.2s infinite; }
@keyframes blink { 50% { opacity: 0.35; } }
.messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.empty { margin: auto; text-align: center; line-height: 2; }
.row { display: flex; }
.row.user { justify-content: flex-end; }
.row.system { justify-content: center; }
.bubble {
  max-width: 82%; padding: 10px 14px; border-radius: 12px;
  word-break: break-word; line-height: 1.6; font-size: 14px;
}
.bubble-wrap { max-width: 82%; display: flex; flex-direction: column; gap: 8px; }
.row.user .bubble {
  background: var(--accent); color: #fff; border-bottom-right-radius: 4px;
}
.row.user .bubble :deep(p) { margin: 0 0 6px; }
.row.user .bubble :deep(p:last-child) { margin-bottom: 0; }
.row.user .bubble :deep(strong) { color: #fff; }
.bubble {
  background: var(--panel); border: 1px solid var(--border); border-bottom-left-radius: 4px;
}
.bubble :deep(p) { margin: 0 0 8px; }
.bubble :deep(p:last-child) { margin-bottom: 0; }
.bubble :deep(ul), .bubble :deep(ol) { margin: 4px 0 8px; padding-left: 20px; }
.bubble :deep(li) { margin: 2px 0; }
.bubble :deep(code) {
  background: rgba(255,255,255,0.08); padding: 1px 5px; border-radius: 4px;
  font-family: ui-monospace, monospace; font-size: 12.5px;
}
.bubble :deep(pre) {
  background: rgba(0,0,0,0.35); padding: 10px 12px; border-radius: 8px;
  overflow-x: auto; margin: 8px 0;
}
.bubble :deep(pre code) { background: none; padding: 0; }
.bubble :deep(a) { color: var(--accent); }
.bubble :deep(h1), .bubble :deep(h2), .bubble :deep(h3) { margin: 10px 0 6px; font-size: 15px; }
.bubble :deep(hr) { border: none; border-top: 1px solid var(--border); margin: 10px 0; }
.bubble :deep(blockquote) {
  border-left: 3px solid var(--accent); margin: 8px 0; padding: 2px 12px;
  color: var(--muted);
}

/* ---- 思考过程 ---- */
.thinking {
  border: 1px solid var(--border); border-radius: 10px;
  background: rgba(79, 140, 255, 0.06); overflow: hidden;
}
.thinking-head {
  display: flex; align-items: center; gap: 8px;
  padding: 7px 12px; font-size: 12px; color: var(--muted);
}
.think-icon { display: inline-flex; gap: 3px; }
.think-icon .dot {
  width: 5px; height: 5px; border-radius: 50%; background: var(--accent);
  opacity: 0.4; animation: thinkPulse 1.2s infinite;
}
.think-icon .d2 { animation-delay: 0.2s; }
.think-icon .d3 { animation-delay: 0.4s; }
@keyframes thinkPulse {
  0%, 100% { opacity: 0.3; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.15); }
}
.thinking.active .think-label { color: var(--accent); }
.thinking-body {
  padding: 0 12px 10px; font-size: 12.5px; color: var(--muted);
  line-height: 1.6; white-space: pre-wrap;
}
.thinking-body :deep(p) { margin: 0 0 6px; }

/* 流式光标 */
.typing-cursor {
  display: inline-block; width: 2px; height: 15px; background: var(--accent);
  animation: cursorBlink 0.9s step-end infinite; vertical-align: text-bottom;
}
@keyframes cursorBlink { 50% { opacity: 0; } }

/* ---- 工具调用折叠 ---- */
.tool-fold {
  width: 100%; border: 1px solid var(--border); border-radius: 10px;
  background: var(--panel); overflow: hidden;
}
.tool-line {
  display: flex; align-items: center; gap: 8px;
  padding: 7px 12px; cursor: pointer; list-style: none; font-size: 12.5px;
}
.tool-line::-webkit-details-marker { display: none; }
.tool-icon { font-size: 14px; }
.tool-icon.ok { filter: none; }
.tool-icon.fail { filter: grayscale(1) brightness(0.8); }
.tool-name { font-family: ui-monospace, monospace; color: var(--text); }
.tool-badge {
  font-size: 11px; color: var(--muted);
  border: 1px solid var(--border); border-radius: 99px; padding: 0 8px;
}
.chev {
  margin-left: auto; color: var(--muted); transition: transform 0.2s;
}
.tool-fold[open] .chev { transform: rotate(90deg); }
.tool-detail {
  border-top: 1px solid var(--border); padding: 10px 12px;
}
.tool-text {
  max-height: 220px; overflow: auto; font-size: 12px;
  white-space: pre-wrap; word-break: break-all; color: var(--muted);
}
.tool-img { margin-top: 8px; max-width: 100%; border-radius: 8px; border: 1px solid var(--border); }

.row.human .bubble { background: #2a2410; border: 1px solid #5c4b16; color: #f5d67b; }
.sys-text { color: var(--muted); font-size: 12px; text-align: center; }
.inputbar { display: flex; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--border); }
.inputbar input {
  flex: 1; padding: 10px 12px; border-radius: 10px;
  border: 1px solid var(--border); background: var(--panel); color: var(--text); outline: none;
}
</style>
