"""Full-page paint and Moments layout; actual keyboard/Back regressions remain in tests 6–12."""
import asyncio, os, json
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import back_home, open_chat

async def main():
    shots=Path(os.environ.get('SURFACE_SHOTS','/tmp'));shots.mkdir(parents=True,exist_ok=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox','--enable-unsafe-swiftshader'])
        url=os.environ.get('APP_TEST_URL','http://localhost:8003/')
        state=json.loads(Path('/tmp/twodo-A.json').read_text())
        for item in state['origins']:
            if item['origin']=='http://localhost:8003': item['origin']=url.rstrip('/')
        ctx=await browser.new_context(storage_state=state,viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce',device_scale_factor=1,bypass_csp=True,service_workers='block')
        page=await ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        await page.goto(url);await page.locator('.home-top').wait_for();await page.wait_for_function("()=>!document.body.classList.contains('launching')")
        async def fits(selector):
            r=await page.locator(selector).bounding_box();size=page.viewport_size
            assert r and abs(r['x'])<1 and abs(r['y'])<1 and abs(r['width']-size['width'])<1 and abs(r['height']-size['height'])<1,(selector,r,size)
            assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        await fits('#app');await page.screenshot(animations='disabled',path=shots/'surfaces-home-portrait.png')
        await page.get_by_role('button',name='To-dos and reminders',exact=True).click();await page.locator('.view:not(.under) .large-title').wait_for()
        await fits('#app');await page.screenshot(animations='disabled',path=shots/'surfaces-todos-portrait.png');await back_home(page)
        await open_chat(page);await page.locator('.cb-in').fill('Surface draft')
        await page.screenshot(animations='disabled',path=shots/'surfaces-chat-portrait.png');await back_home(page)
        await page.locator('.home-moments .mo-card').click();sheet=page.locator('.sheet.open.full-page');await sheet.wait_for()
        await fits('.sheet.open.full-page');await page.screenshot(animations='disabled',path=shots/'surfaces-moments-portrait.png')
        await page.set_viewport_size({'width':844,'height':390});await page.wait_for_timeout(300)
        await fits('.sheet.open.full-page');await page.screenshot(animations='disabled',path=shots/'surfaces-moments-landscape.png')
        await page.locator('.sheet.open [data-s=done]').click();await sheet.wait_for(state='hidden')
        await page.set_viewport_size({'width':1366,'height':768});await page.wait_for_timeout(300);await fits('#app')
        assert not errors,errors
        await browser.close();print('PASS: edge-to-edge Home/tasks/chat/Moments, full-page Moments in both orientations, desktop shell and no page errors',flush=True)

asyncio.run(main())
