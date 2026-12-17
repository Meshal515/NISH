"""Only for a fresh, disposable emulator. The real DocumentsUI makes every decision."""
from pathlib import Path
import os,subprocess,sys,time,re,xml.etree.ElementTree as ET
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
def launch():
    run('shell','am','start','-W','-n',activity)
def snapshot():
    dest='/data/local/tmp/nish-save-fixture-ui.xml'
    try:
        line=run('shell','uiautomator','dump',dest)
        if dest not in line:return []
        raw=run('exec-out','cat',dest)
        return [node.attrib for node in ET.fromstring(raw).iter('node')]
    except (ET.ParseError,subprocess.CalledProcessError):return []
def label(n):return (n.get('text') or n.get('content-desc') or '').strip()
def wait(find,which,timeout=45):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        nodes=snapshot()
        for n in nodes:
            if n.get('package')==package and label(n).startswith('FAIL'):
                raise RuntimeError('Fixture failed during '+which+': '+label(n)[:60])
        match=find(nodes)
        if match:return match
        time.sleep(.25)
    raise TimeoutError('Missing '+which)
def status(value):
    return wait(lambda ns:next((n for n in ns if n.get('package')==package and label(n).startswith(value)),None),value)
def tap(node):
    x,y,X,Y=map(int,re.findall(r'\d+',node['bounds']))
    if X<=x or Y<=y:raise ValueError("tap target has no bounds")
    run('shell','input','tap',str((x+X)//2),str((y+Y)//2))
def handshake():
    statusText=label(status('READY '))
    token=re.fullmatch(r'READY ([a-f0-9]{8})',statusText)
    if not token:raise ValueError('Missing unique handshake token')
    return token.group(1)
def picker(nodes):
    docs=[n for n in nodes if n.get('package') in ['com.android.documentsui','com.google.android.documentsui']]
    if not any(label(n).startswith('NISH-QA-'+token+'-'+op) for n in docs):return None
    return next((n for n in docs if n.get('enabled')=='true' and n.get('clickable')=='true' and label(n).lower() in ['save','حفظ']),None)
launch()
token=handshake()
print('PASS host event (source null, trusted) and main-frame nonce port offered',flush=True)
for op,title in [('cancel','Cancel check'),('pdf','Save PDF'),('html','Save HTML'),('bin','Save binary'),('empty','Save empty'),('denied','Denied response')]:
    tap(status(title))
    button=wait(picker,'DocumentsUI Save with synthetic filename')
    if op=='cancel':
        run('shell','input','keyevent','KEYCODE_BACK')
        # Back may first hide a keyboard. Never press back on the app itself.
        if picker(snapshot()):run('shell','input','keyevent','KEYCODE_BACK')
    else:tap(button)
    receipt=status('DENIED' if op=='denied' else 'PASS '+op)
    if op not in ('cancel','denied'):
        expected=HASHES['fixture.'+op]
        if expected not in label(receipt):raise RuntimeError('Read-back digest mismatch '+op)
        print('PASS',op,expected,flush=True)
    else:print('PASS',op,flush=True)
    if op=='pdf':
        # Recreate only this throwaway activity/process, then require a new handshake.
        run('shell','am','force-stop',package)
        launch()
        prior=token;token=handshake()
        if token==prior:raise RuntimeError('Old handshake repeated')
        print('PASS fresh app launch before HTML',flush=True)
print('PASS Android WebView/SAF fixture. Discard the emulator. Never release this APK.')
