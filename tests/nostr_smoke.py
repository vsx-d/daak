"""Real Trystero + Nostr + WebRTC, isolated browser profiles, loopback relay.
Set DAAK_NETWORK_TEST_URL to the explicit nostr-integration build.
"""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
BASE = os.environ.get("DAAK_NETWORK_TEST_URL", "http://127.0.0.1:4175")

def setup(page, name):
    page.goto(BASE)
    page.get_by_label("Username", exact=True).fill(name)
    page.get_by_role("button",name="Start chatting").click()
    expect(page.get_by_role("heading",name="Good to see you.")).to_be_visible()
    expect(page.locator(".network-state")).to_contain_text("Online",timeout=25000)

def permanent(page):
    page.get_by_role("button",name="New connection",exact=True).first.click()
    page.get_by_role("button",name="Permanent identity",exact=True).click()
    expect(page.get_by_alt_text("Your permanent contact QR code")).to_be_visible(timeout=15000)
    expect(page.locator(".network-state")).to_contain_text("Online",timeout=25000)
    key=page.evaluate("() => window.GLIdentity.storedPublicKey()")
    page.get_by_role("button",name="Close",exact=True).click()
    return key

def send(page, text):
    page.get_by_role("textbox",name="Write a message").fill(text)
    page.get_by_role("button",name="Send message").click()

def saved(page,key,name):
    page.get_by_role("button",name="Contacts",exact=True).click()
    page.get_by_role("button",name="Add a contact").click()
    page.get_by_label("Contact link or public key").fill(key)
    page.get_by_label("Contact name").fill(name)
    page.get_by_role("button",name="Save contact",exact=True).click()

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--allow-loopback-in-peer-connection","--disable-features=WebRtcHideLocalIpsWithMdns"])
    contexts=[browser.new_context(viewport={"width":1280,"height":800}) for _ in range(2)]
    a,b=[c.new_page() for c in contexts]
    errors=[]
    for page in (a,b):
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("console",lambda msg: print("browser:",msg.type,msg.text,flush=True) if msg.type in ("error","warning") or os.environ.get("DAAK_TEST_TRACE") else None)
    if os.environ.get("DAAK_RTC_SIMULATION") == "1":
        for ctx in contexts: ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
    elif os.environ.get("DAAK_TEST_TRACE"):
        for ctx in contexts:
            ctx.add_init_script("""(() => { const Native=window.RTCPeerConnection; window.RTCPeerConnection=class extends Native { constructor(...args){super(...args); this.addEventListener('iceconnectionstatechange',()=>console.log('ICE',this.iceConnectionState)); this.addEventListener('icecandidate',e=>console.log('candidate',e.candidate?.type || 'done'));} } })()""")
    setup(a,"Alice"); setup(b,"Bob")
    print("PASS: relay-ready on both isolated clients",flush=True)
    b.get_by_role("button",name="New connection",exact=True).first.click()
    code=b.locator(".share-code strong").inner_text()
    b.get_by_role("button",name="Close",exact=True).click()
    a.get_by_role("button",name="New connection",exact=True).first.click()
    a.get_by_label("Their code").fill(code)
    a.get_by_role("button",name="Connect",exact=True).click()
    expect(b.get_by_role("heading",name="Connection request")).to_be_visible(timeout=25000)
    expect(b.get_by_text("Alice wants to connect.",exact=True)).to_be_visible()
    expect(a.get_by_role("textbox",name="Write a message")).to_be_disabled()
    b.get_by_role("button",name="Accept",exact=True).click()
    expect(a.locator(".chat-subtitle")).to_contain_text("Connected",timeout=20000)
    send(a,"Temporary Nostr message")
    expect(b.locator(".message-bubble").filter(has_text="Temporary Nostr message")).to_be_visible()
    a.get_by_role("button",name="End session").click()
    expect(b.get_by_role("heading",name="Conversation ended")).to_be_visible(timeout=10000)
    print("PASS: temporary consent, message, end",flush=True)
    ak=permanent(a); bk=permanent(b)
    saved(a,bk,"Bob")
    expect(a.locator(".chat-row").filter(has_text="Bob")).to_contain_text("Online",timeout=25000)
    assert b.get_by_role("heading",name="Connection request").count()==0
    a.get_by_role("button",name="Connect",exact=True).click()
    expect(b.get_by_role("heading",name="Connection request").or_(b.locator(".incoming-banner"))).to_be_visible(timeout=30000)
    if b.locator(".incoming-banner").is_visible(): b.get_by_role("button",name="Review",exact=True).click()
    b.get_by_role("button",name="Accept",exact=True).click()
    for page in (a,b):
        expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=25000)
        expect(page.get_by_label("Verified identity")).to_be_visible()
    send(a,"Verified Nostr message")
    expect(b.locator(".message-bubble").filter(has_text="Verified Nostr message")).to_be_visible()
    print("PASS: permanent signed identity, authenticated presence and chat",flush=True)
    if os.environ.get("DAAK_RTC_SIMULATION") == "1":
        a.evaluate("() => {const pc=window.__testPCs.findLast(pc=>pc.connectionState==='connected' && pc.channels.has(6)); if(!pc) throw Error('No active chat PC'); pc.close();}")
        expect(a.locator(".chat-subtitle")).to_have_text(re.compile("Waiting for peer|Reconnecting"),timeout=10000)
        for page in (a,b):
            expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=45000)
            expect(page.locator(".message-bubble").filter(has_text="Verified Nostr message")).to_be_visible()
        send(a,"Recovered Nostr message")
        expect(b.locator(".message-bubble").filter(has_text="Recovered Nostr message")).to_be_visible()
        print("PASS: authenticated session recovery on the same conversation",flush=True)
    assert not errors,errors
    for context in contexts: context.close()
    browser.close()
