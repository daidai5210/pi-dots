// app/types/novnc.d.ts — @novnc/novnc 无官方类型，声明最小面
declare module "@novnc/novnc" {
  interface RfbCredentials {
    username?: string
    password?: string
  }
  interface RfbOptions {
    shared?: boolean
    credentials?: RfbCredentials
    repeaterID?: string
    wsProtocols?: string[]
  }
  export default class RFB {
    constructor(
      target: HTMLElement,
      urlOrChannel: string | WebSocket,
      options?: RfbOptions,
    )
    viewOnly: boolean
    scaleViewport: boolean
    resizeSession: boolean
    clipViewport: boolean
    showDotCursor: boolean
    background: string
    focusOnClick: boolean
    keyboard: { grab(): void; ungrab(): void }
    disconnect(): void
    addEventListener(type: string, listener: (e: unknown) => void): void
    removeEventListener(type: string, listener: (e: unknown) => void): void
  }
}
