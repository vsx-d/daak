"""Mutual saved contacts: no prompt, one row, restart, opt-out."""
import os
import base64
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
BASE=os.environ.get('DAAK_NETWORK_TEST_URL','http://127.0.0.1:4174')

def setup(page,name):
    page.goto(BASE)
    page.get_by_label('Username',exact=True).fill(name)
    page.get_by_role('button',name='Start chatting').click()
    page.get_by_role('button',name='New connection',exact=True).first.click()
    page.get_by_role('button',name='Permanent identity',exact=True).click()
    expect(page.get_by_alt_text('Your permanent contact QR code')).to_be_visible(timeout=15000)
    expect(page.locator('.network-state')).to_contain_text('Online',timeout=15000)
    key=page.evaluate('() => window.GLIdentity.storedPublicKey()')
    page.get_by_role('button',name='Close',exact=True).click()
    expect(page.get_by_role('dialog')).to_have_count(0)
    return key

def save(page,key,name):
    page.get_by_role('button',name='Contacts',exact=True).click()
    page.get_by_role('button',name='Add a contact').click()
    page.get_by_label('Contact link or public key').fill(key)
    page.get_by_label('Contact name').fill(name)
    page.get_by_role('button',name='Save contact',exact=True).click()
    expect(page.get_by_role('dialog')).to_have_count(0)

