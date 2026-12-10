// server/services/sandbox/kbox.ts — kbox 平台 REST 客户端
export interface KboxCreateResult {
  sandboxID: string
  envdAccessToken: string
  trafficAccessToken: string
  domain: string
  startedAt: string
  endAt: string
  timeout: number
  state: string
  customPorts: number[]
  cpuCount: number
  memoryMB: number
  diskSizeMB: number
  envdVersion: string
}

export class KboxError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(`kbox API ${status}: ${message}`)
  }
}

export class KboxClient {
  constructor(
    private apiBase: string,
    private apiKey: string,
    private templateId: string,
    private timeoutSec: number,
  ) {}

  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.apiBase}${path}`, {
      method,
      headers: {
        "X-API-Key": this.apiKey,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    if (!res.ok) throw new KboxError(res.status, text.slice(0, 500))
    return text ? (JSON.parse(text) as T) : (undefined as T)
  }

  createSandbox(): Promise<KboxCreateResult> {
    return this.req<KboxCreateResult>("POST", "/sandboxes", {
      templateID: this.templateId,
      timeout: this.timeoutSec,
      allowInternetAccess: true,
    })
  }

  getSandbox(id: string): Promise<KboxCreateResult & { state: string; endAt: string }> {
    return this.req("GET", `/sandboxes/${id}`)
  }

  async destroySandbox(id: string): Promise<void> {
    // DELETE 若平台不支持则忽略失败（沙箱本身有超时自动回收）
    try {
      await this.req("DELETE", `/sandboxes/${id}`)
    } catch (e) {
      if (e instanceof KboxError && e.status !== 404 && e.status !== 405) throw e
    }
  }
}
