'use strict';
window.OrbitaSecretariaRules = {
 allowed(role,view){return role!=='secretaria'||['secretaria','estudantes'].includes(view);},
 certificate(values){
  const start=String(values.inicio||''),end=String(values.fim||'');
  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
  if(!values.estudante_id||!valid(start)||!valid(end)||end<start)throw new Error('Selecione o estudante e um intervalo válido para o atestado.');
  const reason=String(values.justificativa||'').trim();if(!reason||reason.length>1000)throw new Error('Informe a justificativa, com até 1.000 caracteres.');
  return {estudante_id:values.estudante_id,inicio:start,fim:end,justificativa:reason};
 },
 report(students,lessons,attendance,certificates,filters={}){
  const byLesson=new Map(lessons.map(l=>[l.id,l]));
  return students.filter(s=>!filters.estudante||s.id===filters.estudante).map(s=>{
   const records=attendance.filter(r=>r.estudante_id===s.id).map(r=>({...r,aula:byLesson.get(r.aula_id)})).filter(r=>r.aula&&(!filters.turma||r.aula.turma_id===filters.turma)&&(!filters.inicio||r.aula.data_aula>=filters.inicio)&&(!filters.fim||r.aula.data_aula<=filters.fim));
   const absences=records.filter(r=>r.status==='F'||r.status==='J').map(r=>({...r,justificada:r.status==='J'||certificates.some(c=>c.estudante_id===s.id&&c.inicio<=r.aula.data_aula&&c.fim>=r.aula.data_aula)}));
   return {id:s.id,nome:s.nome_completo,total:absences.length,justificadas:absences.filter(r=>r.justificada).length,registros:absences};
  });
 },
 csv(rows){const cell=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';return '\uFEFF'+[['Estudante','Faltas registradas','Justificadas','Não justificadas'],...rows.map(r=>[r.nome,r.total,r.justificadas,r.total-r.justificadas])].map(row=>row.map(cell).join(';')).join('\r\n');}
};
