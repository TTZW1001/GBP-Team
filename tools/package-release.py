"""Package an explicit allowlist. Never recurse into an existing portable directory."""
from pathlib import Path
import os,io,tempfile,hashlib,json,struct,subprocess,zipfile
root=Path(__file__).resolve().parents[1]
release=root/'release'
exe=root/'desktop/target/release/GBP-Team.exe'
content={'GBP-Team.exe':exe.read_bytes()}
def verify_icon(binary,name):
    ico=(root/'desktop/icons/icon.ico').read_bytes()
    count=int.from_bytes(ico[4:6],'little')
    if not count: raise SystemExit('Missing icon frames')
    for index in range(count):
        size,offset=struct.unpack_from('<II',ico,14+index*16)
        if not size or offset+size>len(ico) or ico[offset:offset+size] not in binary:
            raise SystemExit(f'Icon mismatch in {name} (frame {index})')

verify_icon(content['GBP-Team.exe'],'GBP-Team.exe')
for directory in (root,Path.home(),Path(os.environ.get("CARGO_HOME",Path.home()/".cargo"))):
    for value in (str(directory),directory.as_posix()):
        if any(value.encode(codec) in content['GBP-Team.exe'] for codec in ('utf-8','utf-16le')):
            raise SystemExit('Local path found in executable. Run build.ps1 with path remapping.')
for path in ['README.md','LICENSE','NOTICE.md','vendor/hhwx/LICENSE','vendor/hhwx/NOTICE.md','vendor/hhwx/NOTICE.zh-CN.md','docs/acceptance.md']:
    content[path]=(root/path).read_bytes()
for path in ['docs/seed-v0.5.0.json','CHANGELOG.md','docs/windows.md','docs/profile-update.md','docs/research/account-sync.md','docs/manual-check.md','docs/control-audit.md']:
    content[path]=(root/path).read_bytes()
for asset in ['kokoro.png','team.png','control.png','library.png']:
    path='docs/assets/'+asset
    content[path]=(root/path).read_bytes()
content['docs/distribution.md']=(root/'docs/distribution.md').read_bytes()
notices=['GBP-Team v'+json.loads((root/'desktop/tauri.conf.json').read_text())['version']+
         ' — https://github.com/TTZW1001/GBP-Team',
         'Unmodified Rust dependency sources are available from the versioned crates.io links below. See desktop/Cargo.lock for checksums.']
for package in ['@noble/hashes','fast-deep-equal','lucide']:
    notices.extend([package,(root/'node_modules'/package/'LICENSE').read_text(encoding='utf8')])
meta=json.loads(subprocess.check_output(['cargo','metadata','--manifest-path',str(root/'desktop/Cargo.toml'),'--format-version','1','--filter-platform','x86_64-pc-windows-msvc','--locked','--offline']))
licenses={}
for p in meta['packages']:
    if not p['source']:continue
    heading='{} {}  {}  {}'.format(p['name'],p['version'],p['license'],p['repository'] or '')
    notices.append(heading+'  https://crates.io/crates/'+p['name']+'/'+p['version'])
    if p['name']=='alloc-stdlib' or p['name'] in ('webview2-com','webview2-com-sys','webview2-com-macros'):
        name='alloc-stdlib' if p['name']=='alloc-stdlib' else 'webview2-com'
        licenses.setdefault((root/'docs/licenses'/(name+'.txt')).read_text(encoding='utf8'),[]).append(p['name'])
    if p['name']=='selectors':
        # The selectors source headers refer to MPL 2.0, also shipped by cssparser.
        css=next(x for x in meta['packages'] if x['name']=='cssparser')
        licenses.setdefault((Path(css['manifest_path']).parent/'LICENSE').read_text(encoding='utf8'),[]).append('selectors')
    for path in Path(p['manifest_path']).parent.iterdir():
        if path.is_file() and path.name.upper().startswith(('LICENSE','LICENCE','COPYING','NOTICE')):
            licenses.setdefault(path.read_text(encoding='utf8',errors='replace'),[]).append(p['name'])
for text,pkgs in licenses.items():notices.extend([', '.join(pkgs),text])
content['THIRD-PARTY.txt']='\n\n'.join(notices).encode('utf8')
desktop=root/'desktop'
version=json.loads((desktop/'tauri.conf.json').read_text(encoding='utf8'))['version']
prefix=f'GBP-Team-v{version}-win64'
binary=content['GBP-Team.exe']
if struct.unpack_from('<H',binary,struct.unpack_from('<I',binary,60)[0]+4)[0]!=0x8664:
    raise SystemExit('Expected Windows x64 executable')

# Only explicitly staged resources go into NSIS. Never scan a used portable folder.
with tempfile.TemporaryDirectory(dir=desktop/'target') as tmp:
    resources={}
    for rel,data in content.items():
        if rel=='GBP-Team.exe': continue
        path=Path(tmp)/rel
        path.parent.mkdir(exist_ok=True,parents=True)
        path.write_bytes(data)
        resources[path.relative_to(desktop).as_posix()]=rel
    bundle={'resources':resources}
    cli=root/'node_modules/@tauri-apps/cli/tauri.js'
    setup=exe.parent/'bundle/nsis'/f"GBP-Team_{version}_x64-setup.exe"
    subprocess.run(['node',str(cli),'bundle','--ci','--bundles','nsis','--no-binary-patching',
                    '--config',json.dumps({'bundle':bundle})],cwd=desktop,check=True)
    installer=setup.read_bytes()
    verify_icon(installer,setup.name)
    if not installer.startswith(b'MZ'): raise SystemExit('Invalid setup')

release.mkdir(exist_ok=True,parents=True)
target=release/(prefix+'-setup.exe')
archive=release/(prefix+'-portable.zip')
files={**content,'portable.flag':b''}
# Create files directly under release to inherit normal Windows ACLs.
def publish(path,data):
    with tempfile.NamedTemporaryFile(dir=release,delete=False) as stream:
        pending=Path(stream.name)
        stream.write(data)
    pending.replace(path)

buffer=io.BytesIO()
with zipfile.ZipFile(buffer,'w',compression=zipfile.ZIP_DEFLATED) as z:
    for rel,data in files.items():z.writestr('GBP-Team-Portable/'+rel,data)
with zipfile.ZipFile(buffer) as z:
    if z.testzip() or any(z.read('GBP-Team-Portable/'+k)!=v for k,v in files.items()):
        raise SystemExit('Portable ZIP verification failed')
publish(target,installer)
publish(archive,buffer.getvalue())
(release/'SHA256SUMS.txt').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in [target,archive]),encoding='utf8')
print(target,archive,sep='\n')
