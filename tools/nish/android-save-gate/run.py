"""Only for a fresh, disposable emulator. The real DocumentsUI makes every decision."""
from pathlib import Path
import json,os,subprocess,sys,time,re,xml.etree.ElementTree as ET
from fixtures import HASHES

serial=os.environ.get('ANDROID_SERIAL','')
if os.environ.get('NISH_ISOLATED_EMULATOR')!='1':
    sys.exit('Refusing without NISH_ISOLATED_EMULATOR=1 on a new disposable emulator')
if not re.fullmatch(r'emulator-\d+',serial):
    sys.exit('Not run: set ANDROID_SERIAL to a disposable emulator.')
adb=['adb','-s',serial]
def run(*args):
    return subprocess.check_output([*adb,*args],timeout=50,text=True).strip()
if run('shell','getprop','ro.kernel.qemu')!='1':sys.exit('Refusing a non-emulator')
if run('shell','getprop','ro.build.version.sdk')!='34' or run('shell','getprop','ro.product.cpu.abi')!='x86_64':sys.exit('Requires fresh x86_64 API 34')
package='app.nish.qa.savefixture'
if run('shell','pm','list','packages',package):sys.exit('Use a clean emulator. Will not overwrite an existing installation.')
apk=Path(sys.argv[1]).resolve()
if apk.name!='app-debug.apk' or 'app/build/outputs/apk/debug' not in apk.as_posix():sys.exit('Expected standalone test app only')
sdk=Path(os.environ.get('ANDROID_HOME') or os.environ['ANDROID_SDK_ROOT'])
aapt=next(iter(sorted(sdk.glob('build-tools/*/aapt'),reverse=True)),None)
if not aapt:sys.exit('Android build-tools/aapt required.')
info=subprocess.check_output([str(aapt),'dump','badging',str(apk)],text=True)
if not info.startswith("package: name='"+package+"'") or 'application-debuggable' not in info:
    sys.exit('Refusing a non-test APK.')
if run('install',str(apk)).splitlines()[-1]!='Success':sys.exit('install failed')
activity=package+'/app.buddy.assistant.NishActivity'
expected_port={"stable":3773,"beta":3873}[sys.argv[2]]
# Chrome/Android may not expose virtual WebView children to UIAutomator.  A
# read-only, app-private mirror inspects only this test page; all taps are
# Android input events. DocumentsUI remains a separate, mandatory observation.
docs={'com.android.documentsui','com.google.android.documentsui'}
pid=0
last={}
last_ui="not-read"
last_output=""
token=""
op=""
def window_owner(lines):
    # Android can report an unfocused virtual display ahead of the real one.
    # Reject conflicting windows. Never log other activities or window titles.
    windows=[l.split('mCurrentFocus=',1)[1].strip() for l in lines.splitlines() if 'mCurrentFocus=' in l]
    live=[l for l in windows if l and l!='null']
    if len(live)!=1:return None
    return next((p for p in [package,*docs] if re.search(r'(?:^|[ \t/:])'+re.escape(p)+r'/',live[0])),None)
def focus():
    # Drain the dump: grep -m 1 was closing dumpsys early (broken pipe).
    lines=run('shell',"dumpsys window displays | grep 'mCurrentFocus=' || true")
    owner=window_owner(lines)
    if owner:return owner
    # Some builds show a window label instead of a package/component.
    # Verify the foreground accessibility root independently before input.
    try:
        dest='/data/local/tmp/nish-save-foreground.xml'
        if dest not in run('shell','uiautomator','dump',dest):return None
        root=ET.fromstring(run('exec-out','cat',dest))
        foreground={n.get('package') for n in root.findall('node')}
        if len(foreground)==1 and foreground<=({package}|docs):return foreground.pop()
    except (ET.ParseError,subprocess.CalledProcessError,subprocess.TimeoutExpired):
        return None
    return None
def launch():
    global pid,last
    result=run('shell','am','start','-W','-n',activity)
    if not re.search(r'(?m)^Status:\s*ok\s*$',result):
        raise RuntimeError('Debug fixture activity did not launch')
    ident=run('shell','pidof',package)
    if not ident.isdecimal():raise RuntimeError('Missing fixture process')
    pid=int(ident);last={}
    print('Android fixture launched, isolated API 34 x86_64',flush=True)
def snapshot():
    global last_ui
    dest='/data/local/tmp/nish-save-fixture-ui.xml'
    try:
        if focus() not in ({package}|docs):last_ui='outside';return []
        line=run('shell','uiautomator','dump',dest)
        if dest not in line:last_ui='dump-failed';return []
        raw=run('exec-out','cat',dest)
        nodes=[node.attrib for node in ET.fromstring(raw).iter('node') if node.get('package') in ({package}|docs)]
        last_ui='ok'
        return nodes
    except (ET.ParseError,subprocess.CalledProcessError,subprocess.TimeoutExpired):
        last_ui='xml-or-adb-failed'
        return []
