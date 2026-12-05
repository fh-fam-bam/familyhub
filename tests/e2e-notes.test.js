/* NX 1.0.1 end-to-end: moving the notes between parents out of the kids-readable shared record.
   Runs the real old app (v40.11, taken from git commit d689bc4) and the new app in a headless browser
   against the Firestore emulator, following the planned deployment order.
   Run:  npx firebase emulators:exec --only firestore --project family-hub-e8690 "node tests/e2e-notes.test.js"   */
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path');
const PROJ='family-hub-e8690',EMU='http://127.0.0.1:8085';
const {execSync}=require('child_process'),os=require('os'),REPO=path.join(__dirname,'..'),BASE='d689bc4';
const OLD=path.join(os.tmpdir(),'fh-v40.11.html');fs.writeFileSync(OLD,execSync('git show '+BASE+':Family-Hub.html',{cwd:REPO,maxBuffer:1<<26}));
const NEW=path.join(REPO,'Family-Hub.html');
const OLD_RULES=execSync('git show '+BASE+':firestore.rules',{cwd:REPO}).toString(),NEW_RULES=fs.readFileSync(path.join(REPO,'firestore.rules'),'utf8');
const UID={'parent@fam':'wL2GTwTYn7Ngjtnyy0NkQ5IKlsZ2','kids@fam':'RhyyWQhemQefhVkPQt2EfAhgxDw1','dad@g':'P1','mom@g':'P2','wall@fam':'W1','julian@g':'K1','stranger@g':'N1'};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(uid){const n=Math.floor(Date.now()/1000);return b64({alg:'none',typ:'JWT'})+'.'+b64({iss:'https://securetoken.google.com/'+PROJ,aud:PROJ,auth_time:n,user_id:uid,sub:uid,iat:n,exp:n+3600,firebase:{sign_in_provider:'password',identities:{}}})+'.';}
async function admin(p,method,body){const r=await fetch(EMU+'/v1/projects/'+PROJ+'/databases/(default)/documents/'+p,{method,headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return r.status===404?null:r.json();}
async function rules(src){const r=await fetch(EMU+'/emulator/v1/projects/'+PROJ+':securityRules',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:{files:[{name:'firestore.rules',content:src}]}})});if(!r.ok)throw new Error('rules upload '+r.status+' '+await r.text());}
async function asUser(uid,p){const r=await fetch(EMU+'/v1/projects/'+PROJ+'/databases/(default)/documents/'+p,{headers:uid?{Authorization:'Bearer '+jwt(uid)}:{}});return r.status;}
async function blob(){const d=await admin('households/family/items/cfg__blob_parentNotes','GET');return d&&d.fields?{json:d.fields.json.stringValue,deleted:d.fields.deleted&&d.fields.deleted.booleanValue,rev:d.fields.rev.integerValue}:null;}
async function notesDoc(){const d=await admin('households/family/private/notes','GET');if(!d||!d.fields)return null;return JSON.parse(d.fields.json.stringValue).notes;}
let pass=0,fail=0;function check(name,ok,extra){if(ok){pass++;console.log('   ok  ',name);}else{fail++;console.log('   FAIL',name,extra===undefined?'':'- '+extra);}}
async function ctxFor(b,state,opts){
  const ctx=await b.newContext(state?{storageState:state}:{});
  await ctx.route(/googleapis\.com|gstatic/,async r=>{const u=r.request().url();
    if(opts&&opts.block&&opts.block(u,r.request()))return r.fulfill({status:503,body:'{}',contentType:'application/json'});
    if(u.includes('signInWithPassword')){const em=JSON.parse(r.request().postData()).email;return r.fulfill({json:{idToken:jwt(UID[em]),expiresIn:'3600',refreshToken:UID[em],localId:UID[em],email:em}});}
    if(u.includes('securetoken')){const rt=new URLSearchParams(r.request().postData()).get('refresh_token');return r.fulfill({json:{id_token:jwt(rt),expires_in:'3600',refresh_token:rt,user_id:rt}});}
    if(u.includes('firestore.googleapis.com')){const res=await fetch(u.replace('https://firestore.googleapis.com',EMU),{method:r.request().method(),headers:{'Content-Type':'application/json',Authorization:r.request().headers()['authorization']||''},body:r.request().postData()||undefined});return r.fulfill({status:res.status,body:await res.text(),contentType:'application/json'});}
    return r.abort();});
  return ctx;
}
async function page(ctx,file){await ctx.unroute('http://fh.test/**').catch(()=>{});await ctx.route('http://fh.test/**',r=>r.fulfill({path:file,contentType:'text/html'}));const pg=await ctx.newPage();pg.on('pageerror',e=>console.log('   PAGE ERROR',e.message));await pg.goto('http://fh.test/Family-Hub.html');await pg.waitForFunction('window.FH_READY');return pg;}
async function signIn(pg,email,role){await pg.evaluate(([em,ro])=>{if(ro){dev.role=ro;devSave();}S.statusCfg={cutoff:'23:59',cost:false,since:today()};save();sync.on=true;syncStore();syncStart();return sync.adapter.signIn(em,'pw');},[email,role]);await pg.waitForTimeout(4000);}
const stored=pg=>pg.evaluate(()=>{var hits=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i),v=localStorage.getItem(k)||'';if(/SECRET-NOTE/.test(v))hits.push(k);}return hits;});
const noteCount=pg=>pg.evaluate(()=>(S.parentNotes||[]).length);
const addNote=(pg,t)=>pg.evaluate(t=>{addParentNote(t,'');save();},t);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await chromium.launch();
 for(const [u,role,pidv] of [['P1','parent','dad'],['P2','parent','monica'],['W1','display','none'],['K1','kid','julian']])
   await admin('users/'+u+'?','PATCH',{fields:{role:{stringValue:role},personId:{stringValue:pidv}}});
 await rules(OLD_RULES);
 console.log('1) Today (v40.11, old rules): Dad writes notes; kid, wall and an offline kids device cache them');
 let D=await ctxFor(b),pd=await page(D,OLD);await signIn(pd,'dad@g');
 await addNote(pd,'SECRET-NOTE one');await addNote(pd,'SECRET-NOTE two');await pd.evaluate(()=>syncSchedule(10));await pd.waitForTimeout(3000);
 let bl=await blob();check('shared record holds the notes (the exposure)',bl&&/SECRET-NOTE two/.test(bl.json));
 let M=await ctxFor(b),pm=await page(M,OLD);await signIn(pm,'mom@g');check('Mom (v40.11) sees both notes',await noteCount(pm)===2);
 let K=await ctxFor(b),pk=await page(K,OLD);await signIn(pk,'julian@g','kids');
 let T=await ctxFor(b),pt=await page(T,OLD);await signIn(pt,'wall@fam','wall');
 let O=await ctxFor(b),po=await page(O,OLD);await signIn(po,'kids@fam','kids');
 check('kid device stored the notes',(await stored(pk)).length>0,JSON.stringify(await stored(pk)));
 check('wall stored the notes',(await stored(pt)).length>0);
 check('old kids login device stored the notes',(await stored(po)).length>0);
 check('direct read by kid account: allowed before (the exposure)',await asUser('K1','households/family/items/cfg__blob_parentNotes')===200);
 const oState=await O.storageState();await O.close();   /* this device now stays offline through the whole change */
 console.log('2) Backup, then publish the NX 1.0.1 rules');
 const backup=JSON.stringify(await admin('households/family/items?pageSize=300','GET'));check('backup taken (shared data incl. notes)',/SECRET-NOTE/.test(backup));
 await rules(NEW_RULES);
 console.log('3) Mom, still on v40.11, writes a note after the rules change (it cannot reach the shared record)');
 await addNote(pm,'SECRET-NOTE from mom while old');await pm.evaluate(()=>syncSchedule(10));await pm.waitForTimeout(3000);
 bl=await blob();check('the shared record did not take Mom\'s new note',!/while old/.test(bl.json));
 check('other syncing still works for v40.11 (grocery item reaches the cloud)',await pm.evaluate(()=>{S.groc=S.groc||[];S.groc.push({id:'g_old_ok',t:'Milk',done:false,by:'',at:new Date().toISOString()});save();return true;}).then(()=>sleep(3500)).then(()=>admin('households/family/items/groc__g_old_ok','GET')).then(d=>!!(d&&d.fields)));
 console.log('4) App update. Both parent phones open NX 1.0.1 at the same moment (first migration interrupted on Dad\'s)');
 const dState=await D.storageState(),mState=await M.storageState();await D.close();await M.close();
 let blockBlank=true;
 D=await ctxFor(b,dState,{block:(u,req)=>blockBlank&&u.includes(':commit')&&(req.postData()||'').includes('cfg__blob_parentNotes')});
 M=await ctxFor(b,mState,{block:(u,req)=>blockBlank&&u.includes(':commit')&&(req.postData()||'').includes('cfg__blob_parentNotes')});
 [pd,pm]=await Promise.all([page(D,NEW),page(M,NEW)]);await sleep(9000);
 let nd=await notesDoc();
 check('parent-only record holds all 3 notes (Dad\'s 2 + Mom\'s offline one)',nd&&nd.length===3,nd&&nd.map(n=>n.text).join(' | '));
 check('no note doubled',nd&&new Set(nd.map(n=>n.id)).size===nd.length);
 bl=await blob();check('interrupted before blanking: the shared record still has its old content (nothing lost)',bl&&bl.deleted!==true&&/SECRET-NOTE two/.test(bl.json),JSON.stringify(bl).slice(0,80));
 blockBlank=false;await pd.reload();await pd.waitForFunction('window.FH_READY');await sleep(6000);
 bl=await blob();check('shared record now blank (deleted, empty)',bl&&bl.deleted===true&&bl.json==='',JSON.stringify(bl));
 check('Dad\'s phone shows 3 notes',await noteCount(pd)===3);check('Mom\'s phone shows 3 notes',await noteCount(pm)===3);
 console.log('5) Repeat start and a note added during sync');
 await pd.reload();await pd.waitForFunction('window.FH_READY');await addNote(pd,'SECRET-NOTE four');await sleep(6000);await pm.evaluate(()=>pnSchedule(10));await sleep(4000);
 nd=await notesDoc();check('4 notes, none doubled after repeat start',nd&&nd.length===4&&new Set(nd.map(n=>n.id)).size===4,nd&&nd.length);
 check('Mom\'s phone gets the new note',await noteCount(pm)===4);
 await pm.evaluate(()=>{(S.parentNotes||[]).forEach(function(n){if(/four/.test(n.text))n.ack=true;});save();});await sleep(5000);await pd.evaluate(()=>pnSchedule(10));await sleep(4000);
 check('"seen" on Mom\'s phone reaches Dad\'s phone',await pd.evaluate(()=>(S.parentNotes||[]).some(function(n){return /four/.test(n.text)&&n.ack;})));
 console.log('6) Kid and wall devices update to NX 1.0.1');
 const kState=await K.storageState(),tState=await T.storageState();await K.close();await T.close();
 K=await ctxFor(b,kState);pk=await page(K,NEW);T=await ctxFor(b,tState);pt=await page(T,NEW);await sleep(6000);
 check('kid device: no stored copy left',(await stored(pk)).length===0,JSON.stringify(await stored(pk)));
 check('wall: no stored copy left',(await stored(pt)).length===0,JSON.stringify(await stored(pt)));
 check('kid device still syncs (sees the grocery item)',await pk.evaluate(()=>(S.groc||[]).some(function(g){return g.id==='g_old_ok';})));
 console.log('7) The offline kids device comes back still on v40.11, then updates');
 O=await ctxFor(b,oState);po=await page(O,OLD);await sleep(6000);
 check('still on v40.11 it KEEPS its old copy (cannot be erased remotely)',(await stored(po)).length>0);
 check('...but gets nothing new (no 4th note)',!(await po.evaluate(()=>JSON.stringify(S.parentNotes||[]))).includes('four'));
 const ooState=await O.storageState();await O.close();O=await ctxFor(b,ooState);po=await page(O,NEW);await sleep(5000);
 check('after updating: copy removed',(await stored(po)).length===0,JSON.stringify(await stored(po)));
 console.log('8) A stale v40.11 parent device (old shared login) reconnects with cached notes');
 let C=await ctxFor(b),pc=await page(C,OLD);await pc.evaluate(()=>{S.parentNotes=[{id:'stale1',at:new Date().toISOString(),from:'',text:'SECRET-NOTE stale',ack:false}];save();});
 await signIn(pc,'parent@fam');await pc.evaluate(()=>{addParentNote('SECRET-NOTE stale two','');save();syncSchedule(10);});await sleep(5000);
 bl=await blob();check('the shared record stays blank',bl&&bl.deleted===true&&bl.json==='',JSON.stringify(bl));
 nd=await notesDoc();check('parent-only record still intact (4 notes)',nd&&nd.length===4,nd&&nd.length);
 check('v40.11 parent device keeps syncing other things',await pc.evaluate(()=>sync.state)!=='error');
 const cState=await C.storageState();await C.close();C=await ctxFor(b,cState);pc=await page(C,NEW);await sleep(7000);
 nd=await notesDoc();check('after it updates, its unsent notes join the parent-only record',nd&&nd.some(n=>/stale two/.test(n.text))&&nd.some(n=>/SECRET-NOTE stale$/.test(n.text)),nd&&nd.length);
 bl=await blob();check('and the shared record is still blank',bl&&bl.deleted===true&&bl.json==='');
 console.log('9) Direct database reads');
 const m=[['new parent','P1',200],['old shared parent','wL2GTwTYn7Ngjtnyy0NkQ5IKlsZ2',200],['kid account','K1',403],['wall display','W1',403],['old shared kids','RhyyWQhemQefhVkPQt2EfAhgxDw1',403],['no role','N1',403],['signed out','',403]];
 for(const [lbl,u,want] of m){const s=await asUser(u,'households/family/private/notes');check('private/notes · '+lbl+' → '+s,s===want);}
 for(const [lbl,u] of m.slice(2,5)){const s=await asUser(u,'households/family/items/cfg__blob_parentNotes');const d=await blob();check('shared copy · '+lbl+' can read it but it is empty ('+s+')',d.json==='');}
 const all=JSON.stringify(await admin('households/family/items?pageSize=300','GET'));check('no note text anywhere in the shared records',!/SECRET-NOTE/.test(all));
 console.log('10) Rollback check: v40.11 code with the NX 1.0.1 rules kept');
 let R=await ctxFor(b),pr=await page(R,OLD);await signIn(pr,'dad@g');await pr.evaluate(()=>{addParentNote('SECRET-NOTE after rollback','');save();syncSchedule(10);});await sleep(4000);
 bl=await blob();check('rolled-back phone cannot reopen the exposure',bl.json===''&&bl.deleted===true);
 const kv=await ctxFor(b),pkv=await page(kv,OLD);await signIn(pkv,'julian@g','kids');check('rolled-back kid device gets no notes',(await stored(pkv)).length===0);
 console.log(`\n${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
