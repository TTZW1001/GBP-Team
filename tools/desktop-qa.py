"""Local Windows WebView2 smoke test. Test state and personal captures stay in private/."""
import os,shutil,subprocess,time,ctypes,sys,json,psutil
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path.cwd()
real='--real' in sys.argv
qa=root/'private'/('local-'+str(time.time_ns()))
qa.mkdir(parents=True)
exe=qa/'GBP-Team.exe'
shutil.copy2(root/'desktop/target/release/GBP-Team.exe',exe)
(qa/'portable.flag').touch()
out=qa
env=dict(os.environ,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=0 --remote-debugging-address=127.0.0.1',PATH=os.environ['SystemRoot']+'\\System32;'+os.environ['SystemRoot'])
def launch(t,again=False):
    port=qa/'UserData/WebView/EBWebView/DevToolsActivePort'
    prev=port.stat().st_mtime_ns if port.exists() else 0
    proc=subprocess.Popen([exe],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    try:
        for _ in range(200):
            if proc.poll()!=None:raise RuntimeError('early exit '+str(proc.returncode))
            if port.exists() and port.stat().st_mtime_ns!=prev:break
            time.sleep(.1)
        endpoint='http://127.0.0.1:'+port.read_text().splitlines()[0]
        b=t.chromium.connect_over_cdp(endpoint,timeout=8000)
        ctx=b.contexts[0]
        for _ in range(40):
            if ctx.pages:break
            time.sleep(.1)
        p=ctx.pages[0];p.set_default_timeout(7000)
        p.on('pageerror',lambda e:print('JS',str(e)[:155],flush=True))
        p.on('console',lambda m:print('console',m.text[:140],flush=True) if m.type=='error' else None)
        def act(k):p.locator('[data-act="'+k+'"]').first.click()
        def name(k):return p.locator('[name="'+k+'"]').first
        def capture(k):
            p.wait_for_timeout(300)
            assert p.evaluate("document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1")
            if not real:p.screenshot(path=out/(k+'.png'),scale='css')
        def event(id):
            act('pick:event')
            name('find').fill(str(id))
            act('take:'+str(id))
        try:
            p.wait_for_selector('#calc',timeout=60000)
            if '--profiles' in sys.argv:
                from profiles_qa import exercise
                exercise(p,act,name,event,capture,proc,again,real,root)
                return
            if '--routes' in sys.argv:
                from routes_qa import exercise
                exercise(p,act,name,event,capture,proc,again,real,root)
                return
            if again:
                assert name('profile').is_visible()
                if not real:
                    p.locator('#calc .primary').click()
                    p.wait_for_selector('[data-decision=optimal]')
                    print('offline restart with new chart OK',flush=True)
                act('page:3');assert p.locator('.hist').count()>=4
                print('restart OK',flush=True);return
            act('page:4')
            name('auto').uncheck()
            if real:name('offline').check()
            else:capture('settings')
            act('page:0')
            p.locator('#import').set_input_files(root/('paiku/hhwx-paiku.json' if real else 'examples/library.json'))
            name('profile').wait_for()
            for mode in ['power','score','pt','control']:
                act('mode:'+mode)
                if mode in ['pt','control']:event(330)
                if mode=='control':
                    if not real:name('maxLevelOnly').uncheck()
                    name('current').fill('10000');name('target').fill('12500' if real else '10252')
                    if real:name('auto').fill('2')
                start=time.monotonic()
                p.locator('#calc .primary').click()
                r=p.locator('[data-decision]');r.wait_for(timeout=42000)
                decision=r.get_attribute('data-decision')
                print(mode,decision,round(1000*(time.monotonic()-start)),flush=True)
                assert decision==('reachable' if mode=='control' else 'optimal')
                if not real:
                    if mode=='power':p.wait_for_timeout(3000)
                    capture(mode)
            if real:
                act('page:1')
                assert p.locator('.cards button').count()==60
                act('next');assert p.locator('.cards button').count()==60
                act('page:0')
                act('mode:pt');event(1);p.locator('#calc .primary').click()
                p.wait_for_timeout(900);act('cancel')
                p.wait_for_selector('[data-decision]',timeout=12000)
                assert p.locator('[data-decision]').get_attribute('data-decision') in ['candidate','undetermined']
                print('cancel OK',flush=True);return
            name('actual').fill('10126');act('replan')
            p.wait_for_selector('[data-decision=reachable]')
            assert name('current').input_value()=='10126'
            act('page:1');capture('library')
            print('images',p.locator('img.loaded').count(),flush=True)
            p.wait_for_selector('img.loaded')
            name('search').fill('no-such-card')
            expect(p.locator('.cards button')).to_have_count(0)
            act('clearFilters')
            expect(p.locator('.cards button')).to_have_count(7)
            act('card:1');p.wait_for_selector('dialog img.loaded',timeout=20000)
            name('skillLevel').fill('2');p.locator('dialog .primary').click();p.wait_for_selector('dialog',state='hidden')
            act('card:1');assert name('skillLevel').input_value()=='2';act('close')
            act('tab:1');act('area:PoppinParty:0');name('level').fill('2');p.locator('dialog .primary').click();p.wait_for_selector('dialog',state='hidden')
            act('tab:2');act('person:1');name('performance0').fill('20');p.locator('dialog .primary').click();p.wait_for_selector('dialog',state='hidden')
            # Round-trip the actual desktop worker output without automating the OS save dialog.
            ok=p.evaluate("""async()=> {
                const req=indexedDB.open('gbp-team');
                const data=await new Promise(resolve=>{req.onsuccess=()=>{let r=req.result.transaction('profiles').objectStore('profiles').getAll();r.onsuccess=()=>resolve(r.result[0].raw)}});
                const w=new Worker('worker.js');
                const run=(op,payload)=>new Promise((resolve,reject)=>{w.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.value);w.postMessage({id:1,op,payload})});
                for(const hhwx of [true,false]){
                  const json=await run('export',{raw:data,hhwx});
                  const parsed=await run('import',new Blob([json]));
                  if(!!parsed.raw.hhwx!==hhwx||parsed.cards[0].skillLevel!==2||parsed.items.PoppinParty[0]!==2)return false;
                  if(hhwx&&parsed.pot.find(x=>x.characterId===1).performanceLevel!==20)return false;
                }
                w.terminate();return true;
            }""")
            assert ok
            print('HHWX / Bestdori worker export roundtrip OK',flush=True)
            p.locator('#import').set_input_files(root/'examples/bestdori.json')
            expect(p.locator('select[name=profile] option')).to_have_count(2)
            name('profile').select_option(label='library')
            p.wait_for_selector('[data-act="card:1"]')
            act('page:3');capture('history')
            p.locator('.hist button').first.click()
            assert '历史结果' in p.locator('main').inner_text()
            act('restore')
            assert name('target').input_value()=='10252'
            act('page:3')
            p.locator('.hist button[aria-label]').first.click()
            p.locator('dialog .primary').click()
            expect(p.locator('.hist')).to_have_count(4)
            act('page:0')
            p.locator('#import').set_input_files(root/'examples/medley-library.json')
            expect(p.locator('select[name=profile] option')).to_have_count(3)
            act('mode:pt');event(323)
            p.locator('#calc .primary').click()
            p.wait_for_selector('[data-decision=optimal]')
            assert p.locator('.team').count()==3 and '综合力 —' not in p.locator('.results').inner_text()
            print('medley OK',flush=True)
            name('profile').select_option(label='library')
            p.wait_for_timeout(200)
            event(330)
            act('page:2')
            p.wait_for_selector('[data-act=sync]:enabled',timeout=60000)
            act('sync')
            p.wait_for_selector('[data-act=sync]:enabled',timeout=60000)
            p.wait_for_timeout(2500)
            act('page:2');capture('data')
            p.wait_for_selector('[data-act=sync]:enabled',timeout=60000)
            print('sync',p.locator('article').first.inner_text().split('更新状态')[-1][:90],flush=True)
            act('page:0');act('mode:score')
            act('pick:song');name('find').fill('4');act('take:4')
            p.locator('#calc .primary').click()
            p.wait_for_selector('[data-decision=optimal]',timeout=65000)
            act('page:4');name('offline').check();act('page:0')
            p.locator('#calc .primary').click();p.wait_for_selector('[data-decision=optimal]')
            print('on-demand chart and offline replay OK',flush=True)
            act('mode:power');act('mode:score')
            act('mode:pt');event(326);name('place').select_option('2')
            act('mode:control');assert name('place').input_value()=='5'
            name('versusControl').select_option('free')
            assert not name('place').count()
            assert name('auto').is_visible()
            name('versusControl').select_option('versus')
            assert name('place').input_value()=='5'
            event(330);name('live').select_option('multi')
            assert p.locator('#calc .primary').is_disabled()
            name('live').select_option('free')
            act('mode:score')
            p.evaluate("document.querySelector('main').scrollTop=0")
            session=ctx.new_cdp_session(p)
            session.send('Emulation.setDeviceMetricsOverride',{'width':900,'height':610,'deviceScaleFactor':1,'mobile':False})
            for n in range(5):
                act('page:'+str(n));capture('small'+str(n))
            print('edits history size OK',flush=True)
        except Exception:
            print('FAIL',p.url, '' if real else p.locator('output').text_content()[:150],'' if real else p.locator('[role=alert]').all_text_contents()[:1],flush=True)
            if not real:
                print(p.locator('main').inner_text()[:200],flush=True)
                p.screenshot(path=qa/'failed.png')
            raise
    finally:
        children=psutil.Process(proc.pid).children(recursive=True) if proc.poll()==None else []
        user=ctypes.windll.user32
        @ctypes.WINFUNCTYPE(ctypes.c_bool,ctypes.c_void_p,ctypes.c_void_p)
        def close(hwnd,l):
            pid=ctypes.c_ulong()
            user.GetWindowThreadProcessId(ctypes.c_void_p(hwnd),ctypes.byref(pid))
            if pid.value==proc.pid and user.IsWindowVisible(ctypes.c_void_p(hwnd)):
                user.PostMessageW(ctypes.c_void_p(hwnd),16,0,0)
            return True
        user.EnumWindows(close,0)
        _,err=proc.communicate(timeout=12)
        alive=psutil.wait_procs(children,timeout=12)[1]
        print('exit',proc.returncode,'residual',len(alive),'1412',b'1412' in err,flush=True)
        assert proc.returncode==0 and not alive
with sync_playwright() as t:
    launch(t)
    launch(t,True)
