"""Read this computer's Shanbay book and completed groups. No study data goes to the website."""
import sys, json, datetime, subprocess, os, tempfile, re
from pathlib import Path
BASE=Path.home()/'AppData'/'Local'/'EgoLite-Extensions'/'LightRead'
SKILL=Path.home()/'.codex'/'skills'/'shanbay'/'scripts'/'shanbay.py'
def fail(s):
    print(s)
    raise SystemExit(1)
def shanbay(*args):
    reply=subprocess.run([sys.executable,'-X','utf8','-B',str(SKILL),*args],capture_output=True,encoding='utf8',timeout=70)
    if reply.returncode:fail('扇贝读取未完成。请检查授权和网络，保留原词表。')
    raw=json.loads(reply.stdout)
    if raw.get('next'):fail(raw.get('summary','')+' '+str(raw['next']))
    return raw
def check(path):
    if path.resolve()!=path or path.is_symlink() or path.parent!=BASE:
        fail('目标位置异常，未写入。')
    return path
def groups(raw):
    progress=raw.get('progress') or {}
    words=raw.get('words') or []
    if not progress or raw.get('total')!=len(words):fail('当日数据不完整，保留原词表。')
    date=datetime.date.fromisoformat(progress['date'])
    selected=[]
    for kind in ('NEW','REVIEW'):
        rows=[w for w in words if w['type']==kind]
        counts=progress.get(kind.lower()) or {}
        if rows and counts.get('done')==len(rows)==counts.get('total'):
            selected.append([entry['word'].strip().lower() for entry in rows])
        else:selected.append([])
    a,b=selected
    seq=[]
    while a or b:
        seq.extend(a[:2]);seq.extend(b[:6]);a,b=a[2:],b[6:]
    seq=list(dict.fromkeys(x for x in seq if len(x)<=40 and re.fullmatch(r"[a-z]+(?:[-'][a-z]+)*",x)))
    return dict(date=date.isoformat(),words=seq,fresh=[w['word'].strip().lower() for w in words if w['type']=='NEW' and w['word'].strip().lower() in seq])
def reconcile(before,row,daily):
    name=before['title']
    if not row.get('is_current') or row.get('name')!=name or row.get('is_custom') or before['total']!=row['total']:
        fail('当前在学词书与本机词书不一致，保留旧数据。')
    if before.get('bookId') and row.get('book_id')!=before['bookId']:fail('词书已更换，请核对后再试。')
    if daily['date']<before['date'] or not before['learned']<=row['finished']<=row['total']:
        fail('检测到学习进度回退，未合并历史词条。')
    known=sorted(set(before['known'])|set(daily['words']))
    if len(known)>row['finished']:fail('累计词条数超过整书已背数，保留旧数据。请稍后再试。')
    return dict(title=name,bookId=row['book_id'],date=daily['date'],total=row['total'],learned=row['finished'],known=known)
def atomic(target,data):
    check(target)
    with tempfile.NamedTemporaryFile(dir=BASE,mode='wb',prefix='lread-import-',delete=False) as fp:
        fp.write(data);fp.flush();os.fsync(fp.fileno())
    os.replace(fp.name,target)
def main():
    if not SKILL.is_file():fail('未找到本机扇贝助手，请使用「考研词书 → 本机导入」。')
    if BASE.resolve()!=BASE or not (BASE/'manifest.json').is_file():fail('未找到当前安装目录。')
    conf=json.loads((BASE/'manifest.json').read_text('utf8'))
    if conf.get('name')!='Lread' or not (BASE/'study.html').is_file():fail('请先加载 Lread 插件。')
    exam=check(BASE/'exam.json');current=check(BASE/'daily.json')
    if not exam.is_file():fail('此电脑没有关联的个人词书。请先在 Lread 中导入词表。')
    previous=exam.read_bytes();old_daily=current.read_bytes() if current.is_file() else None
    before=json.loads(previous)
    title=before['title']
    rows=shanbay('books','--name',title)['books']
    matches=[row for row in rows if row['name']==title and row.get('is_current')]
    if len(matches)!=1:fail('请核对当前在学词书是否为「'+title+'」。未合并其他读本。')
    row=matches[0]
    raw=shanbay('today','--name',title)
    if raw.get('book')!=title or raw.get('book_id')!=row['book_id']:fail('词书不一致，保留原有明细。')
    daily=groups(raw)
    book=reconcile(before,row,daily)
    dump=lambda x:json.dumps(x,ensure_ascii=False).encode('utf8')
    if previous!=exam.read_bytes() or old_daily!=(current.read_bytes() if current.is_file() else None):fail('另一次更新正在进行，请稍后再试。')
    if not (BASE/'edition.json').is_file():fail('缺少个人读本，请先确认安装目录。')
    changed=previous!=dump(book)
    if changed:atomic(exam,dump(book))
    try:
        if daily['words'] and old_daily!=dump(daily):atomic(current,dump(daily))
    except BaseException:
        if changed and exam.read_bytes()==dump(book):atomic(exam,previous)
        raise
    return dict(book=book,daily=daily)
def cli():
    result=main()
    book=result['book'];title=book['title'];daily=result['daily']
    print('《'+title+'》',book['date'],'   已背',book['learned'],' / 未背',book['total']-book['learned'],' / 全书',book['total'])
    print('本机累计确认',len(book['known']),'个已背词，今日可用',len(daily['words']),'个。')
    print('已完成分组中的词可在「新串文」选用。' if daily['words'] else '本次没有完整学完的分组，保留上次的分组。')
    print('刷新 https://wuliaoplus.fun/lightread/ 查看。打开个人阅读页可按需生成，不改动扇贝学习记录。')
if __name__=='__main__':
    try:cli()
    except Exception:fail('更新未完成。请检查本机读本、网络及扇贝授权后重试。')
