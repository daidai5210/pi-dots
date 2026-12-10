<template>
  <div class="overlay" @click.self="$emit('close')">
    <div class="dialog">
      <h2>设置</h2>

      <section>
        <h3>LLM</h3>
        <label>Provider
          <select v-model="form.llm.provider">
            <option value="openai-compatible">openai-compatible</option>
            <option value="anthropic">anthropic</option>
            <option value="openai">openai</option>
            <option value="google">google</option>
          </select>
        </label>
        <label>Base URL <input v-model="form.llm.baseUrl" placeholder="http://host:port/v1" /></label>
        <label>API Key <input v-model="form.llm.apiKey" type="password" placeholder="sk-…" /></label>
        <label>Model <input v-model="form.llm.model" /></label>
      </section>

      <section>
        <h3>kbox 沙箱</h3>
        <label>API Base <input v-model="form.kbox.apiBase" /></label>
        <label>API Key <input v-model="form.kbox.apiKey" type="password" /></label>
        <label>Template ID <input v-model="form.kbox.templateId" /></label>
        <label>ACCESS_KEY <input v-model="form.kbox.accessKey" /></label>
        <label>超时(秒) <input v-model.number="form.kbox.timeoutSec" type="number" /></label>
      </section>

      <section>
        <h3>Agent</h3>
        <label>Max Turns <input v-model.number="form.agent.maxTurns" type="number" /></label>
        <label>附加提示词 <textarea v-model="form.agent.systemPromptExtra" rows="3" /></label>
      </section>

      <div class="actions">
        <button class="btn" @click="$emit('close')">取消</button>
        <button class="btn primary" @click="save">保存</button>
      </div>
      <p v-if="msg" class="msg">{{ msg }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AppSettings } from "~~/shared/types"
const emit = defineEmits<{ close: [] }>()
const form = ref<AppSettings>({
  llm: { provider: "openai-compatible", baseUrl: "", apiKey: "", model: "", maxTokens: 32000 },
  kbox: { apiBase: "", apiKey: "", templateId: "", accessKey: "", timeoutSec: 3600 },
  agent: { maxTurns: 40, systemPromptExtra: "" },
})
const msg = ref("")

onMounted(async () => {
  const res = await $fetch<{ settings: AppSettings }>("/api/settings")
  form.value = res.settings
})

async function save() {
  try {
    await $fetch("/api/settings", { method: "PUT", body: form.value })
    msg.value = "已保存 ✓"
    setTimeout(() => emit("close"), 600)
  } catch (e: unknown) {
    msg.value = "保存失败: " + (e instanceof Error ? e.message : String(e))
  }
}
</script>

<style scoped>
.overlay {
  position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6);
  display: flex; align-items: center; justify-content: center; z-index: 50;
}
.dialog {
  width: 520px; max-height: 86vh; overflow-y: auto;
  background: var(--panel); border: 1px solid var(--border);
  border-radius: 14px; padding: 22px;
}
h2 { font-size: 18px; margin-bottom: 14px; }
h3 { font-size: 13px; color: var(--muted); margin: 14px 0 8px; }
label { display: block; margin-bottom: 8px; font-size: 12px; color: var(--muted); }
input, select, textarea {
  display: block; width: 100%; margin-top: 4px; padding: 8px 10px;
  border-radius: 8px; border: 1px solid var(--border);
  background: var(--bg); color: var(--text); outline: none;
}
.actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
.msg { margin-top: 10px; font-size: 12px; color: var(--green); }
</style>
