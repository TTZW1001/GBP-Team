"""Desktop verification through the existing WebView2 harness. Never print team/profile IDs."""
import json,time,psutil,sys,threading
def exercise(p,act,name,event,capture,proc,again,real,root):
    def wait():
        p.wait_for_selector('#calc',timeout=15000)
    def pick(k,v):name(k).select_option(str(v))
    def setnum(k,v):name(k).fill(str(v))
    def latest():
        return p.evaluate("""async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('gbp-team');r.onsuccess=()=>ok(r.result)});
        return new Promise(ok=>{const r=db.transaction('history').objectStore('history').openCursor(null,'prev');r.onsuccess=()=>{
        const {result:s}=r.result.value;ok({decision:s.decision,reason:s.reason,min:s.minPlaysProven,coverage:s.coverage,plays:s.plays,fire:s.fireUsed,auto:s.autoUsed,changes:s.changes,ms:s.estimatedMs,end:s.endPt,stages:s.segments?.map(t=>[t.songId,t.difficulty,t.level,t.playMode,t.boost,t.ptPerPlay,t.plays,t.endPt,t.cardIds.length])})}}) }""")
    def solve(label,cancel=False):
        before=time.monotonic()
        p.locator('#calc .primary').click()
        if cancel:
            p.locator('#calc footer').filter(has_text='计算中').wait_for(timeout=25000)
            p.wait_for_timeout(160);act('cancel')
        p.wait_for_selector('[data-decision], [role=alert]',timeout=95000)
        if p.locator('[role=alert]').count():raise RuntimeError(p.locator('[role=alert]').inner_text()[:125])
        x=latest()
        x['elapsedMs']=round((time.monotonic()-before)*1000)
        print(label,json.dumps(x,ensure_ascii=False)[:690],flush=True)
        if x.get('stages'):
            assert all(t[-1]==5 for t in x['stages'])
            assert x['end']==int(name('target').input_value())
            assert x['fire']==sum(t[4]*t[6] for t in x['stages'])
        return x
    def stats():
        act('page:2')
        p.wait_for_timeout(260)
        if real:assert '资源请求 0 次' in p.locator('#progress').inner_text()
        print(p.locator('#progress').inner_text()[:110].replace('\n',' '),flush=True)
        act('page:0')
    if again:
        if real:
            setnum('target',12500)
            setnum('high',26)
            v=solve('offline restart')
            assert v['stages']
            stats()
        else:
            act('page:2');act('task:resume')
            p.locator('#progress').filter(has_text='已结束').wait_for(timeout=40000)
            p.wait_for_timeout(2550)
            capture('resources')
            count=p.locator('#progress small').first.inner_text().split('资源请求')[-1]
            act('page:0');solve('restored');solve('repeat')
            act('page:2');p.wait_for_timeout(450)
            assert count==p.locator('#progress small').first.inner_text().split('资源请求')[-1]
            print('online repeated computation: 0 additional resource requests',flush=True)
        return
    act('page:4');name('auto').uncheck()
    if real:name('offline').check()
    act('page:0')
    p.locator('#import').set_input_files(root/('paiku/hhwx-paiku.json' if real else 'examples/library.json'))
    name('profile').wait_for()
    act('mode:control');event(330);pick('selection','auto')
    setnum('current',10000);setnum('target',12500 if real else 10252)
    if not real:
        name('maxLevelOnly').uncheck()
        pick('scope','cached');setnum('high',26)
        x=solve('small');assert x['stages']
        p.wait_for_timeout(2000);capture('auto-route')
        p.evaluate("document.querySelector('main').scrollTop=0");capture('auto-options')
        pick('scope','all');x=solve('partial')
        assert x['decision']=='candidate'
        act('page:2')
        p.wait_for_selector('[data-act=sync]:enabled',timeout=60000)
        setnum('fromLv',30);setnum('toLv',30)
        act('batch:charts');p.wait_for_timeout(500);act('task:pause')
        p.wait_for_timeout(1300)
        assert p.locator('[data-act="task:resume"]').is_visible()
        print('pause OK',flush=True)
        return
    act('page:2')
    session=p.context.new_cdp_session(p)
    doc=session.send('DOM.getDocument')['root']['nodeId']
    node=session.send('DOM.querySelector',{'nodeId':doc,'selector':'#pack'})['nodeId']
    session.send('DOM.setFileInputFiles',{'nodeId':node,'files':[str(root/'data/charts/CN.gbpcharts')]})
    session.detach()
    total=json.loads((root/'data/charts/progress.json').read_text())['available']
    p.locator('#progress').filter(has_text=f'{total} / {total}').wait_for(timeout=80000)
    print('imported public charts via GUI',flush=True)
    act('page:0')
    p.reload();wait();stats()
    setnum('auto',2)
    stop=threading.Event();samples=[]
    def monitor():
        while not stop.is_set():
            try:
                main=psutil.Process(proc.pid)
                rss=main.memory_info().rss;samples.append((rss,rss+sum(c.memory_info().rss for c in main.children(recursive=True))))
            except psutil.Error:pass
            stop.wait(.18)
    threading.Thread(target=monitor,daemon=True).start()
    x=solve('all')
    assert x['stages']
    setnum('high',26);setnum('fireLimit',3)
    for goal in ['plays','time','changes','fire']:
        pick('goal',goal)
        x=solve(goal)
        assert x['stages'] and x['fire']<=3 and x['auto']<=2 and all(t[2]<=26 for t in x['stages'])
    setnum('target',12503);pick('goal','plays');setnum('fireLimit',1)
    x=solve('mixed')
    assert x['fire']<=1
    if '--sample' not in sys.argv:
        # Disjoint levels force different charts for manual and AUTO.
        p.locator('#advanced summary').click()
        name('split').click()
        setnum('high',30);setnum('low',30);setnum('autoLow',5);setnum('autoHigh',5)
        setnum('auto',1);name('skip').fill('304,359')
        for gap in [2503,2011,2053,2277,2248,2461]:
            setnum('target',10000+gap)
            y=solve('split')
            if len({s[0] for s in y['stages']})>1:break
        assert all((t[2]==30 if t[3]=='manual' else t[2]==5) for t in y['stages'])
        assert len({s[0] for s in y['stages']})>1
        name('skip').fill('');setnum('low','');setnum('high',26);name('split').click()
        p.locator('#advanced summary').click()

        setnum('target',12503)
        p.locator('#advanced summary').click();setnum('limit',1)
        x=solve('timeout')
        setnum('limit',30)
        x=solve('cancel',True);assert x['reason']=='cancelled'
        setnum('target',12500);setnum('fireLimit',3)
    stop.set()
    print('peak RSS MiB rust, process tree',*[round(max(col)/1048576,1) for col in zip(*samples)],flush=True)
    stats()
