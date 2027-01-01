/**
 * خادم المزامنة السحابية والصلاحيات والتحقق الرقمي على Vercel (Serverless Function)
 * المرحلة الثانية — يعمل دون أي حزم npm خارجية (Native fetch + Node crypto)
 *
 * المتغيرات المطلوبة في Vercel (Environment Variables):
 * - SUPABASE_URL               : رابط مشروع Supabase (مثال: https://xxxx.supabase.co)
 * - SUPABASE_SERVICE_ROLE_KEY  : مفتاح service_role السري (يُحفظ في الخادم فقط!)
 * - PRINCIPAL_CODE             : رمز دخول مدير المدرسة (صلاحية اعتماد نهائي + إعادة فتح + حذف)
 * - VICE_PRINCIPAL_CODE        : رمز دخول وكيل الشؤون التعليمية (تقييم ومراجعة وإرسال للاعتماد)
 * - STUDENT_VP_CODE            : (اختياري) رمز دخول وكيل شؤون الطلاب (تقييم ومراجعة وإرسال للاعتماد)
 * - SCHOOL_CODE                : رمز المدرسة المشترك (احتياطي لدعم التوافق مع الإعدادات السابقة)
 * - CLOUD_SESSION_SECRET       : (اختياري) سر توقيع جلسات الدخول؛ يُشتق تلقائيًا عند تركه فارغًا
 */

import crypto from 'node:crypto';
import leadershipScope from '../lib/leadership-scope.cjs';
import continuity from '../lib/final-continuity.cjs';
import advisorySync from '../lib/advisory-sync.cjs';
import verifiedAppend from '../lib/verified-evidence-append.cjs';
import advisoryEngine from '../lib/advisory-engine.cjs';
import background from '../lib/advisory-background.cjs';
import durable from '../lib/advisory-queue.cjs';
import fallback from '../lib/openai-fallback.cjs';
import openaiBudget from '../lib/openai-budget.cjs';
import visual from '../lib/openai-visual.cjs';
import {QueueClient} from '@vercel/queue';
import reviewReport from '../lib/review-report.cjs';
import professionalDevelopment from '../lib/professional-development.cjs';
import growthFiles from '../lib/teacher-growth-files.cjs';
import qrSvg from '../lib/qr.cjs';
import automaticEvidence from '../lib/automatic-evidence.cjs';
import waedInventory from '../lib/waed-inventory.cjs';
import waedProgress from '../lib/evidence-progress.cjs';
import draftSync from '../lib/draft-sync.cjs';
import reviewWorkspace from '../lib/review-workspace.cjs';
import teacherHistory from '../lib/teacher-history.cjs';
import learning from '../lib/professional-learning.cjs';
import weeklyFollowup from '../lib/weekly-followup.cjs';
import homeOverview from '../lib/home-overview.cjs';
import governance from '../lib/governance.cjs';
import fairnessAudit from '../lib/fairness-audit.cjs';
import fairnessGate from '../lib/fairness-gate.cjs';
const {finalId,readFinalWaed,makeFinalRecord}=continuity;
import specialties from '../lib/teacher-specialty.cjs';
const { ROLE_LABELS, roleCodes, readRoster, teacherScopeIds, assertTeacherScope, getRecordTeacher, leadershipDataset, normalizeYear, academicYear, verifyRequestSession }=leadershipScope;

const CLOUD_VERSION = 'phase2-v2';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 ساعة عمل



const VALID_WORKFLOW_STATUSES = ['draft', 'submitted', 'approved', 'returned'];

// Vercel may store the project origin or the Data REST API URL copied from
// Supabase. sbFetch appends the API prefix itself, so normalize both forms.
// Reject unrelated paths/query strings rather than sending credentials to them.
function normalizeSupabaseUrl(raw) {
  try {
    const url = new URL(String(raw || '').trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return '';
    const path = url.pathname.replace(/\/+$/, '');
    if (path && !/^(?:\/rest\/v1)+$/.test(path)) return '';
    return url.origin;
  } catch (_) { return ''; }
}

export function getEnvConfig() {
  const supabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const principalCode = (process.env.PRINCIPAL_CODE || '').trim();
  const vicePrincipalCode = (process.env.VICE_PRINCIPAL_CODE || '').trim();
  const studentVpCode = (process.env.STUDENT_VP_CODE || '').trim();
  const schoolCode = (process.env.SCHOOL_CODE || '').trim();
  const sessionSecret =
    (process.env.CLOUD_SESSION_SECRET || '').trim() ||
    (serviceKey ? crypto.createHash('sha256').update(`school-eval-session:${serviceKey}`).digest('hex') : '');

  return {
    supabaseUrl,
    serviceKey,
    principalCode,
    vicePrincipalCode,
    studentVpCode,
    schoolCode,
    sessionSecret
  };
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getHijriDateString(dateObj = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const parts = fmt.formatToParts(dateObj);
    const y = parts.find(p => p.type === 'year')?.value || '1448';
    const m = parts.find(p => p.type === 'month')?.value || '07';
    const d = parts.find(p => p.type === 'day')?.value || '01';
    return `${y}/${m}/${d} هـ`;
  } catch (_) {
    return '1448/07/01 هـ';
  }
}

function getHijriDateTimeString(dateObj = new Date()) {
  try {
    const time = new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(dateObj);
    return `${getHijriDateString(dateObj)} • ${time}`;
  } catch (_) {
    return getHijriDateString(dateObj);
  }
}

function getHijriYearNumeric(dateObj = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
      year: 'numeric'
    }).formatToParts(dateObj);
    return (parts.find(p => p.type === 'year')?.value || '').replace(/[^\d]/g, '') || '1448';
  } catch (_) {
    return '1448';
  }
}

