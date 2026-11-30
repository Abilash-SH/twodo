"""Real profile photos in Home, using two fresh paired mock accounts from test 1."""
import asyncio, os, struct, zlib
from playwright.async_api import async_playwright, expect
from helpers import state_for_url

def png(rgb):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 2, 2, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress((b'\0' + bytes(rgb)*2)*2)) + chunk(b'IEND', b'')

async def main():
    url = os.environ.get('APP_TEST_URL', 'http://localhost:8003/')
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        async def phone(slot):
            ctx = await browser.new_context(storage_state=state_for_url('/tmp/twodo-'+slot+'.json', url), viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, reduced_motion='reduce', service_workers='block')
            page = await ctx.new_page()
            await page.goto(url)
            await expect(page.locator('.home-me .av')).to_be_visible()
            await expect(page.locator('.home-pt .av')).to_be_visible()
            return page
        a, b = await phone('A'), await phone('B')
        async def upload(page, rgb):
            await page.get_by_role('button', name='Settings', exact=True).click()
            button = page.get_by_role('button', name='Your photo', exact=True)
            await expect(button).to_be_visible()
            old_src = await button.locator('img').get_attribute('src') if await button.locator('img').count() else None
            if old_src:
                await button.click()
                change = page.get_by_role('button', name='Change', exact=True)
                async with page.expect_file_chooser() as chooser:
                    await change.click()
            else:
                async with page.expect_file_chooser() as chooser:
                    await button.click()
            await (await chooser.value).set_files({'name':'test-profile.png','mimeType':'image/png','buffer':png(rgb)})
            img = button.locator('img')
            await expect(img).to_be_visible(timeout=10000)
            if old_src:
                await expect(img).not_to_have_attribute('src',old_src,timeout=10000)
            await page.wait_for_function("document.querySelector('.pc-photo img')?.complete && document.querySelector('.pc-photo img')?.naturalWidth > 0")
            src = await img.get_attribute('src')
            await page.locator('.sheet.open [data-s=done]').click()
            await expect(page.locator('.sheet.open')).to_have_count(0)
            return src
        first = await upload(a, (210,50,70))
        second = await upload(b, (30,100,210))
        assert first and second and first != second
        for page, own, partner in [(a,first,second),(b,second,first)]:
            await expect(page.locator('.home-me .av img')).to_have_attribute('src',own,timeout=15000)
            await expect(page.locator('.home-pt .av img')).to_have_attribute('src',partner,timeout=15000)
            await expect(page.locator('.home-top .meshy-portrait')).to_have_count(0)
            await expect(page.locator('.home-me-txt b')).to_be_visible()
            await expect(page.locator('.home-pt-name')).to_be_visible()
            await page.wait_for_function("Array.from(document.querySelectorAll('.home-top .av img')).every(i => i.complete && i.naturalWidth > 0)")
        await browser.close()
        print('PASS: actual own and synced partner photos in the Home header')

asyncio.run(main())
