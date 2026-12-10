// shared/types.ts — 前后端共享类型（Nuxt #shared 自动可用）

// ---------- 沙箱 ----------

export type SandboxState = "creating" | "running" | "expired" | "dead" | "error";

/** 暴露给前端的沙箱信息（令牌仅 noVNC iframe URL 必需，其余服务端持有） */
export interface SandboxPublic {
  sandboxID: string;
  domain: string;
  state: SandboxState;
  startedAt: string;
  endAt: string;
  timeoutSec: number;
  novncUrl: string;
  lastError?: string;
}

/** 服务端完整句柄 */
export interface SandboxHandle extends SandboxPublic {
  envdAccessToken: string;
  accessKey: string;
  mcpUrl: string;
  cdpHttpUrl: string;
  envdUrl: string;
  sessionId?: string;
  lastActivityAt: number;
}

// ---------- 会话 / 消息 ----------

export type TakeoverMode = "shared" | "human";
export type AgentState = "idle" | "running" | "paused" | "error";

export interface ToolCallRecord {
  name: string;
  args: unknown;
  ok: boolean;
  text: string;
  images: string[]; // data URLs
  durationMs: number;
  ts: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "tool" | "human" | "system";
  text: string;
  ts: number;
  /** 模型思考过程（流式累积） */
  thinking?: string;
  /** 思考是否进行中（驱动动画） */
  thinkingActive?: boolean;
  tool?: ToolCallRecord;
}

export interface SessionState {
  id: string;
  title: string;
  sandboxID: string;
  mode: TakeoverMode;
  agentState: AgentState;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

// ---------- SSE 事件 ----------

export type StreamEvent =
  | { type: "assistant_delta"; text: string }
  | { type: "thinking_delta"; text: string }
  | { type: "tool_call"; callId: string; name: string; args: unknown }
  | {
      type: "tool_result";
      callId: string;
      name: string;
      ok: boolean;
      text: string;
      images: string[];
      durationMs: number;
    }
  | { type: "human_input"; summary: string }
  | { type: "agent_state"; state: AgentState }
  | { type: "takeover"; mode: TakeoverMode }
  | { type: "sandbox_status"; sandbox: SandboxPublic }
  | { type: "agent_end"; reason: "completed" | "interrupted" | "error"; error?: string }
  | { type: "error"; message: string };

// ---------- 设置 ----------

export type LlmProvider = "anthropic" | "openai" | "google" | "openai-compatible";

export interface AppSettings {
  llm: {
    provider: LlmProvider;
    baseUrl: string;
    apiKey: string;
    model: string;
    maxTokens: number;
  };
  kbox: {
    apiBase: string;
    apiKey: string;
    templateId: string;
    accessKey: string;
    timeoutSec: number;
  };
  agent: {
    maxTurns: number;
    systemPromptExtra: string;
  };
}
