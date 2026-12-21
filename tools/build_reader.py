"""Build only the public, read-only Lread website. Never copy the local extension directory."""
from hashlib import sha256
from pathlib import Path
import json
import re
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

BASE=Path(__file__).resolve().parents[1]
ASSETS=BASE/'extension'
PUBLIC=('reader.js','reader.css','reader-data.js','reader-art.js','study-core.js','exam.js','exam-ui.js','icons/48.png')

def build():
    data={}
    for name in (*PUBLIC,'study.html'):
        f=ASSETS/name
        assert f.resolve()==f and not f.is_symlink()
        data[name]=f.read_bytes()
    readings=json.loads(data['reader-data.js'].decode().split('const LreadLibrary=',1)[1].strip().removesuffix(';'))
    assert len(readings)==6 and [x['id'] for x in readings]==[f'read{n:02}' for n in range(1,7)]
    assert len({w for a in readings for w in a['words']})==48
    for item in readings:
        assert set(item)=={'id','key','title','zh','category','source','link','words','paragraphs','gloss','question'}
        assert len(item['words'])==len(item['gloss'])==8
        assert item['link'].startswith('https://')
        tokens=re.findall(r"[a-z]+(?:['-][a-z]+)*",' '.join(p['en'] for p in item['paragraphs']).lower())
        assert 100<=len(tokens)<=200 and set(item['words']).issubset(tokens)
    page=data.pop('study.html').decode()
    # Publish the same UI without the extension-only composer and any accesses to privileged APIs.
    js=data['reader.js'].decode()
    def segment(a,b,value):
        nonlocal js
        left=js.index(a)
        js=js[:left]+value+js[js.index(b,left):]
    segment('  const installed=', '  const small=',"  const offline=false;\n  const installed=false,framed=false;\n")
    segment('  async function asset(', '  const checkList=', '')
    segment('  const [personal,', '  const all=',
            "  const publicSet=checkList(LreadLibrary);\n  const mySet=[],created=[],newSet=new Set();\n  const personal=null,examSeed=null,examStore=null,keepExam=null,composeFrom=null;\n")
    segment('  function openSite()', "    $('openLocal').onclick=()=>{", "  {\n")
    segment("  $('setShelf').onclick=", "  {\n    $('openLocal').onclick=", "  $('setShelf').onclick=about;\n")
    segment('  /* ext:compose */','  /* ext:end */','')
    js=js.replace("  /* ext:end */","").replace("  if(framed)window.parent.postMessage('lread-ready',owner);","")
    page=re.sub(r'<!-- local:start -->.*?<!-- local:end -->','',page,flags=re.S)
    data['reader.js']=js.encode()
    # The public site has a download link in place of the extension-only composer.
    download=(BASE/'site/download.html').read_text(encoding='utf-8').strip()
    assert 'href="https://github.com/Leebackto2005/LightRead/releases/latest/download/Lread.zip"' in download
    page,changed=re.subn(r'<button id="create" hidden>.*?</button>',lambda _:download,page)
    assert changed==1 and page.count('id="openLocal"')==1
    page=page.replace('id="openLocal"','id="openLocal" aria-label="我的词表" title="我的词表"')
    page=page.replace('<button id="about">','<button id="installMobile" aria-haspopup="dialog">安装说明</button><button id="about">')
    assert all(page.count(f'id="{x}"')==1 for x in ('installHelp','installMobile','installGuide','downloadPlugin'))
    data['reader.css']+=b'\n'+(BASE/'site/download.css').read_bytes()
    data['index.html']=page.encode()
    for name,raw in data.items():
        if name.endswith('.png'): continue
        assert not re.search(rb'(?i)sk-[\w-]{15,}|Bearer\s|api\.deepseek|api\.minimaxi|(?:edition|daily|exam)\.json|local\d\d|127\.0\.0\.1|localhost|chrome\.runtime|chrome\.storage|https?://[^ ]*?token=|(?:[A-Z]:\\Users)|\d{4}-\d\d-\d\d',raw),name
        assert not any(k.encode() in raw for k in ('完全版考研','考纲词汇','学习时长','跨考','扇贝账号'))
        if name.endswith('.js'): assert not re.search(rb'\b(?:fetch|sendBeacon|XMLHttpRequest|WebSocket)\s*\(',raw)
    out=BASE/'dist'
    out.mkdir(exist_ok=True)
    key=sha256(b''.join(data[k] for k in sorted(data))).hexdigest()[:12]
    bundle=out/f'lread-site-{key}.zip'
    with ZipFile(bundle,'w') as z:
        for path,raw in sorted(data.items()):
            z.writestr(ZipInfo('lightread/'+path,(2026,1,1,0,0,0)),raw,compress_type=ZIP_DEFLATED)
    with ZipFile(bundle) as z:assert z.testzip() is None
    print(json.dumps(dict(bundle=bundle.name,version=key,sha=sha256(bundle.read_bytes()).hexdigest(),
                          files={k:sha256(v).hexdigest() for k,v in data.items()})))
if __name__=='__main__': build()
