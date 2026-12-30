"""Local Chromium integration; no public signaling service is required."""
import os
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

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
    context = browser.new_context(viewport={'width':1440,'height':900}, accept_downloads=True)
    pages = [context.new_page() for _ in range(3)]
    errors=[]
    for page in pages:
        page.on('pageerror',lambda err:errors.append(str(err)))
        page.goto(BASE)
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
    bcode=get_code(b); ccode=get_code(c)
    connect(a,bcode)
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=15000)
    expect(a.get_by_role('textbox',name='Write a message')).to_be_disabled()
    b.get_by_role('button',name='Accept',exact=True).click()
    expect(a.get_by_role('textbox',name='Write a message')).to_be_enabled()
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
    a.locator('.chat-row').filter(has_text=bcode).click()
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
    a.screenshot(path=str(shots/'dark.png'))
    a.set_viewport_size({'width':390,'height':844})
    expect(a.locator('.ambient-field')).to_be_hidden()
    a.screenshot(path=str(shots/'mobile.png'))
    a.get_by_role('button',name='Back to chats').click()
    expect(a.locator('.ambient-field')).to_be_visible()
    expect(a.locator('.chat-row')).to_have_count(2)
    a.screenshot(path=str(shots/'mobile-list.png'))
    a.locator('.chat-row').filter(has_text=bcode).click()
    a.get_by_role('button',name='End session').click()
    expect(b.get_by_role('heading',name='Conversation ended')).to_be_visible()
    expect(a.locator('.message-bubble')).to_have_count(0)
    a.get_by_role('button',name='Back to chats').click()
    a.locator('.chat-row').filter(has_text=ccode).click()
    send(a,'Still connected')
    expect(c.locator('.message-bubble').filter(has_text='Still connected')).to_be_visible()
    assert not errors,errors
    print('PASS: full viewport, animated mesh, reduced motion, consent, concurrent local sessions, isolated chats, binary transfer, theme/mobile, ephemeral disconnect')
    context.close();browser.close()
