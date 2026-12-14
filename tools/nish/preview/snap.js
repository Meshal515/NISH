// A phone-sized screenshot of the preview (run.sh): node snap.js out.png /path [actions]. First run: PAIR=<pairingUrl>.
// Actions: [{"text":"ابدأ"},{"click":"css"},{"type":"..."},{"press":"Enter"},{"wait":ms},{"shot":"file.png"}]
// usage: node snap.js <out.png> <path> [actions json]   (first run: PAIR=<url> pairs and saves the session)
const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{
  const [out, path, acts] = process.argv.slice(2);
  const b=await chromium.launch();
  const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
    colorScheme:'dark',locale:'ar-SA',storageState: fs.existsSync('state.json')?'state.json':undefined});
  const p=await ctx.newPage();
  if (process.env.PAIR){ await p.goto(process.env.PAIR); await p.waitForTimeout(6000); await ctx.storageState({path:'state.json'}); }
  await p.goto('http://127.0.0.1:5733'+(path||'/')); await p.waitForTimeout(5000);
  for (const a of JSON.parse(acts||'[]')) {
    if (a.click) await p.locator(a.click).first().click({timeout:5000}).catch(e=>console.log('miss',a.click));
    if (a.text) await p.getByText(a.text,{exact:false}).first().click({timeout:5000}).catch(e=>console.log('miss',a.text));
    if (a.type) await p.keyboard.type(a.type,{delay:10});
    if (a.press) await p.keyboard.press(a.press);
    if (a.wait) await p.waitForTimeout(a.wait);
    if (a.shot) await p.screenshot({path:a.shot});
  }
  await p.screenshot({path:out}); await ctx.storageState({path:'state.json'}); await b.close();
})();
