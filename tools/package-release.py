"""Package an explicit allowlist. Never recurse into an existing portable directory."""
from pathlib import Path
import hashlib,json,struct,subprocess,zipfile,sys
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
for path in ['CHANGELOG.md','docs/profile-update.md','docs/research/account-sync.md','docs/manual-check.md']:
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
for portable in [False,True]:
    name='GBP-Team'+('-Portable' if portable else '')
    files={**content,**({'portable.flag':b''} if portable else {})}
    for rel,data in files.items():
        out=release/name/rel
        out.parent.mkdir(exist_ok=True,parents=True)
        out.write_bytes(data)
    if portable:
        archive=release/(name+'-win64.zip')
        with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED) as z:
            for rel,data in files.items():z.writestr(name+'/'+rel,data)
        with zipfile.ZipFile(archive) as z:
            assert z.testzip() is None and z.read(name+'/GBP-Team.exe')==content['GBP-Team.exe']
targets=[release/'GBP-Team/GBP-Team.exe',release/'GBP-Team-Portable/GBP-Team.exe',archive]
(release/'SHA256SUMS.txt').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.relative_to(release).as_posix()+'\n' for p in targets),encoding='utf8')
print('Verified',len(files),'portable files')