def label(n):return (n.get('text') or n.get('content-desc') or '').strip()
def mirror():
    global last
    try:
        raw=run('exec-out','run-as',package,'cat','files/probe.json')
        if len(raw)>8192:return {}
        data=json.loads(raw)
        if not isinstance(data,dict) or data.get('pid')!=pid:return {}
        last=data
        return data
    except (ValueError,subprocess.CalledProcessError,subprocess.TimeoutExpired):
        return {}
def dom(data):return data.get('dom') or {}
def phase(data):
    f=dom(data)
    # Only coded fields, counters and fixed synthetic control identifiers.
    version=data.get('webVersion','unknown')
    status=str(f.get('status','')).split(' ')[0]
    return {'web':version if re.fullmatch(r'[0-9.]+',version) else 'unknown',
      'origin':data.get('origin'),'port':data.get('enginePort'),'focus':data.get('focus'),
      'pages':data.get('pages'),'requests':data.get('requests'),'hookNearFinish':data.get('hookAtFinish'),
      'nativeDiag':data.get('diagnostic'),'pickerReturns':data.get('pickerReturns'),
      'dom':status if status in ('WAITING','READY','FAIL','PASS','DENIED','PICK','NO_DOM') else 'absent',
      'js':f.get('phase'),'guard':f.get('guard'),'host':f.get('identity'),'stage':f.get('stage'),
      'clicked':f.get('clicked'),'trustedClick':f.get('trustedClick'),'ackCount':f.get('ackCount'),
      'view':data.get('view'),'viewport':f.get('viewport'),'buttons':sum(x in f.get('buttons',{}) for x in ('cancel','pdf','html','bin','empty','denied'))}
def observe(data):
    global last_output
    if not data:return
    obj=phase(data)
    msg=json.dumps(obj,separators=(',',':'))
    if msg!=last_output:
        last_output=msg
        print('PROBE '+msg,flush=True)
def inspect_failure():
    try:
        observe(mirror() or last)
        print('DIAG current focus:', 'fixture' if focus()==package else 'documents' if focus() in docs else 'other',flush=True)
        if pid:
            lines=run('logcat','-d','-v','raw','--pid='+str(pid),'-s','NishGate:I','*:S')
            for line in lines.splitlines()[-24:]:
                if re.fullmatch(r'(?:destroyed config=(?:true|false) flags=-?\d+|created version=[0-9.]+ enginePort=[0-9]+|document-start|document-finished exact=(?:true|false)|script-error kind=\d+ line=\d+|resource-error code=-?\d+|native-finish-observer hook=-?\d+|observer-error)',line.strip()):
                    print('NATIVE '+line.strip(),flush=True)
        nodes=snapshot()
        app=[n for n in nodes if n.get('package')==package]
        doc=[n for n in nodes if n.get('package') in docs]
        whitelist=('android.webkit.WebView','android.widget.Button','android.widget.TextView','android.view.View')
        print('UI TREE (fixture only)',last_ui,'nodes',len(app),'classes',
              {c:sum(n.get('class')==c for n in app) for c in whitelist},
              'state-exposed',any(label(n).startswith(('READY ','WAITING','FAIL ','PASS ','PICK ','DENIED')) for n in app),
              'documentsNodes',len(doc),'nameMatches',bool(token and op and any(label(n).startswith('NISH-QA-'+token+'-'+op) for n in doc)),
              'saveEnabled',any(n.get('enabled')=='true' and label(n).lower() in ('save','حفظ') for n in doc),flush=True)
    except Exception as ex:
        print('DIAG unavailable:',type(ex).__name__,flush=True)
def wait(find,which,timeout=45):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        data=mirror()
        observe(data)
        if dom(data).get('status','').startswith('FAIL'):
            raise RuntimeError('Fixture rejected during '+which)
        match=find(data)
        if match:return match
        time.sleep(.28)
    raise TimeoutError('Missing '+which)
def status(value):
    return wait(lambda data: data if dom(data).get('status','').startswith(value) else None,value.strip())
def handshake():
    data=status('READY ')
    f=dom(data)
    m=re.fullmatch(r'READY ([a-f0-9]{8})', f['status'])
    if not m or f.get('phase')!=4 or f.get('guard')!=[True]*5 or f.get('identity')!=[True]*4:
        raise RuntimeError('Untrusted event or invalid top-level fixture identity')
    if data.get('origin') is not True or data.get('enginePort')!=expected_port or data.get('requests')[:2]!=[True,True]:
        raise RuntimeError('Unexpected origin or page content')
    return m.group(1)
