'use strict';
window.OrbitaGradeRules = (() => {
 const defaults = () => [{codigo:'P1',maximo:3},{codigo:'P2',maximo:3},{codigo:'TC',maximo:2},{codigo:'SD',maximo:1},{codigo:'IC',maximo:1}];
 function definitions(input) {
  if(!Array.isArray(input)||!input.length||input.length>20)throw new Error('Cadastre de 1 a 20 avaliações.');
  const seen=new Set();
  return input.map(item=>{const codigo=String(item.codigo||'').trim().toUpperCase();const maximo=Number(String(item.maximo).replace(',','.'));
   if(!/^[A-Z0-9_-]{1,12}$/.test(codigo)||seen.has(codigo))throw new Error('Use códigos únicos de até 12 letras, números, hífen ou sublinhado.');
   if(!Number.isFinite(maximo)||maximo<=0||maximo>100||Math.abs(maximo*100-Math.round(maximo*100))>0.000001)throw new Error(`${codigo}: informe a pontuação máxima entre 0,01 e 100, com até duas casas decimais.`);
   seen.add(codigo);return {codigo,maximo};});
 }
 function scores(defs,input) {
  const result={};const valid=definitions(defs);
  for(const key of Object.keys(input))if(!valid.some(d=>d.codigo===key))throw new Error('Avaliação não cadastrada pela coordenação.');
  for(const d of valid){const value=input[d.codigo];if(value==null||String(value).trim()===''){result[d.codigo]=null;continue;}
   const n=Number(String(value).trim().replace(',','.'));
   if(!Number.isFinite(n)||n<0||n>d.maximo||Math.abs(n*100-Math.round(n*100))>0.000001)throw new Error(`${d.codigo}: a nota deve ficar entre 0 e ${d.maximo}, com até duas casas decimais.`);
   result[d.codigo]=n;
  }return result;
 }
 function summary(defs,students,records){
  const valid=definitions(defs);const maximo=Math.round(valid.reduce((s,d)=>s+d.maximo,0)*100)/100;
  const rows=students.map(student=>{const notas=scores(valid,records.find(r=>r.estudante_id===student.id)?.notas||{});const faltam=valid.filter(d=>notas[d.codigo]===null).map(d=>d.codigo);return {student,notas,faltam,total:Math.round(Object.values(notas).reduce((s,n)=>s+(n??0),0)*100)/100};});
  return {rows,maximo,pendentes:rows.reduce((s,r)=>s+r.faltam.length,0),completo:rows.length>0&&rows.every(r=>!r.faltam.length)};
 }
 function assertComplete(defs,students,records){const result=summary(defs,students,records);if(!students.length)throw new Error('Nenhum estudante ativo nesta turma.');if(!result.completo)throw new Error(`Faltam ${result.pendentes} nota(s): ${result.rows.filter(r=>r.faltam.length).map(r=>`${r.student.nome_completo}: ${r.faltam.join(', ')}`).join('; ')}.`);return result;}
 return {defaults,definitions,scores,summary,assertComplete};
})();