def chat(page,name):
    page.get_by_role('button',name='Chats',exact=True).click()
    row=page.locator('.chat-row').filter(has_text=name)
    expect(row).to_have_count(1,timeout=45000)
    row.click()
    expect(page.locator('.chat-subtitle')).to_contain_text('Connected',timeout=45000)
    expect(page.get_by_label('Verified identity')).to_be_visible()
    expect(page.get_by_role('textbox',name='Write a message')).to_be_enabled()

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns'])
    ca,cb=[browser.new_context(viewport={'width':1280,'height':800}) for _ in range(2)]
    if os.environ.get("DAAK_RTC_SIMULATION") == "1":
        for ctx in (ca,cb): ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
    a,b=ca.new_page(),cb.new_page()
    errors=[]
    for page in (a,b): page.on('pageerror',lambda e:errors.append(str(e)))
    ak,bk=setup(a,'Alice'),setup(b,'Bob')
    save(a,bk,'Bob')
    expect(a.locator('.chat-row').filter(has_text='Bob')).to_contain_text('Online',timeout=20000)
    expect(b.locator('.chat-row')).to_have_count(0)
    expect(b.get_by_role('heading',name='Connection request')).to_have_count(0)
    save(b,ak,'Alice')
    # No click on Connect or Accept from either browser.
    chat(a,'Bob');chat(b,'Alice')
    for page in (a,b):
        expect(page.get_by_role('heading',name='Connection request')).to_have_count(0)
        expect(page.locator('.chat-row')).to_have_count(1)
    a.get_by_role('textbox',name='Write a message').fill('Trusted history')
    a.get_by_role('button',name='Send message').click()
    expect(b.locator('.message-bubble').filter(has_text='Trusted history')).to_be_visible()
    # Both clients must negotiate GIF support and preserve the animated bytes.
    gif=base64.b64decode('R0lGODlhAwACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADwAAACwAAAAAAwACAAAIBgABCBwYEAAh+QQBDwABACwAAAAAAwACAIEAAP8AAAAAAAAAAAAIBgABCBwYEAA7')
    expect(a.get_by_role('button',name='Choose a GIF')).to_have_count(0)
    expect(a.get_by_role('button',name='Choose an image')).to_be_enabled(timeout=15000)
    a.locator('input[accept="image/*"]').set_input_files({'name':'animation.gif','mimeType':'image/gif','buffer':gif})
    for page in (a,b):
        image=page.get_by_alt_text('Shared GIF')
        expect(image).to_be_visible(timeout=25000)
        assert image.evaluate('async el => (await (await fetch(el.src)).blob()).type')=='image/gif'
        assert image.evaluate('async el => Array.from(new Uint8Array(await (await fetch(el.src)).arrayBuffer()))')==list(gif)
    a.reload()
    chat(a,'Bob');chat(b,'Alice')
    expect(a.get_by_alt_text('Shared GIF')).to_be_visible()
    expect(a.locator('.message-bubble').filter(has_text='Trusted history')).to_be_visible()
    expect(b.locator('.message-bubble').filter(has_text='Trusted history')).to_be_visible()
    a.get_by_role('button',name='End session').click()
    expect(b.get_by_role('heading',name='Conversation ended')).to_be_visible()
    expect(a.get_by_role('heading',name='Conversation ended')).to_be_visible()
    # Opening a saved conversation is sufficient. No Connect or Reconnect click.
    a.locator('.chat-row').filter(has_text='Bob').click()
    expect(a.locator('.chat-subtitle')).to_contain_text('Connected',timeout=25000)
    expect(b.locator('.chat-subtitle')).to_contain_text('Connected',timeout=25000)
    expect(b.get_by_role('heading',name='Connection request')).to_have_count(0)
    expect(b.locator('.message-bubble').filter(has_text='Trusted history')).to_be_visible()
    # Both identity orderings must work after explicit end, without consent.
    b.get_by_role('button',name='End session').click()
    expect(a.get_by_role('heading',name='Conversation ended')).to_be_visible()
    b.locator('.chat-row').filter(has_text='Alice').click()
    expect(b.locator('.chat-subtitle')).to_contain_text('Connected',timeout=30000)
    expect(a.locator('.chat-subtitle')).to_contain_text('Connected',timeout=30000)
    expect(a.get_by_role('heading',name='Connection request')).to_have_count(0)
    send=b.get_by_role('textbox',name='Write a message')
    send.fill('Reopened without Connect')
    b.get_by_role('button',name='Send message').click()
    expect(a.locator('.message-bubble').filter(has_text='Reopened without Connect')).to_be_visible()
    a.get_by_role('button',name='Conversation details').click()
    a.get_by_role('button',name='Disable automatic connection').click()
    expect(a.get_by_role('button',name='Enable automatic connection')).to_be_visible()
    a.get_by_role('button',name='Close',exact=True).click()
    a.get_by_role('button',name='End session').click()
    expect(b.get_by_role('heading',name='Conversation ended')).to_be_visible()
    a.reload()
    a.locator('.chat-row').filter(has_text='Bob').click()
    expect(a.locator('.message-bubble').filter(has_text='Trusted history')).to_be_visible()
    expect(a.get_by_role('heading',name='Conversation ended')).to_be_visible()
    # Restart both browsers. Persistent End and opt-out must still prevent
    # silent connection after fresh presence checks.
    b.reload()
    expect(b.locator('.network-state')).to_contain_text('Online',timeout=25000)
    a.bring_to_front()
    a.get_by_role('button',name='Contacts',exact=True).click()
    # An in-flight miss may consume the discovery timeout before the next
    # 15-second foreground scan; do not force a refresh in this regression.
    expect(a.locator('.chat-row').filter(has_text='Bob')).to_contain_text('Online',timeout=60000)
    a.wait_for_timeout(16000)
    a.get_by_role('button',name='Chats',exact=True).click()
    a.locator('.chat-row').filter(has_text='Bob').click()
    expect(a.get_by_role('heading',name='Conversation ended')).to_be_visible()
    expect(a.get_by_role('heading',name='Connection request')).to_have_count(0)
    a.get_by_role('button',name='Conversation details').click()
    expect(a.get_by_role('button',name='Enable automatic connection')).to_be_visible()
    assert not errors,errors
    print('PASS: one-sided no prompt, mutual authenticated connection without consent clicks, one conversation, reload/history, persistent opt-out')
    ca.close();cb.close()
    # Fresh users share keys from their identity cards without ever toggling
    # permanent mode. Saving starts the registered identity automatically.
    cc,cd=[browser.new_context(viewport={'width':1280,'height':800}) for _ in range(2)]
    if os.environ.get("DAAK_RTC_SIMULATION") == "1":
        for ctx in (cc,cd): ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
    c,d=cc.new_page(),cd.new_page()
    def temporary_key(page,name):
        page.goto(BASE)
        page.get_by_label('Username',exact=True).fill(name)
        page.get_by_role('button',name='Start chatting').click()
        page.get_by_role('button',name='Share identity QR code').click()
        expect(page.get_by_alt_text('Your permanent contact QR code')).to_be_visible(timeout=15000)
        key=page.evaluate('() => window.GLIdentity.storedPublicKey()')
        page.get_by_role('button',name='Close',exact=True).click()
        expect(page.get_by_role('dialog')).to_have_count(0)
        return key
    ck,dk=temporary_key(c,'Carol'),temporary_key(d,'Dave')
    save(c,dk,'Dave');save(d,ck,'Carol')
    assert c.evaluate("localStorage.getItem('daak.mode')")=='permanent'
    assert d.evaluate("localStorage.getItem('daak.mode')")=='permanent'
    c.get_by_role('button',name='Chats',exact=True).click()
    d.get_by_role('button',name='Chats',exact=True).click()
    expect(c.locator('.chat-row').filter(has_text='Dave')).to_contain_text('Connected',timeout=60000)
    expect(d.locator('.chat-row').filter(has_text='Carol')).to_contain_text('Connected',timeout=60000)
    print('PASS: saving from temporary mode activates permanent identity and creates mutual background chat without row, Connect or Accept clicks')
    cc.close();cd.close();browser.close()
