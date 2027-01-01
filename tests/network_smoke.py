"""Separate profiles: real WebRTC by default, or explicit test-only simulation."""
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('DAAK_NETWORK_TEST_URL', 'http://127.0.0.1:4174')
SHOTS = Path(os.environ.get('DAAK_SHOTS', '.impeccable/review'))

def permanent(page, keep_open=False):
    page.get_by_role('button', name='New connection', exact=True).first.click()
    page.get_by_role('button', name='Permanent identity', exact=True).click()
    expect(page.get_by_alt_text('Your permanent contact QR code')).to_be_visible(timeout=15000)
    expect(page.locator('.network-state')).to_contain_text('Online', timeout=15000)
    key=page.evaluate('() => window.GLIdentity.storedPublicKey()')
    if not keep_open:
        page.get_by_role('button',name='Close',exact=True).click()
    return key

def save(page, key, name):
    page.get_by_role('button',name='Contacts',exact=True).click()
    page.get_by_role('button',name='Add a contact').click()
    page.get_by_label('Contact link or public key').fill(key)
    page.get_by_label('Contact name').fill(name)
    page.get_by_role('button',name='Save contact',exact=True).click()
    expect(page.locator('.chat-row').filter(has_text=name)).to_contain_text('Online',timeout=20000)

def connected(page):
    expect(page.locator('.chat-subtitle')).to_contain_text('Connected',timeout=25000)
    expect(page.get_by_role('textbox',name='Write a message')).to_be_enabled()
    expect(page.get_by_label('Verified identity')).to_be_visible()

