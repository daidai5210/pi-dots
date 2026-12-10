<template>
  <div class="timeline">
    <div class="tl-head">Agent 执行轨迹</div>
    <div class="tl-body">
      <div v-if="calls.length === 0" class="muted">暂无工具调用</div>
      <details v-for="c in calls" :key="c.ts + c.name" class="tl-item">
        <summary>
          <span :class="c.ok ? 'ok' : 'fail'">{{ c.ok ? "✓" : "✕" }}</span>
          <span class="tl-name">{{ c.name }}</span>
          <span class="tl-time">{{ new Date(c.ts).toLocaleTimeString("zh-CN") }}</span>
        </summary>
        <pre class="tl-detail">{{ c.text || "(无输出)" }}</pre>
        <img v-for="(img, i) in c.images" :key="i" :src="img" class="tl-img" />
      </details>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ChatMessage } from "~~/shared/types"
const props = defineProps<{ messages: ChatMessage[] }>()
const calls = computed(() =>
  props.messages.filter((m) => m.tool).map((m) => m.tool!).slice(-30).reverse(),
)
</script>

<style scoped>
.timeline {
  flex: 1; min-height: 0; display: flex; flex-direction: column;
  border-top: 1px solid var(--border); background: var(--panel);
}
.tl-head { padding: 8px 16px; font-size: 12px; color: var(--muted); border-bottom: 1px solid var(--border); }
.tl-body { flex: 1; overflow-y: auto; padding: 8px 12px; }
.muted { color: var(--muted); font-size: 12px; padding: 8px 4px; }
.tl-item { margin-bottom: 6px; border: 1px solid var(--border); border-radius: 8px; padding: 6px 10px; }
summary { cursor: pointer; display: flex; gap: 8px; align-items: center; font-size: 12px; }
.ok { color: var(--green); }
.fail { color: var(--red); }
.tl-name { font-family: ui-monospace, monospace; }
.tl-time { margin-left: auto; color: var(--muted); }
.tl-detail {
  margin-top: 6px; max-height: 140px; overflow: auto; font-size: 11px;
  white-space: pre-wrap; word-break: break-all; color: var(--muted);
}
.tl-img { margin-top: 6px; max-width: 100%; border-radius: 6px; }
</style>
