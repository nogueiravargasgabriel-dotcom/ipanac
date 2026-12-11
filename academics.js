'use strict';
window.OrbitaAcademics = function({db,state,escapeHtml:esc,openModal,formatDate,isAdmin,refreshApplication,showMessage}) {
 const rules=window.OrbitaAcademicRules;const bucket='orbita-avaliacoes';const mime='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
 let lessons=[],exams=[],roles=[],unavailable=false,view='agenda';let month=new Date().toISOString().slice(0,7);const filters={professor:'',turma:'',status:''};
 const labels={pendente:'Pendente',aprovada:'Aprovada',recusada:'Rejeitada',ajustes_solicitados:'Ajustes solicitados'};
 const printed=e=>e.status==='aprovada'&&!!e.impressa_em;
 const badge=e=>`<span class="badge request-${e.status==='aprovada'?'success':e.status==='recusada'?'danger':'warning'}">${esc(printed(e)?'Impressão pronta':labels[e.status])}</span>`;
 const actionLabel=acao=>acao==='envio'?'Envio':acao==='impressa'?'Impressão concluída pela Reprografia':labels[acao]||acao;
 const lesson=id=>lessons.find(a=>a.id===id);
 const teacher=id=>state.users.find(u=>u.id===id)?.nome||(id===state.user?.id?state.user.nome:'Professor');
 const className=id=>state.classes.find(c=>c.id===id)?.nome||'Turma';
 const field=(label,name,type,value='',extra='')=>`<label class="form-field"><span class="form-label">${label}</span><input class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
 function fail(error){throw new Error(['PGRST202','PGRST205','42P01','42883'].includes(error.code)?'Instale o complemento de agenda e avaliações no banco do Orbita.':error.message);}
 async function rpc(name,args){const {data,error}=await db.rpc(name,args);if(error)fail(error);return data;}
 async function download(e){
  const {data,error}=await db.storage.from(bucket).createSignedUrl(e.caminho,60,{download:e.nome_arquivo});if(error)fail(error);
  const link=document.createElement('a');link.href=data.signedUrl;link.rel='noopener';link.target='_blank';link.click();
 }
 function aulaForm(a=null){
  if(!isAdmin())throw new Error('Apenas a coordenação cadastra aulas.');if(unavailable){showMessage('Instale o complemento de agenda e avaliações.','warning');return;}
  const current=a||{turma_id:'',professor_id:'',data_aula:month+'-01',horario_inicio:'14:00',horario_fim:'15:00',titulo:'Aula',dia_avaliacao:false,situacao:'ativo'};
  openModal(a?'Editar aula agendada':'Cadastrar aula',`<form id="academicLessonForm" class="form-grid">
   <label class="form-field"><span class="form-label">Turma</span><select class="form-control" name="turma_id" required><option value="">Selecione</option>${state.classes.map(c=>`<option value="${esc(c.id)}" ${c.id===current.turma_id?'selected':''}>${esc(c.nome)}${c.extraclasse?' · Extraclasse':''}</option>`).join('')}</select></label>
   <label class="form-field"><span class="form-label">Professor</span><select class="form-control" name="professor_id" required><option value="">Selecione</option>${state.users.filter(u=>u.role==='professor'&&!roles.some(r=>r.usuario_id===u.id)).map(u=>`<option value="${esc(u.id)}" ${u.id===current.professor_id?'selected':''}>${esc(u.nome)}</option>`).join('')}</select></label>
   ${field('Data da aula','data_aula','date',current.data_aula,'required')}${field('Título','titulo','text',current.titulo,'required maxlength="200"')}${field('Horário inicial','horario_inicio','time',current.horario_inicio.slice(0,5),'required')}${field('Horário final','horario_fim','time',current.horario_fim.slice(0,5),'required')}
   <label class="academic-checkbox full-width"><input name="dia_avaliacao" type="checkbox" ${current.dia_avaliacao?'checked':''}> Dia de Avaliação</label>
   ${a?`<label class="form-field"><span class="form-label">Situação</span><select class="form-control" name="situacao"><option value="ativo" ${current.situacao==='ativo'?'selected':''}>Ativa</option><option value="cancelado" ${current.situacao==='cancelado'?'selected':''}>Cancelada</option></select></label>`:''}</form>`,async()=>{
    const f=document.querySelector('#academicLessonForm');if(!f.reportValidity())return false;
    const d=Object.fromEntries(new FormData(f));rules.date(d.data_aula);rules.time(d.horario_inicio);rules.time(d.horario_fim);if(d.horario_fim<=d.horario_inicio)throw new Error('Término deve ser posterior ao início.');
    d.dia_avaliacao=f.querySelector('[name="dia_avaliacao"]').checked;d.situacao=d.situacao||'ativo';if(a)d.versao=a.atualizado_em;
    await rpc('orbita_salvar_aula',{dados:d,aula:a?.id||null});await refreshApplication();showMessage(a?'Aula atualizada.':'Aula cadastrada.','success');return true;
   });document.querySelector('[data-save-modal]').textContent=a?'Salvar alterações':'Cadastrar aula';
 }
 function send(a){
  if(state.accessRole!=='professor'||a.professor_id!==state.user.id||!a.dia_avaliacao||a.situacao!=='ativo')throw new Error('Envio indisponível para esta aula.');
  openModal('Enviar prova DOCX',`<p><strong>${esc(a.titulo)}</strong> · ${esc(formatDate(a.data_aula))} · ${esc(className(a.turma_id))}</p><form id="academicUploadForm"><label class="form-field"><span class="form-label">Arquivo da prova (.docx)</span><input class="form-control" name="arquivo" type="file" accept=".docx,${mime}" required></label></form>`,async()=>{
    const f=document.querySelector('#academicUploadForm');if(!f.reportValidity())return false;const file=f.querySelector('[name="arquivo"]').files?.[0];await rules.docx(file);
    const slot=await rpc('orbita_preparar_prova',{aula:a.id,nome:file.name,tamanho:file.size});
    const {error}=await db.storage.from(bucket).upload(slot.caminho,file,{contentType:mime,upsert:false});
    if(error)throw new Error(`Não foi possível anexar a prova: ${error.message}. A coordenação pode ativar o armazenamento na Agenda.`);
    try{await rpc('orbita_finalizar_prova',{avaliacao:slot.id});}catch(e){await db.storage.from(bucket).remove([slot.caminho]);throw e;}
    await refreshApplication();showMessage('Prova enviada; aguardando a coordenação.','success');return true;
  });document.querySelector('[data-save-modal]').textContent='Enviar prova';
 }
 async function detail(id){
  const e=exams.find(e=>e.id===id);if(!e)return;const a=lesson(e.aula_id);
  const {data:history,error}=await db.from('orbita_avaliacoes_historico').select('*').eq('avaliacao_id',id).order('criado_em');if(error)fail(error);
  const canDecide=isAdmin()&&e.atual&&a?.situacao==='ativo'&&a?.dia_avaliacao;
  const canResend=state.accessRole==='professor'&&e.atual&&['recusada','ajustes_solicitados'].includes(e.status)&&a?.professor_id===state.user.id&&a?.situacao==='ativo'&&a?.dia_avaliacao;
  const printNote=e.status!=='aprovada'?'':printed(e)?`<p class="request-success request-feedback">Impressão pronta desde ${esc(new Date(e.impressa_em).toLocaleString('pt-BR'))}.</p>`:'<p class="text-muted">Aguardando impressão pela Reprografia.</p>';
  openModal('Avaliação enviada',`<div class="request-detail">${badge(e)}<p><strong>${esc(a?.titulo||'Avaliação')}</strong> · ${esc(formatDate(a?.data_aula))}</p><p>${esc(e.nome_arquivo)} · Versão ${e.versao} · ${esc(teacher(e.professor_id))}</p><button class="btn btn-secondary" type="button" id="downloadAcademicFile">↓ Baixar DOCX</button><p class="request-feedback">${esc(e.devolutiva||'Aguardando devolutiva da coordenação.')}</p>${printNote}${canResend?'<button class="btn btn-primary" type="button" id="resendAcademicFile">Enviar nova versão</button>':''}${canDecide?`<form id="academicDecisionForm" class="form-grid"><label class="form-field"><span class="form-label">Decisão da coordenação</span><select class="form-control" name="situacao"><option value="aprovada">Aprovada</option><option value="recusada">Rejeitada</option><option value="ajustes_solicitados">Solicitar ajustes</option></select></label><label class="form-field full-width"><span class="form-label">Devolutiva</span><textarea class="form-control" name="resposta" maxlength="2000">${esc(e.devolutiva)}</textarea></label></form>`:''}<h3>Histórico</h3><ol class="request-history">${(history||[]).map(h=>`<li>${esc(new Date(h.criado_em).toLocaleString('pt-BR'))} · ${esc(actionLabel(h.acao))}<p>${esc(h.devolutiva)}</p></li>`).join('')}</ol></div>`,async()=>{
   if(!canDecide)return true;const v=Object.fromEntries(new FormData(document.querySelector('#academicDecisionForm')));if(v.situacao!=='aprovada'&&!v.resposta.trim())throw new Error('Informe a devolutiva.');
   await rpc('orbita_decidir_prova',{avaliacao:id,situacao:v.situacao,resposta:v.resposta,versao:e.atualizado_em});await refreshApplication();showMessage(v.situacao==='aprovada'?'Prova aprovada e disponível para Reprografia.':'Devolutiva registrada.','success');return true;
  });const save=document.querySelector('[data-save-modal]');save.hidden=!canDecide;save.textContent='Registrar decisão';document.querySelector('#downloadAcademicFile').addEventListener('click',()=>download(e).catch(error=>showMessage(error.message,'danger')));
  document.querySelector('#resendAcademicFile')?.addEventListener('click',()=>{try{send(a);}catch(error){showMessage(error.message,'danger');}});
 }
 async function markPrinted(id){
  const e=exams.find(e=>e.id===id);if(state.accessRole!=='reprografia'||!e||e.status!=='aprovada'||e.impressa_em)throw new Error('Impressão indisponível para esta prova.');
  await rpc('orbita_concluir_impressao',{avaliacao:id});await refreshApplication();showMessage('Impressão concluída; o professor foi avisado.','success');
 }
 async function activate(){
  if(!isAdmin())throw new Error('Apenas a coordenação ativa o armazenamento.');
  const {error}=await db.storage.createBucket(bucket,{public:false,fileSizeLimit:10*1024*1024,allowedMimeTypes:[mime]});
  if(error&&!['Duplicate','409'].includes(String(error.statusCode))&&!/already exists/i.test(error.message))throw new Error(`Armazenamento não ativado: ${error.message}. Confirme a instalação do complemento e as permissões no projeto existente.`);
  showMessage('Armazenamento privado de avaliações disponível.','success');
 }
 async function defineRole(id,current){
  if(!isAdmin())throw new Error('Apenas a coordenação atribui perfis.');const u=state.users.find(u=>u.id===id);if(!u)return;
  openModal('Perfil de acesso',`<p>${esc(u.nome)}</p><form id="academicRoleForm"><label class="form-field"><span class="form-label">Perfil</span><select class="form-control" name="papel"><option value="professor" ${!current?'selected':''}>Professor</option><option value="reprografia" ${current?'selected':''}>Reprografia</option></select></label></form>`,async()=>{
    const value=new FormData(document.querySelector('#academicRoleForm')).get('papel');await rpc('orbita_definir_reprografia',{usuario:id,ativo:value==='reprografia'});await refreshApplication();showMessage('Perfil atualizado.','success');return true;
  });
 }
 function importSchedule(){
  if(!isAdmin())throw new Error('Apenas a coordenação importa horários.');
  openModal('Importar turmas e horários',`<p><a class="btn btn-secondary" id="downloadAcademicTemplate" href="${esc(window.OrbitaAcademicTemplateURL||'/downloads/orbita-modelo-horarios.xlsx')}" download="orbita-modelo-horarios.xlsx">↓ Baixar modelo XLSX</a></p><form id="academicImportForm"><label class="form-field"><span class="form-label">Planilha (.xlsx)</span><input class="form-control" type="file" name="planilha" accept=".xlsx" required></label></form>`,async()=>{
   const f=document.querySelector('#academicImportForm');if(!f.reportValidity())return false;const file=f.querySelector('input').files?.[0];if(!file||!file.name.toLowerCase().endsWith('.xlsx'))throw new Error('Selecione uma planilha .xlsx.');if(file.size>5*1024*1024)throw new Error('A planilha deve ter até 5 MB.');if(!window.XLSX)throw new Error('Leitor Excel indisponível.');
   let w;try{w=window.XLSX.read(await file.arrayBuffer(),{type:'array'});}catch{throw new Error('Arquivo Excel inválido.');}
   const sheets={};for(const name of ['Turmas','Grade semanal','Aulas agendadas']){if(!w.Sheets[name])throw new Error(`Aba obrigatória ausente: ${name}. Use o modelo.`);sheets[name]=window.XLSX.utils.sheet_to_json(w.Sheets[name],{defval:'',raw:false,dateNF:'yyyy-mm-dd'});}
   const dados=rules.importData(sheets,state.users.filter(u=>!roles.some(r=>r.usuario_id===u.id)),state.classes);const result=await rpc('orbita_importar_grade',{dados});await refreshApplication();showMessage(`${result.turmas} turma(s), ${result.grades} horário(s) e ${result.aulas} aula(s) importados.`, 'success');return true;
  });document.querySelector('[data-save-modal]').textContent='Validar e importar';
 }
 function examRow(e,repro=false){const a=lesson(e.aula_id);return `<div class="academic-exam-row"><div><strong>${esc(a?.titulo||'Avaliação')}</strong><span class="table-secondary-text">${esc(e.nome_arquivo)} · Versão ${e.versao}</span><span class="table-secondary-text">${esc(formatDate(a?.data_aula))} · ${esc(teacher(e.professor_id))}${!repro?` · ${esc(className(a?.turma_id))}`:''}</span>${e.devolutiva?`<span class="table-secondary-text">${esc(e.devolutiva)}</span>`:''}</div>${badge(e)}${repro?`<button class="btn btn-secondary btn-sm" type="button" data-academic-download="${esc(e.id)}">↓ Baixar</button>${printed(e)?`<span class="table-secondary-text">Concluída em ${esc(new Date(e.impressa_em).toLocaleString('pt-BR'))}</span>`:`<button class="btn btn-primary btn-sm" type="button" data-academic-printed="${esc(e.id)}">Marcar como concluída</button>`}`:`<button class="btn btn-secondary btn-sm" type="button" data-academic-exam="${esc(e.id)}">Consultar</button>`}</div>`;}
 function mount(){
  const repr=state.accessRole==='reprografia';const root=document.querySelector(repr?'#reprographyWorkspace':'#academicWorkspace');if(!root)return;
  if(!root.dataset.bound){root.dataset.bound='true';root.addEventListener('change',e=>{if(e.target.dataset.academicMonth!==undefined)month=e.target.value;else if(e.target.dataset.academicFilter)filters[e.target.dataset.academicFilter]=e.target.value;else return;mount();});root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const task=()=>{if(b.dataset.academicView){view=b.dataset.academicView;mount();}else if(b.dataset.academicSend)send(lesson(b.dataset.academicSend));else if(b.dataset.academicLesson)aulaForm(lesson(b.dataset.academicLesson));else if(b.dataset.academicExam)return detail(b.dataset.academicExam);else if(b.dataset.academicDownload)return download(exams.find(e=>e.id===b.dataset.academicDownload));else if(b.dataset.academicPrinted){b.disabled=true;return markPrinted(b.dataset.academicPrinted).finally(()=>{b.disabled=false;});}};Promise.resolve().then(task).catch(e=>showMessage(e.message,'danger'));});}
  if(unavailable){root.innerHTML=`<div class="alert alert-warning">Agenda e avaliações aguardam instalação.${isAdmin()?'<p><a class="btn btn-secondary" href="/downloads/orbita-agenda-avaliacoes.sql" download>Baixar complemento SQL</a></p>':''}</div>`;return;}
  if(repr){const ready=exams.filter(e=>e.enviado&&e.atual&&e.status==='aprovada');const todo=ready.filter(e=>!printed(e)),done=ready.filter(printed);
   root.innerHTML=`<section class="academic-print-group"><h3>Para imprimir <span class="badge request-warning">${todo.length}</span></h3>${todo.map(e=>examRow(e,true)).join('')||'<p class="text-muted">Nenhuma prova aguardando impressão.</p>'}</section><section class="academic-print-group"><h3>Concluídas <span class="badge request-success">${done.length}</span></h3>${done.map(e=>examRow(e,true)).join('')||'<p class="text-muted">Nenhuma impressão concluída ainda.</p>'}</section>`;return;}
  const current=exams.filter(e=>e.enviado&&e.atual&&(!filters.status||e.status===filters.status));
  const listed=lessons.filter(a=>a.data_aula.startsWith(month)&&(!filters.professor||a.professor_id===filters.professor)&&(!filters.turma||a.turma_id===filters.turma)&&(isAdmin()||a.situacao==='ativo'&&a.professor_id===state.user.id));
  const groups=[...new Set(listed.map(a=>a.data_aula))].sort();
  root.innerHTML=`<div class="planning-toolbar"><div class="period-filter-tabs" role="group" aria-label="Agenda e avaliações">${[['agenda','Agenda'],['avaliacoes','Avaliações']].map(([key,label])=>`<button class="period-tab ${view===key?'active':''}" type="button" data-academic-view="${key}" aria-pressed="${view===key}">${label}</button>`).join('')}</div><span class="text-muted">${current.filter(e=>e.status==='pendente').length} prova(s) pendente(s)</span></div>
   ${view==='agenda'?`<div class="academic-filters"><label class="form-field"><span class="form-label">Mês</span><input class="form-control" type="month" data-academic-month value="${esc(month)}" required></label>${isAdmin()?`<label class="form-field"><span class="form-label">Professor</span><select class="form-control" data-academic-filter="professor"><option value="">Todos</option>${state.users.filter(u=>u.role==='professor'&&!roles.some(r=>r.usuario_id===u.id)).map(u=>`<option value="${esc(u.id)}" ${filters.professor===u.id?'selected':''}>${esc(u.nome)}</option>`).join('')}</select></label>`:''}<label class="form-field"><span class="form-label">Turma</span><select class="form-control" data-academic-filter="turma"><option value="">Todas</option>${state.classes.map(c=>`<option value="${esc(c.id)}" ${filters.turma===c.id?'selected':''}>${esc(c.nome)}</option>`).join('')}</select></label></div>${groups.map(day=>`<section class="academic-day"><h3>${esc(formatDate(day))} · ${esc(new Date(day+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long'}))}</h3>${listed.filter(a=>a.data_aula===day).map(a=>`<div class="academic-lesson"><div><strong>${esc(a.titulo)}</strong><span class="table-secondary-text">${esc(a.horario_inicio.slice(0,5))}–${esc(a.horario_fim.slice(0,5))} · ${esc(className(a.turma_id))} · ${esc(teacher(a.professor_id))}</span></div>${a.situacao==='cancelado'?'<span class="badge request-neutral">Cancelada</span>':a.dia_avaliacao?'<span class="badge request-warning">Dia de Avaliação</span>':''}${isAdmin()?`<button class="btn btn-secondary btn-sm" data-academic-lesson="${esc(a.id)}" type="button">Editar aula</button>`:a.dia_avaliacao?`<button class="btn btn-secondary btn-sm" data-academic-send="${esc(a.id)}" type="button">${exams.some(e=>e.aula_id===a.id&&e.enviado)?'Enviar nova versão':'Enviar prova DOCX'}</button>`:''}</div>`).join('')}</section>`).join('')||'<p class="text-muted">Nenhuma aula cadastrada neste período.</p>'}`:`<label class="form-field academic-status-filter"><span class="form-label">Situação</span><select class="form-control" data-academic-filter="status"><option value="">Todas</option>${Object.entries(labels).map(([key,label])=>`<option value="${key}" ${filters.status===key?'selected':''}>${label}</option>`).join('')}</select></label>${current.map(e=>examRow(e)).join('')||'<p class="text-muted">Nenhuma prova enviada para estes filtros.</p>'}`}`;
 }
 return {mount,aulaForm,send,detail,activate,defineRole,importSchedule,markPrinted,roles:()=>roles,lessons:()=>lessons,exams:()=>exams,
  showExams(status=''){view='avaliacoes';filters.status=status;mount();},isRepro:id=>roles.some(r=>r.usuario_id===id),
  async role(profile){const {data,error}=await db.rpc('orbita_papel');if(error){if(['PGRST202','42883'].includes(error.code))return profile.role;fail(error);}return typeof data==='string'?data:profile.role;},
  async load(){unavailable=false;lessons=[];exams=[];roles=[];const results=await Promise.all([db.from('orbita_aulas_agendadas').select('*').order('data_aula'),db.from('orbita_avaliacoes').select('*').eq('enviado',true).order('criado_em',{ascending:false}),db.from('orbita_papeis_usuario').select('*')]);for(const r of results)if(r.error){if(['PGRST205','42P01'].includes(r.error.code)){unavailable=true;return;}fail(r.error);}[lessons,exams,roles]=results.map(r=>r.data||[]);}
 };
};
