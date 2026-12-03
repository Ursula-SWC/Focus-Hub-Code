import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const out=new URL('../outputs/test-code/',import.meta.url); await mkdir(out,{recursive:true});
for(const name of ['content','entry-choices','entry-validation','review-due-date','render-public-page','public-content','admin-api','entries-list']) {
 const path=name==='entries-list'?'../app/admin/entries-list.tsx':`../lib/${name}.ts`;
 const source=await readFile(new URL(path,import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replaceAll('../../lib/','./').replace(/from "(\.\/[^"]+)"/g,'from "$1.js"');
 await writeFile(new URL(`${name}.js`,out),code);
}
const {EntriesList}=await import(new URL('entries-list.js',out));
const {resourceReviewDueDate}=await import(new URL('review-due-date.js',out));
const {adminResponse}=await import(new URL('admin-api.js',out));
const {publicResponse}=await import(new URL('public-content.js',out));
const {eventDay,eventTime}=await import(new URL('entry-validation.js',out));
const require=createRequire(import.meta.url);const wranglerRequire=createRequire(require.resolve('wrangler/package.json'));
const {Miniflare}=wranglerRequire('miniflare');
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("test")}}',d1Databases:['DB'], cf:false});
let passed=0;
async function test(name,fn){await fn();passed++;console.log(`PASS ${name}`);}
try {
 const DB=await mf.getD1Database('DB');
 for(const file of (await readdir(new URL('../drizzle/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort()) {
  const sql=await readFile(new URL(`../drizzle/${file}`,import.meta.url),'utf8');
  for(const stmt of sql.split(';').map(s=>s.replace(/--> statement-breakpoint/g,'').trim()).filter(Boolean))await DB.prepare(stmt).run();
 }
 const env={DB,ADMIN_EMAILS:'owner@example.test'},user={email:'owner@example.test'},origin='https://hub.example.test';
 const entry={id:'qa-resource',kind:'resource',title:'QA Resource <script>alert(1)</script>',provider:'QA provider',category:'Local support',area:'Omagh & district',description:'A sufficiently detailed test resource.',status:'published',sourceUrl:'https://example.com/',free:false};
 const req=(action,body,headers={})=>new Request(`${origin}/api/admin/${action}`,{method:['export','backup'].includes(action)?'GET':'POST',headers:{'content-type':'application/json',origin,...headers},...(['export','backup'].includes(action)?{}:{body:JSON.stringify(body)})});
 const api=(action,body,who=user,headers={})=>adminResponse(req(action,body,headers),env,who,action);
 const page=(path='/resources',method='GET')=>publicResponse(new Request(origin+path,{method}),env);
 await test('all SQL migrations and content indexes',async()=>{assert.match(JSON.stringify((await DB.prepare("EXPLAIN QUERY PLAN SELECT payload FROM entries WHERE status='published' AND kind='event'").all()).results),/entries_status_kind_idx/);assert.match(JSON.stringify((await DB.prepare("EXPLAIN QUERY PLAN SELECT id FROM audit_log ORDER BY created_at DESC,id DESC LIMIT 25").all()).results),/audit_log_created_idx/);});
 await test('anonymous and non-admin requests rejected',async()=>{for(const a of ['save','import','delete','export','backup']) {assert.equal((await api(a,entry,null)).status,401);assert.equal((await api(a,entry,{email:'other@example.test'})).status,403);}});
 await test('cross-origin and non-JSON mutations rejected',async()=>{assert.equal((await api('save',entry,user,{origin:'https://attacker.test'})).status,403);assert.equal((await api('save',entry,user,{'content-type':'text/plain'})).status,415);});
 await test('null, arrays and malformed JSON rejected',async()=>{for(const body of [null,[],"wrong"])assert.equal((await api('save',body)).status,400);assert.equal((await adminResponse(new Request(origin,{method:'POST',headers:{'content-type':'application/json'},body:'{'}),env,user,'save')).status,400);});
 await test('empty database renders honest empty state',async()=>assert.match(await (await page()).text(),/directory is being prepared/));
 await test('create is immediately visible without object storage',async()=>{assert.equal((await api('save',entry)).status,200);assert.match(await (await page()).text(),/QA Resource &lt;script&gt;/);});
 await test('new published entries record create and publish activity',async()=>assert.deepEqual((await DB.prepare("SELECT action FROM audit_log WHERE entry_id=? ORDER BY id").bind(entry.id).all()).results.map(row=>row.action),['create','publish']));
 await test('HTML is escaped and uncached at the content layer',async()=>{const res=await page();const html=await res.text();assert.ok(!html.includes('<script>alert(1)</script>'));assert.equal(res.headers.get('cache-control'),'no-store');assert.match(res.headers.get('content-security-policy'),/script-src 'self'/);});
 await test('edit appears on next read and is audited',async()=>{assert.equal((await api('save',{...entry,title:'QA edited'})).status,200);assert.match(await (await page()).text(),/QA edited/);assert.ok((await DB.prepare("SELECT id FROM audit_log WHERE entry_id=? AND action='edit'").bind(entry.id).first()));});
 await test('draft and archived content remain private',async()=>{for(const status of ['draft','archived']){await api('save',{...entry,status,title:'QA hidden'});assert.ok(!(await (await page()).text()).includes('QA hidden'));}});
 await test('delete is recoverable, audited and excludes public content',async()=>{await api('save',entry);assert.equal((await api('delete',{id:entry.id})).status,200);assert.ok(!(await (await page()).text()).includes('QA Resource'));const row=await DB.prepare('SELECT status FROM entries WHERE id=?').bind(entry.id).first();assert.equal(row.status,'deleted');assert.ok(await DB.prepare("SELECT id FROM audit_log WHERE entry_id=? AND action='delete'").bind(entry.id).first());assert.equal((await api('delete',{id:entry.id})).status,404);await api('save',{...entry,status:'draft'});assert.equal((await DB.prepare('SELECT status FROM entries WHERE id=?').bind(entry.id).first()).status,'draft');});
 await test('published announcements can omit the source URL on creation, edit and import',async()=>{
  const announcement={...entry,id:'qa-announcement-no-source',kind:'announcement',sourceUrl:''};
  assert.equal((await api('save',announcement)).status,200);
  assert.equal((await api('save',{...announcement,title:'Edited QA announcement'})).status,200);
  assert.equal((await api('import',{entries:[{...announcement,id:'qa-import-no-source'}]})).status,200);
  await DB.prepare("DELETE FROM entries WHERE id IN ('qa-announcement-no-source','qa-import-no-source')").run();
  await DB.prepare("DELETE FROM audit_log WHERE entry_id IN ('qa-announcement-no-source','qa-import-no-source')").run();
  assert.equal((await api('save',{...announcement,sourceUrl:'javascript:alert(1)'})).status,400);
  for(const kind of ['resource','event']) {
   assert.equal((await api('save',{...entry,kind,sourceUrl:'',start:'2026-12-02T10:00Z'})).status,400);
  }
 });
 await test('shared choices support draft, publish, legacy corrections and imports',async()=>{
  const draft={...entry,id:'qa-taxonomy',status:'draft',category:'',area:''};
  assert.equal((await api('save',draft)).status,200);
  const absent=await api('save',{...draft,status:'published'});
  assert.equal(absent.status,400);
  assert.equal((await absent.json()).field,'category');
  const badArea=await api('import',{entries:[{...entry,title:'Area example',area:'Unknown area'}]});
  assert.equal(badArea.status,400);
  assert.match((await badArea.json()).error,/Area example.*area/);
  await DB.prepare("UPDATE entries SET payload=json_set(payload,'$.category','Old topic') WHERE id='qa-taxonomy'").run();
  assert.equal((await api('save',{...draft,status:'published',category:'Old topic'})).status,400);
  assert.equal((await api('save',{...draft,status:'published',category:' arts and  culture ',area:' omagh& DISTRICT '})).status,200);
  const exported=(await (await api('export')).json()).find(row=>row.id===draft.id);
  assert.equal(exported.category,'Arts & Culture');
  assert.equal(exported.area,'Omagh & district');
  const resources=await (await page('/resources')).text();
  const events=await (await page('/events')).text();
  assert.match(resources,/data-category="Arts &amp; Culture" data-area="Omagh &amp; district"/);
  for(const html of [resources,events]) assert.match(html,/<option>Northern Ireland-wide<\/option>/);
  const end=await api('save',{...entry,start:'2026-12-02T10:00Z',end:'2026-12-01T10:00Z'});
  assert.equal((await end.json()).field,'end');
  await DB.prepare("DELETE FROM entries WHERE id=?").bind(draft.id).run();
  await DB.prepare("DELETE FROM audit_log WHERE entry_id=?").bind(draft.id).run();
 });
 await test('event and resource review dates must follow the checked date on create and edit',async()=>{
  for(const kind of ['event','resource']) {
   const sample={...entry,id:`qa-review-${kind}`,kind,start:'2026-12-02T10:00Z',checked:'2026-11-20'};
   const invalidCreate=await api('save',{...sample,review:'2026-11-19'});
   assert.equal(invalidCreate.status,400);
   assert.equal((await invalidCreate.json()).field,'review');
   assert.equal((await api('save',sample)).status,200);
   const invalidEdit=await api('save',{...sample,review:sample.checked});
   assert.equal(invalidEdit.status,400);
   assert.equal((await invalidEdit.json()).field,'review');
   assert.equal((await api('save',{...sample,review:'2026-11-21'})).status,200);
   assert.equal((await api('save',{...sample,checked:'',review:'2026-11-21'})).status,200);
   await DB.prepare("DELETE FROM entries WHERE id=?").bind(sample.id).run();
   await DB.prepare("DELETE FROM audit_log WHERE entry_id=?").bind(sample.id).run();
  }
 });
 await test('resource review due dates are saved and shown after creating and editing',async()=>{
  const sample={...entry,id:'qa-review-due'};
  const listing=async(today)=>renderToStaticMarkup(createElement(EntriesList,{today,entries:[
   await DB.prepare('SELECT id, kind, title, status, updated_at AS updatedAt, payload FROM entries WHERE id=?').bind(sample.id).first(),
  ]}));
  const verify=async(review,explicitDate)=>{
   const response=await api('save',{...sample,review});
   assert.equal(response.status,200);
   const {updatedAt}=await response.json();
   const ukDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(updatedAt));
   const expected=explicitDate||new Date(Date.parse(ukDay)+7*86400000).toISOString().slice(0,10);
   const exported=(await (await api('export')).json()).find(row=>row.id===sample.id);
   assert.equal(exported.review,review);
   assert.equal(exported.reviewDueDate,expected);
   const label=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(expected));
   assert.ok((await listing(expected)).includes(`published</small><span class="admin-review-due">Review due date <time dateTime="${expected}">${label}</time>`));
   const nextDay=new Date(Date.parse(expected)+86400000).toISOString().slice(0,10);
   const overdue=await listing(nextDay);
   assert.ok(overdue.includes('class="admin-review-due admin-review-overdue"'));
   assert.ok(overdue.includes('</time> · Overdue'));
  };
  await verify('');
  await verify('2027-02-01','2027-02-01');
  await verify('');
  assert.equal(resourceReviewDueDate('', '2026-08-31T23:30:00Z'),'2026-09-08');
  await DB.prepare("DELETE FROM entries WHERE id=?").bind(sample.id).run();
  await DB.prepare("DELETE FROM audit_log WHERE entry_id=?").bind(sample.id).run();
 });
 await test('save and import share URL/date/boolean validation',async()=>{for(const bad of [{sourceUrl:'javascript:alert(1)'},{start:'2026-02-30T10:00:00Z'},{free:'not-a-boolean'},{title:42},{kind:'event',start:''},{kind:'event',start:'2026-12-02T10:00Z',end:'2026-12-01T10:00Z'}]){const row={...entry,...bad};assert.equal((await api('save',row)).status,400);assert.equal((await api('import',{entries:[row]})).status,400);}});
 await test('import is atomic on validation failure and duplicate IDs rejected',async()=>{assert.equal((await api('import',{entries:[{...entry,id:'new'}, {...entry,title:''}]})).status,400);assert.equal(await DB.prepare('SELECT id FROM entries WHERE id=?').bind('new').first(),null);assert.equal((await api('import',{entries:[entry,entry]})).status,400);});
 await test('import actions remain audited and false is not truthy',async()=>{await api('import',{entries:[{...entry,free:'false'}]});assert.equal(JSON.parse((await DB.prepare('SELECT payload FROM entries WHERE id=?').bind(entry.id).first()).payload).free,false);assert.ok(await DB.prepare("SELECT id FROM audit_log WHERE entry_id=? AND action='import'").bind(entry.id).first());});
 await test('legacy activity rows without matching entries remain readable',async()=>{await DB.prepare("INSERT INTO audit_log(actor,action,entry_id,created_at) VALUES('owner@example.test','Copied Omagh records, events, sources and history','legacy-history','2026-11-02T17:03:00.000Z')").run();const item=await DB.prepare('SELECT a.action,a.entry_id,e.title FROM audit_log a LEFT JOIN entries e ON e.id=a.entry_id WHERE a.entry_id=?').bind('legacy-history').first();assert.equal(item.action,'Copied Omagh records, events, sources and history');assert.equal(item.entry_id,'legacy-history');assert.equal(item.title,null);});
 await test('new exports round-trip through import',async()=>{const rows=await (await api('export')).json();assert.ok(rows[0].description);assert.equal((await api('import',{entries:rows})).status,200);});
 await test('legacy row exports remain importable',async()=>assert.equal((await api('import',{entries:[{id:'legacy',kind:entry.kind,title:entry.title,status:entry.status,payload:JSON.stringify(entry)}]})).status,200));
 await test('events and resources are correctly separated; home matches events',async()=>{await api('save',{...entry,id:'qa-event',kind:'event',title:'QA Event',start:'2026-11-20T10:00:00Z'});assert.ok(!(await (await page()).text()).includes('QA Event'));const home=await (await page('/')).text(),events=await (await page('/events')).text();assert.equal(home,events);assert.match(events,/QA Event/);assert.ok(!events.includes('QA Resource'));});
 await test('column status and title override stale JSON',async()=>{await DB.prepare("UPDATE entries SET title='Canonical title',payload=json_set(payload,'$.status','draft') WHERE id='qa-resource'").run();assert.match(await (await page()).text(),/Canonical title/);});
 await test('unsafe legacy URLs do not render links',async()=>{await DB.prepare("UPDATE entries SET payload=json_set(payload,'$.sourceUrl','javascript:alert(1)') WHERE id='qa-resource'").run();assert.ok(!(await (await page()).text()).includes('javascript:'));});
 await test('offset dates group in UK time, including BST and midnight',async()=>{assert.equal(eventDay('2026-06-01T23:30:00Z'),'2026-06-02');assert.equal(eventTime('2026-06-01T23:30:00Z'),'00:30');assert.equal(eventTime('2026-06-01T10:00:00'),'10:00');});
 await test('HEAD and unsupported methods handled',async()=>{assert.equal(await (await page('/','HEAD')).text(),'');assert.equal((await page('/','POST')).status,405);});
 await test('backup includes audit and original import history',async()=>{const b=await (await api('backup')).json();assert.ok(b.entries.length);assert.ok(b.audit.length);assert.ok(Array.isArray(b.sourceImports));});
 await test('all public internal asset and page targets exist',async()=>{const valid=new Set(['/','/events','/resources','/admin']);for(const route of ['/','/events','/resources']){const html=await (await page(route)).text();for(const m of html.matchAll(/(?:href|src)="(\/[^"#]*)(?:#[^"]*)?"/g)){if(!valid.has(m[1]))await readFile(new URL('../public'+m[1],import.meta.url));}}});
 await test('database failures are explicit, with no stale/sample fallback',async()=>{const fail=await publicResponse(new Request(origin),{});assert.equal(fail.status,503);assert.equal((await adminResponse(req('save',entry),{ADMIN_EMAILS:env.ADMIN_EMAILS},user,'save')).status,503);});
 await test('write and audit transaction rolls back together',async()=>{await DB.prepare('DROP TABLE audit_log').run();assert.equal((await api('save',{...entry,id:'rollback'})).status,503);assert.equal(await DB.prepare("SELECT id FROM entries WHERE id='rollback'").first(),null);});
 console.log(`${passed} integration checks passed`);
} finally {await mf.dispose();}
