import os
"""对照测试：文档给出的 connect_over_cdp 写法是否可用"""
import sys
from playwright.sync_api import sync_playwright

SB = os.environ.get("KBOX_SANDBOX_ID", "")
DOM = "cn-beijing-6.instance.kbox.ksyun.com"
AK = os.environ.get("KBOX_ACCESS_KEY", "")
TOKEN = os.environ.get("KBOX_ENVD_TOKEN", "")

CASES = {
    "doc_原样(无token)": f"https://9222-{SB}.{DOM}/{AK}",
    "httpURL+token": f"https://9222-{SB}.{DOM}/{AK}?access_token={TOKEN}",
    "wsURL+token": f"wss://9222-{SB}.{DOM}/{AK}/devtools/browser/nonexistent?access_token={TOKEN}",
}

for name, url in CASES.items():
    try:
        with sync_playwright() as p:
            b = p.chromium.connect_over_cdp(url, timeout=20000)
            print(f"[OK]   {name}: {b.version}")
            b.close()
    except Exception as e:
        print(f"[FAIL] {name}: {str(e).splitlines()[0][:160]}")
