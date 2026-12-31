"""Exercise both signaling paths in one build. Test-only RTC/data-channel pipes."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE=os.environ.get("DAAK_NETWORK_TEST_URL","http://127.0.0.1:4176")
def setup(page,name):
    page.goto(BASE)
    page.get_by_label("Username",exact=True).fill(name)
    page.get_by_role("button",name="Start chatting").click()
    expect(page.locator(".network-state")).to_contain_text("Online",timeout=25000)
    page.get_by_role("button",name="New connection",exact=True).first.click()
    code=page.locator(".share-code strong").inner_text()
    page.get_by_role("button",name="Close",exact=True).click()
    return code
def dial(a,code):
    a.get_by_role("button",name="New connection",exact=True).first.click()
    a.get_by_label("Their code").fill(code)
    a.get_by_role("button",name="Connect",exact=True).click()
def accept(a,b):
    expect(b.get_by_role("heading",name="Connection request")).to_be_visible(timeout=35000)
    b.get_by_role("button",name="Accept",exact=True).click()
    for page in (a,b):
        expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=25000)
def send(a,b,text):
    a.get_by_role("textbox",name="Write a message").fill(text)
    a.get_by_role("button",name="Send message").click()
    expect(b.locator(".message-bubble").filter(has_text=text)).to_be_visible()
def end(a,b):
    a.get_by_role("button",name="End session").click()
    expect(b.get_by_role("heading",name="Conversation ended")).to_be_visible(timeout=10000)

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    contexts=[browser.new_context(viewport={"width":1280,"height":800}) for _ in range(3)]
    for ctx in contexts:
        ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
    # A peer reachable only by PeerJS, as with a legacy client or blocked Nostr relay.
    contexts[2].add_init_script("""(() => {const Native=window.WebSocket; window.WebSocket=class extends Native {constructor(url,protocols){const target=String(url).startsWith("ws://127.0.0.1:9001")?"ws://127.0.0.1:9003":url; if(protocols===undefined)super(target);else super(target,protocols);}};})()""")
    a,b,c=[ctx.new_page() for ctx in contexts]
    errors=[]
    for page in (a,b,c): page.on("pageerror",lambda e:errors.append(str(e)))
    ac=setup(a,"Alice"); print("Alice online",flush=True)
    bc=setup(b,"Bob"); print("Bob online",flush=True)
    cc=setup(c,"Charlie"); print("PeerJS-only Charlie online",flush=True)
    # Both Nostr and PeerJS are available for Alice and Bob. No PeerJS data
    # channel should be created on the primary successful connection.
    dial(a,bc)
    expect(b.get_by_role("heading",name="Connection request")).to_be_visible(timeout=30000)
    b.get_by_role("button",name="Decline",exact=True).click()
    expect(a.get_by_role("heading",name="Conversation ended")).to_be_visible(timeout=10000)
    a.wait_for_timeout(1000)
    assert a.evaluate("() => (window.__testDataChannels||[]).length")==0
    assert b.evaluate("() => (window.__testDataChannels||[]).length")==0
    print("PASS: Trystero selected despite available PeerJS; decline is terminal",flush=True)
    dial(a,bc);accept(a,b)
    send(a,b,"Primary Trystero message")
    assert a.evaluate("() => window.__testPCs.some(pc=>pc.connectionState==='connected')")
    assert a.evaluate("() => (window.__testDataChannels||[]).length")==0
    end(a,b)
    print("PASS: Trystero chat and reciprocal end with no PeerJS data channel",flush=True)
    # Charlie cannot discover Nostr at all. Alice should try it first, then
    # fall back to PeerJS and retain ordinary first-connection approval.
    dial(a,cc)
    accept(a,c)
    send(a,c,"Fallback PeerJS message")
    assert a.evaluate("() => (window.__testDataChannels||[]).some(c=>c.open)")
    assert c.evaluate("() => (window.__testDataChannels||[]).some(c=>c.open)")
    end(a,c)
    print("PASS: automatic PeerJS fallback to Nostr-unreachable peer with consent",flush=True)
    assert not errors,errors
    for ctx in contexts: ctx.close()
    browser.close()
