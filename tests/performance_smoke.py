"""Interleaved cold-load smoke benchmark, not a Lighthouse/field-data score.
Usage: python tests/performance_smoke.py BASELINE_URL CURRENT_URL
Use local production builds. Narrow viewport + 4x CPU throttling models a
slower device, but is not a measurement of an actual phone or network.
"""
import json, os, statistics, sys
from playwright.sync_api import sync_playwright
urls = dict(zip(("baseline", "hybrid"), sys.argv[1:3]))
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    for mode, viewport, cpu in [("desktop",{"width":1440,"height":900},1),("narrow_4x_cpu",{"width":390,"height":844},4)]:
        results={name:[] for name in urls}
        for trial in range(3):
            for name in (list(urls) if trial%2==0 else list(reversed(urls))):
                context=browser.new_context(viewport=viewport,device_scale_factor=1,has_touch=mode!="desktop",service_workers="block")
                context.add_init_script("""window.__bench={long:0};new PerformanceObserver(list=>{for(const e of list.getEntries())window.__bench.lcp=e.startTime}).observe({type:'largest-contentful-paint',buffered:true});new PerformanceObserver(list=>{window.__bench.long+=list.getEntries().reduce((s,e)=>s+e.duration,0)}).observe({type:'longtask',buffered:true});""")
                page=context.new_page()
                cdp=context.new_cdp_session(page);cdp.send("Emulation.setCPUThrottlingRate",{"rate":cpu})
                page.bring_to_front()
                page.goto(urls[name],wait_until="load")
                page.get_by_label("Username",exact=True).wait_for()
                page.wait_for_timeout(1800)
                result=page.evaluate("""()=>({fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,lcp:window.__bench.lcp??null,dcl:performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,long:window.__bench.long})""")
                results[name].append(result)
                context.close()
        for name,items in results.items():
            med={key:round(statistics.median([item[key] for item in items if item[key] is not None]),1) for key in items[0] if any(item[key] is not None for item in items)}
            print(mode,name,json.dumps({"runs":items,"median":med}),flush=True)
    browser.close()
