from pathlib import Path
import xml.etree.ElementTree as ET
import subprocess,shutil,ast,re,sys,hashlib
from fixtures import FILES,HASHES
here=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
variant=sys.argv[3] if len(sys.argv)>3 else 'beta'
assert variant in ('beta','stable')
assert not out.exists(), "Supply a new temporary output directory, never a product tree"
assert not out.is_relative_to(root), "Test project must remain outside release sources"
# Standalone tests must never silently validate another revision of the bridge.
pinned={
    "app/src/main/res/values/nish_save.xml": "620ede747379546a8a5dbff37d008b70b016c9bc178c641f87cb6b2a3bbe00b8",
    "app/src/main/res/values-ar/nish_save.xml": "338c79f2201705e56703131dcf421ce3f0557f7fbd383f019a38aca93dc7e0a9",
    "app/src/main/java/app/buddy/assistant/NishSave.java": "b498fefd1ee289b23a12b74237ed73be7c018b02d74778b6518012e21bb378d9",
    "engine/apps/web/src/components/nish/saveDownload.ts": "31df7131a79fbe1863691a141a61b6b9f6e7ffd50ff8178db012c670c2869b6b"
}
for rel,expected in pinned.items():
    if hashlib.sha256((root/rel).read_bytes()).hexdigest()!=expected:
        raise SystemExit("Unexpected source; review and update the fixture pins: "+rel)
assets=out/'app/src/main/assets'
java=out/'app/src/main/java/app/buddy/assistant'
assets.mkdir(parents=True)
java.mkdir(parents=True)
for f in ['settings.gradle.kts','build.gradle.kts','gradle.properties']:
    shutil.copyfile(root/f,out/f)
(out/'app/build.gradle.kts').write_text('''plugins { id("com.android.application") }
android {
    namespace = "app.buddy.assistant"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.nish.qa.savefixture"
        minSdk = 30
        targetSdk = 36
        versionCode = 1
        versionName = "qa-only"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}
''')
# DocumentsUI may change keyboard/locale configuration while it owns the window.
# Mirror the real host's lifecycle settings so its pending save keeps the same owner.
android = '{http://schemas.android.com/apk/res/android}'
manifest = ET.parse(root/'app/src/main/AndroidManifest.xml')
host = next(a for a in manifest.findall('application/activity') if a.get(android+'name') == '.NishActivity')
lifecycle = ' '.join(f'android:{key}="{host.attrib[android+key]}"'
                     for key in ('configChanges','windowSoftInputMode','launchMode'))
(out/'app/src/main/AndroidManifest.xml').write_text(f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <uses-permission android:name="android.permission.INTERNET"/>
  <application android:label="NISH save QA" android:allowBackup="false" android:usesCleartextTraffic="true"
      android:theme="@android:style/Theme.Material.Light.NoActionBar">
    <activity android:name="app.buddy.assistant.NishActivity" android:exported="true" {lifecycle}>
      <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter>
    </activity>
  </application>
</manifest>
''')
appjava=root/'app/src/main/java/app/buddy/assistant'
port=int(re.search(r'static final int PORT = (\d+);',(appjava/'Nish.java').read_text()).group(1))
if variant=='beta' and port!=3873:
    src=root/'tools/nish/make-beta.py'
    data=src.read_text() if src.exists() else subprocess.check_output(['git','-C',str(root),'show','HEAD:tools/nish/make-beta.py'],text=True)
    defs=ast.parse(data)
    table=next(ast.literal_eval(n.value) for n in defs.body if isinstance(n,ast.Assign) and isinstance(n.targets[0],ast.Name) and n.targets[0].id=="PORTS")
    port=int(table[str(port)])
assert port=={'beta':3873,'stable':3773}[variant]
(java/'Nish.java').write_text('package app.buddy.assistant;\nfinal class Nish {static final int PORT='+str(port)+'; static final String URL="http://127.0.0.1:"+PORT+"/";}\n')
shutil.copyfile(here/'NishActivity.java',java/'NishActivity.java')
shutil.copyfile(here/'FixtureProbe.java',java/'FixtureProbe.java')
shutil.copyfile(here/'probe.js',assets/'probe.js')
shutil.copyfile(appjava/'NishSave.java',java/'NishSave.java')
for lang in ['values','values-ar']:
    src=root/'app/src/main/res'/lang/'nish_save.xml'
    dest=out/'app/src/main/res'/lang/'nish_save.xml'
    dest.parent.mkdir(parents=True)
    shutil.copyfile(src,dest)
source=root/'engine/apps/web/src/components/nish/saveDownload.ts'
js=subprocess.check_output(['node','--input-type=module','-e','import {readFileSync} from "node:fs";import {stripTypeScriptTypes} from "node:module";process.stdout.write(stripTypeScriptTypes(readFileSync(process.argv[1],"utf8")))',str(source)],text=True)
(assets/'gate.js').write_text(js+'\n'+(here/'gate.js').read_text())
(assets/'gate.css').write_text('body{padding:28px 15px 36px;font:16px system-ui} button{display:block;min-height:48px;width:100%;margin:8px auto} #state{overflow-wrap:anywhere}')
shutil.copyfile(here/'index.html',assets/'index.html')
print('Variant:',variant,'origin:http://127.0.0.1:'+str(port))
for name,content in FILES.items():
    (assets/name).write_bytes(content)
    print(name,HASHES[name])
assert (java/'NishSave.java').read_bytes()==(appjava/'NishSave.java').read_bytes()
for p in [java/'NishSave.java',source]:
    print(p.name,hashlib.sha256(p.read_bytes()).hexdigest())
print('Prepared separate test app only. No build or install attempted.')
