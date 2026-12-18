from pathlib import Path
import os,json
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
    errors=[]
    for w,h in [(1440,900),(1280,800),(1024,768),(768,1024),(390,844),(320,680)]:
        page=browser.new_page(viewport=dict(width=w,height=h))
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
        page.set_default_timeout(2200)
        def click(c):
            page.locator('[data-c="'+c+'"]:visible').first.click()
        if w in [390,1440]:page.screenshot(path='/tmp/lh'+str(w)+'.png')
        for s in ['Plan','Explore','Design','Review','Deliver','Design']:
            click(s)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(s,w)
        click('Explore');click('style1')
        click('ai');click('accept')
        assert page.locator('.cta').inner_text()=='Explore objects ↗'
        click('undo')
        assert 'View collection' in page.locator('.cta').inner_text()
        click('redo');page.reload()
        assert 'Explore objects' in page.locator('.cta').inner_text()
        click('theme');click('preview');page.keyboard.press('Escape')
        click('desktop');click('phone')
        if w==1440:page.screenshot(path='/tmp/lhdark.png')
        click('desktop')
        if w<=920:click('right')
        page.locator('#content').fill('')
        page.keyboard.press('Tab')
        if w<=920:click('hide')
        click('Review')
        assert 'Empty text' in page.locator('#desk').inner_text()
        with page.expect_download() as downloaded:click('export')
        assert json.loads(downloaded.value.path().read_text())['theme']==1
        print(w,h,'passed')
        page.close()
    assert not errors,errors
    print(browser.version)
