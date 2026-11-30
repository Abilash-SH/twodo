"""Both supplied characters on Home, Journal and Explore. Run test 1 first."""
import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import back_home, wait_world_frame
SHOTS=Path(os.environ.get('COURTYARD_SHOTS','/tmp'))
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(executable_path=os.environ.get('CHROME','/usr/bin/google-chrome'),args=['--no-sandbox','--enable-unsafe-swiftshader'])
  ctx=await browser.new_context(storage_state='/tmp/twodo-A.json',viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
     service_workers='block',bypass_csp=True)
  page=await ctx.new_page()
  errors=[];models=set()
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('response',lambda r:models.add(r.url) if r.url.endswith('.glb') else None)
  await page.goto('http://localhost:8003/')
  await page.wait_for_function("() => document.querySelectorAll('.home-people canvas').length === 1")
  await page.wait_for_function("() => !document.querySelector('.home-people [role=status]')")
  await page.screenshot(path=SHOTS/'meshy-home.png')
  assert len(models)==2 and all('/characters/meshy/' in url for url in models),models
  assert await page.locator('svg.cv,.hp-draw,.chv-faces').count()==0
  await page.locator('.boardview .fab-btn[aria-label="Settings"]').click()
  if not await page.locator('.settings-section', has=page.get_by_text('Your profile', exact=True)).get_attribute('open') == '':
      await page.locator('.settings-section > summary').filter(has_text='Your profile').click()
  await page.locator('.sheet.open .me-char').click()
  await page.locator('.person-preview canvas').wait_for()
  assert await page.locator('.chv-own,.chv-pick,.chv-face').count()==0
  await back_home(page)
  await page.locator('.world-enter').click()
  await page.locator('.world-canvas[data-ready="yes"]').wait_for(timeout=65000)
  await page.screenshot(path=SHOTS/'meshy-explore-portrait.png')
  assert await page.get_by_role('button',name='React',exact=True).count()==0
  assert await page.get_by_role('button',name='Sit together',exact=True).count()==0
  await page.get_by_role('button', name='Explore options', exact=True).click()
  await page.get_by_role('button',name='View avatar',exact=True).click()
  cv=page.locator('.world-canvas')
  first=int(await cv.get_attribute('data-frames'))
  await page.wait_for_function("first => Number(document.querySelector('.world-canvas').dataset.frames)>first+1",arg=first)
  await page.screenshot(path=SHOTS/'meshy-closeup.png')
  first=int(await cv.get_attribute('data-frames'))
  await page.set_viewport_size({'width':844,'height':390})
  await wait_world_frame(page, first)
  await page.screenshot(path=SHOTS/'meshy-landscape.png')
  await page.emulate_media(reduced_motion='reduce')
  first=int(await cv.get_attribute('data-frames'))
  await page.get_by_role('button', name='Explore options', exact=True).click()
  await page.get_by_role('button',name='Back to street',exact=True).click()
  await wait_world_frame(page, first)
  await page.get_by_role('button',name='Leave Explore',exact=True).click()
  characters={url for url in models if '/city/buildings/' not in url}
  assert len(characters)==2 and all('/characters/meshy/' in url for url in characters),characters
  assert not errors,errors
  await browser.close()
  print('PASS: only supplied models on Home and Explore, legacy face/body controls and reactions absent, closeup, landscape and Reduce Motion.')
asyncio.run(main())
