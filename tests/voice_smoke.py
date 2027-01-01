"""Two isolated clients: chat signaling + native audio WebRTC with fake microphone.
Run against hybrid-simulation or simulation. The chat data pipe is simulated,
but voice always uses the browser's native WebRTC media stack.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE=os.environ.get("DAAK_NETWORK_TEST_URL","http://127.0.0.1:4176")
SHOTS=Path(".impeccable/review")
SHOTS.mkdir(parents=True,exist_ok=True)

def setup(page,name):
    page.goto(BASE)
    page.get_by_label("Username",exact=True).fill(name)
    page.get_by_role("button",name="Start chatting").click()
    expect(page.locator(".network-state")).to_contain_text("Online",timeout=25000)
    page.get_by_role("button",name="New connection",exact=True).first.click()
    code=page.locator(".share-code strong").inner_text()
    page.get_by_role("button",name="Close",exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    return code

def dial(a,b,code):
    a.get_by_role("button",name="New connection",exact=True).first.click()
    a.get_by_label("Their code").fill(code)
    a.get_by_role("button",name="Connect",exact=True).click()
    expect(b.get_by_role("heading",name="Connection request")).to_be_visible(timeout=35000)
    b.get_by_role("button",name="Accept",exact=True).click()
    for page in (a,b):
        expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=25000)
        expect(page.get_by_role("button",name="Voice call",exact=True)).to_be_enabled()

def tracks(page):
    return page.evaluate("() => window.__voiceTracks.map(t=>({state:t.readyState,enabled:t.enabled}))")

def no_live(page):
    assert all(t["state"]=="ended" for t in tracks(page)),tracks(page)

def ring(a,b):
    before=b.evaluate("window.__ringStarts")
    a.get_by_role("button",name="Voice call",exact=True).click()
    expect(b.get_by_role("dialog",name="Alice")).to_be_visible(timeout=10000)
    expect(b.get_by_text("Incoming voice call",exact=True)).to_be_visible()
    expect(a.locator(".call-timeline-event").last).to_contain_text("You started a voice call")
    expect(b.locator(".call-timeline-event").last).to_contain_text("Alice started a voice call")
    b.wait_for_function("(before)=>window.__ringStarts >= before + 4",arg=before,timeout=10000)
    assert a.evaluate("window.__ringStarts")==0
    return before

def silent(page):
    page.wait_for_function("window.__ringGains.size === 0")

def saved_events(page):
    return page.evaluate("""() => new Promise((resolve,reject)=>{
      const r=indexedDB.open('daak-local-v2',1);
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>{
        const db=r.result,q=db.transaction('history').objectStore('history').getAll();
        q.onsuccess=()=>{db.close();resolve(q.result.flatMap(row=>row.messages.filter(m=>m.callEvent)));};
        q.onerror=()=>{db.close();reject(q.error);};
      };
    })""")

def call_status(page,value):
    expect(page.get_by_role("region",name="Voice call controls")).to_contain_text(value,timeout=30000)

def dismiss(page):
    page.get_by_role("button",name="Dismiss call status").click()

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=[
        "--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",
        "--autoplay-policy=user-gesture-required","--allow-loopback-in-peer-connection",
        "--disable-features=WebRtcHideLocalIpsWithMdns"])
    ca=browser.new_context(viewport={"width":1280,"height":800},permissions=["microphone"])
    cb=browser.new_context(viewport={"width":390,"height":844},permissions=["microphone"])
    for ctx in (ca,cb):
        ctx.add_init_script(path=str(Path(__file__).with_name("rtc-simulation.js")))
        ctx.add_init_script("""(() => {
          const NativeAudio=window.AudioContext;
          window.__ringStarts=0;window.__ringGains=new Set();
          window.AudioContext=class extends NativeAudio{
            createOscillator(){const n=super.createOscillator(),start=n.start.bind(n);n.start=(...args)=>{window.__ringStarts++;return start(...args);};return n;}
            createGain(){const n=super.createGain(),connect=n.connect.bind(n),disconnect=n.disconnect.bind(n);n.connect=(...args)=>{window.__ringGains.add(n);return connect(...args);};n.disconnect=(...args)=>{window.__ringGains.delete(n);return disconnect(...args);};return n;}
          };
          const native=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          window.__voiceTracks=[];window.__voicePCs=[];window.__voiceRequests=0;window.__denyMic=false;
          navigator.mediaDevices.getUserMedia=async c=>{
            window.__voiceRequests++;
            if(window.__denyMic)throw new DOMException('Test permission denial','NotAllowedError');
            const stream=await native(c);window.__voiceTracks.push(...stream.getTracks());return stream;
          };
          if(!window.__VoiceTestPC){
            const Native=window.RTCPeerConnection;
            window.RTCPeerConnection=class extends Native {constructor(...args){super(...args);window.__voicePCs.push(this);this.addEventListener('icecandidate',e=>console.debug('Voice ICE',e.candidate?.type||'done'));this.addEventListener('connectionstatechange',()=>console.debug('Voice PC',this.connectionState));}};
          }
        })()""")
    a,b=ca.new_page(),cb.new_page()
    errors=[]
    for page in (a,b):
        page.on("pageerror",lambda e:errors.append(str(e)))
        if os.environ.get("DAAK_TEST_TRACE"):page.on("console",lambda m:print("browser:",m.text,flush=True) if m.text.startswith("Voice ") else None)
    setup(a,"Alice");bc=setup(b,"Bob");dial(a,b,bc)
    print("PASS: voice capability negotiated on the accepted chat",flush=True)
    a.evaluate("window.__denyMic=true")
    a.get_by_role("button",name="Voice call",exact=True).click()
    call_status(a,"Microphone unavailable")
    expect(b.get_by_text("Incoming voice call",exact=True)).to_have_count(0)
    expect(a.locator(".call-timeline-event")).to_have_count(0)
    dismiss(a);a.evaluate("window.__denyMic=false")
    # Caller requests mic; ringing must not touch recipient's mic or media PC.
    before=ring(a,b)
    b.wait_for_function("(before)=>window.__ringStarts >= before + 8",arg=before,timeout=10000)
    assert b.evaluate("window.__voiceRequests")==0
    assert b.evaluate("window.__voicePCs.length")==0
    b.screenshot(path=str(SHOTS/"voice-incoming-mobile.png"),animations="disabled")
    b.evaluate("document.documentElement.dataset.theme = 'dark'")
    b.screenshot(path=str(SHOTS/"voice-incoming-dark-mobile.png"),animations="disabled")
    b.evaluate("document.documentElement.dataset.theme = 'light'")
    b.get_by_role("button",name="Decline",exact=True).click()
    call_status(a,"Call declined");call_status(b,"Call declined")
    silent(b)
    stopped=b.evaluate("window.__ringStarts")
    for page in (a,b):expect(page.locator(".call-timeline-event").last).to_contain_text("Voice call declined")
    b.wait_for_timeout(2500)
    assert b.evaluate("window.__ringStarts")==stopped
    no_live(a);no_live(b);dismiss(a);dismiss(b)
    print("PASS: microphone denial, incoming consent, decline and resource cleanup",flush=True)
    # Test caller cancellation with a ringing recipient.
    ring(a,b);a.get_by_role("button",name="Cancel call").click()
    call_status(a,"Call ended");call_status(b,"Call ended")
    silent(b)
    expect(a.locator(".call-timeline-event").last).to_contain_text("Voice call cancelled")
    expect(b.locator(".call-timeline-event").last).to_contain_text("Missed voice call")
    no_live(a);no_live(b);dismiss(a);dismiss(b)
    print("PASS: cancellation ends both sides without accessing recipient mic",flush=True)
    # A fully accepted call must establish its dedicated audio transport.
    ring(a,b);b.get_by_role("button",name="Accept",exact=True).click()
    silent(b)
    for page in (a,b):
        expect(page.get_by_role("button",name="End call",exact=True)).to_be_visible(timeout=35000)
        expect(page.locator(".voice-strip time")).to_be_visible()
        assert page.evaluate("() => document.querySelector('audio').srcObject?.getAudioTracks().length")==1
    for page in (a,b):
        page.wait_for_function("""async () => {
              const pc=window.__voicePCs.find(x=>x.getSenders().some(s=>s.track?.kind==='audio') && x.connectionState==='connected');
              if(!pc)return false;
              const stats=await pc.getStats();
              return [...stats.values()].some(x=>x.type==='outbound-rtp'&&x.kind==='audio'&&x.bytesSent>0)
                && [...stats.values()].some(x=>x.type==='inbound-rtp'&&x.kind==='audio'&&x.bytesReceived>0);
            }""",timeout=15000)
    a.screenshot(path=str(SHOTS/"voice-active-desktop.png"),animations="disabled")
    b.screenshot(path=str(SHOTS/"voice-active-mobile.png"),animations="disabled")
    a.get_by_role("button",name="Mute microphone").click()
    expect(a.get_by_role("button",name="Unmute microphone")).to_have_attribute("aria-pressed","true")
    assert not tracks(a)[-1]["enabled"]
    a.get_by_role("button",name="Unmute microphone").click()
    assert tracks(a)[-1]["enabled"]
    a.get_by_role("textbox",name="Write a message").fill("Text during voice call")
    a.get_by_role("button",name="Send message").click()
    expect(b.locator(".message-bubble").filter(has_text="Text during voice call")).to_be_visible()
    b.get_by_role("button",name="End call",exact=True).click()
    for page in (a,b):
        call_status(page,"Call ended");no_live(page)
        expect(page.locator(".chat-subtitle")).to_contain_text("Connected")
        expect(page.locator(".call-timeline-event").last).to_contain_text("Voice call ended ·")
        expect(page.locator(".call-timeline-event [data-read-id]")).to_have_count(0)
        dismiss(page)
    for page,suffix in [(a,"desktop"),(b,"mobile")]:
        page.screenshot(path=str(SHOTS/f"voice-timeline-{suffix}.png"),animations="disabled")
        page.evaluate("document.documentElement.dataset.theme = 'dark'")
        page.screenshot(path=str(SHOTS/f"voice-timeline-dark-{suffix}.png"),animations="disabled")
        page.evaluate("document.documentElement.dataset.theme = 'light'")
    print("PASS: accepted call, audio tracks, mute/unmute, concurrent messages and reciprocal hangup (native bidirectional RTP)",flush=True)
    ring(a,b);b.get_by_role("button",name="Accept",exact=True).click()
    for page in (a,b):expect(page.get_by_role("button",name="End call",exact=True)).to_be_visible(timeout=35000)
    a.get_by_role("button",name="End session").click()
    for page in (a,b):
        expect(page.get_by_role("heading",name="Conversation ended")).to_be_visible(timeout=10000)
        call_status(page,"Voice connection interrupted")
        no_live(page)
    for page in (a,b):
        # History writes are debounced. Check the real IDB, then reload it.
        page.wait_for_timeout(1600)
        events=saved_events(page)
        assert len(events)==8,events
        assert len({m["id"] for m in events})==8
        assert events[-1]["text"].startswith("Voice call interrupted")
        page.reload()
        expect(page.locator(".network-state")).to_contain_text("Online",timeout=25000)
        assert saved_events(page)==events
    print("PASS: call notices persist across reloads; ringtone repeats and stops correctly",flush=True)
    assert not errors,errors
    print("PASS: ending the chat releases both microphones and call transport",flush=True)
    browser.close()
