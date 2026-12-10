// app/composables/useMarkdown.ts — 消息渲染：markdown → 安全 HTML
import { marked } from "marked"
import DOMPurify from "dompurify"

marked.setOptions({ breaks: true, gfm: true })

export function useMarkdown() {
  /**
   * 流式文本也实时渲染（每次增量到达都重渲染整段）。
   * 中文/标点紧邻 ** 时 CommonMark 判定强调定界符"不左倾"从而不渲染，
   * 逐对处理：开定界符前补空格、闭定界符后补空格。
   */
  function normalizeCjkEmphasis(src: string): string {
    return src.replace(/\*\*([^*]+)\*\*/g, (m: string, _inner: string, offset: number, whole: string) => {
      let out = m
      const before = whole[offset - 1]
      const after = whole[offset + m.length]
      const cjk = /[一-鿿　-〿＀-￯]/
      if (before && cjk.test(before)) out = " " + out
      if (after && cjk.test(after)) out = out + " "
      return out
    })
  }

  function renderMd(src: string): string {
    if (!src) return ""
    // SSR 防护：DOMPurify 需要 window，服务端直接转义
    if (typeof window === "undefined") return escapeHtml(src)
    const raw = marked.parse(normalizeCjkEmphasis(src), { async: false }) as string
    return DOMPurify.sanitize(raw, {
      ALLOWED_TAGS: [
        "p", "br", "strong", "em", "del", "code", "pre",
        "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "a", "hr", "table", "thead", "tbody", "tr", "th", "td",
      ],
      ALLOWED_ATTR: ["href", "title", "target", "rel"],
    })
  }

  /** 纯文本工具输出等场景 */
  function escapeHtml(src: string): string {
    return src.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  }

  return { renderMd, escapeHtml }
}
