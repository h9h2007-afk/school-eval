// Keep the background evaluator synchronized with the browser's pure rubric functions.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const section=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a+start.length);if(a<0||b<0)throw Error('Rubric source marker missing');return html.slice(a,b).trimEnd();};
const out=["// Generated from index.html by scripts/generate-advisory-engine.cjs; do not edit manually.",
section('    const RUBRIC_SUMMARIES =','\n'),
section('    function normalizeArabic(raw)','    function showToast'),
section('    const SCORE_REQUIREMENTS=','    const RUBRIC_RESPONSE_SCHEMA='),
section('    const RUBRIC_RESPONSE_SCHEMA=','    async function requestSemanticRubricOnce(work)'),
section('    function advisory(a,c,strict=false)','    // Display actionable workflow states').replace(
  /    function canAnalyzeEvidence\(r\)\{[^\n]+\}\n    function missingEvidenceIndexes[\s\S]*?(?=    \/\/ A preliminary discussion estimate)/,
  `    function missingEvidenceIndexes(rec,c){
      const files=rec?.attachments?.[c.id]||[],a=currentAnalysis(rec,c);
      return files.map((_,i)=>i).filter(i=>a?.results?.[i]?.ok!==true);
    }
    function missingAnalysisCriteria(rec,includeFailed=true){
      return TEACHER_CRITERIA.filter(c=>(rec?.attachments?.[c.id]||[]).length&&(includeFailed?missingEvidenceIndexes(rec,c).length:!currentAnalysis(rec,c)));
    }
`),
"// The background caller independently excludes archived rows before invoking this engine.",
"function isLocalArchived(){return false;}",
"const {CRITERIA}=require('./leadership-scope.cjs');",
"const TEACHER_CRITERIA=CRITERIA.map(([id,title,weight])=>({id,title,weight}));",
section('    function cachedReconciliationWork(r)','    function reconcileAllCached()'),
"module.exports={fairnessAudit,partialEvidenceCandidate,preparePartialConfirmation,cachedReconciliationWork,displayAdvisory,currentAnalysis,materializeSemanticAssessmentV4,semanticSourceKey,semanticCompleted,currentSemanticAssessment,buildRubricRequest,parseRubricReply};",""].join('\n');
const file=path.join(root,'lib/advisory-engine.cjs');
if(process.argv.includes('--check')){if(fs.readFileSync(file,'utf8')!==out)throw Error('Generated advisory engine is stale');}else fs.writeFileSync(file,out);
