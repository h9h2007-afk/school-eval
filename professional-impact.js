// Private objective measurement UI. Inputs are saved only through the authenticated cloud action.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ProfessionalImpact=api;})(typeof globalThis==='object'?globalThis:this,function(){
 const units={percent:'نسبة مئوية',count:'عدد',minutes:'دقائق',rate:'معدل رقمي'};
 const statuses={not_set:'لم يُحدد خط أساس رقمي',awaiting:'بانتظار قياس لاحق',achieved:'تحقق المستهدف',improved:'تحسن دون بلوغ المستهدف',unchanged:'لم يتغير القياس',regressed:'تراجع عن خط الأساس'};
 const h=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
 const n=v=>new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2}).format(v);
 const valid=v=>typeof v==='number'&&Number.isFinite(v);
 const today=()=>new Date(Date.now()+3*3600000).toISOString().slice(0,10);
 function result(m){
  if(!m||m.schema!==1||!Object.hasOwn(units,m.unit)||!valid(m.baseline)||!valid(m.target)||m.baseline===m.target||!Array.isArray(m.readings))return {status:'not_set',count:0};
  const last=m.readings.at(-1);if(!last)return {status:'awaiting',count:0};if(!valid(last.value))return {status:'not_set',count:0};
  const toward=(last.value-m.baseline)*Math.sign(m.target-m.baseline),span=Math.abs(m.target-m.baseline);
  return {status:toward>=span-1e-8?'achieved':toward>1e-8?'improved':toward< -1e-8?'regressed':'unchanged',count:m.readings.length,progress:Math.max(0,Math.min(100,Math.round(toward/span*100))),lastValue:last.value,lastDate:last.date};
 }
 const val=v=>valid(v)?n(v):'—';
 function render(id,raw,archived=false){
  const r=result(raw),m=r.status!=='not_set'?raw:null,locked=!!m?.readings?.length;
  const field=(k,type,v,extra='')=>'<input type="'+type+'" data-measurement-field="'+k+'" value="'+h(v??'')+'" '+extra+'>';
  const modifier=archived?'disabled':'',baseDisabled=archived||locked?'disabled':'';
  const onclick=mode=>' onclick="saveProfessionalMeasurement(\''+h(id)+'\',\''+mode+'\')"';
  const last=m?.readings?.at(-1),unit=m?units[m.unit]:'';
  return '<div class="measurement-panel" data-impact-panel><div class="measurement-title"><strong>قياس الأثر الرقمي</strong><span class="measurement-state '+h(r.status)+'">'+h(statuses[r.status])+'</span></div>'+
  (m?'<div class="measurement-values"><div><small>خط الأساس</small><strong>'+val(m.baseline)+'</strong><small>'+h(m.baselineDate)+'</small></div><div><small>أحدث قياس</small><strong>'+val(r.lastValue)+'</strong><small>'+h(r.lastDate||'لم يسجل')+'</small></div><div><small>المستهدف</small><strong>'+val(m.target)+'</strong><small>'+h(unit)+'</small></div></div>':'')+
  (r.count?'<p class="guided-caption">التقدم نحو المستهدف '+n(r.progress)+'٪ · '+n(r.count)+' قياسات موثقة من المقوّم</p><div class="progress-meter" role="meter" aria-label="التقدم نحو المستهدف" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+r.progress+'"><i style="width:'+r.progress+'%"></i></div>':'')+
  (!archived&&!locked?'<div class="measurement-fields"><label>وحدة القياس<select data-measurement-field="unit" '+baseDisabled+'>'+Object.entries(units).map(([k,l])=>'<option value="'+k+'" '+(m?.unit===k?'selected':'')+'>'+h(l)+'</option>').join('')+'</select></label><label>خط الأساس'+field('baseline','number',m?.baseline,'min="0" step="0.01" '+baseDisabled)+'</label><label>المستهدف'+field('target','number',m?.target,'min="0" step="0.01" '+baseDisabled)+'</label><label>تاريخ خط الأساس'+field('baselineDate','date',m?.baselineDate,'max="'+today()+'" '+baseDisabled)+'</label><label class="measurement-wide">مصدر خط الأساس وطريقة القياس<textarea data-measurement-field="baselineNote" rows="2" maxlength="500" placeholder="مثال: نتيجة اختبار قبلي إجمالي، دون أسماء طلاب" '+baseDisabled+'>'+h(m?.baselineNote||'')+'</textarea></label></div><button type="button" class="secondary-button" data-impact-save="baseline"'+onclick('baseline')+'>حفظ خط الأساس والمستهدف سحابيًا</button>':'')+
  (m&&locked?'<p class="guided-caption">مصدر خط الأساس: '+h(m.baselineNote)+'</p>':'')+
  (m&&!archived?'<div class="measurement-fields"><label>نتيجة القياس اللاحق ('+h(unit)+')'+field('value','number','','min="0" step="0.01" '+modifier)+'</label><label>تاريخ القياس'+field('date','date',today(),'min="'+h(m.baselineDate)+'" max="'+today()+'" '+modifier)+'</label><label class="measurement-wide">مصدر القياس وشاهد الأثر<textarea data-measurement-field="source" rows="2" maxlength="500" placeholder="وصف موجز للمصدر وطريقة القياس، دون بيانات شخصية"></textarea></label></div><button type="button" class="primary-button" data-impact-save="reading"'+onclick('reading')+'>حفظ القياس اللاحق سحابيًا</button><small class="guided-caption">القياس بتاريخ اليوم نفسه يحدّث آخر قراءة لهذا اليوم؛ لا يغيّر درجة الأداء.</small>':'')+
  (m?.readings.length?'<details class="measurement-history"><summary>سجل القياسات ('+n(m.readings.length)+')</summary><div class="growth-table-scroll"><table class="leadership-table"><thead><tr><th>التاريخ</th><th>القيمة</th><th>مصدر القياس</th></tr></thead><tbody>'+m.readings.slice().reverse().map(x=>'<tr><td>'+h(x.date)+'</td><td>'+val(x.value)+'</td><td>'+h(x.note)+'</td></tr>').join('')+'</tbody></table></div></details>':'')+
  '<p class="guided-caption">القياس الرقمي اختياري إذا كان المؤشر قابلًا للكم، واستخدم نفس طريقة القياس والوحدة؛ المؤشرات النوعية تظل في متابعة الأثر الوصفية. احفظ متابعة الأنشطة والقياس كلًا على حدة.</p></div>';
 }
 return {units,statuses,result,render};
});
