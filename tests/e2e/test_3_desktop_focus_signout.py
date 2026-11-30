"""Desktop: Esc / ⌘K / n shortcuts, right-click menu, focus timer + live island, task sheet live subtasks, sign out → sign in."""
import asyncio
from playwright.async_api import async_playwright
from helpers import TITLES, open_chat, back_home
URL = 'http://localhost:8003/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=__import__('os').environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        errs = []
        expected_wrong_password = {'active': False}
        ctx = await b.new_context(storage_state='/tmp/twodo-A.json', viewport={'width': 1280, 'height': 800})
        A = await ctx.new_page()
        A.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        A.on('console', lambda m: m.type == 'error' and not (expected_wrong_password['active'] and '400' in m.text and 'accounts:signInWithPassword' in m.location.get('url', '')) and errs.append('console: ' + m.text))
        await A.goto(URL); await A.wait_for_timeout(2300)
        q = lambda s: A.evaluate(s)
        await A.screenshot(path='/tmp/twodo-desk_board.png')
        # the chat is one click from the board; Esc closes it again
        await open_chat(A)
        await A.screenshot(path='/tmp/twodo-desk_chat.png')
        print('chat', await q(TITLES))
        await A.keyboard.press('Escape'); await A.wait_for_timeout(800)
        print('esc → board', await q(TITLES))
        # "n" on the board brings up the task box (it adds to today); Esc puts it away again
        await A.keyboard.press('n'); await A.wait_for_timeout(300)
        print('n on the board →', await q("[document.activeElement.id, !document.getElementById('composer').classList.contains('hide')]"))
        await A.keyboard.press('Escape'); await A.wait_for_timeout(500)
        print('esc → box gone', await q("[document.activeElement.tagName, document.getElementById('composer').classList.contains('hide')]"))
        await A.click('.boardview .fab-btn[aria-label="To-dos and reminders"]'); await A.wait_for_timeout(800)
        await A.screenshot(path='/tmp/twodo-desk_todos.png')
        await A.keyboard.press('Escape'); await A.wait_for_timeout(800)
        print('esc → home', await q(TITLES))
        await A.click('.boardview .fab-btn[aria-label="To-dos and reminders"]'); await A.wait_for_timeout(800)
        await A.keyboard.press('Control+k'); await A.wait_for_timeout(700)
        print('⌘K', await q("[document.querySelector('#stack > .view:last-child .nav-title').textContent, document.activeElement.id]"))
        await A.keyboard.press('Escape'); await A.wait_for_timeout(200); await A.keyboard.press('Escape'); await A.wait_for_timeout(800)
        await A.keyboard.press('n'); await A.wait_for_timeout(200)
        print('n →', await q("document.activeElement.id"))
        await A.keyboard.type('Write the card 💌 tomorrow 9am'); await A.keyboard.press('Enter'); await A.wait_for_timeout(800)
        await A.keyboard.press('Escape'); await A.wait_for_timeout(200)
        await A.click('.hub-card:has-text("Upcoming")'); await A.wait_for_timeout(800)
        row = A.locator('#stack > .view:last-child .task:has-text("Write the card") .ti')
        await row.click(button='right'); await A.wait_for_timeout(600)
        print('right-click menu', await q("!!document.querySelector('#menu.show .mlist')"))
        await A.click('#menu [data-m="focus"]'); await A.wait_for_timeout(700)
        print('focus', await q("[document.getElementById('focus').className, document.querySelector('.f-task').textContent, document.querySelector('.f-time b').textContent]"))
        await A.click('#focus .f-ctrl .main'); await A.wait_for_timeout(1300)
        print('running', await q("[document.querySelector('.f-time span').textContent, document.querySelector('.f-time b').textContent]"))
        await A.click('#focus .f-top .nav-btn:has-text("Minimise")'); await A.wait_for_timeout(700)
        print('live island', await q("[document.getElementById('isl').className, document.getElementById('isl').innerText.replace(/\\n/g,' ')]"))
        await A.click('#isl'); await A.wait_for_timeout(600)
        print('reopened', await q("document.getElementById('focus').className"))
        await A.click('#focus .f-top .nav-btn:has-text("End")'); await A.wait_for_timeout(600)
        print('ended', await q("[document.getElementById('focus').className, document.getElementById('isl').className]"))
        # task sheet: subtask shows immediately
        await A.click('#stack > .view:last-child .task:has-text("Write the card") .tt'); await A.wait_for_timeout(800)
        await A.fill('.sub-add input', 'Buy stamps'); await A.press('.sub-add input', 'Enter'); await A.wait_for_timeout(300)
        print('live subtasks', await q("[...document.querySelectorAll('.subs .sub-row:not(.sub-add) input')].map(i => i.value)"))
        await A.keyboard.press('Escape'); await A.wait_for_timeout(700)
        print('sheet closed by Esc', await q("!document.querySelector('.sheet.open')"))
        await A.keyboard.press('Escape'); await A.wait_for_timeout(800); await A.keyboard.press('Escape'); await A.wait_for_timeout(800)
        # sign out → sign-in gate → sign back in
        print('home again', await q(TITLES))
        await A.click('.boardview .fab-btn[aria-label=Settings]'); await A.wait_for_timeout(800)
        if not await A.locator('.settings-section', has=A.get_by_text('Backup & account', exact=True)).get_attribute('open') == '':
            await A.locator('.settings-section > summary').filter(has_text='Backup & account').click()
        await A.click('.sheet.open .group.danger .cell:has-text("Sign out")'); await A.wait_for_timeout(500)
        await A.click('.alert button[data-r="1"]'); await A.wait_for_timeout(1500)
        print('gate', await q("[!!document.getElementById('ob'), (document.querySelector('#ob h1')||{}).textContent, (document.querySelector('#gEmail')||{}).value]"))
        expected_wrong_password['active'] = True
        await A.fill('#gPass', 'wrong password'); await A.click('[data-p="signin"] [data-submit]'); await A.wait_for_timeout(3500)
        print('wrong pw', await q("document.querySelector('#ob .err').textContent"))
        expected_wrong_password['active'] = False
        await A.fill('#gPass', 'password 123'); await A.click('[data-p="signin"] [data-submit]'); await A.wait_for_timeout(5000)
        print('signed in', await q("[!!document.getElementById('ob'), (document.querySelector('.board-title')||{}).textContent, document.getElementById('isl').innerText.split('\\n')[0]]"), await q(TITLES))
        # the conversation is back too
        await open_chat(A)
        print('chat again', await q("[(document.querySelector('.lb-name')||{}).textContent, document.querySelectorAll('.msg-row').length]"))
        print('ERRORS:', errs or 'NONE')
        await b.close()
asyncio.run(main())
