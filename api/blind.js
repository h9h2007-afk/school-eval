import benchmark from '../fourth/benchmark.cjs';
import crypto from 'node:crypto';
import {getEnvConfig,sbFetch} from './cloud.js';
import scope from '../lib/leadership-scope.cjs';
import engine from '../lib/advisory-engine.cjs';
import progress from '../lib/evidence-progress.cjs';
const table='eval_blind_1448',hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const criteria=scope.CRITERIA.map(([id,title])=>({id,title}));
const valid=(v,max)=>Number.isInteger(v)&&v>=0&&v<max;
const answered=v=>valid(v?.value,6);
function tally(rows,judges){
 const done=judges.every(j=>j.submitted);
 const reviewers=judges.map(j=>{
  const completed=Array.from({length:55},(_,i)=>answered(j.answers[i]));
  return {submitted:j.submitted,count:completed.filter(Boolean).length,completed,opened:j.last_open_at||null,saved:j.last_save_at||null,delivered:j.submitted_at||null};
 });
 if(!done||rows.length!==5)return {reviewers};
 const results=[];
 for(const {slot,snapshot:r} of rows)for(const [i,c] of criteria.entries()){
  const index=(slot-1)*11+i;
  const [a,b]=judges.map(j=>j.answers[index].value);
  const score=engine.displayAdvisory(r,engine.currentAnalysis(r,c),c)?.score;
  const system=valid(score,6)&&score>0?score:null;
  results.push({index,a,b,system,gap:a===b&&a&&system?system-a:null});
 }
 return {reviewers,results};
}
function pathOf(url,origin){
 const u=new URL(url);
 if(u.origin!==origin||u.username||u.password||u.protocol!=='https:'||!u.pathname.startsWith('/storage/v1/object/sign/teacher-review-evidence/'))throw Error();
 return decodeURIComponent(u.pathname);
}
async function evidence(r,c,k,q,item,res){
 const bridge=process.env.WAED_BRIDGE_URL,origin=new URL(bridge).origin,id=r.waedTeacherId,year=scope.academicYear();
 if(scope.normalizeYear(r.academicYear)!==scope.normalizeYear(year))throw Error();
 const target=pathOf(r.attachments[c.id][k].sourceUrl,origin);
 const req=await fetch(bridge,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','x-sync-key':process.env.WAED_SYNC_SECRET},body:JSON.stringify({action:'get_teacher_evidence',teacherId:id,teacher_id:id,academicYear:year}),signal:AbortSignal.timeout(35000)});
 if(!req.ok)throw Error('manifest');
 const data=await req.json(),groups=Object.create(null);
 progress.summarize(id,data,year,data.evidenceSummary?.total,origin,groups);
 const url=(groups[c.id]||[]).map(x=>x.signedUrl||x.sourceUrl||x.url).find(u=>u&&pathOf(u,origin)===target);
 if(!url)throw Error('match');
 const f=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(35000)});
 if(!f.ok||!f.body)throw Error('download');
 const sum=crypto.createHash('sha256'),chunks=[];let size=0;
 for await(const part of f.body){size+=part.length;if(size>30000000)throw Error('size');sum.update(part);chunks.push(part);}
 if(!size)throw Error();
 const sig=Buffer.concat(chunks,12);
 const mime=sig.subarray(0,5).toString()==='%PDF-'?'application/pdf':sig[0]===255&&sig[1]===216?'image/jpeg':sig.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':sig.subarray(0,4).toString()==='RIFF'&&sig.subarray(8,12).toString()==='WEBP'?'image/webp':null;
 if(!mime)throw Error('format');
 const digest=sum.digest('hex');
 await q(table+'_files?on_conflict=item',{method:'POST',prefer:'resolution=ignore-duplicates,return=minimal',body:JSON.stringify({item,digest})});
 const [saved]=await q(table+'_files?item=eq.'+item+'&select=digest');
 if(saved?.digest!==digest)throw Error('changed');
 res.setHeader('Content-Type',mime);res.setHeader('Content-Disposition','inline; filename="evidence.'+mime.split('/')[1]+'"');
 for(const part of chunks)res.write(part);
 return res.end();
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const fail=(status=403)=>res.status(status).json({ok:false});
 if(req.method!=='POST')return fail(405);
 try{
 if(process.env.VERCEL_ENV!=='production')return fail();
 const cfg=getEnvConfig(),q=(p,o)=>sbFetch(cfg,p,o),b=req.body||{},act=b.action;
 const samples=()=>q(table+'?slot=lte.5&select=slot,snapshot&order=slot');
 if(act==='report'||act==='status'){
  if(scope.verifyRequestSession(req)?.role!=='principal')return fail();
  const judges=await q(table+'?slot=gte.6&select=answers,submitted,last_open_at,last_save_at,submitted_at&order=slot');
  if(judges.length!==2)throw Error();
  const rows=act==='report'&&judges.every(x=>x.submitted)?await samples():[];
  const report=tally(rows,judges);
  if(report.results&&b.compareEngines===true){
   const saved=await q(table+'_files?select=item,digest');
   const hashes=new Map(saved.map(f=>[f.item,f.digest]));
   for(const x of report.results){
    const r=rows.find(t=>t.slot===1+Math.floor(x.index/11))?.snapshot;
    const cid=criteria[x.index%11].id;
    if(!r||scope.normalizeYear(r.academicYear)!==scope.normalizeYear(scope.academicYear()))continue;
    x.teacherId=r.waedTeacherId;x.cid=cid;
    x.fingerprints=(r.attachments[cid]||[]).map((f,i)=>hashes.get(x.index+'_'+i)||null);
   }
  }
  if(report.results&&b.compareEngines===true){try{await benchmark.attach(report,rows,criteria,q)}catch{for(const x of report.results)x.benchmark="error"}}
  return res.json(report);
 }
 const token=req.headers['x-review-key'];
 if(!/^[a-f0-9]{64}$/.test(token||''))return fail();
 const match='?token_hash=eq.'+hash(token)+'&expires_at=gt.now';
 const [j]=await q(table+match+'&select=slot,rev,submitted,answers,expires_at');
 if(!j||Date.parse(j.expires_at)<=Date.now())return fail();
 if(act==='open')await q(table+match,{method:'PATCH',prefer:'return=minimal',body:JSON.stringify({last_open_at:new Date().toISOString()})});
 if(j.submitted)return res.json({submitted:true});
 if(act==='open'){
  const rows=await samples();
  return res.json({rev:j.rev,answers:j.answers,counts:rows.flatMap(({snapshot:r})=>criteria.map(c=>r.attachments[c.id].length)),expires:j.expires_at});
 }
 if(act==='file'&&valid(b.index,55)){
  const slot=1+Math.floor(b.index/11),c=criteria[b.index%11];
  const [{snapshot:r}]=await q(table+'?slot=eq.'+slot+'&select=snapshot');
  if(!valid(b.file,r.attachments[c.id].length))return fail();
  return await evidence(r,c,b.file,q,b.index+'_'+b.file,res);
 }
 if(!['save','submit'].includes(act)||b.rev!==j.rev)return fail(409);
 const answers=j.answers;
 if(act==='save'){
  if(!valid(b.index,55)||!(b.value===null||valid(b.value,6))||typeof b.note!=='string'||b.note.length>600)return fail(400);
  answers[b.index]={value:b.value,note:b.note};
 }else if(!Array.from({length:55},(_,i)=>answered(answers[i])).every(Boolean))return fail(422);
 const updated=await q(table+match+'&submitted=eq.false&rev=eq.'+j.rev+'&select=rev,submitted',{method:'PATCH',body:JSON.stringify({answers,rev:j.rev+1,submitted:act==='submit',[act==='submit'?'submitted_at':'last_save_at']:new Date().toISOString()})});
 return updated.length?res.json(updated[0]):fail(409);
 }catch(e){console.warn('blind-review',e.name==='TimeoutError'?'timeout':['manifest','match','download','size','format','changed'].includes(e.message)?e.message:'unavailable');return fail(503);}
}
