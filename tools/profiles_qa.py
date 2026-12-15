"""Exercise clipboard events inside an isolated WebView. Do not change the Windows clipboard."""
import json

def exercise(p,act,name,event,capture,proc,again,real,root):
    def paste(value):
        act('paste')
        p.locator('#pasteTarget').evaluate("""(e,json)=>{
          const data=new DataTransfer(); data.setData('text/plain',json);
          e.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
        }""",json.dumps(value,ensure_ascii=False))
    def accept():
        p.locator('[data-save=savePaste]').click()
        p.wait_for_selector('dialog[open]',state='hidden')
        name('profile').wait_for()
    def count():
        return p.locator('select[name=profile] option').count()
    if again:
        act('page:1')
        assert count()==1
        if not real:
            act('undoProfile')
            p.locator('[data-save=undoProfile]').click()
            p.wait_for_selector('[data-act=undoProfile]',state='detached')
            assert count()==1
            assert p.evaluate("""async()=>{const r=indexedDB.open('gbp-team');const db=await new Promise(ok=>r.onsuccess=()=>ok(r.result));
            const s=db.transaction('profiles').objectStore('profiles').getAll();
            return new Promise(ok=>s.onsuccess=()=>ok(s.result[0].raw.data.cards.levels[1]===1&&!s.result[0].previous))}""")
            print('restart + undo original values OK')
        else:print('offline restart OK')
        return
    act('page:4');name('auto').uncheck();name('offline').check()
    # Discard the startup public update counter before reading any real data.
    if real:
        p.reload()
        p.wait_for_selector('#calc',timeout=15000)
        act('page:4')
        assert name('offline').is_checked()
    act('page:1')
    f=json.loads((root/('paiku/hhwx-paiku.json' if real else 'examples/library.json')).read_text(encoding='utf8'))
    if not real:f['hhwx']['cardAcquiredAt']={str(i):1650000000000+i for i in [1,5,9,13,17,21,25]}
    paste(f);accept()
    assert count()==1
    print('paste new OK',flush=True)
    paste(f)
    p.locator('output').filter(has_text='档案没有变化').wait_for()
    assert count()==1
    print('repeat OK',flush=True)
    if not real:
        paste({'invalid':'sensitive-example'})
        p.locator('dialog [role=alert]').wait_for()
        assert 'sensitive-example' not in p.locator('dialog').inner_text()
        act('close')
        f['data']['cards']['levels']=[1,2,6,1]
        f['data']['items']['PoppinParty'][1]=2
        f['hhwx']['characterPotentials']['performance'][1]+=1
        other=json.loads(json.dumps(f));other['hhwx']['cardAcquiredAt']['1']+=9
        paste(other)
        p.locator('dialog').filter(has_text='仅可新建').wait_for()
        act('close')
        paste(f)
        p.locator('dialog').filter(has_text='确认更新').wait_for()
        p.wait_for_timeout(2400)
        capture('paste-preview')
        accept()
        assert count()==1
        p.wait_for_selector('[data-act=undoProfile]')
        capture('paste-library')
        lower=json.loads(json.dumps(f))
        lower['data']['cards']['levels']=[7,1]
        paste(lower)
        p.locator('dialog').filter(has_text='仅可新建').wait_for()
        assert not p.locator('dialog').get_by_text('确认更新').count()
        act('close')
        assert count()==1
        print('invalid, mismatched, update and decrease guard OK')
        return
    act('page:0')
    for mode in ['power','score','pt','control']:
        act('mode:'+mode)
        if mode in ['pt','control']:event(330)
        if mode=='control':
            name('current').fill('10000');name('target').fill('12500');name('auto').fill('2')
        p.locator('#calc .primary').click()
        p.wait_for_selector('[data-decision]',timeout=50000)
        decision=p.locator('[data-decision]').get_attribute('data-decision')
        print(mode,decision,flush=True)
        assert decision==('reachable' if mode=='control' else 'optimal')
    act('page:2')
    session=p.context.new_cdp_session(p)
    doc=session.send('DOM.getDocument')['root']['nodeId']
    node=session.send('DOM.querySelector',{'nodeId':doc,'selector':'#pack'})['nodeId']
    session.send('DOM.setFileInputFiles',{'nodeId':node,'files':[str(root/'data/charts/CN.gbpcharts')]})
    session.detach()
    total=json.loads((root/'data/charts/progress.json').read_text())['available']
    p.locator('#progress').filter(has_text=f'{total} / {total}').wait_for(timeout=85000)
    act('page:0');name('selection').select_option('auto')
    p.locator('#calc .primary').click()
    p.wait_for_selector('[data-decision=optimal]',timeout=50000)
    assert '12,500' in p.locator('.results').inner_text()
    act('page:2');p.wait_for_timeout(500)
    assert '资源请求 0 次' in p.locator('#progress').inner_text()
    print('offline full catalogue, exact 12500, zero requests OK')