def control(data,operation):
    f=dom(data)
    if not data.get('focus') or not data.get('origin') or data.get('enginePort')!=expected_port:return None
    if f.get('identity')!=[True]*4 or f.get('guard')!=[True]*5:return None
    if operation not in f.get('buttons',{}):return None
    x,y,w,h=data['view']
    vw,vh,dpr,scale=f['viewport']
    bx,by=f['buttons'][operation]
    if not (min(w,h,vw,vh,dpr)>0 and x>=0 and y>=0 and abs(scale-1)<.02 and
            abs(w/vw-dpr)<.06 and abs(h/vh-dpr)<.10 and 0<bx<vw and 0<by<vh):return None
    tx,ty=round(x+bx*w/vw),round(y+by*h/vh)
    if not (x<tx<x+w and y<ty<y+h):return None
    return tx,ty,f['clicked'],data['pickerReturns']
def picker(_):
    if focus() not in docs:return None
    nodes=[n for n in snapshot() if n.get('package') in docs]
    if not any(re.fullmatch(r'NISH-QA-'+token+'-'+op+r'(?:\.[A-Za-z0-9]+)?',label(n)) for n in nodes):return None
    return next((n for n in nodes if n.get('enabled')=='true' and n.get('clickable')=='true' and label(n).lower() in ('save','حفظ')),None)
def stable_start():
    # The brand new AVD applies asset overlays (CONFIG_ASSETS_PATHS) and
    # can lock while Gradle builds. Stabilize *before* any picker transaction.
    # Same emulator-only launcher dialog handling as test-emulator.sh.
    run('shell','settings','put','global','hide_error_dialogs','1')
    run('shell','svc','power','stayon','true')
    run('shell','settings','put','system','screen_off_timeout','1800000')
    for scale in ('window_animation_scale','transition_animation_scale','animator_duration_scale'):
        run('shell','settings','put','global',scale,'0')
    run('shell','am','broadcast','-a','android.intent.action.CLOSE_SYSTEM_DIALOGS')
    run('shell','input','keyevent','KEYCODE_WAKEUP')
    run('shell','wm','dismiss-keyguard')
    launch()
    since=None
    current=None
    retry=time.monotonic()+8
    def stable(data):
        nonlocal since,current,retry
        if time.monotonic()>retry and focus()!=package:
            retry=time.monotonic()+10
            since=None
            run('shell','am','broadcast','-a','android.intent.action.CLOSE_SYSTEM_DIALOGS')
            run('shell','wm','dismiss-keyguard')
            launch()
            return False
        state=dom(data).get('status','')
        if not state.startswith('READY ') or not control(data,'cancel'):
            since=None
            return False
        if state!=current or since is None:
            current=state
            since=time.monotonic()
        return time.monotonic()-since>=15
    wait(stable,'stable, focused test activity before the first tap',90)
    wait(lambda data: control(data,'cancel') and focus()==package,'foreground fixture before handshake',30)
    return handshake()

def exercise():
    global op,token
    token=stable_start()
    print('PASS trusted main-frame event, exact origin and single offered port (transport must still pass)',flush=True)
    for op in ['cancel','pdf','html','bin','empty','denied']:
        tx,ty,clicks,returned=wait(lambda d:control(d,op),'unobscured fixture button '+op)
        if focus()!=package:raise RuntimeError('Refusing outside the test app')
        run('shell','input','tap',str(tx),str(ty))
        button=wait(picker,'DocumentsUI Save with synthetic filename')
        if focus() not in docs:raise RuntimeError('DocumentsUI lost focus')
        if op=='cancel':
            run('shell','input','keyevent','KEYCODE_BACK')
            if picker(None) and focus() in docs:run('shell','input','keyevent','KEYCODE_BACK')
        else:
            x,y,X,Y=map(int,re.findall(r'\d+',button['bounds']))
            if X<=x or Y<=y:raise ValueError("Save target has no bounds")
            run('shell','input','tap',str((x+X)//2),str((y+Y)//2))
        result = 'DENIED' if op=='denied' else 'PASS '+op
        def verify_page(data):
            state = dom(data).get('status','')
            if state.startswith('READY ') and state != 'READY '+token:
                raise RuntimeError('WebView document replaced during save '+op)
            return data if state.startswith(result) else None
        data = wait(verify_page,result)
        f=dom(data)
        if f['clicked']!=clicks+1 or not f['trustedClick'] or f['stage']!=5 or data['pickerReturns']!=returned+1:
            raise RuntimeError('Missing trusted click or picker result '+op)
        if op not in ('cancel','denied'):
            expected=HASHES['fixture.'+op]
            if f['status']!='PASS '+op+' '+expected:raise RuntimeError('Read-back digest mismatch '+op)
            print('PASS',op,expected,flush=True)
        else:print('PASS',op,flush=True)
        if op=='pdf':
            run('shell','am','force-stop',package)
            launch()
            prior=token;token=handshake()
            if token==prior:raise RuntimeError('Old handshake repeated')
            print('PASS fresh app launch before HTML',flush=True)
    print('PASS Android WebView/SAF fixture. Discard the emulator. Never release this APK.')
try:exercise()
except Exception:
    inspect_failure()
    raise
