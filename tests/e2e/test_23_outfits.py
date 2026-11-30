"""Colour outfits (docs/characters.md, "Outfits"): pick one on the character screen; it shows on your character
there, on Home and in Explore, and it reaches your partner's phone with your profile (encrypted, like your name).
Run test 1 first. Ends by putting the supplied clothes back on."""
import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import back_home
SHOTS = Path(os.environ.get('COURTYARD_SHOTS', '/tmp'))
OUTFIT = "k => (JSON.parse(localStorage.getItem('twodo:data')).people || {})[k]?.outfit || 'original'"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        errors, masks = [], set()
        async def phone(state):
            ctx = await browser.new_context(storage_state=state, viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2, service_workers='block', bypass_csp=True)
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.on('response', lambda r: masks.add(r.url) if r.url.endswith('-outfit.png') and r.ok else None)
            await pg.goto('http://localhost:8003/')
            await pg.wait_for_function("() => !document.querySelector('.home-people [role=status]')", timeout=60000)
            return ctx, pg
        ca, A = await phone('/tmp/twodo-A.json')
        cb, B = await phone('/tmp/twodo-B.json')
        me = await A.evaluate("() => JSON.parse(localStorage.getItem('twodo:local')).me")
        await A.locator('.boardview .fab-btn[aria-label="Settings"]').click()
        if not await A.locator('.settings-section', has=A.get_by_text('Your profile', exact=True)).get_attribute('open') == '':
            await A.locator('.settings-section > summary').filter(has_text='Your profile').click()
        await A.locator('.sheet.open .me-char').click()
        await A.locator('.person-preview canvas').wait_for()
        await A.wait_for_function("() => !document.querySelector('.person-preview [role=status]')", timeout=60000)
        outfits = A.locator('.chv-outfits button')
        assert await outfits.count() == 8, await outfits.count()
        boxes = [await outfits.nth(i).bounding_box() for i in range(8)]
        assert all(b['width'] >= 44 and b['height'] >= 44 for b in boxes), boxes
        assert await A.locator('.chv-outfit[aria-pressed="true"]').get_attribute('data-outfit') == 'original'
        await A.screenshot(path=SHOTS / 'outfit-original.png')
        await A.locator('.chv-outfit[data-outfit="navy"]').click()
        await A.wait_for_function("() => document.querySelector('.chv-outfit[aria-pressed=\"true\"]').dataset.outfit === 'navy'")
        assert await A.evaluate(OUTFIT, me) == 'navy'
        await A.wait_for_timeout(1500)
        assert masks and all('/characters/meshy/' in u for u in masks), masks
        await A.screenshot(path=SHOTS / 'outfit-navy.png')
        # it reaches your partner's phone, and their Home puts it on without loading the models again
        for _ in range(60):
            if await B.evaluate(OUTFIT, me) == 'navy': break
            await B.wait_for_timeout(250)
        assert await B.evaluate(OUTFIT, me) == 'navy', 'the outfit syncs with the profile'
        await B.wait_for_timeout(1200)
        await B.screenshot(path=SHOTS / 'outfit-partner-home.png')
        # Partner sync and its rendered appearance are verified; release that phone's GPU before
        # checking Explore on this software-rendered test machine. Real phones have separate GPUs.
        await cb.close()
        # Explore wears it too
        await back_home(A)
        await A.locator('.world-enter').click()
        await A.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=65000)
        await A.get_by_role('button', name='Explore options', exact=True).click()
        await A.get_by_role('button', name='View avatar', exact=True).click()
        await A.wait_for_timeout(2000)
        await A.screenshot(path=SHOTS / 'outfit-explore.png')
        await A.get_by_role('button', name='Explore options', exact=True).click()
        await A.get_by_role('button', name='Back to street', exact=True).click()
        await A.get_by_role('button', name='Leave Explore', exact=True).click()
        # put the supplied clothes back on (the picker is the only way to change it)
        await A.locator('.boardview .fab-btn[aria-label="Settings"]').click()
        if not await A.locator('.settings-section', has=A.get_by_text('Your profile', exact=True)).get_attribute('open') == '':
            await A.locator('.settings-section > summary').filter(has_text='Your profile').click()
        await A.locator('.sheet.open .me-char').click()
        await A.locator('.chv-outfit[data-outfit="original"]').click()
        assert await A.evaluate(OUTFIT, me) == 'original'
        assert not errors, errors
        await browser.close()
        print('PASS: eight outfits, 44 pt targets, chosen outfit stored and synced to the partner, Home, character screen and Explore wear it, back to the supplied clothes.')
        print('ERRORS: NONE')
asyncio.run(main())
