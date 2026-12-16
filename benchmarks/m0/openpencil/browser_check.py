"""Serve the built fixture on loopback; reject any external requests. No user designs."""
import base64, json, os, threading
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
http=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root/'dist')))
threading.Thread(target=http.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{http.server_port}'
report={'widths':[], 'errors':[], 'blockedRequests':[]}
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),headless=True)
        report['chromium']=browser.version
        page=browser.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        def route(r):
            if r.request.url.startswith(url+'/'): r.continue_()
            else: report['blockedRequests'].append(r.request.url);r.abort()
        page.route('**/*',route)
        page.goto(url);page.wait_for_function('window.ready === true',timeout=30000)
        for width in (320,390,768):
            data=page.evaluate('(w)=>window.runFixture(w)',width)
            path=root/'artifacts'/f'browser-{width}.png';path.write_bytes(base64.b64decode(data.pop('png')))
            a=np.asarray(Image.open(root/'artifacts'/f'node-{width}.png').convert('RGBA')).astype(np.int16)
            b=np.asarray(Image.open(path).convert('RGBA')).astype(np.int16)
            assert a.shape==b.shape,(a.shape,b.shape)
            delta=np.abs(a-b); changed=np.max(delta,axis=2)>8
            geometry=json.loads((root/'artifacts'/f'geometry-{width}.json').read_text())
            assert len(geometry)==len(data['geometry'])==500
            max_geo=max(abs(x[k]-y[k]) for x,y in zip(geometry,data['geometry']) for k in ('x','y','w','h'))
            assert all(x['id']==y['id'] for x,y in zip(geometry,data['geometry']))
            item={'width':width,'dimensions':[a.shape[1],a.shape[0]],'maxGeometryDelta':max_geo,'faithfulFont':data['faithful'],'pixelFractionOver8':float(changed.mean()),'meanChannelDelta':float(delta.mean()),'maxChannelDelta':int(delta.max())}
            item['domBaseline']=page.evaluate('(w)=>window.runDomFixture(w)',width)
            assert item['domBaseline']['nodes']==500 and item['domBaseline']['maxDelta']<=.5,item
            report['widths'].append(item);print(item,flush=True)
            assert max_geo<=.5 and data['faithful'] and changed.mean()<=.01,item
        try:
            report['viewport']=page.evaluate('()=>window.runFrames()')
            page.locator('#viewport').screenshot(path=str(root/'artifacts'/'viewport.png'))
        except Exception as e:
            report['viewportError']=str(e); raise
        assert not report['errors'],report['errors']
        browser.close()
finally:
    http.shutdown();(root/'artifacts'/'browser-results.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2),flush=True)
