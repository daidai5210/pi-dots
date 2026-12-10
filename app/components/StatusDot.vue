<template>
  <span class="sd" :class="state ?? 'none'">
    <span class="sd-dot"></span>
    {{ label }}
  </span>
</template>

<script setup lang="ts">
const props = defineProps<{ state?: "creating" | "running" | "expired" | "dead" | "error" | undefined }>()
const label = computed(() => {
  switch (props.state) {
    case "running": return "沙箱运行中"
    case "creating": return "创建中"
    case "expired": return "已过期"
    case "dead": return "已销毁"
    case "error": return "异常"
    default: return "无沙箱"
  }
})
</script>

<style scoped>
.sd { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--muted); }
.sd-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
.running .sd-dot { background: var(--green); }
.creating .sd-dot { background: #f5d67b; animation: blink 1s infinite; }
.expired .sd-dot, .dead .sd-dot, .error .sd-dot { background: var(--red); }
@keyframes blink { 50% { opacity: 0.3; } }
</style>
