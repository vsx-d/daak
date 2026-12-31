"""No chat dials while a peer is unreachable. Run against simulation or hybrid-simulation."""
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

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    ca,cb=[browser.new_context(viewport={"width":1280,"height":800}) for _ in range(2)]
    for ctx in (ca,cb):
        if HYBRID: ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
        # Test-only switch: cut existing channels and reject new sockets while
        # keeping the page and its in-memory session/recovery key alive.
        ctx.add_init_script("""(() => {
          const Native=window.WebSocket;
          window.__testSockets=[];
          window.__testNetworkBlocked=false;
          window.WebSocket=class extends Native {
            constructor(url,...args) {
              super(window.__testNetworkBlocked ? "ws://127.0.0.1:9003" : url,...args);
              window.__testSockets.push(this);
            }
          };
        })()""")
    a,b=ca.new_page(),cb.new_page()
    dials=[]
    errors=[]
    def observe(page):
        page.on("console",lambda m:dials.append(m.text.split()[-1]) if m.text.startswith("Test logical dial ") else None)
        page.on("pageerror",lambda e:errors.append(str(e)))
    for page in (a,b): observe(page)
    ak,bk=setup(a,"Alice"),setup(b,"Bob")
    save(a,bk,"Bob");save(b,ak,"Alice")
    chat(a,"Bob");chat(b,"Alice")
    send(a,b,"Retained conversation")
    a.get_by_role("button",name="End session").click()
    expect(b.get_by_role("heading",name="Conversation ended")).to_be_visible()
    # Intentional End survives a reload and ordinary presence checks.
    a.reload()
    expect(a.locator(".chat-row").filter(has_text="Bob")).to_contain_text("Session ended",timeout=25000)
    mark=len(dials)
    a.get_by_role("button",name="Force refresh connections").click()
    a.wait_for_timeout(4000)
    assert not any(x.startswith("daak-auto") for x in dials[mark:]),dials[mark:]
    # Offline contact: selecting the row is an intent, not a chat dial.
    b.close()
    a.wait_for_timeout(1000)
    mark=len(dials)
    a.locator(".chat-row").filter(has_text="Bob").click()
    for _ in range(3): a.locator(".chat-row").filter(has_text="Bob").click()
    a.wait_for_timeout(22000)
    attempted=dials[mark:]
    assert "ghostlink-presence-v1" in attempted,attempted
    assert not any(x.startswith("daak-auto") or x in ("ghostlink-resume-v1","manual-chat","daak-chat-v1") for x in attempted),attempted
    expect(a.get_by_role("textbox",name="Write a message")).to_have_count(0)
    print("PASS: offline saved contact, repeated row clicks produce presence probes only; End survives reload",flush=True)
    b=cb.new_page();observe(b);b.goto(BASE)
    expect(b.locator(".network-state")).to_contain_text("Online",timeout=25000)
    a.get_by_role("button",name="Force refresh connections").click()
    connected(a)
    chat(b,"Alice")
    expect(a.locator(".message-bubble").filter(has_text="Retained conversation")).to_be_visible()
    assert a.locator(".chat-row").count()==b.locator(".chat-row").count()==1
    print("PASS: returning mutual contact reconnects without Connect/Accept on the same row",flush=True)

    # Abrupt network loss of the receiver; preserve both session objects.
    # Alice was the explicit opener, so Alice is the recovery initiator.
    a.wait_for_timeout(1000)
    b.evaluate("""() => {
      window.__testNetworkBlocked=true;
      for (const s of window.__testSockets) try {s.close()} catch {}
    }""")
    a.evaluate("""() => {
      for (const c of (window.__testDataChannels||[])) if(c.open && c.label!=='ghostlink-presence-v1') c.close();
      for (const pc of (window.__testPCs||[])) if(pc.connectionState==='connected') pc.close();
    }""")
    expect(a.locator(".chat-subtitle")).to_have_text(re.compile("Waiting for peer|Reconnecting"),timeout=10000)
    mark=len(dials)
    a.wait_for_timeout(22000)
    attempted=dials[mark:]
    assert "daak-resume-presence-v1" in attempted,attempted
    assert not any(x=="ghostlink-resume-v1" or x.startswith("daak-auto") for x in attempted),attempted
    expect(a.locator(".chat-subtitle")).to_contain_text("Waiting for peer")
    print("PASS: interrupted session stays idle while unreachable; no resume dial before proof",flush=True)
    b.evaluate("window.__testNetworkBlocked=false")
    b.get_by_role("button",name="Force refresh connections").click()
    expect(b.locator(".network-state")).to_contain_text("Online",timeout=35000)
    a.get_by_role("button",name="Force refresh connections").click()
    connected(a);connected(b)
    assert "ghostlink-resume-v1" in dials[mark:],dials[mark:]
    expect(a.locator(".message-bubble").filter(has_text="Retained conversation")).to_be_visible()
    send(a,b,"Recovered with original consent")
    assert a.locator(".chat-row").count()==b.locator(".chat-row").count()==1
    assert not errors,errors
    print("PASS: recovery after authenticated presence, same history and consent",flush=True)
    browser.close()
