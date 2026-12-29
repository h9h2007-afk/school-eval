// New teacher-submitted files, isolated from official evaluation attachments.
const crypto=require('node:crypto');
const BUCKET='professional-growth-evidence',LIMIT=1572864;
const failure=(message,status=400)=>{throw Object.assign(Error(message),{status})};
function parseFile(raw){
 if(!raw||typeof raw.name!=='string'||typeof raw.data!=='string'||raw.data.length>Math.ceil(LIMIT/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw.data))failure('ملف غير صالح أو يتجاوز ١٫٥ ميغابايت.');
 const data=Buffer.from(raw.data,'base64');if(!data.length||data.length>LIMIT||data.toString('base64')!==raw.data)failure('ملف غير صالح.');
 let mime,ext;
 if(data.subarray(0,5).toString()==='%PDF-'){mime='application/pdf';ext='pdf';}
 else if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){mime='image/png';ext='png';}
 else if(data[0]===255&&data[1]===216&&data[2]===255){mime='image/jpeg';ext='jpg';}
 else failure('الصيغ المدعومة PDF وPNG وJPEG فقط.');
 const name=raw.name.replace(/[\u0000-\u001f\u007f/\\]/g,'_').trim().slice(0,120)||'شاهد.'+ext;
 const id=crypto.createHash('sha256').update(data).digest('hex');
 return {data,meta:{id,name,mime,size:data.length,ext}};
}
const root=(recordId,planKey,criterionId)=>crypto.createHash('sha256').update(recordId+'|'+planKey+'|'+criterionId).digest('hex');
const path=(recordId,planKey,criterionId,meta)=>{if(!/^[a-f0-9]{64}$/.test(meta.id)||!['pdf','png','jpg'].includes(meta.ext))failure('شاهد غير صالح.');return root(recordId,planKey,criterionId)+'/'+meta.id+'.'+meta.ext;};
async function storage(cfg,route,options={},fetcher=fetch){
 return fetcher(cfg.supabaseUrl+'/storage/v1/'+route,{...options,headers:{apikey:cfg.serviceKey,Authorization:'Bearer '+cfg.serviceKey,...options.headers},signal:AbortSignal.timeout(20000)});
}
async function privateBucket(cfg,fetcher){
 let r=await storage(cfg,'bucket/'+BUCKET,{},fetcher);
 if(r.status===404){await storage(cfg,'bucket',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:BUCKET,name:BUCKET,public:false,file_size_limit:LIMIT,allowed_mime_types:['application/pdf','image/png','image/jpeg']})},fetcher);r=await storage(cfg,'bucket/'+BUCKET,{},fetcher);}
 if(!r.ok)failure('مخزن الشواهد الخاص غير متاح حاليًا.',503);
 const info=await r.json();if(info.public!==false)failure('مخزن الشواهد غير خاص؛ تعذر رفع الملف حفاظًا على الخصوصية.',503);
}
async function upload(cfg,recordId,planKey,criterionId,file,fetcher=fetch){
 await privateBucket(cfg,fetcher);
 const key=path(recordId,planKey,criterionId,file.meta);
 const r=await storage(cfg,'object/'+BUCKET+'/'+key,{method:'POST',headers:{'Content-Type':file.meta.mime,'x-upsert':'true'},body:file.data},fetcher);
 if(!r.ok)failure('تعذر حفظ الشاهد في المخزن الخاص.',503);
 return file.meta;
}
async function download(cfg,recordId,planKey,criterionId,meta,fetcher=fetch){
 // Private authenticated object route, never return a signed or public URL.
 const r=await storage(cfg,'object/authenticated/'+BUCKET+'/'+path(recordId,planKey,criterionId,meta),{},fetcher);
 if(!r.ok)failure('تعذر فتح الشاهد.',404);
 const data=Buffer.from(await r.arrayBuffer());
 if(data.length!==meta.size||data.length>LIMIT||crypto.createHash('sha256').update(data).digest('hex')!==meta.id)failure('تعذر التحقق من محتوى الشاهد.',409);
 return {name:meta.name,mime:meta.mime,data:data.toString('base64')};
}
module.exports={BUCKET,LIMIT,parseFile,path,upload,download};