function generateVerifyCode() {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VRF-${getHijriYearNumeric()}-${rand}`;
}

function signSessionToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token, secret) {
  if (!token || !secret || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data || !data.role || !data.exp || Date.now() > Number(data.exp)) return null;
    return data;
  } catch (_) {
    return null;
  }
}

function stripHeavyBase64(recordObj) {
  const cloned = JSON.parse(JSON.stringify(recordObj || {}));
  if (cloned.attachments && typeof cloned.attachments === 'object') {
    for (const cid of Object.keys(cloned.attachments)) {
      if (Array.isArray(cloned.attachments[cid])) {
        cloned.attachments[cid] = cloned.attachments[cid].map(a => ({
          name: a.name || '',
          groupId: a.groupId || a.name || '',
          ...(!cloned.finalArchiveId?{contentTag:String(a.contentTag||''),revision:String(a.revision||''),digest:String(a.digest||''),storagePath:String(a.storagePath||'')}:{}),
          mimeType: a.mimeType || '',
          sizeBytes: Number(a.sizeBytes || 0),
          sourceUrl: cloned.stage==='final'&&a.evidenceId?'':a.sourceUrl || '',
          evidenceId: a.evidenceId || '', origin: a.origin || '', teacherId: a.teacherId || '', external: !!a.external, includedInFinal:a.includedInFinal!==false,
          extractedText: String(a.extractedText || '').slice(0, 1200),
          base64: ''
        }));
      }
    }
  }
  if(cloned.stage==='final'&&Array.isArray(cloned.unmatchedEvidence))cloned.unmatchedEvidence=cloned.unmatchedEvidence.map(a=>({name:a.name||'',evidenceId:a.evidenceId||'',origin:a.origin||'',teacherId:a.teacherId||'',mimeType:a.mimeType||'',external:!!a.external}));
  return cloned;
}

// Snapshots are additive. Keep the first captured year on cloud even when
// an older client uploads a record without the new field.
function mergeMidyearBaselines(previous, incoming, record) {
  const account = String(record?.waedTeacherId || '');
  const recordId = String(record?.id || '');
  const weights = {c_duties:10,c_plc:10,c_parents:10,c_strategies:10,c_improve_results:10,c_lesson_plan:10,c_tech:10,c_environment:5,c_classroom_mgmt:5,c_analysis:10,c_assessment:10};
  const score = x => Number.isInteger(x) && x >= 1 && x <= 5 ? x : null;
  const str = (x, max=2000)=>typeof x==='string'?x.slice(0,max):'';
  const sanitize = (year, b)=>{
    if(!/^1[345]\d{2}$/.test(year)||!b||b.schema!==1||b.year!==year||b.recordId!==recordId||b.teacherId!==account||
      typeof b.capturedAt!=='string'||!Number.isFinite(Date.parse(b.capturedAt))||!Array.isArray(b.rows)||b.rows.length!==Object.keys(weights).length)return null;
    if(!Object.keys(weights).every((id,i)=>b.rows[i]?.id===id&&b.rows[i]?.weight===weights[id]))return null;
    return {schema:1,year,recordId,teacherId:account,capturedAt:new Date(b.capturedAt).toISOString(),
      name:str(b.name,240),subject:str(b.subject,240),rows:b.rows.map(r=>({
        id:r.id,weight:r.weight,score:score(r.score),advisoryScore:score(r.advisoryScore),
        confidence:score(r.advisoryScore)!==null&&Number.isFinite(r.confidence)?Math.min(100,Math.max(0,r.confidence)):null,
        evidenceCount:Number.isSafeInteger(r.evidenceCount)&&r.evidenceCount>=0?r.evidenceCount:0,
        evidenceNames:Array.isArray(r.evidenceNames)?r.evidenceNames.slice(0,200).map(n=>str(n,240)):[],reason:str(r.reason)
      })),notes:{teacher:str(b.notes?.teacher),evaluator:str(b.notes?.evaluator),support:str(b.notes?.support)}};
  };
  const merged={};
  for(const source of [incoming,previous]) {
    if(!source||typeof source!=='object'||Array.isArray(source))continue;
    for(const [year,b] of Object.entries(source)) {
      const valid=sanitize(year,b);
      if(valid)merged[year]=valid;
    }
  }
  return merged;
}

function computeServerWeightedScore(rec) {
  const scores = rec?.scores || {};
  const modelKey = rec?.modelKey || 'teacher';
  const weightsByModel = {
    teacher: {
      c_duties: 10, c_plc: 10, c_parents: 10, c_strategies: 10,
      c_improve_results: 10, c_lesson_plan: 10, c_tech: 10,
      c_environment: 5, c_classroom_mgmt: 5, c_analysis: 10, c_assessment: 10
    },
    activity: {
      c_duties: 10, c_plc: 10, c_parents: 10, c_strategies: 5, c_improve_results: 5,
      c_lesson_plan: 5, c_tech: 5, c_environment: 5, c_classroom_mgmt: 5,
      c_analysis: 5, c_assessment: 5, act_plan: 10, act_env: 5, act_support: 5, act_motivate: 10
    },
    health: {
      c_duties: 10, c_plc: 10, c_parents: 10, c_strategies: 5, c_improve_results: 5,
      c_lesson_plan: 5, c_tech: 5, c_environment: 5, c_classroom_mgmt: 5,
      c_analysis: 5, c_assessment: 5, hlth_plan: 15, hlth_cases: 5, hlth_env: 10
    },
    kindergarten: {
      c_duties: 10, c_plc: 5, c_parents: 5, kg_strat: 5, kg_improve: 5, kg_plan: 5,
      kg_exp: 5, kg_tech: 5, kg_mastery: 5, kg_active: 5, kg_family_plan: 5,
      kg_safe_env: 5, kg_interact: 5, kg_assess_prog: 5, kg_use_assess: 5,
      kg_family_res: 5, kg_targets: 5, kg_future: 5, kg_values: 5
    },
    lab_tech: {
      c_duties: 10, c_plc: 10, c_parents: 10, lab_strat: 10, lab_improve: 10,
      lab_daily_plan: 5, lab_tech_know: 5, lab_supplies: 5, lab_safety: 5,
      lab_prep: 5, lab_devices: 5, lab_weekly: 10, lab_periodic: 10
    },
    counselor: {
      c_duties: 20, c_plc: 5, c_parents: 5, cns_disc: 5, cns_motiv: 5, cns_plan: 10,
      cns_cases: 10, cns_values: 10, cns_psych: 10, cns_career: 5, cns_excel: 5,
      cns_remedial: 5, cns_conduct: 5
    },
    vice_principal: {
      c_duties: 5, c_plc: 5, c_parents: 5, vp_flex: 5, vp_init: 10, vp_disc: 5,
      vp_res: 5, vp_pd_plan: 5, vp_fb: 5, vp_pd_exec: 5, vp_eval_staff: 5,
      vp_learning: 5, vp_school_imp: 5, vp_plans_prep: 5, vp_plans_exec: 5,
      vp_activities: 5, vp_platforms: 5, vp_pos_behav: 5, vp_school_env: 5
    },
    principal: {
      c_duties: 5, c_plc: 5, c_parents: 5, pr_flex: 5, pr_init: 5, pr_disc: 5,
      pr_res: 5, pr_pd_plan: 5, pr_fb: 5, pr_pd_exec: 5, pr_eval_staff: 5,
      pr_learning: 5, pr_school_imp: 10, pr_plans_prep: 5, pr_plans_exec: 5,
      pr_activities: 5, pr_platforms: 5, pr_pos_behav: 5, pr_school_env: 5
    }
  };
  const wMap = weightsByModel[modelKey] || weightsByModel.teacher;
  let total = 0;
  let rated = 0;
  for (const [cid, w] of Object.entries(wMap)) {
    const sc = Number(scores[cid] || 0);
    if (Number.isInteger(sc) && sc >= 1 && sc <= 5) {
      total += (sc * w) / 100;
      rated++;
    }
  }
  const band=leadershipScope.performanceBand(total,rated,Object.keys(wMap).length);
  return { score: Number(total.toFixed(2)), band, rated };
}

function buildRecordDiffs(prevJson, nextJson) {
  const changes = [];
  const prevScores = prevJson?.scores || {};
  const nextScores = nextJson?.scores || {};
  const keys = new Set([...Object.keys(prevScores), ...Object.keys(nextScores)]);
  for (const k of keys) {
    const a = Number(prevScores[k] || 0);
    const b = Number(nextScores[k] || 0);
    if (a !== b) {
      changes.push({ field: k, from: a || 'غير مقيم', to: b || 'غير مقيم', label: `الدرجة (${k}): ${a || '—'} ← ${b || '—'}` });
    }
  }
  if ((prevJson?.stage || '') !== (nextJson?.stage || '')) {
    changes.push({ field: 'stage', from: prevJson?.stage || '', to: nextJson?.stage || '', label: 'تغيير مرحلة دورة الأداء' });
  }
  if ((prevJson?.workflowStatus || 'draft') !== (nextJson?.workflowStatus || 'draft')) {
    changes.push({
      field: 'workflowStatus',
      from: prevJson?.workflowStatus || 'draft',
      to: nextJson?.workflowStatus || 'draft',
      label: `حالة الاعتماد: ${prevJson?.workflowStatus || 'draft'} ← ${nextJson?.workflowStatus || 'draft'}`
    });
  }
  return changes;
}

export async function sbFetch(cfg, path, options = {}) {
  const url = `${cfg.supabaseUrl}/rest/v1/${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = text;
  }
  if (!res.ok) {
    const msg =
      (data && typeof data === 'object' && (data.message || data.error_description || data.hint)) ||
      `خطأ قاعدة البيانات السحابية (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Never retain evidence bytes. Only reuse an existing grant for the exact
// authenticated session and immutable version after a fresh scope check.
async function reviewCover(original){
  const canvas=await import('@napi-rs/canvas');
  const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const worker=await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  globalThis.pdfjsWorker??=worker;
  const task=pdfjs.getDocument({data:new Uint8Array(original),isEvalSupported:false,disableFontFace:true,enableXfa:false,useSystemFonts:false,maxImageSize:24000000,disableAutoFetch:true});
  try{
    const doc=await task.promise,page=await doc.getPage(1),v=page.getViewport({scale:1});
    const viewport=page.getViewport({scale:1080/Math.max(v.width,v.height)});
    const out=canvas.createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
    await page.render({canvasContext:out.getContext('2d'),viewport}).promise;
    return out.toBuffer('image/jpeg',78);
  }finally{await task.destroy()}
}
async function makeReviewPreview(url,digest,prior,storageTag){
  if(!/^[a-f0-9]{64}$/.test(digest))return null;
  const start=Date.now();
  const reusable=(!storageTag||prior?.tag===JSON.stringify(storageTag))&&prior?.original===digest&&/^"[a-f0-9]{32}(-[0-9]+)?"$/i.test(prior.tag)&&crypto.createHash('sha256').update(Buffer.from(prior.base64,'base64')).digest('hex')===prior.hash;
  if(reusable&&typeof storageTag==='string'&&prior.tag==='"'+storageTag+'"')return prior;
  const resp=await fetch(url,{headers:reusable?{'If-None-Match':prior.tag}:{},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(9000)});
  const tag=resp.headers.get('etag');
  if(reusable&&(resp.status===304||(resp.status===200&&tag===prior.tag))){
    resp.body?.cancel().catch(()=>{});
    return prior;
  }
  if(resp.status!==200)return null;
  const chunks=[];let size=0;
  for await(const chunk of resp.body){
    size+=chunk.length;
    if(size>16777216)return null;
    chunks.push(chunk);
  }
  const original=Buffer.concat(chunks);
  const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
  if(sha(original)!==digest)return {changed:true};
  const pdf=original.subarray(0,5).toString()==='%PDF-';
  let bytes;
  if(pdf)bytes=await reviewCover(original);
  else {
  if(size<100000||!['ffd8ff','89504e','524946'].includes(original.subarray(0,3).toString('hex')))return null;
  const sharp=(await import('sharp')).default;
  const image=sharp(original,{limitInputPixels:36000000,failOn:'error'});
  const info=await image.metadata();
  if(!['jpeg','png','webp'].includes(info.format)||info.pages>1)return null;
  bytes=await image.rotate().resize(1080,1080,{fit:'inside',withoutEnlargement:true,fastShrinkOnLoad:true}).flatten({background:'white'}).jpeg({quality:79,mozjpeg:false}).toBuffer();
  }
  if(bytes.length>=size||bytes.length>450000)return null;
  return {pdf,tag,original:digest,hash:sha(bytes),base64:bytes.toString('base64'),size,ms:Date.now()-start};
}
const reviewLinks=new Map();
function archiveEntries(history,row,teacher){
  return history.map(v=>({at:v.captured_at,readings:leadershipScope.CRITERIA.flatMap(([cid,title])=>(v.archived[cid]?.analysis?.results||[]).flatMap((x,i)=>{
          if(!x?.ok)return [];
          const m=automaticEvidence.legacyMatch(row.record_json,v,cid,i);
          return [{title,name:x.name,summary:x.summary,label:m.label,...(m.canReview&&draftSync.canEdit(row)?{cid,i,version:row.version,archive:v.record_version,digest:m.file.digest,preview:{teacherId:teacher,name:x.name,digest:m.file.digest,sourceUrl:m.file.sourceUrl,evidenceId:m.file.evidenceId,mimeType:m.file.mimeType,sizeBytes:m.file.sizeBytes,revision:m.file.revision,storagePath:m.file.storagePath}}:{})}];
        }))}));
}
async function specialtySnapshot(cfg,role){
  return specialties.load((path,options)=>sbFetch(cfg,path,options),await readRoster(),role);
}
async function writeAuditLog(cfg, entry) {
  const id = `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  await sbFetch(cfg, 'eval_audit_logs', {
    method: 'POST',
    prefer: 'return=minimal',
    body: JSON.stringify({
      id,
      record_id: String(entry.recordId || ''),
      record_name: String(entry.recordName || ''),
      action: String(entry.action || 'update'),
      summary: String(entry.summary || ''),
      changes_json: Array.isArray(entry.changes) ? entry.changes : [],
      actor_name: String(entry.actorName || ''),
      actor_role: String(entry.actorRole || ''),
      hijri_datetime: getHijriDateTimeString()
    })
  }).catch(() => {});
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Cloud-Token, X-School-Code');
  res.setHeader('X-Proxy-Source', 'school-eval-cloud-vercel');
  res.setHeader('X-Cloud-Version', CLOUD_VERSION);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const cfg = getEnvConfig();
  const isConfigured = Boolean(cfg.supabaseUrl && cfg.serviceKey);

  // A private Waed notification carries only a teacher ID and school year.
  if(req.method==='POST'&&req.query?.job==='first-evidence'){
    const digest=crypto.createHash('sha256').update(String(req.headers['x-waed-event']||'')).digest('hex');
    if(process.env.VERCEL_ENV!=='production'||digest!=='011e1c1645b1ac94d2f94ef92e1ad35b2b5070fabf9798d69aabc8924b043648')return res.status(403).json({ok:false});
    try{
      const {teacherId,year}=typeof req.body==='string'?JSON.parse(req.body):req.body;
      const snapshot=await specialtySnapshot(cfg,'principal');
      const fingerprints=[];
      const state=await automaticEvidence.evidenceEvent({receipt:fingerprints,teacherId,year,snapshot,query:(path,opts)=>sbFetch(cfg,path,opts),verifyCode:generateVerifyCode()});
      return res.status(200).json({ok:true,state:state==='created'?'created':'existing',result:state,fingerprints});
    }catch(_){return res.status(503).json({ok:false});}
  }

  // Vercel Cron calls this independent of any browser or school session.
  if (req.method === 'GET' && req.query?.job === 'advisory') {
    if(!background.cronAuthorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({ok:false});
    if(!isConfigured)return res.status(503).json({ok:false});
    try {
      const snapshot=await specialtySnapshot(cfg,'principal');
      const inventoryQueued=process.env.VERCEL_ENV==='production'?await automaticEvidence.scan({snapshot,query:(path,options)=>sbFetch(cfg,path,options),send:(message,idempotencyKey)=>new QueueClient().send(durable.TOPIC,message,{idempotencyKey,retentionSeconds:259200})}):0;
      const stats=await background.runBackground({query:(path,options)=>sbFetch(cfg,path,options),snapshot,scope:teacherScopeIds(snapshot,'principal')});
      stats.inventoryQueued=inventoryQueued;
      console.info('advisory-background',JSON.stringify(stats));
      return res.status(stats.errors||stats.pending||stats.conflicts?503:200).json({ok:!stats.errors&&!stats.pending&&!stats.conflicts,...stats});
    } catch (_) {console.error('advisory-background failed');return res.status(503).json({ok:false});}
  }

  // 1. طلبات GET: فحص الجاهزية أو التحقق العام عبر رمز QR (قراءة فقط بلا بيانات سرية)
  if (req.method === 'GET') {
    const verifyCode = String(req.query?.verify || '').trim().toUpperCase();

    if (verifyCode) {
      if (!isConfigured) {
        return res.status(503).json({
          ok: false,
          verified: false,
          error: 'قاعدة البيانات السحابية غير مفعّلة بعد على الخادم.'
        });
      }
      try {
        const rows = await sbFetch(
          cfg,
          `eval_records?verify_code=eq.${encodeURIComponent(verifyCode)}&select=id,teacher_name,subject,model_key,stage,workflow_status,verify_code,weighted_score,rating_band,version,approved_by,approved_at_hijri,updated_at&limit=1`
        );
        const settingsRows = await sbFetch(
          cfg,
          'eval_school_settings?id=eq.main&select=school_meta&limit=1'
        ).catch(() => []);
        const rec = Array.isArray(rows) ? rows[0] : null;
        if (!rec) {
          return res.status(404).json({
            ok: true,
            verified: false,
            error: 'لم يُعثر على وثيقة مسجلة بهذا الرمز الرقمي.'
          });
        }
        const schoolMeta = settingsRows?.[0]?.school_meta || {};
        return res.status(200).json({
          ok: true,
          verified: true,
          data: {
            verifyCode: rec.verify_code,
            schoolName: schoolMeta.schoolName || '',
            educationOffice: schoolMeta.educationOffice || '',
            academicYear: schoolMeta.academicYear || '1448هـ',
            teacherName: rec.teacher_name,
            subject: rec.subject,
            modelKey: rec.model_key,
            stage: rec.stage,
            weightedScore: Number(rec.weighted_score || 0),
            ratingBand: rec.rating_band,
            workflowStatus: rec.workflow_status,
            version: rec.version,
            approvedBy: rec.approved_by || '',
            approvedAtHijri: rec.approved_at_hijri || '',
            updatedAtHijri: getHijriDateString(new Date(rec.updated_at || Date.now()))
          }
        });
      } catch (err) {
        return res.status(502).json({ ok: false, verified: false, error: err.message });
      }
    }

    const budgetStatus=isConfigured?await openaiBudget.make((path,options)=>sbFetch(cfg,path,options)).status():null;
    return res.status(200).json({
      ok: true,
      proxyReached: true,
      version: CLOUD_VERSION,
      configured: isConfigured,
      openaiBudgetGuardReady:!!budgetStatus,
      openaiFallbackConfigured:fallback.configured()&&budgetStatus?.available===true,
      hasSupabaseUrl: Boolean(cfg.supabaseUrl),
      hasServiceKey: Boolean(cfg.serviceKey),
      hasRoleCodes: Object.values(roleCodes()).some(Boolean), roleAvailability:Object.fromEntries(Object.entries(roleCodes()).map(([role,code])=>[role,Boolean(code)]))
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      return res.status(400).json({ ok: false, error: 'صيغة الطلب غير صالحة (JSON).' });
    }
  }

  if (!isConfigured) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error: 'يرجى إضافة المتغيرين SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY في إعدادات Vercel ثم إعادة النشر.'
    });
  }

  const action = String(body.action || '').trim();

  // Teacher capability requires both the private QR token and separate access code.
  if(action==='read_teacher_report'){
    try{
      const id=String(body.recordId||'');
      if(!id||id.length>180||typeof body.token!=='string'||body.token.length!==43||typeof body.pin!=='string'||body.pin.length!==10)return res.status(404).json({ok:false,error:'الرابط أو رمز الدخول غير صالح.'});
      const row=(await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1'))?.[0];
      if(!reviewReport.access(row,cfg.sessionSecret,body.token,body.pin))return res.status(404).json({ok:false,error:'الرابط أو رمز الدخول غير صالح أو أُلغي الاعتماد.'});
      return res.status(200).json({ok:true,report:reviewReport.projection(row)});
    }catch{return res.status(503).json({ok:false,error:'تعذر فتح التقرير حاليًا.'});}
  }

  // Teacher portal uses the very same approved-report capability on EVERY request.
  if(['teacher_growth_read','teacher_growth_save','teacher_growth_file'].includes(action)){
    try{
      const id=String(body.recordId||'');
      if(!id||id.length>180||typeof body.token!=='string'||body.token.length!==43||typeof body.pin!=='string'||body.pin.length!==10)return res.status(404).json({ok:false,error:'الرابط أو رمز الدخول غير صالح.'});
      const row=(await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1'))?.[0];
      if(!reviewReport.access(row,cfg.sessionSecret,body.token,body.pin))return res.status(404).json({ok:false,error:'الرابط أو رمز الدخول غير صالح أو أُلغي الاعتماد.'});
      const teacher=getRecordTeacher(row),year=normalizeYear(row.record_json?.academicYear);
      const final=(await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(finalId(teacher,year))+'&select=id,record_json&limit=1'))?.[0];
      const archived=year!==normalizeYear(academicYear())||final?.record_json?.finalParentRecordId===row.id;
      if(action==='teacher_growth_read')return res.status(200).json({ok:true,progress:professionalDevelopment.teacherProjection(row,archived)});
      if(action==='teacher_growth_file'){
        const file=professionalDevelopment.findFile(row,body.criterionId,body.fileId);
        return res.status(200).json({ok:true,file:await growthFiles.download(cfg,row.id,file.planKey,body.criterionId,file.meta)});
      }
      if(archived)return res.status(409).json({ok:false,error:'انتهت فترة متابعة هذا السجل؛ العرض متاح للقراءة فقط.'});
      const file=body.file?growthFiles.parseFile(body.file):null;
      const next=professionalDevelopment.teacherUpdate(row,body,file?.meta);
      if(file)await growthFiles.upload(cfg,row.id,next.planKey,body.criterionId,file);
      const version=Number(row.version)+1,record={...row.record_json,professionalProgress:next,version};
      const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.approved',{method:'PATCH',prefer:'return=representation',body:JSON.stringify({record_json:record,version})});
      if(!Array.isArray(saved)||saved.length!==1)return res.status(409).json({ok:false,error:'تغيرت المتابعة أثناء الحفظ؛ حدّثها وأعد المحاولة.'});
      return res.status(200).json({ok:true,progress:professionalDevelopment.teacherProjection({...row,record_json:record},false)});
    }catch(e){return res.status(e.status&&e.status>=400&&e.status<600?e.status:503).json({ok:false,error:e.status&&e.status<500?e.message:'تعذر إتمام عملية المتابعة حاليًا.'});}
  }

  // 2. تسجيل الدخول بحسب الدور (مدير المدرسة / وكيل الشؤون التعليمية / وكيل شؤون الطلاب)
  if (action === 'login') {
    const requestedRole = String(body.role || 'vice_principal').trim();
    const displayName = String(body.displayName || '').trim() || ROLE_LABELS[requestedRole] || 'عضو القيادة';
    const passcode = String(body.passcode || '').trim();

    if (!Object.hasOwn(ROLE_LABELS,requestedRole)) {
      return res.status(400).json({ ok: false, error: 'الدور الوظيفي المحدد غير صالح.' });
    }
    if (!passcode) {
      return res.status(400).json({ ok: false, error: 'يرجى إدخال رمز الدخول الخاص بالدور.' });
    }

    const configuredCode=roleCodes()[requestedRole];
    const valid=Boolean(configuredCode)&&safeEqual(passcode,configuredCode);

    if (!valid) {
      return res.status(401).json({
        ok: false,
        error: 'رمز الدخول غير صحيح لهذا الدور الوظيفي. راجع مدير النظام أو متغيرات Vercel.'
      });
    }

    const sessionPayload = {
      uid: `${requestedRole}_${crypto.createHash('sha256').update(displayName).digest('hex').slice(0, 8)}`,
      role: requestedRole,
      roleLabel: ROLE_LABELS[requestedRole],
      name: displayName,
      iat: Date.now(),
      exp: Date.now() + SESSION_TTL_MS
    };

    const token = signSessionToken(sessionPayload, cfg.sessionSecret);
    await writeAuditLog(cfg, {
      recordId: '',
      recordName: 'النظام السحابي',
      action: 'login',
      summary: `تسجيل دخول بصلاحية (${ROLE_LABELS[requestedRole]})`,
      changes: [],
      actorName: displayName,
      actorRole: requestedRole
    });

    return res.status(200).json({
      ok: true,
      token,
      user: sessionPayload
    });
  }

  // 3. التحقق من صحة الجلسة لجميع العمليات المحمية
  const authHeader = String(req.headers['authorization'] || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = bearerToken || String(req.headers['x-cloud-token'] || '').trim();
  const session = verifyRequestSession(req);

  if (!session) {
    return res.status(401).json({
      ok: false,
      requiresAuth: true,
      error: 'انتهت جلسة العمل السحابية أو لم يتم تسجيل الدخول بصلاحية (مدير / وكيل).'
    });
  }

  const isPrincipal = session.role === 'principal';

  try {
    if(action==='automatic_inventory_status'||action==='start_daily_inventory'){
      const snapshot=await specialtySnapshot(cfg,session.role),allowed=teacherScopeIds(snapshot,session.role);
      const query=(path,options)=>sbFetch(cfg,path,options);
      const report=await automaticEvidence.scan({query,snapshot,allowed,inspect:true});
      if(action==='automatic_inventory_status')return res.status(200).json({ok:true,...report,scopeSize:allowed.size,scheduleConfigured:!!process.env.CRON_SECRET});
      if(process.env.VERCEL_ENV!=='production')return res.status(503).json({ok:false,error:'تتاح الدورة اليومية في بيئة الإنتاج فقط.'});
      const queued=await automaticEvidence.scan({query,snapshot,allowed,role:session.role,send:(message,idempotencyKey)=>new QueueClient().send(durable.TOPIC,message,{idempotencyKey,retentionSeconds:259200})});
      return res.status(200).json({ok:true,...report,scopeSize:allowed.size,queued});
    }
    if(action==='run_background_advisory'){
      const snapshot=await specialtySnapshot(cfg,session.role);
      const stats=await background.runBackground({query:(path,options)=>sbFetch(cfg,path,options),snapshot,scope:teacherScopeIds(snapshot,session.role)});
      return res.status(200).json({ok:true,scheduleConfigured:!!process.env.CRON_SECRET,...stats});
    }
    if(action==='leadership_scope'){
      const snapshot=await specialtySnapshot(cfg,session.role),teachers=leadershipScope.directory(snapshot,session.role);
      return res.status(200).json({ok:true,all:isPrincipal,teacherIds:teachers.map(t=>t.id),teachers,academicYear:snapshot.year,source:'waed',checkedAt:new Date().toISOString()});
    }
    if(action==='save_teacher_specialties'){
      const snapshot=await specialtySnapshot(cfg,session.role);
      if(normalizeYear(body.academicYear)!==normalizeYear(snapshot.year))return res.status(409).json({ok:false,error:'تغير العام الدراسي؛ حدث القائمة.'});
      const results=await specialties.save((path,options)=>sbFetch(cfg,path,options),snapshot,session.role,body.updates,session);
      return res.status(200).json({ok:true,results});
    }
    if(['review_workspace','save_notification_baseline','save_review_appointment'].includes(action)){
      const snapshot=await specialtySnapshot(cfg,session.role),query=(path,options)=>sbFetch(cfg,path,options);
      if(action==='review_workspace')return res.status(200).json({ok:true,...await reviewWorkspace.load(query,snapshot,session)});
      if(action==='save_notification_baseline')return res.status(200).json({ok:true,notice:await reviewWorkspace.saveNotice(query,snapshot,session,body)});
      const rows=await query('eval_records?select=id,stage,model_key,workflow_status,rating_band,version,record_json&order=updated_at.desc&limit=500');
      if(!Array.isArray(rows)||rows.length>=500)throw Object.assign(Error('تعذر التحقق من حالة المراجعات.'),{status:503});
      const teachers=leadershipDataset(snapshot,session.role,rows,'midyear').teachers;
      return res.status(200).json({ok:true,schedule:await reviewWorkspace.saveSchedule(query,snapshot,session,body,teachers)});
    }
    if(['weekly_followup','record_weekly_followup'].includes(action)){
      const snapshot=await specialtySnapshot(cfg,session.role),query=(path,options)=>sbFetch(cfg,path,options);
      return res.status(200).json({ok:true,...await (action==='weekly_followup'?weeklyFollowup.load(query,snapshot,session):weeklyFollowup.save(query,snapshot,session,body))});
    }
    if(['professional_learning','save_professional_learning'].includes(action)){
      const snapshot=await specialtySnapshot(cfg,session.role),query=(path,options)=>sbFetch(cfg,path,options);
      if(action==='professional_learning')return res.status(200).json({ok:true,...await learning.load(query,snapshot,session)});
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      let teachers=[];
      if(body.op==='create'&&(body.source==='approved'||body.mentor)){
        const rows=await query('eval_records?stage=eq.midyear&select=id,stage,model_key,workflow_status,record_json&limit=500');
        if(!Array.isArray(rows)||rows.length>=500)throw Object.assign(Error('تعذرت قراءة الخطط المحفوظة كاملة.'),{status:503});
        teachers=professionalDevelopment.dashboard(snapshot,session.role,rows,today);
      }
      return res.status(200).json({ok:true,...await learning.save(query,snapshot,session,body,teachers)});
    }
    if(action==='teacher_professional_history'){
      const snapshot=await specialtySnapshot(cfg,session.role);
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const history=await teacherHistory.load((path,options)=>sbFetch(cfg,path,options),snapshot,session.role,String(body.teacherId||''),today);
      return res.status(200).json({ok:true,...history});
    }
    if(action==='review_starters'){
      const begin=Date.now();
      const year=normalizeYear(academicYear());
      const target=isPrincipal&&typeof body.teacherId==='string'&&/^[a-f0-9-]{36}$/i.test(body.teacherId)?body.teacherId:'';
      const bridge=String(process.env.WAED_BRIDGE_URL||'').trim(),key=String(process.env.WAED_SYNC_SECRET||'').trim();
      const issue=async(teacher,previewPath)=>{
        const started=Date.now();
        const response=await fetch(bridge,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':key},body:JSON.stringify({action:'get_teacher_evidence',teacherId:teacher,teacher_id:teacher,academicYear:academicYear(),previewPath}),signal:AbortSignal.timeout(15000)});
        const issueMs=Date.now()-started;
        return {data:response.ok?await response.json():null,issueMs};
      };
      // The hint never selects a file for delivery. The live record and role remain authoritative.
      const hint=target&&body.light===true&&typeof body.pathHint==='string'&&body.pathHint.length<=2048?body.pathHint:'';
      const pending=hint&&bridge&&key?issue(target,hint).catch(()=>null):null;
      // Fetch a possible derivative in parallel. It can only be used if both
      // identifiers equal those recomputed from the authoritative DB rows.
      const guess=body.imageHint;
      const early=hint&&guess&&typeof guess.id==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(guess.id)&&/^[0-9a-f]{64}$/.test(guess.digest)?{
        id:guess.id,key:crypto.createHash('sha256').update(JSON.stringify([target,year,'/storage/v1/object/sign/teacher-review-evidence/'+hint,guess.digest])).digest('hex')
      }:null;
      const imageFor=(id,key)=>sbFetch(cfg,'eval_review_images?select=image&record_id=eq.'+encodeURIComponent(id)+'&source_key=eq.'+key).then(rows=>rows[0]?.image).catch(()=>null);
      const earlyImage=early?imageFor(early.id,early.key):null;
      const roster=readRoster().catch(()=>null);
      let rosterMs;roster.then(()=>{rosterMs=Date.now()-begin});
      const [snapshot,rows,history]=await Promise.all([
        target?{year:academicYear()}:roster,
        sbFetch(cfg,'eval_records?stage=eq.midyear'+(target?'&record_json->>waedTeacherId=eq.'+target:'')+'&select=id,stage,model_key,workflow_status,version,record_json&limit=500'),
        sbFetch(cfg,'eval_evidence_history?year_key=eq.'+encodeURIComponent(year)+(target?'&teacher_id=eq.'+target:'')+'&select=record_id,teacher_id,captured_at,archived,storage_matches,record_version&order=record_version.desc&limit=500')
      ]);

      const dbMs=Date.now()-begin;
      if(!snapshot||!bridge||!key||!year||normalizeYear(snapshot.year)!==year||rows.length>=500||history.length>=500)return res.json({ok:true,starters:[]});
      const origin=new URL(bridge).origin,allowed=target?new Set([target]):teacherScopeIds(snapshot,session.role),jobs=[];
      for(const row of rows){
        const teacher=getRecordTeacher(row);
        if(body.teacherId&&body.teacherId!==teacher)continue;
        if(!allowed.has(teacher)||!draftSync.canEdit(row)||normalizeYear(row.record_json.academicYear)!==year)continue;
        if(rows.filter(r=>getRecordTeacher(r)===teacher&&(!normalizeYear(r.record_json.academicYear)||normalizeYear(r.record_json.academicYear)===year)).length!==1)continue;
        const selected=history.filter(h=>h.record_id===row.id&&h.teacher_id===teacher&&h.record_version<row.version);
        const entries=archiveEntries(selected,row,teacher);
        const queue=entries.flatMap(e=>e.readings).filter(x=>x.cid);
        if(!queue.length)continue;
        jobs.push((async()=>{
          const first=body.reading?queue.find(x=>x.cid===body.reading.cid&&x.digest===body.reading.digest&&x.version===body.reading.version):queue[0];
          if(!first)return null;
          const path=first.preview.sourceUrl;
          const grantKey=crypto.createHash('sha256').update(JSON.stringify([token,origin,session.role,teacher,year,row.id,row.version,first.cid,first.digest,path])).digest('hex');
          const meta={teacher,recordId:row.id,year:snapshot.year,version:row.version,count:queue.length,first};
          const forceNew=body.freshGrant===true&&isPrincipal;
          const prior=!body.light&&!target&&!forceNew&&reviewLinks.get(grantKey);
          if(prior&&prior.until>Date.now()&&leadershipScope.verifyFileGrant(prior.url,teacher,session.role,prior.grant)){
            return {...meta,url:prior.url,reusedGrant:true};
          }
          const object=url=>{try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&u.origin===origin&&u.pathname.startsWith('/storage/v1/object/sign/teacher-review-evidence/')?decodeURIComponent(u.pathname):null}catch{return null}};
          const canonical=object(path);
          if(!canonical)return null;
          const previewPath=canonical.slice('/storage/v1/object/sign/teacher-review-evidence/'.length);
          if(!previewPath||previewPath.length>2048)return null;
          const source_key=crypto.createHash('sha256').update(JSON.stringify([teacher,year,canonical,first.digest])).digest('hex');
          const hit=early?.id===row.id&&early?.key===source_key;
          const saved=body.light===true?(hit?earlyImage:imageFor(row.id,source_key)):null;
          const result=pending&&hint===previewPath?await pending:await issue(teacher,previewPath);
          if(!result?.data)return null;
          const {data,issueMs}=result;
          if(data.ok===false||data.error||data.success===false||String(data.teacher?.id)!==teacher||!Array.isArray(data.items)||data.academicYear!=null&&normalizeYear(data.academicYear)!==year)return null;
          const links=data.items.flatMap(i=>Array.isArray(i.files)?i.files:[]).map(f=>f.signedUrl||f.sourceUrl||f.url).filter(url=>object(url)&&object(url)===object(path));
          if(links.length!==1)return null;
          const url=links[0],grant=leadershipScope.fileGrant(url,teacher,session.role);
          if(!leadershipScope.verifyFileGrant(url,teacher,session.role,grant))return null;
          if(!body.light){
          for(const [k,v] of reviewLinks)if(v.until<=Date.now())reviewLinks.delete(k);
          if(reviewLinks.size>=40)reviewLinks.delete(reviewLinks.keys().next().value);
          reviewLinks.set(grantKey,{until:Date.now()+180000,url,grant});
          }
          const previous=await saved;
          const imageMs=Date.now()-begin;
          let fileMs;
          const rendering=body.light===true?makeReviewPreview(url,first.digest,previous,data.previewOnly===true?data.storageTag:null).catch(()=>null).finally(()=>{fileMs=Date.now()-begin-imageMs}):null;
          if(target){
            const live=await roster;
            if(!live||normalizeYear(live.year)!==year||!teacherScopeIds(live,session.role).has(teacher))return null;
          }
          const light=await rendering;
          if(light?.base64&&light!==previous)await sbFetch(cfg,'eval_review_images',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({record_id:row.id,source_key,image:light})}).catch(()=>null);
          if(light?.changed)return null;
          return {...meta,url,light,stats:forceNew?[dbMs,rosterMs,imageMs,fileMs,Date.now()-begin,hit?1:0]:null,single:data.previewOnly===true,issueMs};
        })().catch(()=>null));
        if(jobs.length===4)break;
      }
      res.setHeader?.('Cache-Control','private, no-store');
      return res.json({ok:true,starters:(await Promise.all(jobs)).filter(Boolean)});
    }
    if(action==='home_overview'){
      const snapshot=await specialtySnapshot(cfg,session.role);
      const query=(path,options={})=>sbFetch(cfg,path,{...options,signal:AbortSignal.timeout(path.startsWith('eval_records')?20000:12000)});
      const overview=await homeOverview.load(query,snapshot,session);
      try{
        const rows=await query('eval_records?stage=eq.midyear&select=id,stage,model_key,workflow_status,version,record_json&limit=500');
        const histories=await query('eval_evidence_history?year_key=eq.'+normalizeYear(snapshot.year)+'&select=record_id,teacher_id,captured_at,archived,storage_matches,record_version&order=record_version.desc&limit=500');
        if(rows.length<500)for(const t of overview.leadership.teachers){
          const matches=rows.filter(row=>getRecordTeacher(row)===t.id&&normalizeYear(row.record_json.academicYear)===normalizeYear(snapshot.year));
          if(matches.length!==1||!teacherScopeIds(snapshot,session.role).has(t.id))continue;
          const row=matches[0];
          t.reviewFirst=automaticEvidence.reviewPriority(row,snapshot,session.role);
          if(draftSync.canEdit(row)){
            t.reviewLegacy=0;
            const selected=histories.filter(h=>h.record_id===row.id&&h.teacher_id===t.id&&h.record_version<row.version);
            for(const h of selected){
              for(const [cid,notes] of Object.entries(h.storage_matches||{}))for(const i of Object.keys(notes)){
                if(automaticEvidence.legacyMatch(row.record_json,h,cid,Number(i)).canReview)t.reviewLegacy++;
              }
            }
            if(t.reviewLegacy&&histories.length<500&&rows.filter(r=>getRecordTeacher(r)===t.id&&(!normalizeYear(r.record_json.academicYear)||normalizeYear(r.record_json.academicYear)===normalizeYear(snapshot.year))).length===1){
              t.reviewArchive={recordId:row.id,version:row.version,entries:archiveEntries(selected,row,t.id)};
            }
          }
        }
      }catch(_){overview.leadership.reviewUnavailable=true;}
      return res.status(200).json({ok:true,...overview});
    }
    if(action==='leadership_dashboard'){
      const stage=body.stage==='final'?'final':'midyear';
      const snapshot=await specialtySnapshot(cfg,session.role);
      const rows=await sbFetch(cfg,'eval_records?select=id,stage,model_key,workflow_status,rating_band,version,record_json&order=updated_at.desc&limit=500');
      if(!Array.isArray(rows)||rows.length>=500)return res.status(503).json({ok:false,error:'عدد السجلات أكبر من حد القراءة الآمنة؛ يلزم تحديث آلية التحميل.'});
      const dataset=leadershipDataset(snapshot,session.role,rows,stage);
      if(isPrincipal&&stage==='midyear'&&body.includeComparison===true){
        const selected=new Map(dataset.teachers.filter(t=>t.inventoryRecordId).map(t=>[t.inventoryRecordId,t.id]));
        const records=rows.filter(row=>selected.has(row.id)&&selected.get(row.id)===row.record_json?.waedTeacherId&&row.id===row.record_json?.id&&reviewReport.isMid(row)&&row.model_key==='teacher'&&['draft','returned'].includes(row.workflow_status)).map(row=>({...row.record_json,modelKey:row.model_key,stage:row.stage,workflowStatus:row.workflow_status,version:row.version}));
        res.setHeader('Cache-Control','private, no-store');
        if(Buffer.byteLength(JSON.stringify(records))<1800000)dataset.comparisonRecords=records;
      }
      if(body.includeGovernance===true){
        try{
          const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
          const quality=governance.build(dataset,rows,today);
          dataset.governance={stage,quality:quality.quality,audit:body.includeAudit===false?{status:'not_requested',events:[]}:await governance.audit((path)=>sbFetch(cfg,path,{signal:AbortSignal.timeout(12000)}),quality.auditIds)};
        }catch{dataset.governance={status:'unavailable'};}
      }
      if(body.includeFairness===true){
        try{dataset.fairness=fairnessAudit.build(dataset,rows);}catch{dataset.fairness={status:'unavailable'};}
      }
      if(body.includeExecutive===true){
        const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
        dataset.executive={asOf:today,growth:{status:'not_applicable'},schedule:{status:'not_applicable'}};
        if(stage==='midyear'){
          try{dataset.executive.growth={status:'ready',teachers:professionalDevelopment.dashboard(snapshot,session.role,rows,today).map(t=>({teacherId:t.teacherId,status:t.status,recordId:t.recordId,signals:t.signals,measurement:t.measurement,measurementDue:t.measurementDue,done:t.done,total:t.total,overdue:t.overdue,supportRequests:t.supportRequests,followup:t.followup}))};}
          catch{dataset.executive.growth={status:'unavailable'};}
          try{const w=await reviewWorkspace.load(path=>sbFetch(cfg,path,{signal:AbortSignal.timeout(12000)}),snapshot,session);dataset.executive.schedule={status:'ready',rows:w.schedule.rows};}
          catch{dataset.executive.schedule={status:'unavailable'};}
        }
      }
      if(dataset.comparisonRecords&&Buffer.byteLength(JSON.stringify(dataset))>3900000)delete dataset.comparisonRecords;
      return res.status(200).json({ok:true,...dataset});
    }
    // Deputies never receive or modify records outside their current verified assignment.
    // Principal remains able to reconcile legacy unlinked records.
    let scope=null;
    if(!isPrincipal&&['pull_all','upsert_record','change_status','delete_record','list_audit_logs','start_final_record','sync_advisory','enqueue_advisory','preview_openai_advisory','preview_openai_visual','run_openai_visual','save_review_session','teacher_report_link','review_report_state','sync_draft_scores','confirm_partial_execution'].includes(action))scope=teacherScopeIds(await readRoster(),session.role);
    const inScope=row=>!scope||scope.has(getRecordTeacher(row));
    const getRow=async id=>(await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(id)+'&select=*&limit=1'))?.[0]||null;
    async function parentIsArchived(row){
      const teacher=getRecordTeacher(row),year=normalizeYear(row?.record_json?.academicYear);
      if(!teacher||!year||row.stage==='final')return false;
      const final=await getRow(finalId(teacher,year));
      return final?.record_json?.finalParentRecordId===row.id;
    }
    if(['sync_current_waed','waed_reading_history','accept_legacy_reading'].includes(action)){
      const snapshot=await readRoster(),teacher=String(body.teacherId||''),year=normalizeYear(snapshot.year);
      assertTeacherScope(teacherScopeIds(snapshot,session.role),teacher);
      const fail=error=>res.status(409).json({ok:false,error});
      if(!year||year!==normalizeYear(body.academicYear))return fail('حدّث العام الدراسي.');
      const query=(p,o)=>sbFetch(cfg,p,o);
      const peers=await query('eval_records?stage=eq.midyear&record_json->>waedTeacherId=eq.'+encodeURIComponent(teacher)+'&select=id,stage,model_key,workflow_status,version,updated_at,record_json&limit=500');
      const candidates=peers.filter(x=>!normalizeYear(x.record_json?.academicYear)||normalizeYear(x.record_json.academicYear)===year);
      const row=candidates[0];
      if(peers.length>=500||candidates.length!==1||row.id!==body.recordId||getRecordTeacher(row)!==teacher||normalizeYear(row.record_json.academicYear)!==year)return fail('تعذر تحديد مسودة واحدة مطابقة للمعلم والعام.');
      if(action==='waed_reading_history'){
        const start=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
        const history=await query('eval_evidence_history?record_id=eq.'+encodeURIComponent(row.id)+'&teacher_id=eq.'+encodeURIComponent(teacher)+'&year_key=eq.'+encodeURIComponent(year)+'&record_version=lt.'+row.version+'&order=record_version.desc&select=captured_at,record_version,archived,storage_matches&limit=6&offset='+start);
        const entries=archiveEntries(history.slice(0,5),row,teacher);
        return res.json({ok:true,entries,more:history.length>5});
      }
      if(process.env.VERCEL_ENV!=='production'||await parentIsArchived(row))return fail('السجل مؤرشف أو خارج بيئة التشغيل.');
      if(action==='accept_legacy_reading'){
        if(body.confirm!==true||body.version!==row.version||!Number.isSafeInteger(body.archive)||body.archive>=row.version||!draftSync.canEdit(row))return fail('حدّث المسودة وتحقق من القراءة أولًا.');
        const [h]=await query('eval_evidence_history?record_id=eq.'+encodeURIComponent(row.id)+'&teacher_id=eq.'+encodeURIComponent(teacher)+'&year_key=eq.'+year+'&record_version=eq.'+body.archive+'&select=record_version,archived,storage_matches&limit=1');
        const next=h&&automaticEvidence.acceptLegacy(row.record_json,h,body.cid,body.i,body.digest,session.name);
        if(!next)return fail('لم تعد المطابقة صالحة للتحقق.');
        const check=await automaticEvidence.synchronize({row,snapshot,query,role:session.role,receipt:[]});
        if(check.state!=='unchanged')return fail('تغيّر السجل أو الشواهد. حدّث الصفحة وأعد التحقق.');
        const saved=await durable.patchRecord(query,row,next);
        if(!saved)return fail('تغيّر السجل. أعد فتحه.');
        await writeAuditLog(cfg,{recordId:row.id,recordName:row.teacher_name,action:'accept_legacy_reading',summary:'تحقق المقوّم من قراءة مؤرشفة وربطها بالشاهد دون اعتماد درجة',actorName:session.name,actorRole:session.role});
        return res.json({ok:true,version:saved.version,analysis:next.aiAnalyses[body.cid]});
      }
      if(body.version>row.version)return fail('توجد تغييرات محلية أحدث. راجع المزامنة أولًا.');
      const result=await automaticEvidence.synchronize({row,snapshot,query,role:session.role});
      if(!result.record)return fail('تعذرت المزامنة الآمنة. تحقق من حالة المسودة والمرفقات المحلية.');
      const r=result.record;
      return res.json({ok:true,version:result.version,previousVersion:row.version,attachments:r.attachments,aiAnalyses:r.aiAnalyses,unmatchedEvidence:r.unmatchedEvidence||[],waedReferenceSnapshot:r.waedReferenceSnapshot,waedSync:r.waedSync,advisoryConfirmations:r.advisoryConfirmations||{},state:result.state});
    }
    // Independent execution tracking. Read the current verified scope, and write only
    // professionalProgress metadata on the valid approved plan, using optimistic concurrency.
    if(['professional_progress','save_professional_progress','professional_dashboard','review_teacher_growth','professional_progress_file','save_professional_measurement'].includes(action)){
      const snapshot=await specialtySnapshot(cfg,session.role),allowed=teacherScopeIds(snapshot,session.role);
      const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      if(action==='professional_dashboard'){
        const rows=await sbFetch(cfg,'eval_records?stage=eq.midyear&select=id,stage,model_key,workflow_status,record_json&limit=500');
        if(!Array.isArray(rows)||rows.length>=500)return res.status(503).json({ok:false,error:'تعذرت قراءة قائمة الخطط كاملة.'});
        return res.status(200).json({ok:true,academicYear:snapshot.year,asOf:today,scope:session.role,teachers:professionalDevelopment.dashboard(snapshot,session.role,rows,today)});
      }
      const row=await getRow(String(body.recordId||''));
      if(!row||!reviewReport.isMid(row))return res.status(404).json({ok:false,error:'سجل المراجعة غير موجود.'});
      assertTeacherScope(allowed,getRecordTeacher(row));
      if(normalizeYear(row.record_json?.academicYear)!==normalizeYear(snapshot.year))return res.status(409).json({ok:false,error:'السجل ليس من العام الحالي.'});
      const progress=professionalDevelopment.state(row),archived=await parentIsArchived(row);
      if(action==='professional_progress')return res.status(200).json({ok:true,progress,summary:professionalDevelopment.summary(row,today),archived});
      if(action==='professional_progress_file'){
        const f=professionalDevelopment.findFile(row,body.criterionId,body.fileId);
        return res.status(200).json({ok:true,file:await growthFiles.download(cfg,row.id,f.planKey,body.criterionId,f.meta)});
      }
      if(archived)return res.status(409).json({ok:false,error:'السجل التاريخي للمتابعة للقراءة فقط.'});
      const next=action==='review_teacher_growth'?professionalDevelopment.reviewSubmission(row,body,session):action==='save_professional_measurement'?professionalDevelopment.saveMeasurement(row,body,session):professionalDevelopment.update(row,body,session),version=Number(row.version)+1;
      const record={...row.record_json,professionalProgress:next,version};
      const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.approved',{method:'PATCH',prefer:'return=representation',body:JSON.stringify({record_json:record,version})});
      if(!Array.isArray(saved)||saved.length!==1)return res.status(409).json({ok:false,error:'تغيرت نسخة السجل؛ أعد تحميل المتابعة.'});
      const updated={...row,record_json:record,version};
      return res.status(200).json({ok:true,progress:professionalDevelopment.state(updated),summary:professionalDevelopment.summary(updated,today),archived:false});
    }
    // Only existing editable teacher drafts: merge manual grades, never approve or re-read evidence.
    if(action==='append_waed_inventory'){
      const snapshot=await specialtySnapshot(cfg,session.role),id=String(body.teacherId||''),year=normalizeYear(snapshot.year);
      assertTeacherScope(teacherScopeIds(snapshot,session.role),id);
      const fail=message=>res.status(409).json({ok:false,error:message});
      if(!year||year!==normalizeYear(body.academicYear))return fail('حدّث العام الدراسي.');
      const peers=await sbFetch(cfg,'eval_records?stage=eq.midyear&record_json->>waedTeacherId=eq.'+encodeURIComponent(id)+'&select=id,stage,model_key,workflow_status,version,record_json&limit=500');
      const candidates=Array.isArray(peers)?peers.filter(x=>!normalizeYear(x.record_json?.academicYear)||normalizeYear(x.record_json.academicYear)===year):[];
      if(candidates.length!==1||peers.length>=500)return fail('تعذرت مطابقة سجل واحد للمعلم والعام.');
      const row=candidates[0],r=row.record_json;
      if(row.id!==body.recordId||getRecordTeacher(row)!==id||normalizeYear(r.academicYear)!==year||!draftSync.canEdit(row)||durable.active(r.advisoryQueue)||await parentIsArchived(row))return fail('السجل غير مؤهل للإضافة أو مقفل.');
      if(r.autoEvidence?.state==='reading'&&Date.now()-Date.parse(r.autoEvidence.at)<120000)return fail('التحليل التلقائي جارٍ.');
      if(!Number.isInteger(row.version)||row.version!==body.version)return fail('تغير إصدار السجل. اجلب النسخة السحابية أولًا.');
      const bridge=String(process.env.WAED_BRIDGE_URL||'').trim(),key=String(process.env.WAED_SYNC_SECRET||'').trim();
      if(!bridge||!key)return fail('تعذر الاتصال بواعد.');
      const response=await fetch(bridge,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':key},body:JSON.stringify({action:'get_teacher_evidence',teacherId:id,teacher_id:id,academicYear:snapshot.year}),signal:AbortSignal.timeout(32000)});
      const data=await response.json().catch(()=>null);
      // The official midyear query filters by the requested school year but
      // does not echo it. Require the verified roster year and the exact same
      // manifest as the separate year-scoped progress request.
      if(!response.ok||data?.ok!==true||!Array.isArray(data.items))return fail('تعذر استرجاع قائمة الشواهد من واعد.');
      if(snapshot.year!==academicYear()||body.academicYear!==snapshot.year||(data.academicYear!=null&&normalizeYear(data.academicYear)!==year))return fail('عام الشواهد لا يطابق التوزيع الحالي.');
      const groups=Object.create(null);
      const live=waedProgress.summarize(id,data,snapshot.year,body.expected,new URL(bridge).origin,groups);
      if(!live.inventory||live.limited||!Number.isInteger(body.expected)||live.fileCount+live.referenceCount!==body.expected||leadershipScope.CRITERIA.some(([cid])=>live.inventory[cid]!==body.inventory?.[cid]))return fail('تغيّرت قائمة واعد أو لم تكتمل. حدّث المتابعة.');
      const {next,changes,blocked}=waedInventory.append(r,groups,new URL(bridge).origin);
      if(!Object.keys(changes).length)return fail('لم تثبت إضافة آمنة. قد يكون الملف مستبدلًا أو تغيّر تصنيفه.');
      const version=row.version+1;next.version=version;
      const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.'+row.workflow_status,{method:'PATCH',prefer:'return=representation',body:JSON.stringify({version,record_json:next,last_modified_by:session.name,last_modified_role:session.role})});
      if(!Array.isArray(saved)||saved.length!==1)return fail('تغيرت نسخة السجل أثناء المطابقة. أعد التحديث.');
      await writeAuditLog(cfg,{recordId:row.id,recordName:r.name,action:'append_waed_inventory',summary:'إضافة بيانات المرفقات الجديدة من واعد دون قراءة أو تعديل درجات',changes:Object.entries(changes).map(([field,add])=>({field,from:r.attachments?.[field]?.length||0,to:next.attachments[field].length})),actorName:session.name,actorRole:session.role});
      return res.status(200).json({ok:true,version,changes,blocked});
    }
    if(action==='sync_draft_scores'){
      const row=await getRow(String(body.recordId||''));
      if(!row)return res.status(404).json({ok:false,error:'احفظ المسودة السحابية أولًا.'});
      if(scope)assertTeacherScope(scope,getRecordTeacher(row));
      const snapshot=await specialtySnapshot(cfg,session.role),allowed=leadershipScope.scopedRoster(snapshot,session.role),teacher=allowed.find(t=>t.id===getRecordTeacher(row));
      if(!teacher)return res.status(403).json({ok:false,error:'المعلم خارج نطاق الصلاحية.'});
      if(await parentIsArchived(row))return res.status(409).json({ok:false,error:'السجل مؤرشف.'});
      const result=draftSync.reconcile(row,body,teacher,snapshot.year);
      let version=Number(row.version||1);
      if(result.changed){
        version++;result.next.version=version;
        const rating=computeServerWeightedScore(result.next);
        const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.'+row.workflow_status,{method:'PATCH',prefer:'return=representation',body:JSON.stringify({version,record_json:result.next,teacher_name:result.next.name,subject:result.next.subject,weighted_score:rating.score,rating_band:rating.band,last_modified_by:session.name,last_modified_role:session.role})});
        if(!Array.isArray(saved)||saved.length!==1)return res.status(409).json({ok:false,error:'تغيّرت نسخة السجل؛ أعد المزامنة.'});
        await writeAuditLog(cfg,{recordId:row.id,recordName:row.teacher_name,action:'sync_draft_scores',summary:'مزامنة درجات المسودة والتخصص دون اعتماد',changes:result.changedIds.map(id=>({field:id,from:row.record_json?.scores?.[id]??null,to:result.next.scores[id]})),actorName:session.name,actorRole:session.role});
      }
      return res.status(200).json({ok:true,version,scores:result.next.scores,name:result.next.name,subject:result.next.subject,subjectSource:result.subjectSource,changed:result.changedIds.length,conflicts:result.conflicts,workflowStatus:row.workflow_status});
    }
    if(action==='comparison_records'){
      if(!isPrincipal)return res.status(403).json({ok:false,error:'للمدير فقط'});
      const ids=body.recordIds;
      if(!Array.isArray(ids)||!ids.length||ids.length>24||ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id)))return res.status(400).json({ok:false,error:'معرفات غير صالحة'});
      res.setHeader('Cache-Control','private, no-store');
      if(body.versionsOnly===true){
        const versions=await sbFetch(cfg,'eval_records?select=id,version,workflow_status&stage=eq.midyear&model_key=eq.teacher&workflow_status=in.(draft,returned)&id=in.('+ids.join(',')+')&limit=24');
        return res.status(200).json({ok:true,versions});
      }
      const rows=await sbFetch(cfg,'eval_records?select=id,stage,model_key,workflow_status,version,record_json&stage=eq.midyear&model_key=eq.teacher&workflow_status=in.(draft,returned)&id=in.('+ids.join(',')+')&limit=24');
      const records=rows.filter(row=>ids.includes(row.id)&&row.id===row.record_json?.id&&reviewReport.isMid(row)&&['draft','returned'].includes(row.workflow_status)).map(row=>({...row.record_json,modelKey:row.model_key,stage:row.stage,workflowStatus:row.workflow_status,version:row.version}));
      if(Buffer.byteLength(JSON.stringify(records))>3900000)return res.status(413).json({ok:false});
      return res.status(200).json({ok:true,records});
    }
    if(['save_review_session','teacher_report_link','review_report_state'].includes(action)){
      const row=await getRow(String(body.recordId||''));
      if(!row||!reviewReport.isMid(row))return res.status(404).json({ok:false,error:'سجل المراجعة غير موجود.'});
      if(scope)assertTeacherScope(scope,getRecordTeacher(row));
      if(action==='review_report_state'&&body.fairnessOnly===true)return res.status(200).json({ok:true,fairnessCheck:fairnessGate.check(row)});
      if(action==='review_report_state')return res.status(200).json({ok:true,record:{...row.record_json,modelKey:row.model_key||'teacher',stage:row.stage||'midyear',workflowStatus:row.workflow_status,version:row.version},workflowStatus:row.workflow_status,version:row.version});
      if(action==='teacher_report_link'){
        const c=reviewReport.credentials(row,cfg.sessionSecret);
        if(!c)return res.status(409).json({ok:false,error:'لا يصدر الرابط إلا بعد المراجعة والاعتماد.'});
        const url='https://school-eval-lovat.vercel.app/teacher-report.html#'+encodeURIComponent(row.id)+'.'+c.token;
        return res.status(200).json({ok:true,url,pin:c.pin,qr:'data:image/svg+xml;base64,'+Buffer.from(qrSvg(url)).toString('base64')});
      }
      if(await parentIsArchived(row))return res.status(409).json({ok:false,error:'السجل مؤرشف.'});
      if(Number(body.expectedVersion)!==Number(row.version))return res.status(409).json({ok:false,error:'تغيّرت نسخة السحابة؛ اسحب السجل وأعد المراجعة.'});
      const reviewSession=reviewReport.prepare(row,body,session);
      const version=Number(row.version)+1,record={...row.record_json,reviewSession,version};delete record.teacherRelease;delete record.fairnessReview;
      const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.'+row.workflow_status,{method:'PATCH',prefer:'return=representation',body:JSON.stringify({version,record_json:record,last_modified_by:session.name,last_modified_role:session.role})});
      if(!saved?.length)return res.status(409).json({ok:false,error:'تغير السجل أثناء الحفظ.'});
      await writeAuditLog(cfg,{recordId:row.id,recordName:row.teacher_name,action:'review_session',summary:'توثيق جلسة المراجعة وخطة التطوير المتفق عليها',changes:[],actorName:session.name,actorRole:session.role});
      return res.status(200).json({ok:true,record,version});
    }
    if(action==='openai_budget_status'){
      const budget=await openaiBudget.make((path,options)=>sbFetch(cfg,path,options)).status();
      return res.status(200).json({ok:true,configured:fallback.configured(),budget});
    }
    if(action==='test_openai_fallback'){
      const budget=openaiBudget.make((path,options)=>sbFetch(cfg,path,options));
      if(!fallback.configured()||!(await budget.status())?.available)return res.status(409).json({ok:false,error:'المفتاح أو رصيد الميزانية غير متاح.'});
      const probe=await fallback.syntheticProbe({budget});
      if(!probe.ok)return res.status(502).json({ok:false,error:'لم ينجح الاختبار الاصطناعي؛ لم تُرسل بيانات معلمين.',providerStatus:probe.status});
      return res.status(200).json({ok:true,proof:fallback.issueProof(cfg.sessionSecret,session.role),usage:probe.usage});
    }
    if(action==='cancel_advisory_queue'){
      if(process.env.VERCEL_ENV!=='production')return res.status(503).json({ok:false,error:'تعمل قائمة التقدير في الإنتاج فقط.'});
      const stage=body.stage==='final'?'final':'midyear',snapshot=await readRoster(),allowed=teacherScopeIds(snapshot,session.role);
      const query=(path,options)=>sbFetch(cfg,path,options);
      const rows=await query('eval_records?stage=eq.'+stage+'&select=*&limit=500');
      if(!Array.isArray(rows)||rows.length>=500)return res.status(503).json({ok:false,error:'تعذر التحقق من جميع المهام.'});
      let cancelled=0;
      for(const row of rows){
        if(!allowed.has(getRecordTeacher(row))||!durable.permittedRow(row,snapshot.year)||!durable.active(row.record_json?.advisoryQueue)||await durable.archived(query,row,snapshot.year))continue;
        const r=row.record_json,q=r.advisoryQueue;
        if(await durable.patchRecord(query,row,{...r,advisoryQueue:{...q,state:'cancelled',updatedAt:new Date().toISOString()}}))cancelled++;
      }
      return res.status(200).json({ok:true,cancelled});
    }
    // Explicit evaluator attestation; never a provider call or official degree.
    if(action==='confirm_partial_execution'){
      const row=await getRow(String(body.recordId||''));
      if(!row)return res.status(404).json({ok:false,error:'احفظ سجل المعلم في السحابة أولًا.'});
      const snapshot=await readRoster();
      assertTeacherScope(teacherScopeIds(snapshot,session.role),getRecordTeacher(row));
      if(!durable.permittedRow(row,academicYear())||await parentIsArchived(row))return res.status(409).json({ok:false,error:'السجل مقفل أو غير مطابق للعام الحالي.'});
      const r=row.record_json;
      if(durable.active(r.advisoryQueue)||r.openaiVisualTrial?.state==='running'&&Date.now()-Date.parse(r.openaiVisualTrial.at)<90000)return res.status(409).json({ok:false,error:'انتظر انتهاء التقدير الجاري.'});
      const version=Number(row.version)+1;
      const next=advisoryEngine.preparePartialConfirmation(r,body,session,version);
      const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(row.id)+'&version=eq.'+row.version+'&workflow_status=eq.'+encodeURIComponent(row.workflow_status)+'&updated_at=eq.'+encodeURIComponent(row.updated_at),{method:'PATCH',prefer:'return=representation',body:JSON.stringify({record_json:{...next,version},version,last_modified_by:session.name,last_modified_role:session.role})});
      if(!Array.isArray(saved)||saved.length!==1)return res.status(409).json({ok:false,error:'تغيّر السجل؛ حدّث الصفحة وأعد التحقق.'});
      await writeAuditLog(cfg,{recordId:row.id,recordName:row.teacher_name,action:body.confirm?'confirm_partial_execution':'revoke_partial_execution',summary:body.confirm?'تحقق المقوّم من شروط المستوى الثالث لشاهد جزئي؛ استرشاد فقط':'إلغاء تحقق المقوّم من الشاهد الجزئي',changes:[{field:body.criterionId,from:body.confirm?null:'مؤكد',to:body.confirm?'مؤكد':null}],actorName:session.name,actorRole:session.role});
      return res.status(200).json({ok:true,record:saved[0].record_json});
    }
    // Original evidence is sent only after a single explicit, local privacy review.
    // A CAS reservation prevents duplicate paid attempts and races with other providers.
    if(action==='preview_openai_visual'||action==='run_openai_visual'){
      const row=await getRow(String(body.recordId||''));
      if(!row)return res.status(404).json({ok:false,error:'احفظ سجل المعلم في السحابة أولًا.'});
      const snapshot=await readRoster();
      assertTeacherScope(teacherScopeIds(snapshot,session.role),getRecordTeacher(row));
      if(!durable.permittedRow(row,academicYear())||await parentIsArchived(row))return res.status(409).json({ok:false,error:'السجل مقفل أو غير مطابق للعام الحالي.'});
      const r=row.record_json,query=(path,opts)=>sbFetch(cfg,path,opts),budget=openaiBudget.make(query);
      const budgetAvailable=(await budget.status())?.available===true;
      if(durable.active(r.advisoryQueue))return res.status(409).json({ok:false,error:'انتظر انتهاء التقدير الجاري.'});
      if(action==='preview_openai_visual')return res.status(200).json({ok:true,configured:false,attempt:r.openaiVisualTrial||null,candidates:visual.candidates(r)});
      return res.status(412).json({ok:false,error:'قراءة الملفات الخام عبر OpenAI غير مفعلة؛ البديل الدلالي يستخدم القراءات المنقحة المحفوظة فقط.'});
    }
    if(action==='sync_advisory'||action==='enqueue_advisory'||action==='preview_openai_advisory'){
      const enqueue=action==='enqueue_advisory',preview=action==='preview_openai_advisory',paid=enqueue&&typeof body.fallbackDigest==='string',second=(preview||paid)&&body.fallbackMode==='second-opinion';
      if((enqueue||preview)&&process.env.VERCEL_ENV!=='production')return res.status(503).json({ok:false,error:'تعمل قائمة التقدير في الإنتاج فقط.'});
      const incoming=advisorySync.cleanPayload(body.record,{allowPending:true});
      // Only the authenticated server can register jobs; client JSON never sets job metadata.
      let reviewed=null;
      const admit=async record=>{
        if(!enqueue&&!preview)return null;
        if(record.openaiVisualTrial?.state==='running'&&Date.now()-Date.parse(record.openaiVisualTrial.at)<90000)throw Object.assign(Error('القراءة البصرية جارية؛ انتظر انتهاءها.'),{status:409});
        const job=second?durable.makeSecondJob(record,session.role,incoming):durable.makeJob(record,session.role,incoming);
        if(!job){if(second&&durable.active(record.advisoryQueue))throw Object.assign(Error('انتظر انتهاء المهمة الحالية قبل طلب رأي ثانٍ.'),{status:409});return null;}
        if(!paid&&!preview)return job;
        if(job.state==='running'||job.paidAttempted)throw Object.assign(Error('المهمة جارية أو سبق إجراء محاولة احتياطية؛ لم يتغير شيء.'),{status:409});
        const snapshot=await readRoster();assertTeacherScope(teacherScopeIds(snapshot,session.role),incoming.waedTeacherId);
        const prepared=durable.previewFor(record,job,snapshot);
        if(!prepared||!fallback.select(prepared,Object.keys(job.sources)))throw Object.assign(Error('لا توجد مقاطع آمنة كافية أو تجاوز ملخص الشواهد حد التجربة.'),{status:409});
        const mode=second?'second-opinion':'fallback';
        const available=fallback.configured()&&(await openaiBudget.make((path,options)=>sbFetch(cfg,path,options)).status())?.available===true;
        if(preview){reviewed={digest:prepared.digest,text:prepared.preview,configured:available,reviewTicket:available?fallback.issueReviewTicket(cfg.sessionSecret,session.role,incoming.id,mode,prepared.digest):''};return null;}
        if(prepared.digest!==body.fallbackDigest)throw Object.assign(Error('تغيرت القراءات أو التنقيح؛ اعرض المقاطع مجددًا قبل الموافقة.'),{status:409});
        if(!available)throw Object.assign(Error('ربط OpenAI أو رصيد الميزانية غير متاح.'),{status:409});
        if(!fallback.verifyReviewTicket(body.reviewTicket,cfg.sessionSecret,session.role,incoming.id,mode,prepared.digest)&&!fallback.verifyProof(body.fallbackProof,cfg.sessionSecret,session.role))throw Object.assign(Error('انتهت صلاحية معاينة المقاطع؛ افتحها مجددًا ثم وافق على الإرسال.'),{status:409});
        return {...job,paidConsent:{digest:prepared.digest,keyTag:fallback.keyTag(cfg.sessionSecret),approvedAt:new Date().toISOString(),role:session.role},paidPending:second||durable.fallbackEligible(job.lastStatus),...(job.state==='waiting'?{nextAt:new Date().toISOString()}:{}),updatedAt:new Date().toISOString()};
      };
      const publish=async job=>{
        if(!job)return false;
        try{await new QueueClient().send(durable.TOPIC,{recordId:incoming.id,jobId:job.id},{idempotencyKey:job.id+(paid?'-pilot':''),retentionSeconds:259200});return true;}
        catch(_){console.warn('advisory-queue delivery not confirmed');return false;}
      };
      if(scope)assertTeacherScope(scope,incoming.waedTeacherId);
      else assertTeacherScope(teacherScopeIds(await readRoster(),session.role),incoming.waedTeacherId);
      const existing=await getRow(incoming.id);
      if(automaticEvidence.running(existing?.record_json))return res.status(409).json({ok:false,error:'التحليل التلقائي جارٍ؛ انتظر تحديث السجل.'});
      if(!incoming.academicYear&&incoming.stage==='midyear'){
        // Legacy local records may predate academicYear. Verify the current
        // Waed metadata by stable evidence IDs; never download or re-read files.
        const bridge=String(process.env.WAED_BRIDGE_URL||'').trim(),key=String(process.env.WAED_SYNC_SECRET||'').trim();
        if(bridge&&key){
          const metadata=await fetch(bridge,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':key},body:JSON.stringify({action:'get_teacher_evidence',academicYear:academicYear(),teacherId:incoming.waedTeacherId,teacher_id:incoming.waedTeacherId}),signal:AbortSignal.timeout(15000)});
          const data=await metadata.json().catch(()=>({}));
          if(metadata.ok&&advisorySync.confirmYearEvidence(incoming,data,academicYear()))incoming.academicYear=academicYear();
        }
      }
      const year=normalizeYear(incoming.academicYear);
      if(!year||year!==normalizeYear(academicYear()))return res.status(409).json({ok:false,error:'تعذر تثبيت العام الدراسي؛ لم تُرفع نتائج السجل.'});
      if(existing){
        if(!inScope(existing)||getRecordTeacher(existing)!==incoming.waedTeacherId)return res.status(403).json({ok:false,error:'السجل خارج الصلاحية.'});
        if(existing.stage!==incoming.stage||normalizeYear(existing.record_json?.academicYear)!==year||advisorySync.frozen({...existing.record_json,workflowStatus:existing.workflow_status})||await parentIsArchived(existing))return res.status(409).json({ok:false,error:'السجل مقفل أو المرحلة أو العام غير مطابق.'});
        if(enqueue||preview){
          if(!durable.permittedRow(existing,year))return res.status(409).json({ok:false,error:'السجل غير مؤهل للتقدير السحابي.'});
          const peers=await sbFetch(cfg,'eval_records?stage=eq.'+encodeURIComponent(existing.stage)+'&record_json->>waedTeacherId=eq.'+encodeURIComponent(incoming.waedTeacherId)+'&select=id,record_json&limit=500');
          if(!Array.isArray(peers)||peers.length>=500||peers.filter(r=>!normalizeYear(r.record_json?.academicYear)||normalizeYear(r.record_json?.academicYear)===year).length!==1)return res.status(409).json({ok:false,error:'توجد سجلات متكررة أو غير محددة العام؛ راجع الربط قبل الجدولة.'});
        }
        let baseRecord=existing.record_json||{},attachmentChanges=0;
        // For additions only, check the authorized Waed manifest before accepting
        // a changed inventory. No source bytes are fetched and no grades are sent.
        if(incoming.stage==='midyear'&&!durable.active(baseRecord.advisoryQueue)&&!baseRecord.reviewSession?.acknowledged&&Object.entries(incoming.attachments).some(([id,files])=>advisorySync.fileKey(baseRecord.attachments?.[id])!==advisorySync.fileKey(files))){
          const bridge=String(process.env.WAED_BRIDGE_URL||'').trim(),key=String(process.env.WAED_SYNC_SECRET||'').trim();
          if(bridge&&key)try{
            const response=await fetch(bridge,{method:'POST',headers:{'Content-Type':'application/json','x-sync-key':key},body:JSON.stringify({action:'get_teacher_evidence',academicYear:academicYear(),teacherId:incoming.waedTeacherId,teacher_id:incoming.waedTeacherId}),signal:AbortSignal.timeout(12000)});
            const data=await response.json().catch(()=>({}));
            if(response.ok){const verified=verifiedAppend.plan(baseRecord,incoming,data,academicYear());baseRecord=verified.next;attachmentChanges=verified.changed;}
          }catch(_){/* keep the old inventory; return the existing conflict */}
        }
        const merged=advisorySync.mergeAdvisory(baseRecord,incoming);merged.changed+=attachmentChanges;
        const job=merged.conflicts.length?null:await admit(merged.next),jobChanged=job&&JSON.stringify(job)!==JSON.stringify(existing.record_json?.advisoryQueue);
        if(jobChanged)merged.next.advisoryQueue=job;
        if(merged.changed||jobChanged){
          const version=Number(existing.version||1)+1;
          merged.next.version=version;
          const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(incoming.id)+'&version=eq.'+encodeURIComponent(existing.version||1)+'&workflow_status=eq.'+encodeURIComponent(existing.workflow_status)+'&updated_at=eq.'+encodeURIComponent(existing.updated_at),{method:'PATCH',body:JSON.stringify({record_json:merged.next,version,last_modified_by:session.name,last_modified_role:session.role})});
          if(!Array.isArray(saved)||saved.length!==1)return res.status(409).json({ok:false,error:'تغيّر السجل خلال المزامنة؛ أعد المحاولة.'});
        }
        const deliveryConfirmed=enqueue&&job?await publish(job):false;
        return res.status(200).json({ok:true,changed:merged.changed,conflicts:merged.conflicts,academicYear:incoming.academicYear,aiAnalyses:merged.next.aiAnalyses,...(enqueue?{advisoryQueue:merged.next.advisoryQueue||null,queued:!!job,deliveryConfirmed}: {}),...(preview?{preview:reviewed}: {})});
      }
      if(incoming.stage!=='midyear')return res.status(409).json({ok:false,error:'أنشئ سجل النهائي من المسار الرسمي قبل المزامنة.'});
      // No duplicate or cross-year records, and no official scores or signatures
      // are submitted by this endpoint. New records are advisory-only drafts.
      const candidates=await sbFetch(cfg,'eval_records?stage=eq.midyear&record_json->>waedTeacherId=eq.'+encodeURIComponent(incoming.waedTeacherId)+'&select=id,record_json&limit=500');
      if(!Array.isArray(candidates)||candidates.length>=500||candidates.some(r=>normalizeYear(r.record_json?.academicYear)===year||!normalizeYear(r.record_json?.academicYear)))return res.status(409).json({ok:false,error:'يوجد سجل سحابي للمعلم؛ اسحبه قبل المزامنة لتجنب التكرار.'});
      const verifyCode=generateVerifyCode();
      const rosterTeacher=leadershipScope.directory(await specialtySnapshot(cfg,session.role),session.role).find(t=>t.id===incoming.waedTeacherId);
      if(!rosterTeacher)return res.status(403).json({ok:false,error:'المعلم غير موجود في دليل واعد ضمن صلاحيتك.'});
      const record={...incoming,name:rosterTeacher.name,subject:rosterTeacher.subjectSource!=='missing'?rosterTeacher.subject:'',academicYear:academicYear(),modelKey:'teacher',scores:{},reportIdentity:{},reportSignatures:{},midyearBaselines:{},workflowStatus:'draft',verifyCode,version:1};
      const job=await admit(record);if(job)record.advisoryQueue=job;
      const saved=await sbFetch(cfg,'eval_records?on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:JSON.stringify({id:record.id,teacher_name:record.name,subject:record.subject,model_key:'teacher',stage:'midyear',workflow_status:'draft',verify_code:verifyCode,weighted_score:0,rating_band:'غير مقيم بعد',version:1,record_json:record,last_modified_by:session.name,last_modified_role:session.role})});
      if(!Array.isArray(saved)||saved.length!==1)return res.status(409).json({ok:false,error:'تعارض سجل سحابي؛ أعد المزامنة.'});
      const deliveryConfirmed=enqueue&&job?await publish(job):false;
      return res.status(200).json({ok:true,changed:Object.keys(record.aiAnalyses).length,conflicts:[],academicYear:record.academicYear,aiAnalyses:record.aiAnalyses,...(enqueue?{advisoryQueue:record.advisoryQueue||null,queued:!!job,deliveryConfirmed}: {}),...(preview?{preview:reviewed}: {})});
    }
    if(action==='start_final_record'){
      const parent=await getRow(String(body.parentRecordId||''));
      if(!parent)return res.status(404).json({ok:false,error:'احفظ سجل المراجعة في السحابة أولًا.'});
      const teacher=getRecordTeacher(parent);
      if(scope)assertTeacherScope(scope,teacher);
      if(parent.stage!=='midyear'||(parent.model_key||'teacher')!=='teacher'||normalizeYear(parent.record_json?.academicYear)!==normalizeYear(academicYear()))return res.status(409).json({ok:false,error:'اختر مراجعة نصف سنوية مرتبطة بالعام الحالي.'});
      const id=finalId(teacher,academicYear()),prior=await getRow(id);
      if(prior){
        if(getRecordTeacher(prior)!==teacher||prior.record_json?.finalParentRecordId!==parent.id)return res.status(409).json({ok:false,error:'يوجد سجل نهائي مختلف؛ راجع الربط قبل المتابعة.'});
        return res.status(200).json({ok:true,record:prior.record_json});
      }
      const archive=await readFinalWaed(teacher);
      const record=makeFinalRecord(parent,archive,academicYear());
      const verifyCode=generateVerifyCode();record.verifyCode=verifyCode;record.version=1;
      const existingFinals=await sbFetch(cfg,'eval_records?stage=eq.final&select=id,record_json&limit=500');
      if(!Array.isArray(existingFinals)||existingFinals.length>=500||existingFinals.some(r=>r.id!==id&&getRecordTeacher(r)===teacher&&normalizeYear(r.record_json?.academicYear)===normalizeYear(academicYear())))return res.status(409).json({ok:false,error:'يوجد سجل نهائي سابق أو تعذر التحقق من عدم التكرار.'});
      const rechecked=await getRow(parent.id);
      if(!rechecked||JSON.stringify(rechecked.record_json)!==JSON.stringify(parent.record_json)||rechecked.version!==parent.version)return res.status(409).json({ok:false,error:'تغيّرت المراجعة أثناء الانتقال؛ أعد فتح السجل بعد الحفظ.'});
      // Insert-only and deterministic id: two concurrent requests cannot overwrite a final record.
      await sbFetch(cfg,'eval_records?on_conflict=id',{method:'POST',prefer:'resolution=ignore-duplicates,return=representation',body:JSON.stringify({id,teacher_name:record.name,subject:record.subject,model_key:'teacher',stage:'final',workflow_status:'draft',verify_code:verifyCode,weighted_score:0,rating_band:'غير مقيم بعد',version:1,record_json:record,last_modified_by:session.name,last_modified_role:session.role})});
      const saved=await getRow(id);
      if(!saved||getRecordTeacher(saved)!==teacher||saved.record_json?.finalParentRecordId!==parent.id)return res.status(409).json({ok:false,error:'لم يتأكد إنشاء سجل نهائي مستقل.'});
      await writeAuditLog(cfg,{recordId:id,recordName:record.name,action:'start_final_record',summary:'إنشاء سجل نهائي مستقل مرتبط بأرشيف واعد؛ دون نسخ الدرجات أو التوقيعات.',actorName:session.name,actorRole:session.role});
      return res.status(200).json({ok:true,record:saved.record_json});
    }
    // 4. جلب جميع السجلات وإعدادات المدرسة
    if (action === 'pull_all') {
      const [recordsRows, settingsRows, auditRows] = await Promise.all([
        sbFetch(cfg, 'eval_records?select=*&order=updated_at.desc&limit=500'),
        sbFetch(cfg, 'eval_school_settings?id=eq.main&select=*&limit=1'),
        sbFetch(cfg, 'eval_audit_logs?select=*&order=created_at.desc&limit=200')
      ]);

      const records = (Array.isArray(recordsRows) ? recordsRows : []).filter(inScope).map(row => ({
        ...(row.record_json || {}),
        id: row.id,
        name: row.teacher_name,
        subject: row.subject,
        modelKey: row.model_key,
        stage: row.stage,
        workflowStatus: row.workflow_status,
        verifyCode: row.verify_code || row.record_json?.verifyCode || '',
        version: row.version || 1,
        submittedBy: row.submitted_by || '',
        submittedAt: row.submitted_at || '',
        approvedBy: row.approved_by || '',
        approvedAt: row.approved_at || '',
        approvedAtHijri: row.approved_at_hijri || '',
        reviewNote: row.review_note || '',
        lastModifiedBy: row.last_modified_by || '',
        lastModifiedRole: row.last_modified_role || '',
        updatedAt: row.updated_at || new Date().toISOString()
      }));

      const settings = Array.isArray(settingsRows) ? settingsRows[0] : null;
      const allowedRecordIds=new Set(records.map(r=>String(r.id)));
      const auditLogs = (Array.isArray(auditRows) ? auditRows : []).filter(a=>!scope||allowedRecordIds.has(String(a.record_id))).map(a => ({
        id: a.id,
        recordId: a.record_id,
        recordName: a.record_name,
        action: a.action,
        summary: a.summary,
        changes: Array.isArray(a.changes_json) ? a.changes_json : [],
        actorName: a.actor_name,
        actorRole: a.actor_role,
        hijriDateTime: a.hijri_datetime,
        timestampIso: a.created_at
      }));

      return res.status(200).json({
        ok: true,
        user: session,
        records,
        scopeTeacherIds:scope?[...scope]:null,
        schoolMeta: settings?.school_meta || null,
        branding: settings?.branding || null,
        auditLogs
      });
    }

    // 5. حفظ أو تحديث سجل تقييم مع إنفاذ صلاحيات RBAC وسجل التدقيق
    if (action === 'upsert_record') {
      const incoming = body.record;
      if (!incoming || !incoming.id || !(incoming.name || '').trim()) {
        return res.status(400).json({ ok: false, error: 'بيانات السجل غير مكتملة (المعرّف والاسم مطلوبان).' });
      }

      const existingRows = await sbFetch(
        cfg,
        `eval_records?id=eq.${encodeURIComponent(incoming.id)}&select=*&limit=1`
      );
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;

      if(scope){
        assertTeacherScope(scope,incoming.waedTeacherId);
        if(existing){assertTeacherScope(scope,getRecordTeacher(existing));if(getRecordTeacher(existing)!==String(incoming.waedTeacherId||''))return res.status(403).json({ok:false,error:'لا يجوز تغيير هوية سجل معلم محفوظ.'});}
      }
      if (existing && existing.workflow_status === 'approved' && (!isPrincipal||existing.stage==='final')) {
        return res.status(403).json({
          ok: false,
          error: 'هذا السجل معتمد نهائيًا ومقفل ضد التعديل. فقط مدير المدرسة يمكنه إعادة فتحه.'
        });
      }

      if(existing&&getRecordTeacher(existing)&&getRecordTeacher(existing)!==String(incoming.waedTeacherId||''))return res.status(409).json({ok:false,error:'هوية السجل المرتبط ثابتة.'});
      if(existing&&await parentIsArchived(existing))return res.status(409).json({ok:false,error:'المراجعة النصف سنوية مؤرشفة؛ عدّل سجل التقييم النهائي المستقل.'});
      if(existing&&String(existing.model_key||'teacher')!==String(incoming.modelKey||'teacher'))return res.status(409).json({ok:false,error:'لا يجوز تغيير نموذج السجل.'});
      if(existing&&String(existing.stage||'midyear')!==String(incoming.stage||'midyear'))return res.status(409).json({ok:false,error:'لا يجوز تحويل السجل المحفوظ إلى مرحلة أخرى.'});
      if(!existing&&incoming.stage==='final')return res.status(409).json({ok:false,error:'أنشئ التقييم النهائي من المراجعة المحفوظة وأرشيف واعد.'});
      if(reviewReport.isMid(existing)&&reviewReport.valid(existing)&&Number(incoming.version)!==Number(existing.version))return res.status(409).json({ok:false,error:'تغيرت نسخة السجل المراجع؛ حدّث حالة التقرير أولًا.'});
      if(reviewReport.isMid(existing)&&['submitted','approved'].includes(existing.workflow_status))return res.status(409).json({ok:false,error:'السجل مقفل بعد الإرسال؛ أعده للمراجعة قبل التعديل.'});
      if(body.quickSave===true&&existing&&Number(incoming.version)!==Number(existing.version))return res.status(409).json({ok:false,error:'تغير السجل السحابي؛ حدّث السجل وراجع التعديلات قبل الحفظ.'});
      if(body.quickSave===true&&existing&&['submitted','approved'].includes(existing.workflow_status))return res.status(409).json({ok:false,error:'السجل مقفل بعد الإرسال؛ لم يتم الحفظ.'});
      if((existing?.record_json?.autoEvidence||existing?.record_json?.waedSync)&&(automaticEvidence.running(existing.record_json)||Number(incoming.version)!==Number(existing.version)))return res.status(409).json({ok:false,error:'تغير السجل بالتحديث التلقائي؛ اسحب النسخة السحابية قبل الحفظ.'});
      const cleanedJson = stripHeavyBase64(incoming);
      delete cleanedJson.waedSync;if(existing?.record_json?.waedSync)cleanedJson.waedSync=existing.record_json.waedSync;delete cleanedJson.autoEvidence;if(existing?.record_json?.autoEvidence)cleanedJson.autoEvidence=existing.record_json.autoEvidence;
      delete cleanedJson.pendingCloudGradeSave;
      delete cleanedJson.openaiVisualTrial;
      // Never trust a client-created confirmation; dedicated authenticated endpoint is sole writer.
      delete cleanedJson.advisoryConfirmations;delete cleanedJson.advisoryConfirmationRevision;
      if(existing?.record_json?.advisoryConfirmationRevision){cleanedJson.advisoryConfirmations=existing.record_json.advisoryConfirmations||{};cleanedJson.advisoryConfirmationRevision=existing.record_json.advisoryConfirmationRevision;}
      for(const a of Object.values(cleanedJson.aiAnalyses||{}))if(a&&typeof a==='object')delete a.openaiVisual;
      if(existing?.record_json?.openaiVisualTrial)cleanedJson.openaiVisualTrial=existing.record_json.openaiVisualTrial;
      if(existing?.record_json?.openaiVisualTrial?.state==='running'&&Date.now()-Date.parse(existing.record_json.openaiVisualTrial.at)<90000)return res.status(409).json({ok:false,error:'القراءة البصرية جارية؛ انتظر انتهاءها.'});
      // The dedicated progress handler is the sole writer; old clients cannot erase or inject it.
      delete cleanedJson.professionalProgress;
      if(existing?.record_json?.professionalProgress)cleanedJson.professionalProgress=existing.record_json.professionalProgress;
      delete cleanedJson.advisoryQueue;
      if(existing?.record_json?.advisoryQueue)cleanedJson.advisoryQueue=existing.record_json.advisoryQueue;
      // Older clients and locked records must not discard the separate
      // reference inventory. It is never part of a visual evidence result.
      const oldRefs=existing?.record_json?.waedReferenceSnapshot;
      if(incoming.waedReferenceSnapshot&&incoming.stage!=='final'&&(!existing||!advisorySync.frozen({...existing.record_json,workflowStatus:existing.workflow_status}))){
        const refs=advisorySync.cleanReferenceSnapshot(incoming.waedReferenceSnapshot);
        if(refs&&String(refs.importedAt)>=String(oldRefs?.importedAt||''))cleanedJson.waedReferenceSnapshot=refs;
        else if(oldRefs)cleanedJson.waedReferenceSnapshot=oldRefs;
      }else if(oldRefs)cleanedJson.waedReferenceSnapshot=oldRefs;
      else delete cleanedJson.waedReferenceSnapshot;
      cleanedJson.modelKey=String(incoming.modelKey||'teacher');
      cleanedJson.stage=['planning','midyear','final'].includes(incoming.stage)?incoming.stage:'midyear';
      delete cleanedJson.reviewSession;delete cleanedJson.teacherRelease;delete cleanedJson.draftScoreSyncBase;delete cleanedJson.draftScoreSyncConflicts;
      if(incoming.waedTeacherId&&cleanedJson.modelKey==='teacher'&&(!existing||draftSync.canEdit(existing))){
        const teacher=leadershipScope.directory(await specialtySnapshot(cfg,session.role),session.role).find(t=>t.id===incoming.waedTeacherId);
        if(!teacher)return res.status(403).json({ok:false,error:'المعلم غير موجود في دليل واعد ضمن صلاحيتك.'});
        const subject=teacher.subjectSource!=='missing'?teacher.subject:(existing?.record_json?.subject||existing?.subject||'');
        if(Object.values(cleanedJson.reportSignatures||{}).some(Boolean)&&(cleanedJson.name!==teacher.name||String(cleanedJson.subject||'')!==subject))return res.status(409).json({ok:false,error:'تغيرت بيانات المعلم في واعد؛ حدّث المسودة قبل التوقيع.'});
        cleanedJson.name=teacher.name;cleanedJson.subject=subject;
      }
      if(draftSync.canEdit(existing)){
        const old=existing.record_json?.scores||{},next=cleanedJson.scores||{};
        for(const [id,score] of Object.entries(old)){
          if(!draftSync.valid(score))continue;
          if(next[id]!==score&&Number(incoming.version)!==Number(existing.version)&&incoming.draftScoreSyncBase?.[id]!==score)
            return res.status(409).json({ok:false,error:'تعارض درجات يدوية؛ استخدم مزامنة المسودات قبل الحفظ.'});
          if(!draftSync.valid(next[id])){
            if(Object.values(cleanedJson.reportSignatures||{}).some(Boolean))return res.status(409).json({ok:false,error:'درجات سحابية غير موجودة في النسخة الموقعة؛ حدّث السجل قبل التوقيع.'});
            next[id]=score;
          }
        }
        cleanedJson.scores=next;
        if(!String(cleanedJson.subject||'').trim()||cleanedJson.subject==='غير محدد')cleanedJson.subject=existing.subject||existing.record_json?.subject||'';
      }
      if(reviewReport.isMid(existing)&&reviewReport.valid(existing)&&reviewReport.digest(cleanedJson)===reviewReport.digest(existing.record_json))cleanedJson.reviewSession=existing.record_json.reviewSession;
      if(existing?.stage==='final'){
        for(const key of ['finalParentRecordId','finalArchiveId','finalWaedEvaluationId','finalArchivedAt'])cleanedJson[key]=existing.record_json?.[key];
        cleanedJson.midyearBaselines=existing.record_json?.midyearBaselines||{};
        if(cleanedJson.finalArchiveId){
          const archive=await readFinalWaed(getRecordTeacher(existing),academicYear());
          if(archive.archiveId!==cleanedJson.finalArchiveId||archive.finalEvaluationId!==cleanedJson.finalWaedEvaluationId)return res.status(409).json({ok:false,error:'تغيّر مصدر الأرشيف؛ لم يُحفظ السجل.'});
          const authoritative=Object.fromEntries(Object.entries(archive.attachments).map(([key,files])=>[key,files.filter(f=>f.includedInFinal)]));
          const evidenceKey=files=>JSON.stringify((files||[]).map(f=>[f.evidenceId,f.name,f.origin]));
          for(const key of Object.keys(cleanedJson.aiAnalyses||{}))if(evidenceKey(cleanedJson.attachments?.[key])!==evidenceKey(authoritative[key]))delete cleanedJson.aiAnalyses[key];
          cleanedJson.attachments=authoritative;cleanedJson.unmatchedEvidence=archive.unmatched.filter(f=>f.includedInFinal);
        }
      }
      // Never relabel a previously identified year's record on ordinary upsert.
      const priorYear=normalizeYear(existing?.record_json?.academicYear);
      const requestedYear=normalizeYear(cleanedJson.academicYear);
      if(priorYear&&requestedYear&&priorYear!==requestedYear)return res.status(409).json({ok:false,error:'لا يمكن نقل سجل محفوظ إلى عام آخر؛ أنشئ سجل العام الجديد.'});
      if(priorYear)cleanedJson.academicYear=existing.record_json.academicYear;
      else if(requestedYear&&requestedYear!==normalizeYear(academicYear()))return res.status(400).json({ok:false,error:'العام المحدد لا يطابق العام الحالي في الربط.'});
      else if(requestedYear)cleanedJson.academicYear=academicYear();
      cleanedJson.midyearBaselines = mergeMidyearBaselines(existing?.record_json?.midyearBaselines, cleanedJson.midyearBaselines, cleanedJson);
      if(existing){
        const prior=existing.record_json||{};
        for(const [cid,a] of Object.entries(prior.aiAnalyses||{})){
          const current=cleanedJson.aiAnalyses?.[cid],oldVersion=a?.semanticAssessment?.version,newVersion=current?.semanticAssessment?.version;
          if(a?.openaiVisual?.sourceKey===advisorySync.sourceKey(a.results)&&a.openaiVisual.fileKey===advisorySync.fileKey(cleanedJson.attachments?.[cid])){
            if(advisorySync.frozen(cleanedJson)&&advisorySync.sourceKey(current?.results)!==a.openaiVisual.sourceKey)return res.status(409).json({ok:false,error:'اسحب نتيجة القراءة البصرية قبل التوقيع.'});
            cleanedJson.aiAnalyses={...(cleanedJson.aiAnalyses||{}),[cid]:a};continue;
          }
          if(a?.openaiSecondOpinion&&a.openaiSecondOpinion.sourceKey===advisorySync.sourceKey(a.results)&&advisorySync.fileKey(prior.attachments?.[cid])===advisorySync.fileKey(cleanedJson.attachments?.[cid])&&(!current?.results?.length||advisorySync.sourceKey(current.results)===a.openaiSecondOpinion.sourceKey)){
            if(advisorySync.frozen(cleanedJson)&&JSON.stringify(current?.semanticAssessment)!==JSON.stringify(a.semanticAssessment))return res.status(409).json({ok:false,error:'الرأي الاسترشادي السحابي أحدث؛ اسحب السجل قبل التوقيع.'});
            cleanedJson.aiAnalyses={...(cleanedJson.aiAnalyses||{}),[cid]:a};continue;
          }
          // Keep the raw source of an explicitly queued criterion if a legacy
          // client saves the same files without their reading summaries.
          if(durable.active(prior.advisoryQueue)&&prior.advisoryQueue.sources?.[cid]&&a?.results?.length&&!current?.results?.length&&advisorySync.fileKey(prior.attachments?.[cid])===advisorySync.fileKey(cleanedJson.attachments?.[cid])){
            if(advisorySync.frozen(cleanedJson))return res.status(409).json({ok:false,error:'اسحب القراءة المحفوظة قبل توقيع السجل.'});
            cleanedJson.aiAnalyses={...(cleanedJson.aiAnalyses||{}),[cid]:a};continue;
          }
          if(![4,5,6,7,8].includes(oldVersion)||advisorySync.fileKey(prior.attachments?.[cid])!==advisorySync.fileKey(cleanedJson.attachments?.[cid])||
            current?.results?.length&&advisorySync.sourceKey(current.results)!==advisorySync.sourceKey(a.results)||newVersion>=oldVersion)continue;
          if(advisorySync.frozen(cleanedJson))return res.status(409).json({ok:false,error:'استرشاد السجل السحابي أحدث من النسخة الموقعة؛ اسحب السجل قبل التحديث.'});
          cleanedJson.aiAnalyses={...(cleanedJson.aiAnalyses||{}),[cid]:a};
        }
      }
      const nextStatus = existing?.workflow_status || 'draft';
      const safeStatus = VALID_WORKFLOW_STATUSES.includes(nextStatus) ? nextStatus : 'draft';
      const verifyCode = existing?.verify_code || cleanedJson.verifyCode || generateVerifyCode();
      const scoreInfo = computeServerWeightedScore(cleanedJson);
      const nextVersion = existing ? Number(existing.version || 1) + 1 : 1;

      cleanedJson.workflowStatus = safeStatus;
      cleanedJson.verifyCode = verifyCode;
      cleanedJson.version = nextVersion;
      cleanedJson.lastModifiedBy = session.name;
      cleanedJson.lastModifiedRole = session.role;

      const rowPayload = {
        id: String(incoming.id),
        teacher_name: String(cleanedJson.name).trim(),
        subject: String(cleanedJson.subject || '').trim(),
        model_key: String(incoming.modelKey || 'teacher'),
        stage: ['planning', 'midyear', 'final'].includes(incoming.stage) ? incoming.stage : 'midyear',
        workflow_status: safeStatus,
        verify_code: verifyCode,
        weighted_score: scoreInfo.score,
        rating_band: scoreInfo.band,
        version: nextVersion,
        record_json: cleanedJson,
        submitted_by: existing?.submitted_by || cleanedJson.submittedBy || '',
        submitted_at: existing?.submitted_at || null,
        approved_by: existing?.approved_by || '',
        approved_at: existing?.approved_at || null,
        approved_at_hijri: existing?.approved_at_hijri || '',
        review_note: existing?.review_note || cleanedJson.reviewNote || '',
        last_modified_by: session.name,
        last_modified_role: session.role
      };

      if(existing&&(body.quickSave===true||reviewReport.isMid(existing)||existing?.record_json?.advisoryQueue||existing?.record_json?.openaiVisualTrial||existing?.record_json?.advisoryConfirmationRevision)){
        const saved=await sbFetch(cfg,'eval_records?id=eq.'+encodeURIComponent(existing.id)+'&version=eq.'+existing.version+'&workflow_status=eq.'+existing.workflow_status,{method:'PATCH',prefer:'return=representation',body:JSON.stringify(rowPayload)});
        if(!saved?.length)return res.status(409).json({ok:false,error:'تغيرت نسخة السحابة؛ اسحب السجل قبل التعديل.'});
      }else if(body.quickSave===true)await sbFetch(cfg,'eval_records',{method:'POST',prefer:'return=representation',body:JSON.stringify(rowPayload)});
      else await sbFetch(cfg, 'eval_records?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: JSON.stringify(rowPayload)
      });

      const diffs = existing ? buildRecordDiffs(existing.record_json, cleanedJson) : [];
      await writeAuditLog(cfg, {
        recordId: rowPayload.id,
        recordName: rowPayload.teacher_name,
        action: existing ? 'update_record' : 'create_record',
        summary: existing
          ? `تحديث السجل (نسخة ${nextVersion}) — الموزون: ${scoreInfo.score.toFixed(2)}/5`
          : `إنشاء وحفظ سجل جديد — الموزون: ${scoreInfo.score.toFixed(2)}/5`,
        changes: diffs,
        actorName: session.name,
        actorRole: session.role
      });

      return res.status(200).json({
        ok: true,
        record: { ...cleanedJson, updatedAt: new Date().toISOString() },
        verifyCode,
        version: nextVersion,
        weightedScore: scoreInfo.score,
        ratingBand: scoreInfo.band
      });
    }

    // 6. تغيير حالة سير عمل الاعتماد (إرسال للاعتماد / اعتماد نهائي / إعادة للمراجعة / إعادة فتح)
    if (action === 'change_status') {
      const recordId = String(body.recordId || '').trim();
      const targetStatus = String(body.targetStatus || '').trim();
      const reviewNote = String(body.reviewNote || '').trim();

      if (!recordId || !VALID_WORKFLOW_STATUSES.includes(targetStatus)) {
        return res.status(400).json({ ok: false, error: 'بيانات تغيير الحالة غير صالحة.' });
      }

      const existingRows = await sbFetch(
        cfg,
        `eval_records?id=eq.${encodeURIComponent(recordId)}&select=*&limit=1`
      );
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'لم يُعثر على السجل في قاعدة البيانات السحابية. احفظه أولًا.' });
      }

      if(scope)assertTeacherScope(scope,getRecordTeacher(existing));
      if(await parentIsArchived(existing))return res.status(409).json({ok:false,error:'المراجعة مؤرشفة ولا يمكن إعادة فتحها من سجل النهائي.'});
      if(existing.stage==='final'&&existing.record_json?.finalArchiveId&&existing.workflow_status==='approved')return res.status(409).json({ok:false,error:'التقييم النهائي المؤرشف معتمد؛ لا يُعاد فتحه من هذا الإجراء.'});
      // إنفاذ صلاحيات الاعتماد وإعادة الفتح لمدير المدرسة فقط
      if (['approved', 'returned'].includes(targetStatus) && !isPrincipal) {
        return res.status(403).json({ ok: false, error: 'صلاحية الاعتماد النهائي أو إعادة السجل للمراجعة مقتصرة على مدير المدرسة فقط.' });
      }
      if (existing.workflow_status === 'approved' && !isPrincipal) {
        return res.status(403).json({ ok: false, error: 'فقط مدير المدرسة يمكنه إعادة فتح سجل معتمد نهائيًا.' });
      }

      if(existing.stage==='final'&&existing.record_json?.finalArchiveId&&(targetStatus==='approved'&&existing.workflow_status!=='submitted'||targetStatus==='submitted'&&!['returned','draft'].includes(existing.workflow_status)))return res.status(409).json({ok:false,error:'حالة التقييم النهائي لا تسمح بالإجراء.'});
      if(existing.stage==='final'&&existing.record_json?.finalArchiveId&&['submitted','approved'].includes(targetStatus)&&computeServerWeightedScore(existing.record_json).rated!==11)return res.status(409).json({ok:false,error:'أكمل المعايير الأحد عشر قبل الإرسال أو الاعتماد.'});
      if(reviewReport.isMid(existing)&&Number(body.expectedVersion)!==Number(existing.version))return res.status(409).json({ok:false,error:'تغيرت نسخة السحابة؛ حدّث حالة التقرير أولًا.'});
      reviewReport.transition(existing,targetStatus);
      // The scoped, versioned midyear workflow requires an explicit human
      // fairness review. A difference never forces an automatic grade change.
      const fairnessReview=reviewReport.isMid(existing)&&['submitted','approved'].includes(targetStatus)?fairnessGate.verify(existing,body.fairnessAcknowledgement,session):null;
      const nowIso = new Date().toISOString();
      const hijriNow = getHijriDateString();
      const verifyCode = existing.verify_code || generateVerifyCode();
      const nextVersion = Number(existing.version || 1) + 1;
      const updatedJson = {
        ...(existing.record_json || {}),
        workflowStatus: targetStatus,
        verifyCode,
        reviewNote,
        version: nextVersion,
        lastModifiedBy: session.name,
        lastModifiedRole: session.role
      };

      const patch = {
        workflow_status: targetStatus,
        verify_code: verifyCode,
        review_note: reviewNote,
        version: nextVersion,
        last_modified_by: session.name,
        last_modified_role: session.role
      };

      if (targetStatus === 'submitted') {
        patch.submitted_by = session.name;
        patch.submitted_at = nowIso;
        updatedJson.submittedBy = session.name;
        updatedJson.submittedAt = nowIso;
      } else if (targetStatus === 'approved') {
        patch.approved_by = session.name;
        patch.approved_at = nowIso;
        patch.approved_at_hijri = hijriNow;
        updatedJson.approvedBy = session.name;
        updatedJson.approvedAt = nowIso;
        updatedJson.approvedAtHijri = hijriNow;
      } else if (targetStatus === 'draft' && existing.workflow_status === 'approved') {
        patch.approved_by = '';
        patch.approved_at = null;
        patch.approved_at_hijri = '';
        updatedJson.approvedBy = '';
        updatedJson.approvedAt = '';
        updatedJson.approvedAtHijri = '';
      }

      if(reviewReport.isMid(existing)){
        delete updatedJson.teacherRelease;
        if(targetStatus==='approved')updatedJson.teacherRelease=reviewReport.release(updatedJson);
        if(fairnessReview)updatedJson.fairnessReview=targetStatus==='submitted'?{schema:1,submitted:fairnessReview}:{schema:1,submitted:existing.record_json?.fairnessReview?.submitted||null,approved:fairnessReview};
        if(['draft','returned'].includes(targetStatus)){delete updatedJson.reviewSession;delete updatedJson.fairnessReview;}
      }
      patch.record_json = updatedJson;
      const path=`eval_records?id=eq.${encodeURIComponent(recordId)}`;
      const result=await sbFetch(cfg, reviewReport.isMid(existing)?path+'&version=eq.'+existing.version+'&workflow_status=eq.'+existing.workflow_status:path, {
        method: 'PATCH',prefer:'return=representation',
        body: JSON.stringify(patch)
      });
      if(reviewReport.isMid(existing)&&!result?.length)return res.status(409).json({ok:false,error:'تغير السجل أثناء الاعتماد.'});

      const statusLabels = {
        submitted: 'إرسال السجل للاعتماد',
        approved: 'اعتماد نهائي وإصدار رمز التحقق QR',
        returned: 'إعادة السجل للمراجعة بملاحظة',
        draft: existing.workflow_status === 'approved' ? 'إعادة فتح السجل المعتمد للتعديل' : 'إرجاع السجل إلى مسودة'
      };

      await writeAuditLog(cfg, {
        recordId,
        recordName: existing.teacher_name,
        action: `status_${targetStatus}`,
        summary: `${statusLabels[targetStatus] || targetStatus}${reviewNote ? ` — ملاحظة: ${reviewNote}` : ''}`,
        changes: [{ field: 'workflowStatus', from: existing.workflow_status, to: targetStatus },...(fairnessReview?[{field:'fairnessReview',from:null,to:{flagged:fairnessReview.flagged.length,confirmed:true}}]:[])],
        actorName: session.name,
        actorRole: session.role
      });

      return res.status(200).json({
        ok: true,
        record: { ...updatedJson, updatedAt: nowIso },
        verifyCode,
        workflowStatus: targetStatus,
        approvedBy: patch.approved_by ?? existing.approved_by,
        approvedAtHijri: patch.approved_at_hijri ?? existing.approved_at_hijri
      });
    }

    // 7. حذف سجل (للمدير فقط — ويوثّق في سجل التدقيق)
    if (action === 'delete_record') {
      const recordId = String(body.recordId || '').trim();
      if (!recordId) return res.status(400).json({ ok: false, error: 'معرّف السجل مطلوب.' });

      const existingRows = await sbFetch(
        cfg,
        `eval_records?id=eq.${encodeURIComponent(recordId)}&select=id,stage,teacher_name,workflow_status,record_json&limit=1`
      );
      const existing = Array.isArray(existingRows) ? existingRows[0] : null;
      if (!existing) return res.status(200).json({ ok: true, deleted: true });

      if(scope)assertTeacherScope(scope,getRecordTeacher(existing));
      if(await parentIsArchived(existing)||existing.stage==='final'&&existing.record_json?.finalArchiveId)return res.status(409).json({ok:false,error:'السجل مرتبط بأرشيف دورة الأداء ولا يحذف من هذا الإجراء.'});
      if (!isPrincipal && existing.workflow_status !== 'draft') {
        return res.status(403).json({ ok: false, error: 'لا يُسمح للوكيل بحذف سجل مرسل أو معتمد؛ هذه الصلاحية لمدير المدرسة فقط.' });
      }

      await sbFetch(cfg, `eval_records?id=eq.${encodeURIComponent(recordId)}`, {
        method: 'DELETE',
        prefer: 'return=minimal'
      });

      await writeAuditLog(cfg, {
        recordId,
        recordName: existing.teacher_name,
        action: 'delete_record',
        summary: `حذف سجل «${existing.teacher_name}» (كان بحالة: ${existing.workflow_status})`,
        changes: [],
        actorName: session.name,
        actorRole: session.role
      });

      return res.status(200).json({ ok: true, deleted: true });
    }

    // 8. حفظ إعدادات المدرسة والشعارات والتوقيعات الدائمة سحابيًا (للمدير فقط)
    if (action === 'save_school_settings') {
      if (!isPrincipal) {
        return res.status(403).json({ ok: false, error: 'تعديل الإعدادات والهوية الرسمية للمدرسة متاح لمدير المدرسة فقط.' });
      }
      await sbFetch(cfg, 'eval_school_settings?on_conflict=id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify({
          id: 'main',
          school_meta: body.schoolMeta || {},
          branding: body.branding || {},
          updated_by: session.name,
          updated_role: session.role
        })
      });

      await writeAuditLog(cfg, {
        recordId: 'main',
        recordName: body.schoolMeta?.schoolName || 'إعدادات المدرسة',
        action: 'update_settings',
        summary: 'تحديث بيانات المدرسة والشعارات أو التوقيعات الرسمية سحابيًا',
        changes: [],
        actorName: session.name,
        actorRole: session.role
      });

      return res.status(200).json({ ok: true });
    }

    // 9. جلب سجل التدقيق (Audit Log)
    if (action === 'list_audit_logs') {
      const recordId = String(body.recordId || '').trim();
      const query = recordId
        ? `eval_audit_logs?record_id=eq.${encodeURIComponent(recordId)}&select=*&order=created_at.desc&limit=150`
        : 'eval_audit_logs?select=*&order=created_at.desc&limit=200';
      const rows = await sbFetch(cfg, query);
      let permittedIds=null;
      if(scope){const records=await sbFetch(cfg,'eval_records?select=id,record_json&limit=500');permittedIds=new Set((Array.isArray(records)?records:[]).filter(inScope).map(r=>String(r.id)));}
      return res.status(200).json({
        ok: true,
        auditLogs: (Array.isArray(rows) ? rows : []).filter(a=>!permittedIds||permittedIds.has(String(a.record_id))).map(a => ({
          id: a.id,
          recordId: a.record_id,
          recordName: a.record_name,
          action: a.action,
          summary: a.summary,
          changes: Array.isArray(a.changes_json) ? a.changes_json : [],
          actorName: a.actor_name,
          actorRole: a.actor_role,
          hijriDateTime: a.hijri_datetime,
          timestampIso: a.created_at
        }))
      });
    }

    return res.status(400).json({ ok: false, error: `إجراء غير معروف: ${action}` });
  } catch (err) {
    return res.status(err.status && err.status >= 400 && err.status < 600 ? err.status : 502).json({
      ok: false,
      error: err.message || 'خطأ أثناء الاتصال بقاعدة البيانات السحابية.'
    });
  }
}
