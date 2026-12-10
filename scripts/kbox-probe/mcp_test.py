import os
"""通过 MCP (streamable HTTP) 驱动沙箱内 Playwright，验证浏览器自动化全链路"""
import json
import ssl
import urllib.request
import urllib.error

SB = os.environ.get("KBOX_SANDBOX_ID", "")
DOM = "cn-beijing-6.instance.kbox.ksyun.com"
ACCESS_KEY = os.environ.get("KBOX_ACCESS_KEY", "")
GATEWAY_TOKEN = os.environ.get("KBOX_ENVD_TOKEN", "")  # envdAccessToken
URL = f"https://8931-{SB}.{DOM}/{ACCESS_KEY}/mcp?access_token={{TOKEN}}"
TOKEN = os.environ.get("KBOX_ENVD_TOKEN", "")
URL = URL.replace("{TOKEN}", TOKEN)

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

SESSION = {"id": None}
_id = [0]


def post(payload, extra_headers=None):
    h = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if SESSION["id"]:
        h["Mcp-Session-Id"] = SESSION["id"]
    if extra_headers:
        h.update(extra_headers)
    req = urllib.request.Request(URL, data=json.dumps(payload).encode(), headers=h, method="POST")
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=90) as r:
            sid = r.headers.get("Mcp-Session-Id") or r.headers.get("mcp-session-id")
            if sid:
                SESSION["id"] = sid
            body = r.read().decode()
            return r.status, body
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def rpc(method, params=None, notify=False):
    _id[0] += 1
    payload = {"jsonrpc": "2.0", "method": method, "params": params or {}}
    if not notify:
        payload["id"] = _id[0]
    status, body = post(payload)
    return status, body


def parse_sse(body):
    """提取 SSE 中的 data 行"""
    out = []
    for line in body.splitlines():
        if line.startswith("data:"):
            out.append(line[5:].strip())
    return out


st, body = rpc("initialize", {
    "protocolVersion": "2024-11-05",
    "capabilities": {},
    "clientInfo": {"name": "kbox-test", "version": "1.0"},
})
print("[1] initialize:", st, "session:", SESSION["id"], "->", body[:160].replace("\n", " "))
rpc("notifications/initialized", notify=True)

st, body = rpc("tools/list", {})
print("[2] tools/list:", st)
try:
    tools = json.loads(parse_sse(body)[0])["result"]["tools"]
except Exception:
    print("   raw:", body[:300])
    raise
print("    tools:", [t["name"] for t in tools])

st, body = rpc("tools/call", {"name": "browser_navigate", "arguments": {"url": "https://www.ksyun.com"}})
data = parse_sse(body)
print("[3] navigate:", st, "->", (data[0][:300] if data else body[:300]))

st, body = rpc("tools/call", {"name": "browser_take_screenshot", "arguments": {"type": "png"}})
data = parse_sse(body)
if data:
    res = json.loads(data[0])["result"]
    for c in res.get("content", []):
        if c.get("type") == "text":
            print("[4] screenshot meta/text:", c["text"][:300])
        elif c.get("type") == "image":
            import base64
            raw = base64.b64decode(c["data"])
            open("kbox_mcp_screenshot.png", "wb").write(raw)
            print("[4] screenshot saved kbox_mcp_screenshot.png", len(raw), "bytes,", c.get("mimeType"))
