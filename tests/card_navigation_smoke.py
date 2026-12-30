"""Phone-sized browser, native-share payload, card gesture, history and notification registration."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
BASE=os.environ.get("DAAK_TEST_URL","http://127.0.0.1:4174")
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    ctx=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,permissions=["notifications","clipboard-read","clipboard-write"])
    page=ctx.new_page()
    page.add_init_script("""Object.defineProperty(navigator,'canShare',{value:d=>!!d.files?.length});Object.defineProperty(navigator,'share',{value:async d=>{window.shared={url:d.url,type:d.files[0].type,size:d.files[0].size};}});""")
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(BASE)
    page.get_by_label("Username",exact=True).fill("Vishesh")
    page.get_by_role("button",name="Start chatting").click()
    expect(page.locator(".network-state")).to_contain_text("Online",timeout=15000)
    page.get_by_role("button",name="My identity").click()
    expect(page.locator("dialog.identity-float.floating-glass")).to_be_visible()
    expect(page.get_by_role("button",name="Save profile")).to_have_count(0)
    expect(page.locator(".identity-front .identity-short-id")).to_contain_text("…")
    assert page.locator(".identity-control-strip").evaluate("e=>getComputedStyle(e).backgroundColor")=="rgb(255, 255, 255)"
    assert page.locator(".identity-swipe").evaluate("e=>getComputedStyle(e).transitionDuration")=="0s"
    # The front stays compact; only the QR face expands.
    assert page.locator(".identity-swipe").bounding_box()["height"]<230
    page.get_by_role("button",name="Edit username on card").click()
    page.get_by_label("Edit username",exact=True).fill("vsx")
    page.get_by_role("button",name="Save username").click()
    expect(page.locator(".identity-front .identity-deck-name")).to_contain_text("vsx")
    expect(page.get_by_role("button",name="Share contact card")).to_be_enabled()
    page.get_by_role("button",name="Share contact card").click()
    payload=page.evaluate("window.shared")
    assert "sig=" in payload["url"] and payload["type"]=="image/png" and payload["size"]>1000,payload
    # Real touch input: current card moves before release, not only on touchend.
    cdp=ctx.new_cdp_session(page)
    box=page.locator(".identity-swipe").bounding_box()
    x,y=box["x"]+box["width"]*.82,box["y"]+box["height"]*.54
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
    cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x-40,"y":y}]})
    cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":x-110,"y":y}]})
    expect(page.locator(".identity-track")).to_have_class("identity-track dragging")
    translation=page.locator(".identity-track").evaluate("e=>new DOMMatrixReadOnly(getComputedStyle(e).transform).m41")
    assert -120<translation<-80,translation
    cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    expect(page.get_by_role("button",name="QR code",exact=True)).to_have_attribute("aria-pressed","true")
    expect(page.get_by_alt_text("Your permanent contact QR code")).to_be_visible()
    page.wait_for_timeout(380)
    page.screenshot(path="/tmp/daak-glass-qr.png")
    page.go_back()
    expect(page.get_by_role("button",name="Identity",exact=True)).to_have_attribute("aria-pressed","true")
    page.wait_for_timeout(380)
    page.screenshot(path="/tmp/daak-glass-front.png")
    page.go_back()
    expect(page.get_by_role("dialog")).to_have_count(0)
    page.get_by_role("button",name="Share identity QR code").click()
    expect(page.get_by_role("button",name="QR code",exact=True)).to_have_attribute("aria-pressed","true")
    page.go_back()
    expect(page.get_by_role("dialog")).to_have_count(0)
    page.get_by_role("button",name="My identity").click()
    page.get_by_role("button",name="QR code",exact=True).click()
    expect(page.get_by_alt_text("Your permanent contact QR code")).to_be_visible()
    src=page.get_by_alt_text("Your permanent contact QR code").get_attribute("src")
    for _ in range(3):
        page.get_by_role("button",name="Identity",exact=True).click()
        expect(page.get_by_role("button",name="Identity",exact=True)).to_have_attribute("aria-pressed","true")
        page.get_by_role("button",name="QR code",exact=True).click()
        expect(page.get_by_role("button",name="QR code",exact=True)).to_have_attribute("aria-pressed","true")
        assert page.get_by_alt_text("Your permanent contact QR code").get_attribute("src")==src
    page.get_by_role("button",name="Close",exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    page.get_by_role("button",name="Contacts",exact=True).click()
    page.go_back()
    expect(page.get_by_role("heading",name="Chats",exact=False)).to_be_visible()
    assert page.locator(".sidebar-actions").evaluate("e=>getComputedStyle(e).position")=="absolute"
    # Check mobile path uses the service-worker registration, not page Notification().
    # Headless mobile emulation cannot actually display OS notifications. Mock
    # only the permission and delivery boundary; exercise the real registration.
    page.evaluate("""async()=>{await navigator.serviceWorker.ready;Object.defineProperty(Notification,'permission',{get:()=> 'granted'});Object.defineProperty(Notification,'requestPermission',{value:async()=> 'granted'});ServiceWorkerRegistration.prototype.showNotification=async function(title,options){window.notice={title,options,active:!!this.active};};}""")
    page.get_by_role("button",name="Settings",exact=True).click()
    page.get_by_role("button",name="Private notifications").click()
    page.get_by_role("button",name="Test notification").click()
    expect(page.get_by_text("Test notification sent.")).to_be_visible()
    assert page.evaluate("window.notice.title")=="Daak" and page.evaluate("window.notice.active")
    assert not errors,errors
    print("PASS: inline profile, PNG + signed URL native share payload, touch tracking, browser Back, floating add, service-worker notification")
    browser.close()
