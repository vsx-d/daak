"""Notification pipeline with two simulated-chat clients and a real worker.
Headless shell can deny notifications even when granted by the test runner.
Mock only the OS delivery boundary in that case, not registration or app code.
"""
import os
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

def dial(a,b,code):
    a.get_by_role("button",name="New connection",exact=True).first.click()
    a.get_by_label("Their code").fill(code)
    a.get_by_role("button",name="Connect",exact=True).click()
    expect(b.get_by_role("heading",name="Connection request")).to_be_visible(timeout=35000)
    b.get_by_role("button",name="Accept",exact=True).click()
    for page in (a,b):expect(page.locator(".chat-subtitle")).to_contain_text("Connected",timeout=25000)

def message(page,text):
    page.get_by_role("textbox",name="Write a message").fill(text)
    page.get_by_role("button",name="Send message").click()

def has_notice(page,kind):
    return page.evaluate("""async kind=>{
      const reg=await navigator.serviceWorker.ready;
      return (await reg.getNotifications()).some(n=>n.data?.kind===kind);
    }""",kind)

def wait_notice(page,kind,present=True):
    page.wait_for_function("""async ({kind,present})=>{
      const reg=await navigator.serviceWorker.ready;
      return (await reg.getNotifications()).some(n=>n.data?.kind===kind)===present;
    }""",arg={"kind":kind,"present":present},timeout=12000)

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=[
      "--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream",
      "--allow-loopback-in-peer-connection","--disable-features=WebRtcHideLocalIpsWithMdns"])
    ca=browser.new_context(viewport={"width":1280,"height":800},permissions=["microphone","notifications"])
    cb=browser.new_context(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,permissions=["microphone","notifications"])
    for ctx in (ca,cb):
        ctx.add_init_script(path=os.path.join(os.path.dirname(__file__),"rtc-simulation.js"))
        ctx.add_init_script("""(() => {
          window.__testHidden=false;
          Object.defineProperty(document,'hidden',{get:()=>window.__testHidden});
          document.hasFocus=()=>!window.__testHidden;
        })()""")
    a,b=ca.new_page(),cb.new_page()
    errors=[]
    for page in (a,b):page.on("pageerror",lambda e:errors.append(str(e)))
    setup(a,"Alice");bc=setup(b,"Bob")
    # The bundled Chromium headless shell may report denied despite the
    # runner granting permissions. In that environment simulate OS delivery at
    # the registration boundary; keep the real service worker and app pipeline.
    mocked=b.evaluate("""async()=>{
      const registration=await navigator.serviceWorker.ready;
      if(Notification.permission==='granted'){
        try{
          await registration.showNotification('Probe',{tag:'daak-probe'});
          for(const n of await registration.getNotifications({tag:'daak-probe'}))n.close();
          return false;
        }catch{}
      }
      Object.defineProperty(Notification,'permission',{get:()=> 'granted'});
      Object.defineProperty(Notification,'requestPermission',{value:async()=> 'granted'});
      const notices=new Map();
      ServiceWorkerRegistration.prototype.showNotification=async function(title,options){
        if(!this.active)throw Error('Worker inactive');
        const n={title,...options,close(){notices.delete(options.tag);}};
        notices.set(options.tag,n);
      };
      ServiceWorkerRegistration.prototype.getNotifications=async function(filter={}){
        return [...notices.values()].filter(n=>!filter.tag||filter.tag===n.tag);
      };
      return true;
    }""")
    print("Notification boundary:", "simulated OS delivery (real worker)" if mocked else "native browser service",flush=True)
    # Opt in; verify real registration, delivery and stored settings.
    b.get_by_role("button",name="Settings",exact=True).click()
    b.get_by_role("button",name="Private notifications").click()
    expect(b.get_by_role("switch",name="Private notifications")).to_have_attribute("aria-checked","true")
    b.get_by_role("button",name="Test notification").click()
    expect(b.get_by_text("Test notification sent.")).to_be_visible(timeout=15000)
    wait_notice(b,"test")
    b.get_by_role("button",name="Close",exact=True).click()
    dial(a,b,bc)
    # Already viewing this chat: ordinary messages do not create duplicate alerts.
    message(a,"Visible message")
    expect(b.locator(".message-bubble").filter(has_text="Visible message")).to_be_visible()
    assert not has_notice(b,"message")
    # Simulated hidden tab. Use the active worker delivery path.
    b.evaluate("window.__testHidden=true")
    message(a,"Private text must not appear in the system notification.")
    wait_notice(b,"message")
    assert b.evaluate("""async()=>{
      const notices=await (await navigator.serviceWorker.ready).getNotifications();
      return notices.some(n=>n.data.kind==='message'&&n.body==='New message.'&&n.tag.startsWith('daak-message-'));
    }""")
    # Immediately after message: call alert cannot be swallowed by message cooldown.
    a.get_by_role("button",name="Voice call",exact=True).click()
    expect(b.get_by_role("dialog",name="Alice")).to_be_visible(timeout=10000)
    wait_notice(b,"call")
    assert has_notice(b,"message")
    b.get_by_role("button",name="Decline",exact=True).click()
    wait_notice(b,"call",False)
    for page in (a,b):page.get_by_role("button",name="Dismiss call status").click()
    b.evaluate("window.__testHidden=false")
    # A focused mobile home/chat-list should receive messages, too.
    b.locator(".chat-header").get_by_role("button",name="Back to chats",exact=True).click()
    expect(b.get_by_role("heading",name="Chats",exact=False)).to_be_visible()
    b.evaluate("""async()=>{for(const n of await (await navigator.serviceWorker.ready).getNotifications())if(n.data.kind==='message')n.close()}""")
    b.wait_for_timeout(2100)
    message(a,"Message while viewing chats")
    wait_notice(b,"message")
    # Dispatch same worker click message to test UI routing; OS click can't be
    # reproduced directly from headless Chromium.
    b.evaluate("""async()=>{
      const n=(await (await navigator.serviceWorker.ready).getNotifications()).find(n=>n.data.kind==='message');
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'daak-notification',session:n.data.session}}));
    }""")
    expect(b.locator(".message-bubble").filter(has_text="Message while viewing chats")).to_be_visible()
    b.locator(".chat-header").get_by_role("button",name="Back to chats",exact=True).click()
    b.get_by_role("button",name="Settings",exact=True).click()
    b.get_by_role("button",name="Private notifications").click()
    expect(b.get_by_role("switch",name="Private notifications")).to_have_attribute("aria-checked","false")
    wait_notice(b,"message",False)
    assert not errors,errors
    print("PASS: service-worker delivery path, test/permission, privacy, foreground suppression, background message, independent call alert, decline cleanup, mobile list alert, click routing and opt-out",flush=True)
    browser.close()
