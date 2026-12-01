"""Explore audio uses an explicit tap, follows movement and pauses with coverage.
Run test 1 first. These graph/lifecycle assertions do not replace iPhone listening checks.
"""
import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import state_for_url

URL = os.environ.get('COURTYARD_TEST_URL', 'http://localhost:8003/')
SHOTS = Path(os.environ.get('COURTYARD_SHOTS', '/tmp/twodo-sounds'))

async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/chromium'), args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        ctx = await browser.new_context(storage_state=state_for_url('/tmp/twodo-A.json', URL), viewport={'width':390, 'height':844}, is_mobile=True, has_touch=True, device_scale_factor=1, service_workers='block', bypass_csp=True, reduced_motion='reduce')
        await ctx.add_init_script("""(() => {
          const Original = window.AudioContext;
          window.audioProbe = { contexts:0, loops:0, steps:0, states:[] };
          window.AudioContext = class extends Original {
            constructor(...args) { super(...args); audioProbe.contexts++; this.onstatechange=()=>audioProbe.states.push(this.state); }
            createBufferSource() {
              const s=super.createBufferSource(), start=s.start.bind(s);
              s.start=(...args)=>{ if(s.loop) audioProbe.loops++; else audioProbe.steps++; return start(...args); };
              return s;
            }
          };
        })()""")
        page = await ctx.new_page(); errors=[]
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto(URL)
        await page.locator('.world-enter').click()
        await page.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=90000)
        baseline = await page.evaluate('audioProbe.contexts')
        async def option(name):
            await page.get_by_role('button',name='Explore options',exact=True).click()
            await page.get_by_role('button',name=name,exact=True).click()
        await option('Sounds on')
        await page.wait_for_function('n=>audioProbe.contexts>n',arg=baseline)
        await page.wait_for_function("audioProbe.states.at(-1)==='running'")
        assert await page.evaluate('audioProbe.loops') == 2
        await page.locator('.world-stage').focus(); await page.keyboard.down('ArrowUp')
        await page.wait_for_function('audioProbe.steps>=2', timeout=15000)
        await page.keyboard.up('ArrowUp')
        await option('Run')
        await page.locator('.world-stage').focus(); await page.keyboard.down('ArrowLeft')
        before = await page.evaluate('audioProbe.steps')
        await page.wait_for_function('n=>audioProbe.steps>=n+2',arg=before,timeout=15000)
        await page.keyboard.up('ArrowLeft')
        await page.get_by_role('button',name='Explore options',exact=True).click()
        await page.wait_for_function("audioProbe.states.at(-1)==='suspended'")
        assert await page.get_by_role('button',name='Sounds off',exact=True).get_attribute('aria-pressed')=='true'
        await page.screenshot(path=SHOTS/'sounds-portrait.png')
        await page.get_by_role('button',name='Walk',exact=True).click()
        await page.set_viewport_size({'width':844,'height':390})
        await page.wait_for_function("()=>document.querySelector('.world-canvas').dataset.frameWidth==='844'")
        await page.get_by_role('button',name='Explore options',exact=True).click()
        await page.wait_for_function("audioProbe.states.at(-1)==='suspended'")
        await page.screenshot(path=SHOTS/'sounds-landscape.png')
        await page.get_by_role('button',name='Sounds off',exact=True).click()
        await page.wait_for_timeout(500)
        assert await page.evaluate('audioProbe.states.at(-1)')=='suspended'
        before = await page.evaluate('audioProbe.steps')
        await page.locator('.world-stage').focus(); await page.keyboard.down('ArrowRight'); await page.wait_for_timeout(1000); await page.keyboard.up('ArrowRight')
        assert await page.evaluate('audioProbe.steps')==before
        await page.get_by_role('button',name='Leave Explore',exact=True).click()
        await page.wait_for_function("audioProbe.states.at(-1)==='closed'")
        assert not errors, errors
        print('PASS: tap opt-in, nature loops, walking/running footsteps, covered/disabled silence, landscape menu and scene disposal', flush=True)
        await browser.close()

asyncio.run(main())
