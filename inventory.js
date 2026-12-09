'use strict';
window.OrbitaInventory = function({ db, state, escapeHtml: esc, openModal, formatDate, isAdmin, refreshApplication, showMessage, requestDetail }) {
  const rules = window.OrbitaStockRules;
  let materials = [], requests = [], allocations = [], movements = [], unavailable = false;
  let tab = 'materiais';
  const filters = { busca:'', categoria:'', situacao:'ativo', baixo:false, professor:'', turma:'', data:'', status:'' };
  const stages = { reservada:'Reservado', separada:'Separado', retirada:'Retirado', cancelada:'Cancelado' };
  const statuses = { pendente:'Pendente', aprovada:'Aprovada', aprovada_parcialmente:'Aprovação parcial', em_atendimento:'Separado', concluida:'Retirado', recusada:'Recusada', cancelada:'Cancelada', ajustes_solicitados:'Ajustes solicitados' };
  const actions = { cadastro:'Cadastro',edicao:'Edição',entrada:'Entrada',ajuste:'Ajuste',reserva:'Reserva',separacao:'Separação',retirada:'Retirada',liberacao:'Liberação',inativacao:'Inativação',reativacao:'Reativação' };
  const amount = n => Number(n).toLocaleString('pt-BR',{maximumFractionDigits:3});
  const date = value => new Date(value).toLocaleString('pt-BR');
  const field = (label,name,value='',type='text',extra='') => `<label class="form-field"><span class="form-label">${label}</span><input class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const select = (label,key,options,value) => `<label class="form-field"><span class="form-label">${label}</span><select class="form-control" data-stock-filter="${key}"><option value="">Todos</option>${Object.entries(options).map(([id,name])=>`<option value="${esc(id)}" ${value===id?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`;
  const materialById = id => materials.find(m=>m.id===id);
  const planById = id => state.plans.find(p=>p.id===id);
  const classFor = r => state.classes.find(c=>c.id===planById(r.planejamento_id)?.turma_id);
  const badge = (label,tone) => `<span class="badge request-${tone}">${esc(label)}</span>`;
  const statusBadge = s => badge(statuses[s]||s, ['aprovada','em_atendimento','concluida'].includes(s)?'success':['recusada','cancelada'].includes(s)?'danger':'warning');
  async function rpc(name,args) {
    const {error} = await db.rpc(name,args);
    if(error) throw new Error(['PGRST202','42883'].includes(error.code)?'Instale o complemento do Estoque Institucional no banco do Orbita.':error.message);
    await refreshApplication();
  }
  function form(current = null) {
    if(!isAdmin()) throw new Error('Apenas a coordenação pode gerenciar o estoque.');
    if(unavailable) { showMessage('Instale o complemento de estoque antes de cadastrar materiais.','warning'); return; }
    const m = current || {nome:'',codigo:'',categoria:rules.categories[0],descricao:'',unidade:'unidades',quantidade:0,reservada:0,minima:0,localizacao:'',fornecedor:'',situacao:'ativo'};
    openModal(current?'Editar material':'Cadastrar material', `<form id="stockMaterialForm" class="form-grid">
      ${field('Nome do material','nome',m.nome,'text','required maxlength="200"')}${field('Código interno','codigo',m.codigo,'text','required maxlength="80"')}
      <label class="form-field"><span class="form-label">Categoria</span><select class="form-control" name="categoria">${rules.categories.map(c=>`<option ${c===m.categoria?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
      ${field('Unidade de medida','unidade',m.unidade,'text','required maxlength="40"')}
      ${field('Quantidade em estoque','quantidade',m.quantidade,'number',`required min="${Number(m.reservada)}" step="0.001"`)}${field('Quantidade mínima','minima',m.minima,'number','required min="0" step="0.001"')}
      ${current?`<p class="full-width text-muted">Reservado: ${amount(m.reservada)} · Disponível: ${amount(rules.available(m))} ${esc(m.unidade)}</p>`:''}
      ${field('Localização física','localizacao',m.localizacao,'text','required maxlength="200"')}${field('Fornecedor (opcional)','fornecedor',m.fornecedor||'','text','maxlength="200"')}
      <label class="form-field full-width"><span class="form-label">Descrição</span><textarea class="form-control" name="descricao" maxlength="2000">${esc(m.descricao)}</textarea></label>
      <label class="form-field"><span class="form-label">Situação</span><select class="form-control" name="situacao"><option value="ativo" ${m.situacao==='ativo'?'selected':''}>Ativo</option><option value="inativo" ${m.situacao==='inativo'?'selected':''}>Inativo</option></select></label>
      ${current?field('Motivo do ajuste de saldo','motivo','','text','maxlength="2000"'):''}
      </form>`,async()=>{
        const f=document.querySelector('#stockMaterialForm'); if(!f.reportValidity()) return false;
        const dados=rules.material({...Object.fromEntries(new FormData(f)),...(current?{versao:current.atualizado_em}:{})});
        if(current && dados.quantidade!==Number(current.quantidade) && !dados.motivo) throw new Error('Informe o motivo do ajuste de saldo.');
        await rpc('orbita_salvar_material',{dados,material:current?.id||null});
        showMessage(current?'Material atualizado; histórico preservado.':'Material cadastrado.','success'); return true;
      });
    document.querySelector('[data-save-modal]').textContent=current?'Salvar alterações':'Cadastrar material';
  }
  function historyMarkup(entries) {
    return `<ol class="request-history">${entries.map(e=>`<li><strong>${esc(actions[e.tipo]||e.tipo)}</strong> · ${esc(date(e.criado_em))}<p>${esc(materialById(e.material_id)?.nome||'Material')} · ${amount(e.quantidade)} · Saldo: ${amount(e.saldo)}<br>${esc(state.users.find(u=>u.id===e.autor_id)?.nome||'Coordenação')}${e.solicitacao_id?` · ${esc(planById(requests.find(r=>r.id===e.solicitacao_id)?.planejamento_id)?.titulo||'Solicitação')}`:''}</p>${e.observacao?`<p>${esc(e.observacao)}</p>`:''}${e.dados?.retirado_por?`<p>Retirado por: ${esc(e.dados.retirado_por)}</p>`:''}${e.dados?.antes?`<details><summary>Alterações do cadastro</summary><p>${Object.keys(e.dados.depois||{}).filter(k=>!['id','atualizado_em','disponivel','reservada'].includes(k)&&String(e.dados.antes[k])!==String(e.dados.depois[k])).map(k=>`${esc(({nome:'Nome',categoria:'Categoria',codigo:'Código',descricao:'Descrição',unidade:'Unidade',quantidade:'Saldo',minima:'Mínimo',localizacao:'Localização',fornecedor:'Fornecedor',situacao:'Situação'})[k]||k)}: ${esc(e.dados.antes[k]??'—')} → ${esc(e.dados.depois[k]??'—')}`).join('<br>')}</p></details>`:''}</li>`).join('')||'<li>Nenhuma movimentação registrada.</li>'}</ol>`;
  }
  async function detail(id) {
    const m=materialById(id); if(!m) return;
    const {data,error}=await db.from('orbita_estoque_movimentacoes').select('*').eq('material_id',id).order('criado_em',{ascending:false}).limit(100);
    if(error) throw error;
    openModal(m.nome,`<div class="stock-detail">${badge(m.situacao==='ativo'?'Ativo':'Inativo',m.situacao==='ativo'?'success':'neutral')}<p>${esc(m.codigo)} · ${esc(m.categoria)}</p><p>${esc(m.descricao||'Sem descrição')}</p><dl class="stock-facts"><div><dt>Em estoque</dt><dd>${amount(m.quantidade)} ${esc(m.unidade)}</dd></div><div><dt>Reservado</dt><dd>${amount(m.reservada)}</dd></div><div><dt>Disponível</dt><dd>${amount(rules.available(m))}</dd></div><div><dt>Mínimo</dt><dd>${amount(m.minima)}</dd></div><div><dt>Localização</dt><dd>${esc(m.localizacao)}</dd></div><div><dt>Fornecedor</dt><dd>${esc(m.fornecedor||'—')}</dd></div></dl><p>Atualizado em ${esc(date(m.atualizado_em))}</p><button class="btn btn-secondary" type="button" id="editStockMaterial">Editar material</button><h3>Histórico · últimas 100 movimentações</h3>${historyMarkup(data||[])}</div>`,async()=>true);
    document.querySelector('[data-save-modal]').hidden=true;
    document.querySelector('#editStockMaterial').addEventListener('click',()=>form(m));
  }
  async function attend(id) {
    const r=requests.find(x=>x.id===id); if(!r) return;
    if(unavailable) { showMessage('Instale o complemento de estoque para atender esta solicitação.','warning'); return; }
    const assigned=allocations.filter(a=>a.solicitacao_id===id);
    const action=r.status==='pendente'?'aprovar':assigned.some(a=>a.etapa==='reservada')?'separar':assigned.some(a=>a.etapa==='separada')?'retirar':null;
    const label=({aprovar:'Aprovar e reservar',separar:'Confirmar separação',retirar:'Registrar retirada'})[action];
    const plan=planById(r.planejamento_id);
    openModal('Atendimento de materiais',`<div class="stock-detail">${statusBadge(r.status)}<p><strong>${esc(plan?.titulo||'Planejamento')}</strong> · ${esc(classFor(r)?.nome||'')}<br>${esc(state.users.find(u=>u.id===r.solicitante_id)?.nome||'Professor')} · ${esc(formatDate(r.data_utilizacao))}</p><p>${esc(r.justificativa||'')}</p><form id="stockAttendForm" class="form-grid">
      ${r.itens.map((item,index)=>{ const a=assigned.find(a=>a.item_indice===index); const matches=materials.filter(m=>rules.compatible(m,item)); return `<fieldset class="stock-request-item full-width" data-stock-index="${index}"><legend>${esc(item.nome)} · ${amount(item.quantidade)} ${esc(item.unidade)}</legend>${action==='aprovar'?`<label class="form-field"><span class="form-label">Material do estoque</span><select class="form-control" name="material_id"><option value="">Não atender este item</option>${matches.map(m=>`<option value="${esc(m.id)}" ${m.nome.trim().toLowerCase()===item.nome.trim().toLowerCase()?'selected':''}>${esc(m.nome)} · ${esc(m.codigo)} · ${amount(rules.available(m))} disponíveis</option>`).join('')}</select></label>${field('Quantidade aprovada','quantidade',item.quantidade,'number',`min="0.001" max="${Number(item.quantidade)}" step="0.001" required`)}`:`<p>${a?`${esc(materialById(a.material_id)?.nome||'Material')} · ${amount(a.quantidade)} ${esc(item.unidade)} · ${esc(stages[a.etapa])}`:'Não reservado'}</p>`}</fieldset>`;}).join('')}
      ${action==='retirar'?field('Nome de quem retirou','retirado_por','','text','required maxlength="200"'):''}
      ${action?`<label class="form-field full-width"><span class="form-label">Observações / devolutiva</span><textarea class="form-control" name="observacao" maxlength="2000"></textarea></label>`:''}</form>
      <button class="btn btn-quiet" type="button" id="stockRequestHistory">Devolutiva e histórico da solicitação</button></div>`,async()=>{
        if(!action) return true;
        const f=document.querySelector('#stockAttendForm'); if(!f.reportValidity()) return false;
        const values=Object.fromEntries(new FormData(f));
        const itens=action==='aprovar'?[...f.querySelectorAll('[data-stock-index]')].map(el=>({item_indice:Number(el.dataset.stockIndex),material_id:el.querySelector('[name="material_id"]').value,quantidade:Number(el.querySelector('[name="quantidade"]').value)})).filter(i=>i.material_id):[];
        if(action==='aprovar'&&!itens.length) throw new Error('Selecione pelo menos um material do estoque.');
        if(action==='aprovar'&&itens.some(i=>i.quantidade>rules.available(materialById(i.material_id)))) throw new Error('Quantidade maior que a disponibilidade.');
        await rpc('orbita_atender_estoque',{solicitacao:id,acao:action,itens,observacao:values.observacao||'',retirado_por:values.retirado_por||''});
        showMessage(({aprovar:'Solicitação aprovada; materiais reservados.',separar:'Separação registrada.',retirar:'Retirada registrada; saldo e histórico atualizados.'})[action],'success'); return true;
      });
    const save=document.querySelector('[data-save-modal]'); save.hidden=!action; save.textContent=label||'Fechar';
    document.querySelector('#stockRequestHistory').addEventListener('click',()=>requestDetail(id).catch(e=>showMessage(e.message,'danger')));
  }
  function mount() {
    const root=document.querySelector('#inventoryWorkspace'); if(!root||!isAdmin()) return;
    if(!root.dataset.bound) {
      root.dataset.bound='true';
      root.addEventListener('change',e=>{const key=e.target.dataset.stockFilter;if(key){filters[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;mount();}});
      root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return; if(b.dataset.stockTab){tab=b.dataset.stockTab;mount();} else if(b.dataset.stockMaterial) detail(b.dataset.stockMaterial).catch(e=>showMessage(e.message,'danger')); else if(b.dataset.stockRequest) attend(b.dataset.stockRequest).catch(e=>showMessage(e.message,'danger'));});
    }
    const active=materials.filter(m=>m.situacao==='ativo'); const low=active.filter(rules.low);
    const pending=requests.filter(r=>['pendente','aprovada','aprovada_parcialmente','em_atendimento'].includes(r.status));
    const list=materials.filter(m=>(!filters.busca||`${m.nome} ${m.codigo} ${m.localizacao}`.toLowerCase().includes(filters.busca.toLowerCase()))&&(!filters.categoria||m.categoria===filters.categoria)&&(!filters.situacao||m.situacao===filters.situacao)&&(!filters.baixo||rules.low(m)));
    root.innerHTML=`${unavailable?'<div class="alert alert-warning"><p>O estoque aguarda instalação no banco do Orbita.</p><a class="btn btn-secondary" href="/downloads/orbita-estoque-institucional.sql" download>Baixar complemento SQL</a></div>':''}
      <div class="stock-summary"><div><span>Materiais ativos</span><strong>${active.length}</strong></div><div><span>Em reposição</span><strong class="request-warning">${low.length}</strong></div><div><span>Solicitações em aberto</span><strong>${pending.length}</strong></div></div>
      <div class="period-filter-tabs stock-tabs" role="group" aria-label="Área do estoque">${[['materiais','Materiais'],['solicitacoes','Solicitações'],['historico','Movimentações']].map(([key,label])=>`<button class="period-tab ${tab===key?'active':''}" type="button" data-stock-tab="${key}" aria-pressed="${tab===key}">${label}</button>`).join('')}</div>
      ${tab==='materiais'?`<div class="stock-filters">${field('Buscar material, código ou local','busca',filters.busca).replace('name="busca"','data-stock-filter="busca"')}${select('Categoria','categoria',Object.fromEntries(rules.categories.map(c=>[c,c])),filters.categoria)}${select('Situação','situacao',{ativo:'Ativo',inativo:'Inativo'},filters.situacao)}<label class="stock-low"><input type="checkbox" data-stock-filter="baixo" ${filters.baixo?'checked':''}> Somente abaixo do mínimo</label></div><div class="table-wrap"><table class="data-table stock-table"><thead><tr><th>Material</th><th>Disponível</th><th>Reservado</th><th>Mínimo</th><th>Localização</th><th>Situação</th><th></th></tr></thead><tbody>${list.map(m=>`<tr><td><strong>${esc(m.nome)}</strong><span class="table-secondary-text">${esc(m.codigo)} · ${esc(m.categoria)}</span></td><td class="${rules.low(m)?'request-warning':''}">${amount(rules.available(m))} ${esc(m.unidade)}</td><td>${amount(m.reservada)}</td><td>${amount(m.minima)}</td><td>${esc(m.localizacao)}</td><td>${badge(m.situacao==='inativo'?'Inativo':rules.low(m)?'Estoque baixo':'Disponível',m.situacao==='inativo'?'neutral':rules.low(m)?'warning':'success')}</td><td><button class="btn btn-secondary btn-sm" type="button" data-stock-material="${esc(m.id)}" aria-label="Consultar ${esc(m.nome)}">Consultar</button></td></tr>`).join('')||'<tr><td colspan="7">Nenhum material para estes filtros.</td></tr>'}</tbody></table></div>`:tab==='solicitacoes'?`<div class="stock-filters">${select('Professor','professor',Object.fromEntries(state.users.map(u=>[u.id,u.nome])),filters.professor)}${select('Turma','turma',Object.fromEntries(state.classes.map(c=>[c.id,c.nome])),filters.turma)}${field('Data de utilização','data',filters.data,'date').replace('name="data"','data-stock-filter="data"')}${select('Situação','status',statuses,filters.status)}</div><div>${requests.filter(r=>(!filters.professor||r.solicitante_id===filters.professor)&&(!filters.turma||classFor(r)?.id===filters.turma)&&(!filters.data||r.data_utilizacao===filters.data)&&(!filters.status||r.status===filters.status)).map(r=>`<button class="btn btn-quiet planning-request-row" type="button" data-stock-request="${esc(r.id)}"><span><strong>${esc(planById(r.planejamento_id)?.titulo||'Planejamento')}</strong><span class="table-secondary-text">${esc(classFor(r)?.nome||'')} · ${esc(state.users.find(u=>u.id===r.solicitante_id)?.nome||'Professor')} · ${esc(formatDate(r.data_utilizacao))}</span><span class="table-secondary-text">${r.itens.map(i=>`${esc(i.nome)} (${amount(i.quantidade)} ${esc(i.unidade)})`).join(' · ')}</span></span>${statusBadge(r.status)}</button>`).join('')||'<p class="text-muted">Nenhuma solicitação para estes filtros.</p>'}</div>`:`<h3>Últimas 100 movimentações</h3>${historyMarkup(movements)}`}`;
  }
  return { form, detail, attend, mount,
    async load() {
      materials=[];requests=[];allocations=[];movements=[];unavailable=false;
      if(!isAdmin()) return;
      const results=await Promise.all([db.from('orbita_estoque_materiais').select('*').order('nome'),db.from('orbita_estoque_atendimentos').select('*'),db.from('orbita_solicitacoes').select('*').eq('categoria','materiais').order('data_utilizacao'),db.from('orbita_estoque_movimentacoes').select('*').order('criado_em',{ascending:false}).limit(100)]);
      for(const r of results) if(r.error){if(['PGRST205','42P01'].includes(r.error.code)){unavailable=true;return;}throw r.error;}
      [materials,allocations,requests,movements]=results.map(r=>r.data||[]);
    }
  };
};