def send(page, text):
    page.get_by_role('textbox',name='Write a message').fill(text)
    page.get_by_role('button',name='Send message').click()

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns'])
    contexts=[browser.new_context(viewport={'width':1280,'height':800}) for _ in range(3)]
    pages=[]
    errors=[]
    for i,ctx in enumerate(contexts):
        # Observe real data channels for a transport interruption; do not alter signaling or auth.
        ctx.add_init_script("""(() => {
            window.__testDataChannels = [];
            const original = RTCPeerConnection.prototype.createDataChannel;
            RTCPeerConnection.prototype.createDataChannel = function (...args) {
                const dc = original.apply(this, args);
                window.__testDataChannels.push(dc);
                return dc;
            };
        })();""")
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(BASE)
        page.get_by_label("Username",exact=True).fill(["Alice","Bob","Charlie"][i])
        page.get_by_role("button",name="Start chatting").click()
        expect(page.get_by_role('heading',name='Good to see you.')).to_be_visible()
        expect(page.locator('.network-state')).to_contain_text('Online',timeout=15000)
        pages.append(page)
    a,b,c=pages
    SHOTS.mkdir(parents=True,exist_ok=True)
    # Local avatar upload and remote display use an actual raster image.
    b.get_by_role('button',name='My identity').click()
    b.locator('input[type=file]').set_input_files(str(Path('public/icon-192.png').resolve()))
    b.get_by_role('button',name='Apply crop').click()
    expect(b.locator('.identity-front .avatar img')).to_be_visible()
    b.get_by_role('button',name='Close',exact=True).click()
    bkey=permanent(b,keep_open=True)
    b.screenshot(path=str(SHOTS/'qr-glass.png'))
    save(a,bkey,'Browser B')
    # Saving a contact automatically activates permanent mode without a separate toggle.
    a.get_by_role('button',name='Connect',exact=True).click()
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=25000)
    expect(b.get_by_role('dialog')).to_have_count(0)
    expect(b.get_by_text('Alice wants to connect.',exact=True)).to_be_visible()
    assert b.locator('.request-controls').evaluate("e=>getComputedStyle(e).backgroundColor")=='rgb(255, 255, 255)'
    accept=b.get_by_role('button',name='Accept',exact=True).bounding_box()
    save_contact=b.get_by_role('button',name='Save to contacts',exact=True).bounding_box()
    assert save_contact['y']>accept['y']+accept['height']
    b.set_viewport_size({'width':390,'height':844})
    b.screenshot(path=str(SHOTS/'request-mobile.png'))
    b.set_viewport_size({'width':1280,'height':800})
    expect(a.get_by_role('textbox',name='Write a message')).to_be_disabled()
    b.screenshot(path=str(SHOTS/'permanent-request.png'))
    b.get_by_role('button',name='Accept',exact=True).click()
    connected(a); connected(b)
    expect(b.locator('.chat-title')).to_contain_text('Alice')
    expect(a.locator('.chat-header .avatar img')).to_be_visible()
    a.get_by_role('textbox',name='Write a message').fill('Typing test')
    expect(b.locator('.typing-indicator')).to_be_visible()
    send(a,'A message before reconnect')
    expect(b.locator('.message-bubble').filter(has_text='A message before reconnect')).to_be_visible()
    # An incoming request is visible while B already has A's chat open.
    save(c,bkey,'Browser B')
    c.get_by_role('button',name='Connect',exact=True).click()
    expect(b.locator('.incoming-banner')).to_be_visible(timeout=25000)
    expect(b.locator('.message-bubble').filter(has_text='A message before reconnect')).to_be_visible()
    b.screenshot(path=str(SHOTS/'concurrent-request.png'))
    b.get_by_role('button',name='Review',exact=True).click()
    b.get_by_role('button',name='Accept',exact=True).click()
    connected(c); connected(b)
    b.locator('.chat-row').filter(has_text='A message before reconnect').click()
    expect(b.locator('.message-bubble').filter(has_text='A message before reconnect')).to_be_visible()
    # Mode switching parks the permanent route without disconnecting its chat.
    a.get_by_role('button',name='New connection',exact=True).first.click()
    temporary=a.get_by_role('button',name='Temporary code',exact=True)
    temporary.click()
    expect(temporary).to_have_attribute('aria-pressed','true')
    a.get_by_role('button',name='Close',exact=True).click()
    connected(a); connected(b)
    # Abrupt transport failure on the parked identity retains chat and consent.
    a.wait_for_timeout(800)
    old_label=a.evaluate("""() => {
        const channel=window.__testDataChannels.find(c => c.readyState==='open' && c.label.startsWith('dc_'));
        if (!channel) throw Error('No open PeerJS messaging channel');
        channel.close(); return channel.label;
    }""")
    expect(a.locator('.chat-subtitle')).to_have_text(re.compile('Waiting for peer|Reconnecting'),timeout=10000)
    connected(a); connected(b)
    expect(a.locator('.chat-row')).to_have_count(1)
    expect(b.locator('.chat-row')).to_have_count(2)
    expect(a.locator('.message-bubble').filter(has_text='A message before reconnect')).to_be_visible()
    expect(b.locator('.message-bubble').filter(has_text='A message before reconnect')).to_be_visible()
    send(a,'Same recovered conversation')
    expect(b.locator('.message-bubble').filter(has_text='Same recovered conversation')).to_be_visible()
    # The recovered transport uses the v3.1 resume label, not the original channel.
    assert a.evaluate("(old) => window.__testDataChannels.some(c => c.readyState==='open' && c.label==='ghostlink-resume-v1' && c.label!==old)",old_label)
    permanent(a)  # switching back also preserves the recovered chat
    connected(a); connected(b)
    # Intentional end retains history; retry uses the same row with fresh consent.
    a.get_by_role('button',name='End session').click()
    expect(b.get_by_role('heading',name='Conversation ended')).to_be_visible()
    expect(a.locator('.message-bubble')).to_have_count(2)
    a.get_by_role('button',name='Reconnect',exact=True).click()
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=25000)
    b.get_by_role('button',name='Accept',exact=True).click()
    connected(a); connected(b)
    expect(a.locator('.chat-row')).to_have_count(1)
    expect(b.locator('.chat-row')).to_have_count(2)
    expect(a.locator('.message-bubble')).to_have_count(2)
    expect(b.locator('.message-bubble')).to_have_count(2)
    send(a,'New consent, same row')
    expect(b.locator('.message-bubble').filter(has_text='New consent, same row')).to_be_visible()
    a.get_by_role('button',name='Conversation details').click()
    a.get_by_role('button',name='Request chat history').click()
    expect(b.get_by_text('Alice requests chat history')).to_be_visible()
    b.get_by_role('button',name='Decline history').click()
    expect(a.get_by_text('History request declined.')).to_be_visible()
    a.get_by_role('button',name='Conversation details').click()
    a.get_by_role('button',name='Request chat history').click()
    b.get_by_role('button',name='Share history').click()
    expect(a.get_by_text('History received.')).to_be_visible()
    expect(a.locator('.message-bubble')).to_have_count(3)
    # Local deletion removes one copy, then permission restores the other copy.
    a.get_by_role('button',name='Conversation details').click()
    a.get_by_role('button',name='Delete session').click()
    a.get_by_role('button',name='Delete session').click()
    expect(a.locator('.chat-row')).to_have_count(0)
    expect(b.locator('.message-bubble')).to_have_count(3)
    a.get_by_role('button',name='Contacts',exact=True).click()
    a.locator('.chat-row').filter(has_text='Browser B').click()
    expect(a.locator('.chat-header .avatar img')).to_be_visible()
    # A silent auto-open attempt cannot prompt an unsaved peer. A deliberate
    # manual reconnect still requests fresh consent.
    expect(b.get_by_role('heading',name='Connection request')).to_have_count(0)
    a.get_by_role('button',name=re.compile('^(Connect|Reconnect)$')).click()
    expect(b.get_by_role('heading',name='Connection request')).to_be_visible(timeout=25000)
    b.get_by_role('button',name='Accept',exact=True).click()
    connected(a); connected(b)
    expect(a.locator('.message-bubble')).to_have_count(0)
    a.get_by_role('button',name='Conversation details').click()
    a.get_by_role('button',name='Request chat history').click()
    expect(b.get_by_text('Alice requests chat history')).to_be_visible()
    b.get_by_role('button',name='Share history').click()
    expect(a.locator('.message-bubble')).to_have_count(3)
    expect(a.get_by_text('History received.')).to_be_visible()
    a.reload()
    expect(a.locator('.chat-row').filter(has_text='Browser B')).to_be_visible()
    a.locator('.chat-row').filter(has_text='Browser B').click()
    expect(a.locator('.message-bubble')).to_have_count(3)
    assert not errors,errors
    transport='simulated data channels' if os.environ.get('DAAK_SIMULATION') else 'real WebRTC'
    print(f'PASS ({transport}): signed presence, permanent registration, authentication, prompt with sharing modal and active chat, recovery with history, fresh consent without duplicate rows, avatars, typing, local deletion, permission-based history restoration and reload')
    for ctx in contexts: ctx.close()
    browser.close()
