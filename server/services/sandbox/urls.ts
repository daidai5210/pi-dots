// server/services/sandbox/urls.ts — 双 key URL 拼接（唯一真相源）
//
// 鉴权结构（实测）：
//   外层 kbox 网关 (istio-envoy)：?access_token=<envdAccessToken>（每沙箱唯一）
//   容器内 sandbox-proxy.js：路径首段必须是 /<ACCESS_KEY>
//     noVNC  http://host:6080/<KEY>/          → 302 到 vnc.html，path 指向 /<KEY>/websockify
//            ws://host:6080/<KEY>/websockify  → 唯一控制通道
//     CDP    http://host:9222/<KEY>/json/version
//     MCP    http://host:8931/<KEY>/mcp
//   两者必须同时带，缺一即 403。

export interface SandboxUrls {
  mcpUrl: string // POST /<KEY>/mcp?access_token=<T>   streamable HTTP
  cdpHttpUrl: string // GET  /<KEY>/json/version?access_token=<T>
  envdUrl: string // GET  /files?path=…（鉴权头 X-Access-Token）
  novncUrl: string // GET  /<KEY>/?access_token=<T>  → 302 vnc.html（autoconnect）
  websockifyUrl: string // WSS  /<KEY>/websockify?access_token=<T>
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
  const wsPath = `${k}/websockify?access_token=${t}`
  return {
    mcpUrl: `${host(p.ports.mcp, p)}/${k}/mcp?access_token=${t}`,
    cdpHttpUrl: `${host(p.ports.cdp, p)}/${k}/json/version?access_token=${t}`,
    envdUrl: `${host(p.ports.envd, p)}`,
    novncUrl: `${host(p.ports.novnc, p)}/vnc.html?autoconnect=true&path=${encodeURIComponent(wsPath)}&access_token=${t}`,
    websockifyUrl: `wss://${p.ports.novnc}-${p.sandboxID}.${p.domain}/${k}/websockify?access_token=${t}`,
  }
}

/** 从句柄重建 websockify 上游地址（WS 反代用） */
export function websockifyUrl(h: {
  sandboxID: string
  domain: string
  accessKey: string
  envdAccessToken: string
}): string {
  return `wss://${DEFAULT_PORTS.novnc}-${h.sandboxID}.${h.domain}/${h.accessKey}/websockify?access_token=${h.envdAccessToken}`
}
