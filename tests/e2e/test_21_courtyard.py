"""Roaming streets: minimal controls, floating stick, independent look, live presence and clean exit.
Run account test 1 first against the local mock. Browser rendering is not physical iPhone verification.
"""
import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import wait_world_frame, back_home, state_for_url

URL = os.environ.get('COURTYARD_TEST_URL', 'http://localhost:8003/')
SHOTS = Path(os.environ.get('COURTYARD_SHOTS', '/tmp'))

async def diagnostic(page, script):
    try:
        return await asyncio.wait_for(page.evaluate(script), timeout=5)
    except Exception as error:
        return {'diagnostic': type(error).__name__}

async def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox','--enable-unsafe-swiftshader'])
        errors=[]
        peer_browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox','--enable-unsafe-swiftshader'])
        async def phone(state, engine):
            ctx=await engine.new_context(storage_state=state_for_url(state,URL), viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, device_scale_factor=1, service_workers='block', bypass_csp=True, reduced_motion='reduce', timezone_id='Asia/Kolkata')
            pg=await ctx.new_page()
            # Each context stands for a separate foreground phone, not competing tabs in one window.
            device=await ctx.new_cdp_session(pg)
            await device.send('Emulation.setFocusEmulationEnabled',{'enabled':True})
            pg.on('pageerror',lambda e:errors.append(str(e)))
            pg.on('console',lambda m: print('Renderer error:',m.text[:500],flush=True) if m.type=='error' else None)
            await pg.goto(URL)
            try:
                await pg.locator('.world-enter').click()
            except Exception:
                print('Entry diagnostics:',await diagnostic(pg,"()=>{const e=document.querySelector('.world-enter');return {hidden:document.hidden,body:document.body.className,splash:document.querySelector('#splash')?.hidden,button:e&&{rect:e.getBoundingClientRect().toJSON(),display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility},views:[...document.querySelectorAll('#stack>.view')].map(v=>({cls:v.className,opacity:getComputedStyle(v).opacity,visibility:getComputedStyle(v).visibility}))}}"),flush=True)
                raise
            try:
                await pg.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=90000)
            except Exception:
                print('Startup diagnostics:',await diagnostic(pg,"()=>({hidden:document.hidden,status:document.querySelector('#explore-presence')?.textContent,dot:document.querySelector('[data-presence]')?.getBoundingClientRect().toJSON(),canvas:document.querySelector('.world-canvas')?.dataset,fallback:document.querySelector('.world-fallback')?.textContent,body:document.body.className})"),flush=True)
                raise
            await wait_world_frame(pg, 0)
            return ctx,pg
        ca,A=await phone('/tmp/twodo-A.json',browser)
        cb,B=await phone('/tmp/twodo-B.json',peer_browser)
        canvas=A.locator('.world-canvas')
        try:
            await A.locator('[data-presence="live"]').wait_for(timeout=20000)
        except Exception:
            for pg in [A,B]:
                print('Presence diagnostics:',await diagnostic(pg,"()=>({hidden:document.hidden,status:document.querySelector('#explore-presence')?.textContent,dot:document.querySelector('[data-presence]')?.getBoundingClientRect().toJSON(),canvas:document.querySelector('.world-canvas')?.dataset,body:document.body.className})"),flush=True)
            raise
        assert not await A.locator('.home-dock').is_visible()
        assert await A.locator('.home-top canvas').count()==0, 'no hidden thumbnail renderers beside the city'
        assert await A.locator('.world-stick,.world-doors,.world-toolbar,.world-destination,.world-couple').count()==0
        for label in ['Task patch','Moments','Take a photo','Gallery','React','Sit together','Bench']:
            assert await A.get_by_role('button',name=label,exact=True).count()==0,label
        assert await A.locator('.explore-chrome button').count()==3
        assert await A.locator('.explore-thumb').evaluate('(e)=>getComputedStyle(e).opacity')=='0'
        stage=await A.locator('.world-stage').bounding_box()
        assert stage['y']<=.5 and stage['height']>=843 and stage['width']>=389,stage
        async def position(pg):
            return await pg.locator('.world-canvas').evaluate('(e)=>[+e.dataset.x,+e.dataset.z]')
        before=await position(A);yaw=await canvas.get_attribute('data-camera-yaw')
        cdp=await ca.new_cdp_session(A)
        left={'x':100,'y':550,'id':11};right={'x':300,'y':330,'id':12}
        await cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[left]})
        assert await A.locator('.explore-thumb').get_attribute('data-active')=='yes'
        await cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[left,right]})
        for i in range(1,6):
            await cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':100+i*4,'y':550-i*4,'id':11},{'x':300+i*8,'y':330-i*2,'id':12}]})
            await A.wait_for_timeout(100)
        await A.wait_for_timeout(1000)
        await cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        await A.wait_for_timeout(700)
        after=await position(A)
        assert sum((a-b)**2 for a,b in zip(before,after))>.15,(before,after)
        assert await canvas.get_attribute('data-camera-yaw')!=yaw
        assert await A.locator('.explore-thumb').get_attribute('data-active') is None
        await B.wait_for_function("p=>{const c=document.querySelector('.world-canvas');return c.dataset.peer==='live'&&Math.hypot(+c.dataset.peerX-p[0],+c.dataset.peerZ-p[1])<.15}",arg=after,timeout=10000)
        print('PASS: hidden-until-touch stick, two-finger look and encrypted partner movement',flush=True)
        async def option(label):
            await A.get_by_role('button',name='Explore options',exact=True).click()
            await A.get_by_role('button',name=label,exact=True).click()
        # Menu pauses the scene, instead of placing all actions on top of it.
        await A.get_by_role('button',name='Explore options',exact=True).click()
        await A.wait_for_timeout(500);frames=int(await canvas.get_attribute('data-frames'))
        await A.wait_for_timeout(500);assert int(await canvas.get_attribute('data-frames'))==frames
        await A.get_by_role('button',name='Run',exact=True).click()
        await A.locator('.world-stage').focus();await A.keyboard.down('ArrowDown')
        await A.wait_for_function("()=>document.querySelector('.world-canvas').dataset.pace==='run'",timeout=5000)
        await B.wait_for_function("()=>document.querySelector('.world-canvas').dataset.peerPace==='run'",timeout=10000)
        await A.keyboard.up('ArrowDown');await option('Walk')
        await option('View avatar');await A.wait_for_timeout(500)
        await option('Back to street')
        await A.screenshot(path=SHOTS/'streets-portrait.png')
        previous=int(await canvas.get_attribute('data-frames'))
        await A.set_viewport_size({'width':844,'height':390});await wait_world_frame(A,previous)
        for selector in ['.explore-chrome','.explore-chrome button']:
            for r in await A.locator(selector).all():
                box=await r.bounding_box();assert box and box['y']>=0 and box['y']+box['height']<=390,box
        await A.screenshot(path=SHOTS/'streets-landscape.png')
        assert await canvas.get_attribute('data-signal') in ['green:red','amber:red','red:red','red:green','red:amber']
        print('PASS: menu pause, Run seen by partner, portrait/landscape, Reduce Motion controls and traffic phase',flush=True)
        await A.get_by_role('button',name='Leave Explore',exact=True).click()
        await A.locator('.world-enter').wait_for()
        await A.wait_for_function("()=>!document.documentElement.hasAttribute('data-explore-edge')")
        await A.locator('.board-tray .tray-btn.chat').click()
        await A.locator('.cb-in').fill('A walk together');await A.locator('.cb-send').click()
        assert await A.locator('.cb-in').evaluate('(e)=>document.activeElement===e')
        await back_home(A)
        assert not errors,errors
        await ca.close();await cb.close();await peer_browser.close();await browser.close()
        print('PASS: exit restores Home and chat keeps keyboard focus; no page errors',flush=True)
        fallback=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox','--disable-3d-apis'])
        ctx=await fallback.new_context(storage_state=state_for_url('/tmp/twodo-A.json',URL),viewport={'width':390,'height':844},service_workers='block')
        page=await ctx.new_page();await page.goto(URL);await page.locator('.world-enter').click()
        await page.get_by_role('button',name='Try 3D again',exact=True).wait_for(timeout=20000)
        await page.get_by_role('button',name='Leave Explore',exact=True).click()
        await page.locator('.board-tray .tray-btn.chat').click();await page.locator('.cb-in').wait_for()
        await fallback.close()
        print('PASS: WebGL failure remains recoverable and ordinary app features are reachable',flush=True)

asyncio.run(main())
