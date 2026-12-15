"""Package an explicit allowlist. Never recurse into an existing portable directory."""
from pathlib import Path
import io,tempfile,hashlib,json,struct,subprocess,zipfile,sys
root=Path(__file__).resolve().parents[1]
release=root/'release'
if '--local-icon' in sys.argv:
    release=release/'local-only'
exe=root/'desktop/target/release/GBP-Team.exe'
content={'GBP-Team.exe':exe.read_bytes()}
# Fail closed if the previous build used a different icon than the requested package.
ico = (root/'desktop/icons'/('local.ico' if '--local-icon' in sys.argv else 'icon.ico')).read_bytes()
for index in range(int.from_bytes(ico[4:6], 'little')):
    size, offset = struct.unpack_from('<II', ico, 14 + index * 16)
    if not size or ico[offset:offset+size] not in content['GBP-Team.exe']:
        raise SystemExit('Icon mismatch. Run build.ps1 for the intended distribution.')
for path in ['README.md','LICENSE','NOTICE.md','vendor/hhwx/LICENSE','vendor/hhwx/NOTICE.md','vendor/hhwx/NOTICE.zh-CN.md','docs/acceptance.md']:
    content[path]=(root/path).read_bytes()
for path in ['CHANGELOG.md','docs/windows.md','docs/profile-update.md','docs/research/account-sync.md','docs/manual-check.md']:
    content[path]=(root/path).read_bytes()
if '--local-icon' in sys.argv:
    content['LOCAL-ONLY.txt']='仅供本机体验，图标版权未核实，请勿分发。'.encode('utf8')
notices=[]
for package in ['@noble/hashes','fast-deep-equal','lucide']:
    notices.extend([package,(root/'node_modules'/package/'LICENSE').read_text(encoding='utf8')])
meta=json.loads(subprocess.check_output(['cargo','metadata','--manifest-path',str(root/'desktop/Cargo.toml'),'--format-version','1','--filter-platform','x86_64-pc-windows-msvc','--locked','--offline']))
licenses={}
for p in meta['packages']:
    if not p['source']:continue
    heading='{} {}  {}  {}'.format(p['name'],p['version'],p['license'],p['repository'] or '')
    notices.append(heading)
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
    if '--local-icon' in sys.argv:
        bundle['windows']={'nsis':{'installerIcon':'icons/local.ico','uninstallerIcon':'icons/local.ico'}}
    cli=root/'node_modules/@tauri-apps/cli/tauri.js'
    setup=exe.parent/'bundle/nsis'/f"GBP-Team_{version}_x64-setup.exe"
    subprocess.run(['node',str(cli),'bundle','--ci','--bundles','nsis','--no-binary-patching',
                    '--config',json.dumps({'bundle':bundle})],cwd=desktop,check=True)
    installer=setup.read_bytes()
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
