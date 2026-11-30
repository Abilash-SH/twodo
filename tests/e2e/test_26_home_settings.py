"""One Home identity control and accessible, non-duplicated Settings sections."""
import asyncio, os, json
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    shots=Path(os.environ.get('PERSONAL_SHOTS','/tmp'));shots.mkdir(parents=True,exist_ok=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox','--enable-unsafe-swiftshader'])
        url=os.environ.get('APP_TEST_URL','http://localhost:8003/')
        state=json.loads(Path('/tmp/twodo-A.json').read_text())
        for item in state['origins']:
            if item['origin']=='http://localhost:8003': item['origin']=url.rstrip('/')
        ctx=await browser.new_context(storage_state=state,viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce',device_scale_factor=1,bypass_csp=True,service_workers='block')
        page=await ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        await page.goto(url);await page.locator('.home-profile').wait_for();await page.wait_for_function("()=>!document.body.classList.contains('launching')")
        assert await page.locator('.home-top button').count()==1
        assert await page.locator('.home-pt,.home-me-txt').count()==0
        assert await page.locator('.home-profile .av').count()==2
        assert await page.locator('.board-tray .tray-btn.chat').count()==1
        await page.wait_for_function("()=>!document.querySelector('.home-people [role=status]')",timeout=60000)
        await page.screenshot(animations='disabled',path=shots/'home-profile-portrait.png')
        await page.get_by_role('button',name='Settings',exact=True).click()
        summaries=page.locator('.sheet.open .settings-section > summary');assert await summaries.count()==6
        assert await page.locator('.settings-section[open]').count()==0
        await page.screenshot(animations='disabled',path=shots/'settings-portrait.png')
        await summaries.filter(has_text='Your profile').click()
        for b in await page.locator('.me-colors button').all():
            r=await b.bounding_box();assert r and r['width']>=44 and r['height']>=44
        assert await page.get_by_role('button',pressed=True).count()==1
        await summaries.filter(has_text='Your profile').click()
        await summaries.filter(has_text='Appearance').click()
        await page.locator('[data-seg=theme] button').filter(has_text='Dark').click()
        assert await page.evaluate('document.documentElement.dataset.theme')=='dark'
        await page.locator('[data-seg=theme] button').filter(has_text='Light').click()
        await summaries.filter(has_text='Appearance').click()
        await summaries.filter(has_text='Backup & account').click()
        assert await page.get_by_role('button',name='Export backup',exact=True).is_visible()
        assert await page.get_by_role('button',name='Sign out',exact=True).is_visible()
        await summaries.filter(has_text='Backup & account').click()
        await page.set_viewport_size({'width':844,'height':390});await page.wait_for_timeout(300)
        await page.screenshot(animations='disabled',path=shots/'settings-landscape.png')
        await page.go_back();await page.locator('.sheet.open').wait_for(state='hidden')
        assert await page.locator('#stack > .view:not(.offright)').count()==1
        await page.set_viewport_size({'width':320,'height':568});await page.get_by_role('button',name='Settings',exact=True).click()
        await page.locator('.sheet.open').wait_for()
        assert await page.evaluate("document.querySelector('.sheet.open .sheet-body').scrollWidth<=document.querySelector('.sheet.open .sheet-body').clientWidth")
        assert not errors,errors
        await browser.close();print('PASS: single identity/chat controls, six native disclosures, 44px colour targets, theme/account access, one Back, narrow/landscape layouts and no page errors',flush=True)

asyncio.run(main())
