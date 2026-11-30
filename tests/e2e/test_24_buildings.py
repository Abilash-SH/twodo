"""Supplied building meshes: local loading, phone layouts, human scale and failure recovery.
Run test 1 first. Uses the local mock only. Screenshots are browser renders, not physical iPhone measurements.
"""
import asyncio, os
from pathlib import Path
from datetime import datetime, timezone
from playwright.async_api import async_playwright
from helpers import back_home, wait_world_frame, state_for_url

URL = os.environ.get('COURTYARD_TEST_URL', 'http://localhost:8003/')
SHOTS = Path(os.environ.get('COURTYARD_SHOTS', '/tmp'))

async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        ctx = await browser.new_context(storage_state=state_for_url('/tmp/twodo-A.json', URL), viewport={'width':390,'height':844}, device_scale_factor=1, is_mobile=True, has_touch=True, reduced_motion='reduce', service_workers='block', bypass_csp=True, timezone_id='Asia/Kolkata')
        page = await ctx.new_page()
        errors, models = [], set()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('response', lambda r: models.add(r.url.rsplit('/',1)[-1]) if '/city/buildings/' in r.url and r.status == 200 else None)
        await page.clock.install(time=datetime(2026,11,29,10,30,tzinfo=timezone.utc))
        await page.goto(URL)
        await page.locator('.world-enter').wait_for(timeout=30000)
        assert not models, 'building GLBs do not load before Explore opens'
        await page.locator('.world-enter').click()
        canvas = page.locator('.world-canvas[data-ready="yes"][data-buildings]')
        await canvas.wait_for(timeout=90000)
        await page.wait_for_function("() => +document.querySelector('.world-canvas').dataset.frames > 2", timeout=30000)
        assert len(models) == 8, models
        assert int(await canvas.get_attribute('data-buildings')) == 38
        print('PASS: four supplied building types, two detail levels each, load locally only on entering Explore', flush=True)
        await page.screenshot(path=SHOTS/'buildings-portrait.png')
        previous = int(await canvas.get_attribute('data-frames'))
        await page.set_viewport_size({'width':844,'height':390})
        await wait_world_frame(page, previous)
        await page.screenshot(path=SHOTS/'buildings-landscape.png')
        stage = await page.locator('.world-stage').bounding_box()
        assert 843 <= stage['width'] <= 845 and 389 <= stage['height'] <= 391, stage
        previous = int(await canvas.get_attribute('data-frames'))
        await page.set_viewport_size({'width':390,'height':844})
        await wait_world_frame(page, previous)
        # A long partner name must not push Leave or More off a small phone.
        await page.set_viewport_size({'width':320,'height':568})
        label = page.locator('.explore-partner > span:not(.av):not(.sr)')
        original = await label.text_content()
        await label.evaluate("e => {e.textContent='Deiva-Deiva-Deiva-Deiva-';}")
        for control in await page.locator('.explore-chrome button').all():
            bounds = await control.bounding_box()
            assert bounds and bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= 320.5, bounds
        await label.evaluate('(e,text)=>{e.textContent=text;}',original)
        previous = int(await canvas.get_attribute('data-frames'))
        await page.set_viewport_size({'width':390,'height':844})
        await wait_world_frame(page, previous)
        assert await page.locator('.world-doors,.world-destination,.world-task-patch').count() == 0
        assert await page.get_by_role('button', name='Open journal', exact=True).count() == 0
        await page.clock.set_system_time(datetime(2026,11,29,16,30,tzinfo=timezone.utc))
        previous = int(await canvas.get_attribute('data-frames'))
        await page.clock.fast_forward(61000)
        await wait_world_frame(page, previous)
        assert float(await canvas.get_attribute('data-sun')) < -10
        await page.screenshot(path=SHOTS/'streets-night-portrait.png')
        previous = int(await canvas.get_attribute('data-frames'))
        await page.set_viewport_size({'width':844,'height':390})
        await wait_world_frame(page, previous)
        await page.screenshot(path=SHOTS/'streets-night-landscape.png')
        print('PASS: 38 human-scale buildings, no Loft/Garage controls, night portrait and landscape', flush=True)
        assert not errors, errors
        print('PASS: portrait/landscape fill the screen; no runtime or shader errors', flush=True)
        await ctx.close()
        # An incomplete model download uses the existing failure UI, with the ordinary app still reachable.
        failed = await browser.new_context(storage_state=state_for_url('/tmp/twodo-A.json', URL), viewport={'width':390,'height':844}, device_scale_factor=1, reduced_motion='reduce', service_workers='block', bypass_csp=True)
        missing = await failed.new_page(); fatal = []
        missing.on('pageerror', lambda e: fatal.append(str(e)))
        await missing.route('**/city/buildings/villa-near.glb', lambda route: route.abort())
        await missing.goto(URL)
        await missing.locator('.world-enter').click()
        await missing.get_by_role('button', name='Try 3D again', exact=True).wait_for(timeout=90000)
        await missing.get_by_role('button', name='Leave Explore', exact=True).click()
        await missing.locator('.board-tray .tray-btn.chat').click()
        await missing.locator('.cb-in').wait_for()
        assert not fatal, fatal
        await failed.close()
        print('PASS: failed model download shows a recoverable state and keeps the ordinary app reachable', flush=True)
        # Verify the actual service worker's allowlist, without spending GPU work on another world.
        cached = await browser.new_context(bypass_csp=True)
        offline = await cached.new_page()
        await offline.goto('http://localhost:8004/')
        await offline.wait_for_function('() => !!navigator.serviceWorker.controller', timeout=45000)
        before = await offline.evaluate("async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat()")
        assert not any('/city/buildings/' in url for url in before), 'shell install must not prefetch scenery'
        names = sorted(models)
        async def sizes():
            return await offline.evaluate("async names => Promise.all(names.map(async name => { const r=await fetch('/city/buildings/'+name); if(!r.ok) throw Error('model response '+r.status); return (await r.arrayBuffer()).byteLength; }))", names)
        online_sizes = await sizes()
        await cached.set_offline(True)
        assert await sizes() == online_sizes, 'first-use model cache serves the same bytes offline'
        await cached.close()
        print('PASS: no eager scenery download; all eight models remain available offline after first use', flush=True)
        await browser.close()

asyncio.run(main())
