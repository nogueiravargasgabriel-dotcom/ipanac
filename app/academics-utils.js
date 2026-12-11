'use strict';
window.OrbitaAcademicRules = (() => {
  const clean = x => String(x ?? '').trim();
  const norm = x => clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const weekdays = {domingo:0,segunda:1,'segunda-feira':1,terca:2,'terca-feira':2,quarta:3,'quarta-feira':3,quinta:4,'quinta-feira':4,sexta:5,'sexta-feira':5,sabado:6};
  function flag(value,label='extraclasse') {
    const x=norm(value); if(['','nao','false','0'].includes(x)) return false;
    if(['sim','true','1'].includes(x)) return true;
    throw new Error(`${label}: use Sim ou Não.`);
  }
  function date(value) {
    const text=clean(value);const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    const iso=match?`${match[3]}-${match[2]}-${match[1]}`:text;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(iso)||Number.isNaN(Date.parse(iso+'T00:00:00Z'))||new Date(iso+'T00:00:00Z').toISOString().slice(0,10)!==iso) throw new Error('Data inválida: use AAAA-MM-DD ou DD/MM/AAAA.');
    return iso;
  }
  function time(value) {const text=clean(value);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new Error('Horário inválido: use HH:MM.');return text;}
  const rows = input => input.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[norm(k).replace(/\s/g,'_'),v]))).filter(r=>Object.values(r).some(v=>clean(v)));
  function teacher(value,users,required) {
    if(!clean(value)&&!required)return null;
    const found=users.find(u=>u.role==='professor'&&(norm(u.usuario)===norm(value)||norm(u.email)===norm(value)));
    if(!found) throw new Error('Professor não encontrado: use usuário ou e-mail de uma conta de professor cadastrada.');return found.id;
  }
  function importData(sheets,users,classes) {
    const newClasses=[],grades=[],lessons=[];const names=new Set(classes.map(c=>norm(c.nome)));
    const withLine=(sheet,input,convert)=>rows(input||[]).map((row,i)=>{try{return convert(row);}catch(e){throw new Error(`${sheet}, linha ${i+2}: ${e.message}`);}});
    withLine('Turmas',sheets.Turmas,r=>{
      const nome=clean(r.nome);if(!nome||nome.length>200)throw new Error('Nome obrigatório, até 200 caracteres.');if(names.has(norm(nome)))throw new Error('Turma já cadastrada ou repetida.');names.add(norm(nome));
      const ano=Number(r.ano_letivo);if(!Number.isInteger(ano)||ano<2000||ano>2100)throw new Error('Ano letivo obrigatório, entre 2000 e 2100.');
      newClasses.push({nome,modalidade:clean(r.modalidade)||null,professor_id:teacher(r.professor,users,false),ano_letivo:ano,extraclasse:flag(r.extraclasse)});
    });
    const gradeKeys=new Set();
    withLine('Grade semanal',sheets['Grade semanal'],r=>{
      if(!names.has(norm(r.turma)))throw new Error('Turma não encontrada na aba Turmas ou nos cadastros atuais.');
      const day=weekdays[norm(r.dia_semana)] ?? (/^[0-6]$/.test(clean(r.dia_semana))?Number(r.dia_semana):null);
      if(day===null)throw new Error('Dia da semana inválido.');
      const inicio=time(r.horario_inicio),fim=time(r.horario_fim);if(fim<=inicio)throw new Error('Término deve ser posterior ao início.');
      const key=`${norm(r.turma)}|${day}`;if(gradeKeys.has(key))throw new Error('Dia duplicado para a turma.');gradeKeys.add(key);
      grades.push({turma:clean(r.turma),dia_semana:day,horario:`${inicio} - ${fim}`,ativo:true});
    });
    const lessonKeys=new Set();
    withLine('Aulas agendadas',sheets['Aulas agendadas'],r=>{
      if(!names.has(norm(r.turma)))throw new Error('Turma não encontrada.');
      const inicio=time(r.horario_inicio),fim=time(r.horario_fim);if(fim<=inicio)throw new Error('Término deve ser posterior ao início.');
      const data=date(r.data_aula),professor_id=teacher(r.professor,users,true);const key=`${professor_id}|${data}|${inicio}`;if(lessonKeys.has(key))throw new Error('Aula repetida na planilha.');lessonKeys.add(key);
      lessons.push({turma:clean(r.turma),professor_id,data_aula:data,horario_inicio:inicio,horario_fim:fim,dia_avaliacao:flag(r.dia_avaliacao,'Dia de Avaliação'),titulo:clean(r.titulo)||'Aula',situacao:'ativo'});
    });
    if(!newClasses.length&&!grades.length&&!lessons.length)throw new Error('A planilha não contém registros para importar.');
    if(newClasses.length+grades.length+lessons.length>1000)throw new Error('Importe no máximo 1.000 registros por arquivo.');
    return {turmas:newClasses,grades,aulas:lessons};
  }
  async function docx(file,zip=window.fflate) {
    if(!file||!file.name.toLowerCase().endsWith('.docx'))throw new Error('Anexe somente um arquivo .docx.');
    if(file.size<=0||file.size>10*1024*1024)throw new Error('A prova deve ter até 10 MB e não pode estar vazia.');
    if(!zip)throw new Error('Não foi possível carregar a validação de documentos.');
    let unpacked=0;
    try {
      const files=zip.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
        unpacked+=entry.originalSize||0;if(unpacked>50*1024*1024)throw new Error('Documento descompactado excede o limite.');
        if(/vbaproject\.bin$/i.test(entry.name))throw new Error('Macros não são permitidas.');
        return ['[Content_Types].xml','word/document.xml'].includes(entry.name);
      }});
      if(!files['[Content_Types].xml']||!files['word/document.xml'])throw new Error('Estrutura Word ausente.');
      const xml=new TextDecoder().decode(files['[Content_Types].xml']);
      if(!xml.includes('application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'))throw new Error('Tipo Word inválido.');
    } catch(e) {throw new Error(`Arquivo DOCX inválido: ${e.message}`);}
    return true;
  }
  // Avisos derivados dos registros visíveis; a chave muda quando a situação muda.
  function notifications({role,userId,exams=[],lessons=[],requests=[]}) {
    const out=[];const title=id=>lessons.find(a=>a.id===id)?.titulo||'Avaliação';
    for(const e of exams){
      if(!e.enviado||!e.atual)continue;const at=e.atualizado_em||e.criado_em;const key=`exam:${e.id}:${e.status}:${e.impressa_em?'impressa':''}`;const base={key,at,target:{kind:'exam',id:e.id},text:`${title(e.aula_id)} · ${e.nome_arquivo} · versão ${e.versao}`};
      if(role==='admin'){
        if(e.status==='pendente')out.push({...base,tone:'warning',icon:'upload',title:'Prova enviada para aprovação',group:'exam_pending'});
        else if(e.status==='aprovada'&&e.impressa_em)out.push({...base,tone:'success',icon:'printer',title:'Impressão concluída pela Reprografia',group:'printed'});
      } else if(role==='professor'&&e.professor_id===userId){
        if(['recusada','ajustes_solicitados'].includes(e.status))out.push({...base,tone:e.status==='recusada'?'danger':'warning',icon:'return',title:e.status==='recusada'?'Prova rejeitada pela coordenação':'Prova devolvida para ajustes',text:e.devolutiva||base.text,group:'exam_returned'});
        else if(e.status==='aprovada'&&e.impressa_em)out.push({...base,tone:'success',icon:'printer',title:'Impressão pronta',group:'printed'});
        else if(e.status==='aprovada')out.push({...base,tone:'success',icon:'check',title:'Prova aprovada e enviada à Reprografia',group:'exam_approved'});
      } else if(role==='reprografia'&&e.status==='aprovada'&&!e.impressa_em)out.push({...base,tone:'warning',icon:'printer',title:'Prova liberada para impressão',group:'to_print'});
    }
    for(const r of requests){
      const base={key:`request:${r.id}:${r.status}`,at:r.atualizado_em||r.criado_em,target:{kind:'request',id:r.id},text:r.categoria==='materiais'?'Materiais e equipamentos':`Espaço: ${r.espaco||''}`};
      if(role==='admin'&&r.status==='pendente')out.push({...base,tone:'warning',icon:'request',title:'Nova solicitação de recursos',group:'request_pending'});
      if(role==='professor'&&r.solicitante_id===userId&&!['pendente','cancelada'].includes(r.status))out.push({...base,tone:r.status==='recusada'?'danger':['aprovada','concluida','em_atendimento'].includes(r.status)?'success':'warning',icon:'request',title:'Solicitação respondida pela coordenação',text:r.devolutiva||base.text,group:'request_answered'});
    }
    return out.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  }
  const uploadLessons=(lessons,role,userId)=>role==='professor'?lessons.filter(a=>a.professor_id===userId&&a.dia_avaliacao===true&&a.situacao==='ativo').slice().sort((a,b)=>String(a.data_aula).localeCompare(String(b.data_aula))):[];
  const unread=(items,seen)=>items.filter(n=>!seen.has(n.key)).length;
  return {flag,date,time,importData,docx,notifications,unread,uploadLessons};
})();
