"""Native Chromium test of the built LAN client, two local companion instances.
Run npm run build and run two helpers:
  DAAK_LAN_UI_PORT=17689 DAAK_LAN_PEER_PORT=17690 npm run lan
  DAAK_LAN_UI_PORT=17692 DAAK_LAN_PEER_PORT=17693 npm run lan
Run python tests/lan_smoke.py; no simulated RTC, no public signaling permitted.
This test needs a real multicast-capable NIC and installed Playwright Chromium.
"""
import hashlib
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASES = ["http://127.0.0.1:17689", "http://127.0.0.1:17692"]

with sync_playwright() as p, tempfile.TemporaryDirectory() as directory:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox"])
    contexts = [browser.new_context(viewport={"width":1280,"height":800}, service_workers="block") for _ in BASES]
    errors, external = [], []
    for ctx, base in zip(contexts, BASES):
        def route_request(route, allowed=base):
            if route.request.url.startswith(allowed + "/"):
                route.continue_()
            else:
                external.append(route.request.url)
                route.abort()
        ctx.route("**/*", route_request)
    pages = [c.new_page() for c in contexts]
    a,b = pages
    for page,name,base in zip(pages,["Alice","Bob"],BASES):
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("websocket", lambda ws,allowed=base: external.append(ws.url) if not ws.url.startswith(allowed.replace("http:","ws:") + "/") else None)
        page.goto(base)
        page.get_by_label("Username",exact=True).fill(name)
        page.get_by_role("button",name="Start chatting").click()
        expect(page.locator(".network-state")).to_contain_text("LAN online",timeout=25000)
    expect(a.get_by_role("region",name="Nearby devices").get_by_role("button",name="Bob",exact=False)).to_be_visible(timeout=25000)
    a.get_by_role("region",name="Nearby devices").get_by_role("button",name="Bob",exact=False).click()
    expect(b.get_by_role("heading",name="Connection request")).to_be_visible(timeout=30000)
    b.get_by_role("button",name="Accept",exact=True).click()
    for page in pages:
        expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=25000)
    a.get_by_role("textbox",name="Write a message").fill("LAN native message")
    a.get_by_role("button",name="Send message").click()
    expect(b.locator(".message-bubble").filter(has_text="LAN native message")).to_be_visible()
    f=Path(directory)/"large.bin"
    with f.open("wb") as handle:
        for _ in range(32):
            handle.write(os.urandom(1024*1024))
    a.locator('input[type="file"]').first.set_input_files(str(f))
    expect(b.get_by_role("button",name="Accept file")).to_be_visible(timeout=15000)
    b.get_by_role("button",name="Accept file").click()
    expect(b.get_by_role("button",name="Download",exact=True)).to_be_visible(timeout=180000)
    with b.expect_download() as download:
        b.get_by_role("button",name="Download",exact=True).click()
    with open(download.value.path(),"rb") as received, f.open("rb") as original:
        assert hashlib.file_digest(received,"sha256").digest()==hashlib.file_digest(original,"sha256").digest()
    b.get_by_role("button",name="Dismiss",exact=True).click()
    assert not errors, errors
    assert not external, external
    print("PASS: native Trystero LAN discovery, consent, text, 32 MiB disk-backed download")
    browser.close()
