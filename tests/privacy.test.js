/* NX 1.0 privacy check: who can directly read the shared settings blobs (households/family/items/cfg__blob_*)?
   Run: npx firebase emulators:exec --only firestore --project demo-fh "node tests/privacy.test.js" */
const {initializeTestEnvironment,assertSucceeds,assertFails}=require('@firebase/rules-unit-testing');
const fs=require('fs');const {doc,getDoc}=require('firebase/firestore');
const LP='wL2GTwTYn7Ngjtnyy0NkQ5IKlsZ2',LK='RhyyWQhemQefhVkPQt2EfAhgxDw1';
const BLOBS=['parentNotes','approvalReversals','walletLog','kidsAccount','coach','returnNotes','awards','prefs'];
(async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-fh',firestore:{rules:fs.readFileSync(__dirname+'/../firestore.rules','utf8'),host:'127.0.0.1',port:8085}});
 await env.withSecurityRulesDisabled(async c=>{const d=c.firestore();
   for(const b of BLOBS)await (require('firebase/firestore').setDoc)(doc(d,'households/family/items/cfg__blob_'+b),{json:JSON.stringify({id:'blob_'+b,v:[{text:'private parent note'}]}),rev:1,deleted:false});
   const sd=require('firebase/firestore').setDoc;
   await sd(doc(d,'users/P1'),{role:'parent',personId:'dad'});await sd(doc(d,'users/W1'),{role:'display',personId:'none'});await sd(doc(d,'users/K1'),{role:'kid',personId:'julian'});});
 const who={'parent (new)':'P1','old shared parent':LP,'kid account':'K1','wall display':'W1','old shared kids':LK,'signed-in, no role':'N1'};
 const rows=[];
 for(const [label,uid] of Object.entries(who)){const db=env.authenticatedContext(uid).firestore();const r={who:label};
   for(const b of BLOBS){try{await assertSucceeds(getDoc(doc(db,'households/family/items/cfg__blob_'+b)));r[b]='READ';}catch(e){r[b]='denied';}}rows.push(r);}
 const an=env.unauthenticatedContext().firestore(),r={who:'not signed in'};for(const b of BLOBS){try{await assertSucceeds(getDoc(doc(an,'households/family/items/cfg__blob_'+b)));r[b]='READ';}catch(e){r[b]='denied';}}rows.push(r);
 console.table(rows);
 await env.cleanup();
})().catch(e=>{console.error(e);process.exit(1);});
