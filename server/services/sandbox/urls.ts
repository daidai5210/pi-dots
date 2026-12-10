// server/services/sandbox/urls.ts — 双 key URL 拼接（唯一真相源）
//
// 鉴权结构（实测）：
//   外层 kbox 网关 (istio-envoy)：?access_token=<envdAccessToken>（每沙箱唯一）
//   容器内 cdp-auth.js / mcp-auth.js：/<ACCESS_KEY> 路径段 或 ?key=<ACCESS_KEY>（镜像内置固定值）
//   两者必须同时带，缺一即 403。

export interface SandboxUrls {
  mcpUrl: string // POST /<KEY>/mcp?access_token=<T>   streamable HTTP
  cdpHttpUrl: string // GET  /<KEY>/json/version?access_token=<T>
  envdUrl: string // GET  /files?path=…（鉴权头 X-Access-Token）
  novncUrl: string // GET  /vnc.html?autoconnect=true&access_token=<T>
  websockifyUrl: string // WSS  /websockify?access_token=<T>
}

export interface UrlParts {
  sandboxID: string
  domain: string
  accessKey: string
  envdAccessToken: string
  ports: { novnc: number; cdp: number; mcp: number; envd: number }
}

export const DEFAULT_PORTS = { novnc: 6080, cdp: 9222, mcp: 8931, envd: 49983 }

function host(port: number, p: UrlParts): string {
  return `https://${port}-${p.sandboxID}.${p.domain}`
}

export function buildUrls(p: UrlParts): SandboxUrls {
  const { accessKey: k, envdAccessToken: t } = p
  // noVNC 的 path 参数直接拼进 WS URL：跨站 iframe 场景下浏览器拦截第三方 cookie，
  // WS 必须自带 access_token query（实测真 query 可连，cookie 依赖会被拦）
  const wsPath = `websockify?access_token=${t}`
  return {
    mcpUrl: `${host(p.ports.mcp, p)}/${k}/mcp?access_token=${t}`,
    cdpHttpUrl: `${host(p.ports.cdp, p)}/${k}/json/version?access_token=${t}`,
    envdUrl: `${host(p.ports.envd, p)}`,
    novncUrl: `${host(p.ports.novnc, p)}/vnc.html?autoconnect=true&path=${encodeURIComponent(wsPath)}&access_token=${t}`,
    websockifyUrl: `wss://${p.ports.novnc}-${p.sandboxID}.${p.domain}/websockify?access_token=${t}`,
  }
}

/** 从句柄重建 websockify 上游地址（WS 反代用） */
export function websockifyUrl(h: {
  sandboxID: string
  domain: string
  envdAccessToken: string
}): string {
  return `wss://${DEFAULT_PORTS.novnc}-${h.sandboxID}.${h.domain}/websockify?access_token=${h.envdAccessToken}`
}
