"""The opt-in world: real avatars, two-finger movement/look, paired presence, pause, doors and fallback; full screen
with the status bar taking the sky's colour, the lakeside walk, and the city resting after its half minute of life.
Run test 1 first. Uses its two accounts and the same local Firebase; never production.
"""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import back_home

URL = os.environ.get('COURTYARD_TEST_URL', 'http://localhost:8003/')
SHOTS = Path(os.environ.get('COURTYARD_SHOTS', '/tmp'))

# What iOS 26.1+ paints its own status bar with in a Home Screen app: the first fixed element under the point 4 px
# below the top centre, by its plain background colour (an approximation of WebKit's check).
TOP_EDGE = """() => {
    for (const hit of document.elementsFromPoint(innerWidth / 2, 4)) for (let el = hit; el && el !== document.documentElement; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed' || cs.position === 'sticky') return { id: el.id, bg: cs.backgroundColor };
    }
    return null;
}"""
def rgb(hex_colour):
    return 'rgb(%d, %d, %d)' % tuple(int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        errors = []
        async def phone(state):
            if URL != 'http://localhost:8003/':
                state = json.loads(Path(state).read_text())
                for entry in state['origins']:
                    if entry['origin'] == 'http://localhost:8003':
                        entry['origin'] = URL.rstrip('/')
            # bypass_csp: Playwright's wait_for_function evaluates its string predicate, which the app's strict CSP refuses
            ctx = await browser.new_context(storage_state=state, viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, device_scale_factor=1, service_workers='block', bypass_csp=True)
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e: errors.append(str(e)))
            await pg.goto(URL)
            await pg.locator('.world-enter').wait_for(timeout=15000)
            await pg.wait_for_function("() => !document.body.classList.contains('launching')")  # the splash has its own colour
            pg.theme_before = await pg.evaluate("() => document.querySelector('meta[name=theme-color]').content")
            pg.edge_before = await pg.evaluate("() => getComputedStyle(document.documentElement).backgroundColor")
            manifest = await pg.evaluate("""async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json()""")
            assert manifest['display'] == 'fullscreen'
            await pg.click('.world-enter')
            await pg.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=45000)
            return ctx, pg
        ca, A = await phone('/tmp/twodo-A.json')
        cb, B = await phone('/tmp/twodo-B.json')
        await A.locator('[data-presence="live"]').wait_for(timeout=12000)
        await B.locator('[data-presence="live"]').wait_for(timeout=12000)
        await B.locator('.world-canvas').evaluate("""canvas => {
            const seen = window.seenWorldReactions = new Set();
            new MutationObserver(() => {
                if (canvas.dataset.peerGesture) seen.add(canvas.dataset.peerGesture);
            }).observe(canvas, { attributes: true, attributeFilter: ['data-peer-gesture'] });
        }""")
        await A.get_by_role('button', name='React', exact=True).click()
        # A cold shader can delay the next draw past the reaction's send window.
        await A.get_by_role('button', name='Cheer', exact=True).evaluate("""button => {
            const nextFrame = window.requestAnimationFrame;
            window.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 2000);
            button.click();
            setTimeout(() => { window.requestAnimationFrame = nextFrame; }, 1900);
        }""")
        await B.wait_for_function("window.seenWorldReactions.has('cheer')", timeout=18000)
        assert await A.locator('.world-destination option').all_text_contents() == ['Walk to', 'Plaza', 'Lakeside', 'Loft', 'Garage']
        await A.locator('.world-reaction-status').wait_for(state='hidden')
        await A.screenshot(path=SHOTS / 'twodo-city-plaza.png')
        # Full screen: the city fills the phone, Home's header gives way to the badge, the status bar takes the sky.
        stage = await A.locator('.world-stage').bounding_box()
        assert stage['y'] <= 0.5 and stage['height'] >= 843 and stage['width'] >= 389, stage
        assert not await A.locator('.home-top').is_visible()
        assert ' & ' in await A.locator('.world-couple b').inner_text()
        tint = await A.evaluate("() => document.querySelector('meta[name=theme-color]').content")
        assert tint.lower() != A.theme_before.lower() and tint.startswith('#'), (tint, A.theme_before)
        # Chromium can verify the actual CSS edge and its cleanup, not the OS status-bar pixels.
        await A.wait_for_function("""() => {
          const root = document.documentElement;
          const hex = root.style.getPropertyValue('--world-edge-tint').trim();
          if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
          const rgb = 'rgb(' + [1, 3, 5].map(i => parseInt(hex.slice(i, i+2), 16)).join(', ') + ')';
          return root.dataset.exploreEdge === 'true'
            && [root, document.body, document.querySelector('#app')].every(el => getComputedStyle(el).backgroundColor === rgb);
        }""")
        edge = await A.evaluate("() => document.documentElement.style.getPropertyValue('--world-edge-tint').trim()")
        top = await A.evaluate(TOP_EDGE)
        assert top and top['id'] == 'app' and top['bg'] == rgb(edge), ('the status bar is painted from the sky', top, edge)
        # The badge shows your own profile photos, or your initials on your colours, never the 3D characters.
        faces = await A.evaluate("""() => [...document.querySelectorAll('.world-couple-faces > *')].map(el => ({
            cls: el.className, img: (el.querySelector('img') || { getAttribute: () => '' }).getAttribute('src') || '', text: el.textContent.trim() }))""")
        photos = await A.evaluate("""() => { const d = JSON.parse(localStorage.getItem('twodo:data')), me = JSON.parse(localStorage.getItem('twodo:local')).me;
            return [me, me === 'a' ? 'b' : 'a'].map(k => !!(d.people && d.people[k] && d.people[k].photo)); }""")
        assert len(faces) == 2 and all(f['cls'].split()[0] == 'av' for f in faces), faces
        assert [f['img'].startswith('data:image/jpeg') for f in faces] == photos and all(f['img'] or len(f['text']) == 1 for f in faces), (faces, photos)
        # Simulate the reported iOS 62px short viewport. Only foreground Explore grows;
        # the bottom dock stays within the original visible viewport. Restore the browser before other checks.
        await A.evaluate("""() => {
          const set = (obj, key, value) => {
            const old = Object.getOwnPropertyDescriptor(obj, key);
            Object.defineProperty(obj, key, { configurable: true, value });
            return () => old ? Object.defineProperty(obj, key, old) : delete obj[key];
          };
          const undo = [set(navigator, 'platform', 'MacIntel'), set(navigator, 'maxTouchPoints', 5),
            set(navigator, 'standalone', true), set(screen, 'width', innerWidth),
            set(screen, 'height', innerHeight + 62)];
          window.restoreExploreScreen = () => { undo.reverse().forEach(f => f()); dispatchEvent(new Event('resize')); };
          dispatchEvent(new Event('resize'));
        }""")
        await A.wait_for_function("""() => {
          const root = document.documentElement;
          const app = document.querySelector('#app').getBoundingClientRect();
          const dock = document.querySelector('.courtyard-on .dock-pill').getBoundingClientRect();
          const stage = document.querySelector('.world-stage').getBoundingClientRect();
          return root.style.getPropertyValue('--explore-screen-gap') === '62px'
            && Math.abs(stage.height - (innerHeight + 62)) < 2
            && Math.abs(app.height - stage.height) < 2 && dock.bottom <= innerHeight;
        }""")
        await A.evaluate("() => window.restoreExploreScreen()")
        await A.wait_for_function("() => document.documentElement.style.getPropertyValue('--explore-screen-gap') === '0px'")
        canvas = A.locator('.world-canvas')
        print('Neon plaza render:', await canvas.evaluate('(el) => ({ drawCalls: +el.dataset.drawCalls, triangles: +el.dataset.triangles })'), flush=True)
        async def position(page):
            return await page.locator('.world-canvas').evaluate('(el) => [Number(el.dataset.x), Number(el.dataset.z)]')
        before = await position(A)
        initial_yaw = await canvas.get_attribute('data-camera-yaw')
        stick = await A.locator('.world-stick').bounding_box()
        stage = await A.locator('.world-stage').bounding_box()
        x, y = stick['x'] + stick['width']/2, stick['y'] + stick['height']/2
        lx, ly = stage['x'] + stage['width']*.75, stage['y'] + stage['height']*.45
        cdp = await ca.new_cdp_session(A)
        move = {'x':x+24,'y':y-25,'id':11}
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':11}]})
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':11},{'x':lx,'y':ly,'id':12}]})
        for i in range(1,6):
            await cdp.send('Input.dispatchTouchEvent', {'type':'touchMove','touchPoints':[move,{'x':lx+i*8,'y':ly-i*2,'id':12}]})
            await A.wait_for_timeout(80)
        await A.wait_for_timeout(800)
        await cdp.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
        await A.wait_for_timeout(900)
        after = await position(A)
        assert sum((a-b)**2 for a,b in zip(before,after)) > .15, (before, after)
        assert await canvas.get_attribute('data-camera-yaw') != initial_yaw, 'the second finger controls the camera'
        await B.wait_for_function("expected => { const c=document.querySelector('.world-canvas'); return c.dataset.peer==='live' && Math.hypot(Number(c.dataset.peerX)-expected[0],Number(c.dataset.peerZ)-expected[1])<.1; }", arg=after, timeout=6000)
        print('PASS: simultaneous touch movement/look; partner receives position', flush=True)
        # Running: the Run toggle runs with the keys too, and the partner's phone shows a run (the pace travels encrypted)
        run = A.get_by_role('button', name='Run', exact=True)
        await run.click()
        assert await run.get_attribute('aria-pressed') == 'true'
        await A.locator('.world-stick').focus()
        await A.keyboard.down('ArrowDown')
        await A.wait_for_function("() => document.querySelector('.world-canvas').dataset.pace === 'run'", timeout=5000)
        await B.wait_for_function("() => document.querySelector('.world-canvas').dataset.peerPace === 'run'", timeout=8000)
        await A.keyboard.up('ArrowDown')
        await run.click()
        assert await run.get_attribute('aria-pressed') == 'false'
        await A.wait_for_function("() => document.querySelector('.world-canvas').dataset.pace === ''", timeout=5000)
        print('PASS: running, seen by the partner', flush=True)
        await A.get_by_role('button', name='React', exact=True).click()
        await A.get_by_role('button', name='Clap', exact=True).click()
        await B.wait_for_function("window.seenWorldReactions.has('clap')", timeout=18000)
        # together: walk to your partner, a hug, and they join in on their phone
        await A.wait_for_timeout(3200)
        await A.locator('.world-find').click()
        await A.wait_for_function("() => { const c = document.querySelector('.world-canvas'); return Math.hypot(+c.dataset.x - +c.dataset.peerX, +c.dataset.z - +c.dataset.peerZ) < 2 && c.dataset.mode === 'idle'; }", timeout=30000)
        await A.get_by_role('button', name='React', exact=True).click()
        await A.locator('.world-reactions button:has-text("Hug"):not([disabled])').wait_for(timeout=15000)
        await A.get_by_role('button', name='Hug', exact=True).click()
        await B.wait_for_function("() => document.querySelector('.world-canvas').dataset.gesture === 'hug'", timeout=12000)
        print('PASS: a hug, joined on the partner\'s phone', flush=True)
        await A.locator('.world-destination').select_option('villa')
        await A.locator('.world-canvas[data-area="villa"]').wait_for(timeout=75000)
        journal = A.get_by_role('button', name='Open journal', exact=True)
        await journal.wait_for(timeout=60000)
        await B.wait_for_function("() => +document.querySelector('.world-canvas').dataset.peerZ < -4", timeout=30000)
        await A.screenshot(path=SHOTS / 'twodo-city-loft.png')
        await journal.click()
        await A.locator('.jd').wait_for()
        await back_home(A)
        await A.get_by_role('button', name='View avatar', exact=True).click()
        await A.wait_for_timeout(1200)
        await A.screenshot(path=SHOTS / 'twodo-avatar.png')
        await A.get_by_role('button', name='Back to explore', exact=True).click()
        await A.locator('.world-destination').select_option('garage')
        await A.locator('.world-canvas[data-area="garage"]').wait_for(timeout=90000)
        workbench = A.get_by_role('button', name='Use workbench', exact=True)
        await workbench.wait_for(timeout=45000)
        await A.screenshot(path=SHOTS / 'twodo-city-garage.png')
        await workbench.click()
        await A.locator('.sheet.open [data-s="done"]').click()
        await A.locator('.world-destination').select_option('lake')
        await A.wait_for_function("() => +document.querySelector('.world-canvas').dataset.x < -14", timeout=90000)
        await A.screenshot(path=SHOTS / 'twodo-city-lake.png')
        await A.locator('.world-destination').select_option('garden')
        await A.locator('.world-canvas[data-area="garden"]').wait_for(timeout=75000)
        print('PASS: live cheer and clap, indoor presence, villa and garage doors, journal desk, workbench, avatar close-up', flush=True)
        # The city stays alive for half a minute after the last touch, then rests rather than spinning the GPU.
        # Meanwhile the train runs along its one track (always on the railway's line, x = -15.5).
        train0 = await canvas.get_attribute('data-train')
        await A.locator('.world-canvas[data-ambient="off"]').wait_for(timeout=45000)
        await A.wait_for_timeout(300)
        train1 = await canvas.get_attribute('data-train')
        assert train0 != train1 and train0.startswith('-15.50,') and train1.startswith('-15.50,'), ('the train runs on its track', train0, train1)
        f1 = int(await canvas.get_attribute('data-frames'))
        await A.wait_for_timeout(700)
        f2 = int(await canvas.get_attribute('data-frames'))
        assert f2-f1 < 8, ('idle frames',f1,f2)
        # Find has a collision-safe route; use keyboard controls while focused, never global shortcuts.
        await A.locator('.world-find').click()
        await A.locator('.world-bench').click()
        await A.locator('button:has-text("Sit together")').wait_for(timeout=45000)
        await A.locator('button:has-text("Sit together")').click()
        await A.wait_for_timeout(700)
        assert await canvas.get_attribute('data-mode') == 'sit'
        await A.locator('button:has-text("Stand up")').click()
        await A.wait_for_timeout(600)
        assert await canvas.get_attribute('data-mode') != 'sit'
        # Opening a sheet pauses 3D and stops advertising foreground presence.
        await A.locator('.world-doors button:has-text("Moments")').click()
        await A.wait_for_timeout(600)
        f1 = int(await canvas.get_attribute('data-frames'))
        await A.wait_for_timeout(800)
        assert int(await canvas.get_attribute('data-frames')) == f1
        await B.locator('[data-presence="resting"]').wait_for(timeout=15000)
        await A.locator('.sheet.open [data-s="done"]').click()
        await A.locator('[data-presence="live"]').wait_for(timeout=12000)
        await cb.close()
        await A.locator('#boardAdd').click()
        await A.locator('#cta').fill('Water the courtyard plants')
        await A.locator('#cta').press('Enter')
        await A.keyboard.press('Escape')
        await A.locator('.world-doors button:has-text("Task patch")').click()
        tasks = A.locator('.world-task-patch label')
        await tasks.first.wait_for()
        assert await tasks.count() <= 3
        title = (await tasks.first.inner_text()).strip()
        chosen = A.locator('.world-task-patch label', has_text=title).first
        await chosen.click()
        await chosen.wait_for(state='hidden')
        await A.locator('.sheet.open [data-s="done"]').click()
        async with A.expect_file_chooser() as chooser:
            await A.locator('.world-doors button[aria-label="Take a photo"]').click()
        file_chooser = await chooser.value
        assert await file_chooser.element.get_attribute('capture') == 'environment'
        await file_chooser.set_files('/tmp/mo/sunset.jpg')
        await A.locator('.mo-send-btn').click()
        await A.locator('.mo-send').wait_for(state='hidden')
        print('PASS: sit/stand, foreground lease, task completion and Moments camera/send', flush=True)
        # The existing chat and keyboard rules survive the new Home mode.
        await A.locator('.board-tray .tray-btn.chat').click()
        await A.locator('.chatview:not(.offright)').wait_for()
        await A.locator('.cb-in').fill('A little walk together')
        await A.locator('.cb-send').click()
        assert await A.locator('.cb-in').evaluate('(el) => document.activeElement===el')
        await back_home(A)
        assert await A.locator('.world-stage').is_visible()
        await A.locator('.home-dock button[aria-label^="Journal"]').click()
        await A.locator('.jd').wait_for()
        await back_home(A)
        # Landscape keeps every door and exit reachable.
        await A.set_viewport_size({'width':844,'height':390})
        await A.wait_for_timeout(500)
        dimensions = await A.evaluate('''() => ({
            fits: document.documentElement.scrollWidth <= innerWidth,
            bounds: ['.world-toolbar button','.world-doors','.home-dock'].map(selector => {
                const rect = document.querySelector(selector)?.getBoundingClientRect();
                return rect && { top: rect.top, bottom: rect.bottom };
            }),
        })''')
        assert dimensions['fits'] and all(r and r['top'] >= 0 and r['bottom'] <= 390 for r in dimensions['bounds']), dimensions
        await A.screenshot(path=SHOTS / 'twodo-city-landscape.png')
        await A.set_viewport_size({'width':390,'height':844})
        await A.emulate_media(reduced_motion='reduce')
        await A.locator('.world-stick').focus()
        at=await position(A)
        await A.keyboard.down('ArrowUp');await A.wait_for_timeout(700);await A.keyboard.up('ArrowUp')
        assert await position(A)!=at
        await A.locator('.world-toolbar button').click()
        assert await A.locator('.world-enter').is_visible()
        # Leaving gives the status bar back to the app.
        await A.wait_for_function("() => !document.documentElement.hasAttribute('data-explore-edge')")
        assert (await A.evaluate("() => document.querySelector('meta[name=theme-color]').content")).lower() == A.theme_before.lower()
        assert await A.evaluate("() => getComputedStyle(document.documentElement).backgroundColor") == A.edge_before
        top = await A.evaluate(TOP_EDGE)
        assert top and top['id'] == 'app' and top['bg'] == A.edge_before, ('the status bar is the app colour again', top)
        assert await A.evaluate("() => !document.documentElement.style.getPropertyValue('--world-edge-tint')")
        await A.locator('.world-enter').click()
        await A.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=30000)
        await A.locator('.world-canvas').dispatch_event('webglcontextlost')
        await A.locator('.world-fallback button').click()
        await A.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=30000)
        await A.locator('.world-toolbar button').click()
        assert await A.locator('.world-enter').is_visible()
        await ca.close();await browser.close()
        # No WebGL never blanks Home or removes feature shortcuts.
        fallback = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox','--disable-3d-apis'])
        context_state=json.loads(Path('/tmp/twodo-A.json').read_text())
        for entry in context_state['origins']:
            if entry['origin']=='http://localhost:8003': entry['origin']=URL.rstrip('/')
        ctx=await fallback.new_context(storage_state=context_state,viewport={'width':390,'height':844},service_workers='block')
        page=await ctx.new_page();await page.goto(URL);await page.locator('.world-enter').click()
        await page.locator('.world-fallback button').wait_for(timeout=15000)
        assert await page.locator('.board-tray .tray-btn.chat').is_visible()
        await page.locator('.world-toolbar button').click();assert await page.locator('.home-card').is_visible()
        await fallback.close()
        assert not errors,errors
        print('PASS: sit/stand, foreground lease, renderer pause, keyboard, doors, landscape, Reduce Motion and WebGL fallback.',flush=True)
        print('ERRORS: NONE',flush=True)

asyncio.run(main())
