"""Ordinary screens extend a simulated installed iOS screen gap, without moving controls below the visible viewport.
Run test 1 first against the mock build. This is a browser geometry check, not a physical iPhone test."""
import asyncio, os
from playwright.async_api import async_playwright, expect
from helpers import back_home, open_chat, state_for_url

GAP = 62
async def main():
    url = os.environ.get('APP_TEST_URL', 'http://localhost:8003/')
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'), args=['--no-sandbox'])
        ctx = await browser.new_context(storage_state=state_for_url('/tmp/twodo-A.json',url), viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, reduced_motion='reduce', service_workers='block')
        page = await ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(url)
        await expect(page.locator('.home-top')).to_be_visible()
        await page.wait_for_function("!document.body.classList.contains('launching')")
        async def mode(gap, installed=True, kb=False, height=None):
            await page.evaluate("""({gap,installed,kb,height}) => {
              document.body.classList.toggle('ios-fullscreen',installed);
              document.body.classList.toggle('kb',kb);
              document.documentElement.style.setProperty('--explore-screen-gap',gap+'px');
              document.documentElement.style.setProperty('--vvh',(height??innerHeight)+'px');
            }""", dict(gap=gap,installed=installed,kb=kb,height=height))
        async def geom(selector, control=None):
            return await page.evaluate("""({selector,control}) => {
              const a=document.querySelector('#app'), v=document.querySelector(selector);
              const c=control?document.querySelector(control):null;
              return {h:a.getBoundingClientRect().height, bottom:v.getBoundingClientRect().bottom,
                      safe:parseFloat(getComputedStyle(a).getPropertyValue('--safe-bottom')) || 0,
                      control:c?.getBoundingClientRect().bottom ?? null,
                      layer:document.querySelector('#layer').getBoundingClientRect().height,
                      viewport:innerHeight};
            }""",dict(selector=selector,control=control))
        async def check(selector,control=None):
            await mode(0)
            baseline = await geom(selector,control)
            await mode(GAP)
            await page.wait_for_timeout(150)
            extended = await geom(selector,control)
            assert abs(extended['h']-baseline['h']-GAP)<1, (selector,baseline,extended)
            assert abs(extended['bottom']-baseline['bottom']-GAP)<1, (selector,baseline,extended)
            assert extended['layer']==baseline['layer'], ('overlay viewport changed',extended)
            if control:
                assert abs(extended['control']-baseline['control'])<2, ('control moved into reserved strip',baseline,extended)
            await mode(0,installed=False)
        await page.get_by_role('button',name='To-dos and reminders',exact=True).click()
        await expect(page.locator('.view:not(.under):not(.offright) .large-title')).to_be_visible()
        await check('.view:not(.under):not(.offright)')
        await back_home(page)
        await open_chat(page)
        await check('.chatview:not(.parked)', '.chatview:not(.parked) .cb-in')
        await mode(GAP,installed=False,kb=True,height=500)
        keyboard = await geom('.chatview:not(.parked)', '.chatview:not(.parked) .cb-in')
        assert abs(keyboard['h']-500)<1 and keyboard['control']<=500, keyboard
        await mode(0,installed=False)
        await back_home(page)
        await page.get_by_role('button',name='Journal',exact=False).click()
        await expect(page.locator('.jd-stage')).to_be_visible()
        await check('.view:not(.under):not(.offright)')
        await page.set_viewport_size({'width':844,'height':390})
        await page.wait_for_timeout(250)
        await check('.view:not(.under):not(.offright)')
        assert not errors, errors
        await browser.close()
        print('PASS: To-dos, Chat and Journal extend the gap; chat input and overlays stay within visible bounds')

asyncio.run(main())
