import json, struct, sys, time, os, contextlib, io, datetime
from pathlib import Path
root = Path(__file__).resolve().parent
sys.path.insert(0,str(root))
import sync
def run():
    n, = struct.unpack('<I',sys.stdin.buffer.read(4))
    if not 0<n<128:return {'error':'input'}
    msg=json.loads(sys.stdin.buffer.read(n))
    if msg!={'op':'today'}:return {'error':'input'}
    last=root/'sync-status.json'
    def status(kind):
        last.write_text(json.dumps({'time':time.time(),'status':kind}),encoding='utf8')
    now=time.time()
    if last.exists():
        info=json.loads(last.read_bytes())
        age=now-info['time']
        if info['status']=='ok' and 0<=age<90:
            daily=json.loads((sync.BASE/'daily.json').read_bytes())
            book=json.loads((sync.BASE/'exam.json').read_bytes())
            if daily['date']==book['date']==datetime.date.today().isoformat():
                return {'book':book,'daily':daily}
    status('syncing')
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            data=sync.main()
        status('ok')
        return data
    except (Exception,SystemExit):
        status('failed')
        return {'error':'sync'}
if __name__=='__main__':
    try:reply=run()
    except Exception:reply={'error':'host'}
    raw=json.dumps(reply,ensure_ascii=False).encode('utf8')
    sys.stdout.buffer.write(struct.pack('<I',len(raw))+raw)
    sys.stdout.buffer.flush()
