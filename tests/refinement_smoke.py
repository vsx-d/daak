"""Signed contact import, crop, focused read receipts, inline photos and local persistence."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
BASE=os.environ.get("DAAK_NETWORK_TEST_URL","http://127.0.0.1:4174")
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    ca,cb=[browser.new_context(viewport={"width":1280,"height":800},permissions=["clipboard-read","clipboard-write"]) for _ in range(2)]
    a,b=ca.new_page(),cb.new_page()
    errors=[]
    def setup(page,name):
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto(BASE)
        page.get_by_label("Username",exact=True).fill(name)
        page.get_by_role("button",name="Start chatting").click()
        expect(page.locator(".network-state")).to_contain_text("Online",timeout=15000)
        page.get_by_role("button",name="My identity").click()
        page.locator("input[type=file]").set_input_files(str(Path("public/icon-192.png").resolve()))
        expect(page.get_by_alt_text("Crop preview")).to_be_visible()
        page.get_by_role("button",name="Apply crop").click()
        expect(page.locator(".identity-front .avatar img")).to_be_visible()
        page.get_by_role("button",name="Close",exact=True).click()
        page.get_by_role("button",name="Share identity QR code").click()
        expect(page.get_by_alt_text("Your permanent contact QR code")).to_be_visible()
        page.bring_to_front()
        page.get_by_role("button",name="Share contact card").click()
        page.get_by_role("button",name="Copy contact link").click()
        link=page.evaluate("navigator.clipboard.readText()")
        assert "name=" in link and "sig=" in link,link
        page.get_by_role("button",name="Use permanent identity").click()
        expect(page.locator(".network-state")).to_contain_text("Online",timeout=15000)
        page.get_by_role("button",name="Close",exact=True).click()
        return link
    al,bl=setup(a,"Alice"),setup(b,"Bob")
    def save(page,link,name):
        page.evaluate("(url)=>location.hash=new URL(url).hash",link)
        expect(page.get_by_role("heading",name="Save contact")).to_be_visible()
        expect(page.locator(".glass-slab")).to_contain_text(name)
        expect(page.get_by_label("Contact name")).to_have_count(0)
        expect(page.locator(".glass-slab .avatar img")).to_be_visible(timeout=12000)
        page.get_by_role("button",name="Save contact",exact=True).click()
        expect(page.get_by_role("dialog")).to_have_count(0)
    a.evaluate("(url)=>location.hash=new URL(url).hash",bl.replace("name=Bob","name=Imposter"))
    expect(a.get_by_text("Contact card signature does not match.")).to_be_visible()
    expect(a.get_by_role("button",name="Save contact",exact=True)).to_be_disabled()
    a.get_by_role("button",name="Close",exact=True).click()
    expect(a.get_by_role("dialog")).to_have_count(0)
    save(a,bl,"Bob");save(b,al,"Alice")
    def chat(page,name):
        page.get_by_role("button",name="Chats",exact=True).click()
        page.locator(".chat-row").filter(has_text=name).click(timeout=45000)
        expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=45000)
    chat(a,"Bob");chat(b,"Alice")
    a.bring_to_front()
    a.get_by_role("textbox",name="Write a message").fill("Read me")
    a.get_by_role("button",name="Send message").click()
    expect(b.locator(".message-bubble").filter(has_text="Read me")).to_be_visible()
    b.bring_to_front()
    expect(a.locator(".seen-label")).to_have_text("Seen",timeout=10000)
    a.locator(".composer input[type=file]").last.set_input_files(str(Path("public/icon-192.png").resolve()))
    expect(b.locator(".message-bubble .inline-photo")).to_be_visible(timeout=30000)
    expect(a.locator(".message-bubble .inline-photo")).to_be_visible(timeout=30000)
    expect(b.get_by_role("button",name="Accept file")).to_have_count(0)
    a.reload()
    chat(a,"Bob")
    expect(a.locator(".message-bubble .inline-photo")).to_be_visible(timeout=10000)
    # Deletion and restore are independently exercised in network_smoke.
    a.get_by_role("button",name="Force refresh connections").click()
    expect(a.locator(".chat-subtitle")).to_contain_text("Connected")
    assert not errors,errors
    print("PASS: signed card + tamper rejection, crop, mutual reconnect, Seen, automatic inline image, persisted history, refresh")
    # Legacy transcript is migrated only after commit and restored after reload.
    c=browser.new_context().new_page()
    c.add_init_script("""(()=>{if(!localStorage.getItem('migration-test-seeded')){localStorage.setItem('migration-test-seeded','1');localStorage.setItem('daak.profile.v1',JSON.stringify({name:'Legacy'}));localStorage.setItem('daak.history.v1',JSON.stringify([{id:'legacy-row',remoteId:'vchat-maple1111',name:'Old contact',owner:'maple2222',messages:[{id:'0123456789abcdef',text:'Migrated history',at:Date.now(),direction:'in'}]}]));}})()""")
    c.goto(BASE)
    c.locator(".chat-row").filter(has_text="Old contact").click()
    expect(c.locator(".message-bubble")).to_have_text("Migrated history")
    assert c.evaluate("localStorage.getItem('daak.history.v1')") is None
    c.reload()
    c.locator(".chat-row").filter(has_text="Old contact").click()
    expect(c.locator(".message-bubble")).to_have_text("Migrated history")
    print("PASS: committed IndexedDB migration and reload")
    browser.close()
