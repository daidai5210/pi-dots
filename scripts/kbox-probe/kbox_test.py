import os
"""
kbox 沙箱功能验证脚本
- 通过 /json/version 拿到 webSocketDebuggerUrl（带外层网关 access_token）
- Playwright connect_over_cdp 连接沙箱内 Chromium
- 访问页面并截图
"""
import json
import ssl
import urllib.request

from playwright.sync_api import sync_playwright

SB = os.environ.get("KBOX_SANDBOX_ID", "")
DOM = "cn-beijing-6.instance.kbox.ksyun.com"
ACCESS_KEY = os.environ.get("KBOX_ACCESS_KEY", "")  # 容器内 CDP/MCP 代理的 key
GATEWAY_TOKEN = os.environ.get("KBOX_ENVD_TOKEN", "")  # envdAccessToken
CDP_BASE = f"https://9222-{SB}.{DOM}"

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

req = urllib.request.Request(
    f"{CDP_BASE}/{ACCESS_KEY}/json/version?access_token={GATEWAY_TOKEN}",
    headers={"User-Agent": "kbox-test"},
)
with urllib.request.urlopen(req, context=ctx, timeout=30) as r:
    version = json.loads(r.read())
print("[1] /json/version ->", r.status, version["Browser"])

ws = version["webSocketDebuggerUrl"]
ws_external = ws.replace("ws://", "wss://") + f"?access_token={GATEWAY_TOKEN}"
print("[2] ws ->", ws_external[:110] + "...")

with sync_playwright() as p:
    browser = p.chromium.connect_over_cdp(ws_external)
    print("[3] connected, browser version:", browser.version)
    ctxs = browser.contexts
    print("[4] contexts:", len(ctxs), "pages:", [len(c.pages) for c in ctxs])
    page = ctxs[0].pages[0]
    page.goto("https://www.ksyun.com", wait_until="domcontentloaded", timeout=60000)
    print("[5] url:", page.url)
    print("[6] title:", page.title())
    page.screenshot(path="kbox_screenshot.png")
    print("[7] screenshot saved: kbox_screenshot.png")
    browser.close()
