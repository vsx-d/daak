"""Private pair discovery regression, using actual Trystero signaling and a test RTC pipe."""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("DAAK_NETWORK_TEST_URL", "http://127.0.0.1:4174")
HYBRID = os.environ.get("DAAK_RTC_SIMULATION") == "1"

def setup(page,name):
    page.goto(BASE)
    page.get_by_label("Username",exact=True).fill(name)
    page.get_by_role("button",name="Start chatting").click()
    page.get_by_role("button",name="New connection",exact=True).first.click()
    page.get_by_role("button",name="Permanent identity",exact=True).click()
    expect(page.get_by_alt_text("Your permanent contact QR code")).to_be_visible(timeout=15000)
    expect(page.locator(".network-state")).to_contain_text("Online",timeout=25000)
    key=page.evaluate("() => window.GLIdentity.storedPublicKey()")
    page.get_by_role("button",name="Close",exact=True).click()
    return key

def save(page,key,name):
    page.get_by_role("button",name="Contacts",exact=True).click()
    page.get_by_role("button",name="Add a contact").click()
    page.get_by_label("Contact link or public key").fill(key)
    page.get_by_label("Contact name").fill(name)
    page.get_by_role("button",name="Save contact",exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)

def chat(page,name):
    page.get_by_role("button",name="Chats",exact=True).click()
    row=page.locator(".chat-row").filter(has_text=name)
    expect(row).to_have_count(1,timeout=60000)
    row.click()
    expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=60000)
    expect(page.get_by_role("heading",name="Connection request")).to_have_count(0)

def connected(page):
    expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=60000)
    expect(page.get_by_role("textbox",name="Write a message")).to_be_enabled()

def send(a,b,text):
    a.get_by_role("textbox",name="Write a message").fill(text)
    a.get_by_role("button",name="Send message").click()
    expect(b.locator(".message-bubble").filter(has_text=text)).to_be_visible()

import time

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    ca,cb=[browser.new_context(viewport={"width":1280,"height":800}) for _ in range(2)]
    for ctx in (ca,cb):
        ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
    logs=[]; errors=[]
    def observe(page,who):
        page.on("console",lambda m:logs.append((who,m.text)) if m.text.startswith("Test ") else None)
        page.on("pageerror",lambda e:errors.append(str(e)))
    a,b=ca.new_page(),cb.new_page()
    observe(a,"Alice");observe(b,"Bob")
    ak,bk=setup(a,"Alice"),setup(b,"Bob")
    save(a,bk,"Bob");save(b,ak,"Alice")
    chat(a,"Bob");chat(b,"Alice")
    def paired(page):
        return page.evaluate("""() => { const p=JSON.parse(localStorage.getItem('daak.rendezvous.v1')||'null'); return p?.pairs?.find(x=>x.confirmed)?.secret || null; }""")
    def await_condition(predicate,timeout=20):
        until=time.monotonic()+timeout
        while time.monotonic()<until:
            if predicate(): return
            a.wait_for_timeout(200)
        raise AssertionError("Timed out: "+repr(logs[-50:]))
    await_condition(lambda: bool(paired(a)) and paired(a)==paired(b))
    await_condition(lambda: all((who,"Test pair available true") in logs for who in ("Alice","Bob")))
    send(a,b,"Warm discovery keeps history")
    print("PASS: authenticated mutual contacts negotiate the same private credential and join once",flush=True)
    a.get_by_role("button",name="End session").click()
    expect(b.get_by_role("heading",name="Conversation ended")).to_be_visible()
    a.wait_for_timeout(1000)
    mark=len(logs)
    a.wait_for_timeout(17500)
    assert not any("Test logical dial" in x for _,x in logs[mark:]),logs[mark:]
    print("PASS: idle warm contacts need zero periodic logical dials; End remains paused",flush=True)
    b.close()
    await_condition(lambda: ("Alice","Test pair available false") in logs[mark:])
    mark=len(logs)
    a.locator(".chat-row").filter(has_text="Bob").click()
    a.wait_for_timeout(1000)
    assert not any("Test logical dial daak-auto" in x for _,x in logs[mark:]),logs[mark:]
    # Remote page comes back without pressing refresh or Connect.
    mark=len(logs)
    b=cb.new_page();observe(b,"Bob")
    start=time.monotonic()
    b.goto(BASE)
    expect(b.locator(".network-state")).to_contain_text("Online",timeout=25000)
    connected(a)
    elapsed=time.monotonic()-start
    chat(b,"Alice")
    expect(a.locator(".message-bubble").filter(has_text="Warm discovery keeps history")).to_be_visible()
    assert any("Test pair dial daak-auto" in x for _,x in logs[mark:]),logs[mark:]
    assert not any("Test inbox dial daak-auto" in x for _,x in logs[mark:]),logs[mark:]
    assert a.locator(".chat-row").count()==b.locator(".chat-row").count()==1
    assert paired(a)==paired(b)
    send(a,b,"Restored over a warm pair")
    print(f"PASS: returning peer reused direct pair transport, no cold chat dial, no prompt, same row; local simulation {elapsed:.2f}s",flush=True)
    a.get_by_role("button",name="Conversation details").click()
    a.get_by_role("button",name="Disable automatic connection").click()
    a.get_by_role("button",name="Close",exact=True).click()
    await_condition(lambda: not paired(a) and not paired(b))
    # Revoking discovery does not interrupt a presently accepted chat.
    connected(a); connected(b)
    # Allow closing-card motion and focus restoration to complete.
    expect(a.get_by_role("dialog")).to_have_count(0)
    a.wait_for_timeout(400)
    send(a,b,"Revoked discovery, accepted chat intact")
    a.get_by_role("button",name="End session").click()
    expect(b.get_by_role("heading",name="Conversation ended")).to_be_visible()
    assert not errors,errors
    print("PASS: opt-out revokes both discovery credentials without dropping the accepted chat",flush=True)
    browser.close()
