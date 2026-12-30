"""Local Chromium integration; no public signaling service is required."""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('DAAK_TEST_URL', 'http://127.0.0.1:4173')

def get_code(page):
    page.get_by_role('button', name='New connection', exact=True).first.click()
    code = page.locator('.share-code strong').inner_text()
    page.get_by_role('button', name='Close', exact=True).click()
    return code

def connect(page, code):
    page.get_by_role('button', name='New connection', exact=True).first.click()
    page.get_by_label('Their code').fill(code)
    page.get_by_role('button', name='Connect', exact=True).click()

def send(page, value):
    page.get_by_role('textbox', name='Write a message').fill(value)
    page.get_by_role('button', name='Send message').click()

def contrast(fg, bg):
    def luminance(color):
        channels=[int(v)/255 for v in re.findall(r'\d+', color)[:3]]
        linear=[v/12.92 if v <= 0.04045 else ((v+0.055)/1.055)**2.4 for v in channels]
        return sum(v*w for v,w in zip(linear,[0.2126,0.7152,0.0722]))
    hi,lo=sorted([luminance(fg),luminance(bg)],reverse=True)
    return (hi+0.05)/(lo+0.05)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':900}, accept_downloads=True)
    pages = [context.new_page() for _ in range(3)]
    errors=[]
    for i,page in enumerate(pages):
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto(BASE)
        page.bring_to_front()
        if page.get_by_label("Username",exact=True).is_visible():
            if i==0:
                Path(".impeccable/review").mkdir(parents=True,exist_ok=True)
                page.screenshot(path=".impeccable/review/onboarding.png")
            page.get_by_label("Username",exact=True).fill(["Alice","Bob","Charlie"][i])
            page.get_by_role("button",name="Start chatting").click()
            if i==0:
                expect(page.locator(".launch-mark")).to_be_visible()
                assert page.locator(".launch-mark").evaluate("el => getComputedStyle(el).animationName")=="launch-zoom"
                page.screenshot(path=".impeccable/review/launch-zoom.png", animations="allow")
                expect(page.locator(".onboarding-overlay")).to_have_count(0)
        else:
            page.get_by_role("button",name="My identity").click()
            page.get_by_role("button",name="Edit username on card").click()
            page.get_by_label("Edit username",exact=True).fill(["Alice","Bob","Charlie"][i])
            page.get_by_role("button",name="Save username").click()
            page.get_by_role("button",name="Close",exact=True).click()
        expect(page.get_by_role('heading',name='Good to see you.')).to_be_visible()
    a,b,c=pages
    a.bring_to_front()
    shots=Path(os.environ.get('DAAK_SHOTS','.impeccable/review'))
    shots.mkdir(parents=True,exist_ok=True)
    for width,height in [(1440,900),(1920,1080),(2560,1440),(900,720)]:
        a.set_viewport_size({'width':width,'height':height})
        box=a.locator('.app-shell').bounding_box()
        assert box == {'x':0,'y':0,'width':width,'height':height},box
        assert a.locator('.chat-region').evaluate('(el) => getComputedStyle(el).backgroundColor').startswith('rgb(')
    a.set_viewport_size({'width':1440,'height':900})
    footer=a.locator('.sidebar-actions .new-button')
    assert footer.bounding_box()['y']>900*.65
    assert a.locator('.sidebar-footer .new-button').count()==0
    assert footer.evaluate('el=>getComputedStyle(el).webkitTapHighlightColor')=='rgba(0, 0, 0, 0)'
    assert footer.bounding_box()['y']+footer.bounding_box()['height']<a.locator('.sidebar-footer').bounding_box()['y']
    assert a.locator('.identity-row').bounding_box()['y']<a.locator('.network-state').bounding_box()['y']
    code_before=get_code(a)
    a.get_by_role('button',name='Share identity QR code').click()
    expect(a.get_by_role('dialog',name='My identity')).to_be_visible()
    expect(a.get_by_alt_text('Your permanent contact QR code')).to_be_visible()
    expect(a.get_by_role('button',name='Use permanent identity')).to_be_enabled()
    qr=a.get_by_alt_text('Your permanent contact QR code').get_attribute('src')
    a.screenshot(path=str(shots/'qr-direct.png'))
    a.get_by_role('button',name='Close',exact=True).click()
    expect(a.get_by_role('dialog')).to_have_count(0)
    assert get_code(a)==code_before
    a.get_by_role('button',name='Share identity QR code').click()
    expect(a.get_by_alt_text('Your permanent contact QR code')).to_have_attribute('src',qr)
    a.get_by_role('button',name='Close',exact=True).click()
    expect(a.get_by_role('dialog')).to_have_count(0)
    motion=lambda: a.locator('.ambient-field').evaluate("el => getComputedStyle(el, '::before').transform")
    a.screenshot(path=str(shots/'empty-light.png'))
    starting_transform=motion()
    a.wait_for_timeout(1800)
    assert motion()!=starting_transform, 'Fluid backdrop should move'
    a.screenshot(path=str(shots/'empty-light-motion.png'))
    a.emulate_media(reduced_motion='reduce')
    assert a.locator('.ambient-field').evaluate("el => getComputedStyle(el, '::before').animationName")=='none'
    a.screenshot(path=str(shots/'empty-light-reduced.png'))
    a.emulate_media(reduced_motion='no-preference')
    a.get_by_role('button',name='Settings',exact=True).click()
    a.get_by_role('button',name='Theme Light').click()
    a.screenshot(path=str(shots/'dark-settings.png'))
    a.get_by_role('button',name='Close',exact=True).click()
    expect(a.locator('html')).to_have_attribute('data-theme','dark')
    assert a.locator('.chat-region').evaluate('(el) => getComputedStyle(el).backgroundColor')=='rgb(25, 27, 33)'
    assert a.locator('.sidebar').evaluate("el => getComputedStyle(el).backgroundImage").startswith('linear-gradient')
    assert a.locator('meta[name=theme-color]').get_attribute('content')=='#191b21'
    a.screenshot(path=str(shots/'empty-dark.png'))
    a.get_by_role('button',name='Settings',exact=True).click()
    a.get_by_role('button',name='Theme Dark').click()
    a.get_by_role('button',name='Close',exact=True).click()
    bcode=get_code(b); ccode=get_code(c)
    connect(a,bcode)
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=15000)
    expect(b.get_by_text('Alice wants to connect.',exact=True)).to_be_visible()
    expect(a.get_by_role('textbox',name='Write a message')).to_be_disabled()
    b.get_by_role('button',name='Accept',exact=True).click()
    expect(a.get_by_role('textbox',name='Write a message')).to_be_enabled()
    expect(a.locator('.chat-title')).to_contain_text('Bob')
    a.get_by_role('textbox',name='Write a message').fill('Typing test')
    expect(b.locator('.typing-indicator')).to_be_visible()
    send(a,'Hello from Daak')
    expect(b.get_by_text('Hello from Daak',exact=True).first).to_be_visible()
    send(b,'Hi, connected!')
    expect(a.get_by_text('Hi, connected!',exact=True).first).to_be_visible()
    connect(a,ccode)
    expect(c.get_by_role('heading',name='Connection request')).to_be_visible(timeout=15000)
    c.get_by_role('button',name='Accept',exact=True).click()
    expect(a.get_by_role('textbox',name='Write a message')).to_be_enabled()
    send(a,'Second session only')
    expect(c.get_by_text('Second session only',exact=True).first).to_be_visible()
    expect(b.get_by_text('Second session only',exact=True)).to_have_count(0)
    a.locator('.chat-row').filter(has_text="Bob").click()
    expect(a.locator('.message-bubble').filter(has_text='Hi, connected!')).to_be_visible()
    expect(a.locator('.message-bubble').filter(has_text='Second session only')).to_have_count(0)
    expect(a.get_by_role('button',name='Attach a file')).to_be_enabled(timeout=15000)
    payload=b'Daak binary smoke test\x00\xff'*10
    a.locator('input[type=file]').first.set_input_files({'name':'smoke.bin','mimeType':'application/octet-stream','buffer':payload})
    expect(b.get_by_role('button',name='Accept file')).to_be_visible()
    b.get_by_role('button',name='Accept file').click()
    expect(b.get_by_role('button',name='Download')).to_be_visible(timeout=20000)
    with b.expect_download() as dl:
        b.get_by_role('button',name='Download').click()
    assert Path(dl.value.path()).read_bytes()==payload
    b.get_by_role('button',name='Dismiss',exact=True).click()
    a.get_by_role('button',name='Dismiss',exact=True).click()
    a.screenshot(path=str(shots/'desktop.png'))
    a.get_by_role('button',name='Settings',exact=True).click()
    a.get_by_role('button',name='Theme Light').click()
    a.get_by_role('button',name='Close',exact=True).click()
    for selector in ['.message-row.in .message-bubble','.message-row.out .message-bubble','.composer']:
        fg,bg=a.locator(selector).first.evaluate('el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]')
        assert contrast(fg,bg)>=4.5,(selector,fg,bg)
    a.get_by_role('textbox',name='Write a message').fill('See you soon!')
    a.screenshot(path=str(shots/'dark.png'))
    a.get_by_role('textbox',name='Write a message').fill('')
    a.set_viewport_size({'width':390,'height':844})
    expect(a.locator('.ambient-field')).to_be_hidden()
    a.screenshot(path=str(shots/'mobile.png'))
    a.go_back()
    expect(a.locator('.ambient-field')).to_be_visible()
    expect(a.locator('.chat-row')).to_have_count(2)
    a.screenshot(path=str(shots/'mobile-list.png'))
    footer=a.locator('.sidebar-actions .new-button')
    box=footer.bounding_box()
    assert box['y']>844*.65 and box['width']>=44 and box['height']>=44,box
    assert box['y']+box['height']<a.locator('.sidebar-footer').bounding_box()['y']
    assert a.locator('.identity-row').bounding_box()['y']<a.locator('.network-state').bounding_box()['y']
    a.get_by_role('button',name='Share identity QR code').click()
    expect(a.get_by_alt_text('Your permanent contact QR code')).to_be_visible()
    expect(a.get_by_role('button',name='Use permanent identity')).to_be_disabled()
    a.screenshot(path=str(shots/'qr-mobile.png'))
    a.get_by_role('button',name='Close',exact=True).click()
    expect(a.get_by_role('dialog')).to_have_count(0)
    a.locator('.chat-row').filter(has_text="Bob").click()
    a.get_by_role('button',name='End session').click()
    expect(b.get_by_role('heading',name='Conversation ended')).to_be_visible()
    expect(a.locator('.message-bubble')).to_have_count(2)
    a.get_by_role('button',name='Back to chats').click()
    a.locator('.chat-row').filter(has_text="Charlie").click()
    send(a,'Still connected')
    expect(c.locator('.message-bubble').filter(has_text='Still connected')).to_be_visible()
    a.get_by_role('button',name='Back to chats').click()
    a.locator('.chat-row').filter(has_text="Bob").click()
    a.get_by_role('button',name='Reconnect',exact=True).click()
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=15000)
    b.get_by_role('button',name='Decline',exact=True).click()
    expect(a.get_by_role('heading',name='Conversation ended')).to_be_visible()
    a.get_by_role('button',name='Reconnect',exact=True).click()
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=15000)
    b.get_by_role('button',name='Accept',exact=True).click()
    expect(a.get_by_role('textbox',name='Write a message')).to_be_enabled()
    expect(a.locator('.message-bubble')).to_have_count(2)
    send(a,'Temporary reconnect, same row')
    expect(b.locator('.message-bubble').filter(has_text='Temporary reconnect, same row')).to_be_visible()
    a.get_by_role('button',name='Back to chats').click()
    expect(a.locator('.chat-row')).to_have_count(2)
    expect(b.locator('.chat-row')).to_have_count(1)
    a.locator('.chat-row').filter(has_text='Bob').click()
    a.get_by_role('button',name='Conversation details').click()
    a.get_by_role('button',name='Delete session').click()
    a.get_by_role('button',name='Delete session').click()
    expect(a.locator('.chat-row')).to_have_count(1)
    # A new user with reduced motion skips the fullscreen zoom.
    reduced=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
    r=reduced.new_page()
    r.goto(BASE)
    r.get_by_label('Username',exact=True).fill('Reduced Motion')
    r.get_by_role('button',name='Start chatting').click()
    expect(r.locator('.onboarding-overlay')).to_have_count(0)
    expect(r.locator('.launch-mark')).to_have_count(0)
    r.get_by_role('button',name='Share identity QR code').click()
    expect(r.get_by_alt_text('Your permanent contact QR code')).to_be_visible()
    assert r.locator('.identity-float').evaluate('el=>getComputedStyle(el).animationName')=='none'
    reduced.close()
    assert not errors,errors
    print('PASS: full viewport, animated mesh, reduced motion, consent, concurrent local sessions, isolated chats, binary transfer, theme/mobile, local history on disconnect, direct QR, bottom action, fullscreen launch and reduced motion')
    context.close();browser.close()
