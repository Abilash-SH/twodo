"""Supplied building meshes: local loading, phone layouts, functional room doors and clean re-entry.
Run test 1 first. Uses the local mock only. Screenshots are browser renders, not physical iPhone measurements.
"""
import asyncio, os
from pathlib import Path
from datetime import datetime, timezone
from playwright.async_api import async_playwright
from helpers import back_home

SHOTS = Path(os.environ.get('COURTYARD_SHOTS', '/tmp'))

async def fitted_after_resize(page, previous_frames):
    # Wait for both viewport layout and the rendered backing buffer; a fixed delay can capture the old frame.
    await page.wait_for_function("""previous => {
        const c=document.querySelector('.world-canvas'), s=document.querySelector('.world-stage');
        if(!c || !s) return false;
        const r=s.getBoundingClientRect();
        return Math.abs(r.width-innerWidth)<1 && Math.abs(r.height-innerHeight)<1
          && Math.abs(c.width/c.height-innerWidth/innerHeight)<.01 && +c.dataset.frames>previous;
    }""", arg=previous_frames, timeout=30000)

async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        ctx = await browser.new_context(storage_state='/tmp/twodo-A.json', viewport={'width':390,'height':844}, device_scale_factor=1, is_mobile=True, has_touch=True, reduced_motion='reduce', service_workers='block', bypass_csp=True, timezone_id='Asia/Kolkata')
        page = await ctx.new_page()
        errors, models = [], set()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('response', lambda r: models.add(r.url.rsplit('/',1)[-1]) if '/city/buildings/' in r.url and r.status == 200 else None)
        await page.clock.install(time=datetime(2026,11,29,10,30,tzinfo=timezone.utc))
        await page.goto('http://localhost:8003/')
        await page.locator('.world-enter').wait_for(timeout=30000)
        assert not models, 'building GLBs do not load before Explore opens'
        await page.locator('.world-enter').click()
        canvas = page.locator('.world-canvas[data-ready="yes"][data-buildings]')
        await canvas.wait_for(timeout=90000)
        await page.wait_for_function("() => +document.querySelector('.world-canvas').dataset.frames > 2", timeout=30000)
        assert len(models) == 8, models
        assert int(await canvas.get_attribute('data-buildings')) > 50
        print('PASS: four supplied building types, two detail levels each, load locally only on entering Explore', flush=True)
        await page.screenshot(path=SHOTS/'buildings-portrait.png')
        previous = int(await canvas.get_attribute('data-frames'))
        await page.set_viewport_size({'width':844,'height':390})
        await fitted_after_resize(page, previous)
        await page.screenshot(path=SHOTS/'buildings-landscape.png')
        stage = await page.locator('.world-stage').bounding_box()
        assert 843 <= stage['width'] <= 845 and 389 <= stage['height'] <= 391, stage
        previous = int(await canvas.get_attribute('data-frames'))
        await page.set_viewport_size({'width':390,'height':844})
        await fitted_after_resize(page, previous)
        run = page.get_by_role('button', name='Run', exact=True)
        if await run.get_attribute('aria-pressed') != 'true': await run.click()
        await page.locator('.world-destination').select_option('villa')
        await page.locator('.world-canvas[data-area="villa"]').wait_for(timeout=90000)
        journal = page.get_by_role('button', name='Open journal', exact=True)
        await journal.wait_for(timeout=30000)
        await page.screenshot(path=SHOTS/'buildings-loft.png')
        await journal.click(); await page.locator('.jd').wait_for(); await back_home(page)
        print('PASS: Loft doorway remains walkable and its desk opens Journal', flush=True)
        await page.locator('.world-destination').select_option('garage')
        await page.locator('.world-canvas[data-area="garage"]').wait_for(timeout=90000)
        bench = page.get_by_role('button', name='Use workbench', exact=True)
        await bench.wait_for(timeout=30000)
        await page.screenshot(path=SHOTS/'buildings-garage.png')
        await bench.click(); await page.locator('.sheet.open [data-s="done"]').click()
        print('PASS: Garage doorway and workbench task panel remain usable', flush=True)
        assert not errors, errors
        print('PASS: portrait/landscape fill the screen; no runtime or shader errors', flush=True)
        await ctx.close()
        # An incomplete model download uses the existing failure UI, with feature controls still usable.
        failed = await browser.new_context(storage_state='/tmp/twodo-A.json', viewport={'width':390,'height':844}, device_scale_factor=1, reduced_motion='reduce', service_workers='block', bypass_csp=True)
        missing = await failed.new_page(); fatal = []
        missing.on('pageerror', lambda e: fatal.append(str(e)))
        await missing.route('**/city/buildings/villa-near.glb', lambda route: route.abort())
        await missing.goto('http://localhost:8003/')
        await missing.locator('.world-enter').click()
        await missing.get_by_role('button', name='Try 3D again', exact=True).wait_for(timeout=90000)
        await missing.get_by_role('button', name='Task patch', exact=True).click()
        await missing.locator('.sheet.open [data-s="done"]').click()
        assert not fatal, fatal
        await failed.close()
        print('PASS: failed model download shows a recoverable state and keeps task controls usable', flush=True)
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
