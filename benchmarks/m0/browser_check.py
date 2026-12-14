import json, pathlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).parent
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000})
    for w in (320,390,768):
        page.set_content((root/f'fixture-{w}.svg').read_text())
        expected=json.loads((root/f'geometry-{w}.json').read_text())
        actual=page.locator('[data-id]').evaluate_all('(els)=>els.map(e=>{const b=(e.tagName==="g"?e.querySelector("rect"):e).getBBox();return {id:e.dataset.id,x:b.x,y:b.y,w:b.width,h:b.height}})')
        assert actual==[{k:n[k] for k in ('id','x','y','w','h')} for n in expected]
        print(f'PASS {w}px: {len(actual)} SVG bounds match headless geometry')
    page.screenshot(path=str(root/'fixture-preview.png'))
    print('Chromium',browser.version)
    browser.close()
