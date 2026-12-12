'use strict';
window.OrbitaRequests = function({ db, state, escapeHtml: esc, openModal, formatDate, isAdmin, refreshApplication, showMessage, stockAttend }) {
  let rows = [];
  let unavailable = false;
  const filters = { professor: '', turma: '', inicio: '', fim: '', situacao: '' };
  let view = 'lista';
  let month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let pendingOnly = false;
  let calendarApi = null;
  let selectedAcademicYear = new Date().getFullYear();
  let selectedAcademicPeriod;
  const labels = { pendente: 'Aguardando coordenação', aprovada: 'Aprovada', aprovada_parcialmente: 'Aprovada parcialmente', recusada: 'Recusada', ajustes_solicitados: 'Ajustes solicitados', cancelada: 'Cancelada', em_atendimento: 'Em atendimento', concluida: 'Concluída' };
  const tone = status => ['aprovada', 'concluida', 'em_atendimento'].includes(status) ? 'success' : status === 'recusada' ? 'danger' : ['pendente','aprovada_parcialmente','ajustes_solicitados'].includes(status) ? 'warning' : 'neutral';
  const badge = status => `<span class="badge request-${tone(status)}">${esc(labels[status] || status)}</span>`;
  const field = (label, name, type = 'text', value = '', extra = '') => `<label class="form-field"><span class="form-label">${label}</span><input class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const text = (label, name, required = false) => `<label class="form-field full-width"><span class="form-label">${label}</span><textarea class="form-control" name="${name}" ${required ? 'required' : ''}></textarea></label>`;
  function item() {
    return `<div class="request-item">${field('Material ou equipamento','nome','text','','required')}${field('Quantidade','quantidade','number','1','min="1" step="1" required')}${field('Unidade de medida','unidade','text','','required')}${field('Especificação','especificacao')}<button class="btn btn-quiet" type="button" data-remove-item aria-label="Remover item" title="Remover item">×</button></div>`;
  }
  function conflictList(candidate) {
    try { return window.OrbitaOperations.reservationConflicts(rows.filter(row => row.categoria === 'espaco'), candidate); } catch { return []; }
  }
  function conflictMarkup(candidate) {
    const conflicts = conflictList(candidate);
    return conflicts.length ? `<div class="request-warning"><strong>Conflitos de horário</strong><ul>${conflicts.map(row => `<li>${esc(row.espaco)} · ${esc(row.horario_inicio.slice(0,5))}–${esc(row.horario_fim.slice(0,5))} · ${esc(state.plans.find(plan => plan.id === row.planejamento_id)?.titulo || 'Atividade')} · ${badge(row.status)}</li>`).join('')}</ul></div>` : '<p class="text-muted">Nenhum conflito entre as solicitações visíveis. A disponibilidade será confirmada pela coordenação.</p>';
  }
  function categoryFields(category, plan) {
    return `${field('Data de utilização','data_utilizacao','date',plan.data_prevista || '', 'required')}${category === 'materiais' ? `${text('Justificativa pedagógica','justificativa',true)}<div id="requestItems" class="full-width">${item()}</div><button class="btn btn-secondary" type="button" id="addRequestItem">+ Adicionar item</button>` : `${field('Espaço desejado','espaco','text','','required list="requestSpaces"')}<datalist id="requestSpaces">${['Laboratório de informática','Laboratório de ciências','Auditório','Quadra esportiva','Sala maker','Biblioteca'].map(name => `<option value="${name}"></option>`).join('')}</datalist>${field('Horário de início','horario_inicio','time','','required')}${field('Horário de término','horario_fim','time','','required')}${field('Participantes estimados','participantes','number','','min="1" step="1" required')}${text('Descrição da atividade','descricao')}${text('Necessidades adicionais','necessidades_adicionais')}<div id="requestConflicts" class="full-width"></div>`}`;
  }
  function create(plan, category = 'materiais') {
    if (unavailable) {
      openModal('Solicitações — instalação pendente', `<p>As solicitações ainda não foram ativadas no banco existente.</p>${isAdmin() ? '<a class="btn btn-secondary" href="/downloads/orbita-integracao-2-1.sql" download>Baixar instalação SQL</a>' : '<p>A coordenação precisa concluir a instalação.</p>'}`, async () => true);
      document.querySelector('[data-save-modal]').hidden = true;
      return;
    }
    openModal(`Solicitar recursos: ${plan.titulo}`, `<p class="text-muted">${esc(state.classes.find(turma => turma.id === plan.turma_id)?.nome || '')} · ${esc(formatDate(plan.data_prevista))}</p><form id="requestForm" class="form-grid"><label class="form-field full-width"><span class="form-label">Categoria</span><select class="form-control" id="requestCategory"><option value="materiais" ${category === 'materiais' ? 'selected' : ''}>Materiais e equipamentos</option><option value="espaco" ${category === 'espaco' ? 'selected' : ''}>Reserva de espaço físico</option></select></label>${categoryFields(category, plan)}</form>`, async () => {
      const form = document.querySelector('#requestForm');
      if (!form.reportValidity()) return false;
      const values = Object.fromEntries(new FormData(form));
      const input = { ...values, planejamento_id: plan.id };
      const dados = category === 'materiais' ? window.OrbitaOperations.materialRequest({ ...input, itens: [...document.querySelectorAll('.request-item')].map(row => Object.fromEntries([...row.querySelectorAll('input')].map(input => [input.name,input.value]))) }) : window.OrbitaOperations.spaceRequest(input);
      const { error } = await db.rpc('orbita_enviar_solicitacao', { dados: { ...dados, categoria: category } });
      if (error) throw error;
      await refreshApplication();
      showMessage('Solicitação enviada à coordenação.', 'success');
      return true;
    });
    document.querySelector('[data-save-modal]').textContent = 'Enviar solicitação';
    document.querySelector('#requestCategory').addEventListener('change', event => create(plan, event.target.value));
    const form = document.querySelector('#requestForm');
    form.addEventListener('click', event => {
      if (event.target.closest('#addRequestItem')) document.querySelector('#requestItems').insertAdjacentHTML('beforeend',item());
      const remove = event.target.closest('[data-remove-item]');
      if (remove && document.querySelectorAll('.request-item').length > 1) remove.closest('.request-item').remove();
    });
    if (category === 'espaco') form.addEventListener('input', () => {
      const values = Object.fromEntries(new FormData(form));
      document.querySelector('#requestConflicts').innerHTML = values.espaco && values.data_utilizacao && values.horario_inicio && values.horario_fim ? conflictMarkup(values) : '';
    });
  }
  async function detail(id) {
    const row = rows.find(row => row.id === id);
    if (!row) throw new Error('Solicitação não encontrada.');
    const { data: history, error } = await db.from('orbita_solicitacoes_historico').select('status,devolutiva,criado_em').eq('solicitacao_id',id).order('criado_em');
    if (error) throw error;
    let stockItems = [];
    if (row.categoria === 'materiais') {
      const result = await db.from('orbita_estoque_atendimentos').select('item_indice,quantidade,etapa,retirado_por,atualizado_em').eq('solicitacao_id',id).order('item_indice');
      if (result.error && !['PGRST205','42P01'].includes(result.error.code)) throw result.error;
      stockItems = result.data || [];
    }
    const next = Object.keys(labels).filter(status => {
      if (stockItems.length && ['em_atendimento','concluida'].includes(status)) return false;
      if (stockAttend && row.categoria === 'materiais' && row.status === 'pendente' && ['aprovada','aprovada_parcialmente'].includes(status)) return false;
      try { return window.OrbitaOperations.assertRequestTransition(row.status,status,'Devolutiva'); } catch { return false; }
    });
    const canReply = isAdmin() && next.length > 0;
    openModal(row.categoria === 'materiais' ? 'Materiais e equipamentos' : `Reserva: ${row.espaco}`, `<div class="request-detail">${badge(row.status)}<p><strong>${esc(state.plans.find(plan => plan.id === row.planejamento_id)?.titulo || '')}</strong> · ${esc(formatDate(row.data_utilizacao))}</p>${row.categoria === 'materiais' ? `<p>${esc(row.justificativa)}</p><ul>${row.itens.map(item => `<li>${esc(item.nome)} — ${esc(item.quantidade)} ${esc(item.unidade)}${item.especificacao ? ` · ${esc(item.especificacao)}` : ''}</li>`).join('')}</ul>` : `<p>${esc(row.horario_inicio.slice(0,5))}–${esc(row.horario_fim.slice(0,5))} · ${esc(row.participantes)} participantes</p><p>${esc(row.descricao || '')}</p><p>${esc(row.necessidades_adicionais || '')}</p>${isAdmin() ? conflictMarkup(row) : ''}`}<p class="request-${tone(row.status)} request-feedback">${esc(row.devolutiva || 'Aguardando devolutiva da coordenação.')}</p>${isAdmin() && stockAttend && row.categoria === 'materiais' ? '<button class="btn btn-secondary" type="button" id="requestStockAttend">Atender no estoque</button>' : ''}${stockItems.length ? `<h3>Atendimento do estoque</h3><ul>${stockItems.map(item => `<li>${esc(row.itens[item.item_indice]?.nome || 'Material')} · ${esc(item.quantidade)} ${esc(row.itens[item.item_indice]?.unidade || '')} · ${esc(({reservada:'Reservado',separada:'Separado',retirada:'Retirado',cancelada:'Cancelado'})[item.etapa] || item.etapa)}${item.retirado_por ? ` · ${esc(item.retirado_por)}` : ''}</li>`).join('')}</ul>` : ''}<h3>Histórico</h3><ol class="request-history">${(history || []).map(entry => `<li>${esc(new Date(entry.criado_em).toLocaleString('pt-BR'))} · ${badge(entry.status)}<p>${esc(entry.devolutiva || '')}</p></li>`).join('')}</ol>${canReply ? `<form id="requestReply" class="form-grid"><label class="form-field full-width"><span class="form-label">Devolutiva da coordenação</span><select class="form-control" name="status">${next.map(status => `<option value="${status}">${esc(labels[status])}</option>`).join('')}</select></label>${text('Observações / motivo','devolutiva')}</form>` : ''}</div>`, async () => {
      if (!canReply) return true;
      const values = Object.fromEntries(new FormData(document.querySelector('#requestReply')));
      window.OrbitaOperations.assertRequestTransition(row.status,values.status,values.devolutiva);
      if (['aprovada_parcialmente','ajustes_solicitados'].includes(values.status) && !values.devolutiva.trim()) throw new Error('Informe a devolutiva.');
      const { error } = await db.rpc('orbita_responder_solicitacao',{ solicitacao: row.id, situacao: values.status, resposta: values.devolutiva, status_anterior: row.status });
      if (error) throw error;
      await refreshApplication();
      showMessage('Devolutiva registrada e histórico atualizado.', 'success');
      return true;
    });
    const save = document.querySelector('[data-save-modal]');
    save.textContent = 'Enviar devolutiva'; save.hidden = !canReply;
    document.querySelector('#requestStockAttend')?.addEventListener('click', () => stockAttend(id).catch(error => showMessage(error.message,'danger')));
  }
  function filteredPlans() {
    return state.plans.filter(plan => {
      const turma = state.classes.find(item => item.id === plan.turma_id);
      const date = String(plan.data_prevista || '').slice(0, 10);
      return (!filters.professor || turma?.professor_id === filters.professor) &&
        (!filters.turma || plan.turma_id === filters.turma) &&
        (!filters.inicio || date >= filters.inicio) && (!filters.fim || date <= filters.fim) &&
        (!filters.situacao || (filters.situacao.startsWith('plano:') ? plan.status === filters.situacao.slice(6) : rows.some(row => row.planejamento_id === plan.id && row.status === filters.situacao)));
    }).sort((a,b) => String(a.data_prevista).localeCompare(String(b.data_prevista)));
  }
  const iso = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const academicPeriods = () => calendarApi?.periods(selectedAcademicYear) || [];
  const academicYears = () => [...new Set([new Date().getFullYear(), selectedAcademicYear, ...(calendarApi?.periods() || []).map(period => period.ano)])].sort((a,b) => b-a);
  const currentAcademicPeriod = () => academicPeriods().find(period => String(period.numero) === String(selectedAcademicPeriod)) || null;
  function syncAcademicPeriod() {
    if (selectedAcademicPeriod === null) return;
    let selected = currentAcademicPeriod();
    if (!selected) {
      const today = iso(new Date());
      selected = academicPeriods().find(period => period.data_inicio <= today && period.data_final >= today) || academicPeriods()[0] || null;
      selectedAcademicPeriod = selected ? String(selected.numero) : null;
      if (selected) { filters.inicio = selected.data_inicio; filters.fim = selected.data_final; }
    }
  }
  const period = () => {
    const selected = currentAcademicPeriod();
    return selected ? { inicio:selected.data_inicio, fim:selected.data_final } : { inicio: filters.inicio || iso(month), fim: filters.fim || iso(new Date(month.getFullYear(), month.getMonth() + 1, 0)) };
  };
  const academicPeriodName = () => { const selected = currentAcademicPeriod(); return selected ? window.OrbitaOperations.academicPeriodLabel(selected.regime,selected.numero) : 'Período personalizado'; };
  const dayLabel = data => { const text = new Date(`${data}T00:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }); return text.charAt(0).toUpperCase() + text.slice(1); };
  const planStatus = plan => plan.status === 'realizado' ? 'Realizado' : 'Pendente';
  const teacher = turma => state.users.find(user => user.id === turma.professor_id)?.nome || '';
  function dayTurmas() {
    return (filters.turma ? state.classes.filter(turma => turma.id === filters.turma) : state.classes.filter(turma => !filters.professor || turma.professor_id === filters.professor))
      .filter(turma => (state.classDays || []).some(day => day.turma_id === turma.id && day.ativo !== false))
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  }
  function organize(turma, plans) {
    const { inicio, fim } = period();
    const result = window.OrbitaBulk.classDayOrganization({ turma, classDays: state.classDays || [], plans, start: inicio, end: fim,
      blockers: data => [...(calendarApi?.blockers(turma.id, data) || []).map(event => event.nome), ...window.OrbitaOperations.nationalHolidays(Number(data.slice(0,4))).filter(day => day.data === data).map(day => `Feriado nacional — ${day.nome}`)] });
    return { ...result, horarios: [...new Set((state.classDays || []).filter(day => day.turma_id === turma.id && day.ativo !== false).sort((a,b) => a.dia_semana - b.dia_semana).map(day => `${dayLabel(iso(new Date(2023, 0, 1 + Number(day.dia_semana)))).split(',')[0]}${day.horario ? ` ${day.horario}` : ''}`))].join('; ') };
  }
  function dayMarkup(plans) {
    const turmas = dayTurmas();
    const { inicio, fim } = period();
    const availablePeriods = academicPeriods();
    const periodName = academicPeriodName();
    const selectors = `<div class="academic-period-selector"><label class="form-field"><span class="form-label">Ano letivo</span><select class="form-control" data-academic-year>${academicYears().map(year => `<option value="${year}" ${year === selectedAcademicYear ? 'selected' : ''}>${year}</option>`).join('')}</select></label><label class="form-field"><span class="form-label">Período para organizar e baixar</span><select class="form-control" data-academic-period><option value="" ${selectedAcademicPeriod === null ? 'selected' : ''}>Período personalizado</option>${availablePeriods.map(item => `<option value="${item.numero}" ${String(item.numero) === String(selectedAcademicPeriod) ? 'selected' : ''}>${esc(window.OrbitaOperations.academicPeriodLabel(item.regime,item.numero))}</option>`).join('')}</select></label></div>${!availablePeriods.length ? `<div class="alert alert-info">Nenhum período letivo configurado para ${selectedAcademicYear}. ${isAdmin() ? `<button class="btn btn-secondary" type="button" data-configure-periods="${selectedAcademicYear}">Configurar períodos letivos</button>` : 'A coordenação pode configurar no Calendário Institucional.'}</div>` : ''}`;
    if (!turmas.length) return `${selectors}<p class="empty-state">Nenhuma turma com dias de aula cadastrados para os filtros selecionados.</p>`;
    return `<section class="class-day-plans" aria-label="Planejamentos por dias de aula">${selectors}<div class="planning-toolbar"><p class="text-muted"><strong>${esc(periodName)}</strong> · ${esc(formatDate(inicio))} a ${esc(formatDate(fim))}. Para datas livres, use os filtros De e Até.</p>${turmas.length > 1 ? `<button class="btn btn-primary" type="button" data-signature-pdf="">Baixar ${esc(periodName)} — todas as turmas (PDF)</button>` : ''}</div>${turmas.map(turma => {
      const { dias, fora, horarios } = organize(turma, plans);
      return `<article class="card class-day-card"><div class="planning-toolbar"><div><h3>${esc(turma.nome)}</h3><span class="table-secondary-text">${esc(teacher(turma) || 'Sem professor definido')} · ${esc(horarios)}</span></div><button class="btn btn-secondary" type="button" data-signature-pdf="${esc(turma.id)}">Baixar ${esc(periodName)} (PDF)</button></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Dia de aula</th><th>Planejamento</th></tr></thead><tbody>${dias.length ? dias.map(dia => `<tr class="${dia.bloqueios.length ? 'plan-blocked' : ''}"><td><span class="table-primary-text">${esc(dayLabel(dia.data))}</span><span class="table-secondary-text">${esc(dia.horarios.join(', '))}</span></td><td>${dia.bloqueios.length ? `<span class="calendar-block-reason">Sem aula: ${esc(dia.bloqueios.join(', '))}</span>` : ''}${dia.planos.length ? dia.planos.map(plan => `<div class="class-day-plan"><span class="table-primary-text">${esc(plan.titulo)}</span> <span class="badge ${plan.status === 'realizado' ? 'badge-completed' : 'badge-pending'}">${planStatus(plan)}</span>${plan.descricao ? `<span class="table-secondary-text">${esc(plan.descricao)}</span>` : ''}</div>`).join('') : dia.bloqueios.length ? '' : '<span class="text-muted">Sem planejamento registrado</span>'}</td></tr>`).join('') : '<tr><td colspan="2"><span class="text-muted">Nenhum dia de aula no período.</span></td></tr>'}</tbody></table></div>${fora.length ? `<p class="request-warning">Fora dos dias de aula: ${fora.map(plan => `${esc(formatDate(plan.data))} — ${esc(plan.titulo)}`).join('; ')}</p>` : ''}</article>`;
    }).join('')}</section>`;
  }
  function downloadSignature(turmaId) {
    const plans = filteredPlans();
    const { inicio, fim } = period();
    const turmas = dayTurmas().filter(turma => !turmaId || turma.id === turmaId);
    const periodName = academicPeriodName();
    if (!turmas.length) throw new Error('Nenhuma turma com dias de aula para baixar.');
    const ctx = document.createElement('canvas').getContext('2d');
    const measure = (value, size) => { if (!ctx) return String(value).length * size * 0.52; ctx.font = `${size}px Helvetica, Arial, sans-serif`; return ctx.measureText(value).width; };
    const secoes = turmas.map(turma => {
      const { dias, fora, horarios } = organize(turma, plans);
      return { turma: turma.nome, professor: teacher(turma), periodo: `${periodName} · ${formatDate(inicio)} a ${formatDate(fim)}`, horarios,
        dias: dias.map(dia => ({ rotulo: dayLabel(dia.data), horarios: dia.horarios.join(', '), bloqueio: dia.bloqueios.join(', '), planos: dia.planos.map(plan => ({ titulo: plan.titulo, descricao: plan.descricao || '', situacao: planStatus(plan) })) })),
        fora: fora.map(plan => ({ rotulo: formatDate(plan.data), titulo: plan.titulo, situacao: planStatus(plan) })) };
    });
    const bytes = window.OrbitaBulk.signaturePdf({ titulo: `Orbita — Planejamentos · ${periodName} ${selectedAcademicYear}`, secoes, emitidoEm: new Date().toLocaleString('pt-BR') }, measure);
    const slug = (turmas.length === 1 ? turmas[0].nome : 'turmas').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const periodSlug = periodName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    link.download = `orbita-${periodSlug}-${selectedAcademicYear}-${slug}-${inicio}_${fim}.pdf`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    showMessage('Organização baixada para assinatura.', 'success');
  }
  function mountWorkspace(redraw, calendar) {
    if (calendar) calendarApi = calendar;
    let root = document.querySelector('#planningWorkspace');
    if (!root) {
      root = document.createElement('div'); root.id = 'planningWorkspace';
      document.querySelector('#view-planejamentos > .card').before(root);
      root.addEventListener('change', event => {
        if (event.target.hasAttribute('data-academic-year')) {
          selectedAcademicYear = Number(event.target.value);
          selectedAcademicPeriod = undefined;
          syncAcademicPeriod(); redraw(); return;
        }
        if (event.target.hasAttribute('data-academic-period')) {
          selectedAcademicPeriod = event.target.value || null;
          const selected = currentAcademicPeriod();
          if (selected) { filters.inicio = selected.data_inicio; filters.fim = selected.data_final; }
          redraw(); return;
        }
        const key = event.target.dataset.planFilter;
        if (key) {
          filters[key] = event.target.value;
          if (['inicio','fim'].includes(key)) selectedAcademicPeriod = null;
          redraw();
        }
      });
      root.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.configurePeriods) { calendarApi?.periodForm(Number(button.dataset.configurePeriods)); return; }
        if (button.hasAttribute('data-signature-pdf')) { try { downloadSignature(button.dataset.signaturePdf); } catch (error) { showMessage(error.message, 'danger'); } return; }
        if (button.dataset.planView) view = button.dataset.planView;
        else if (button.hasAttribute('data-clear-filters')) { Object.keys(filters).forEach(key => filters[key] = ''); pendingOnly = false; selectedAcademicPeriod = undefined; }
        else if (button.hasAttribute('data-pending-only')) pendingOnly = !pendingOnly;
        else if (button.dataset.monthStep) month = new Date(month.getFullYear(), month.getMonth() + Number(button.dataset.monthStep), 1);
        else if (button.hasAttribute('data-month-today')) month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        else if (button.dataset.calendarDate) { filters.inicio = button.dataset.calendarDate; filters.fim = button.dataset.calendarDate; view = 'lista'; }
        else if (button.dataset.requestDetail) { detail(button.dataset.requestDetail).catch(error => showMessage(error.message, 'danger')); return; }
        else return;
        redraw();
      });
    }
    const options = (items, value, label, selected) => items.map(item => `<option value="${esc(item[value])}" ${item[value] === selected ? 'selected' : ''}>${esc(item[label])}</option>`).join('');
    const select = (label, key, choices) => `<label class="form-field"><span class="form-label">${label}</span><select class="form-control" data-plan-filter="${key}"><option value="">Todos</option>${choices}</select></label>`;
    if (view === 'dias') syncAcademicPeriod();
    const plans = filteredPlans();
    const ids = new Set(plans.map(plan => plan.id));
    const visibleRows = rows.filter(row => ids.has(row.planejamento_id) && (!filters.situacao || filters.situacao.startsWith('plano:') || row.status === filters.situacao));
    const pending = visibleRows.filter(row => ['pendente','ajustes_solicitados','aprovada_parcialmente','em_atendimento'].includes(row.status));
    const displayedRows = pendingOnly ? pending : visibleRows;
    const start = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const dateKey = day => `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    root.innerHTML = `<div class="planning-filters">${select('Professor','professor',options(state.users.filter(user => state.classes.some(turma => turma.professor_id === user.id)),'id','nome',filters.professor))}${select('Turma','turma',options(state.classes,'id','nome',filters.turma))}${field('De','filterStart','date',filters.inicio).replace('name="filterStart"','data-plan-filter="inicio"')}${field('Até','filterEnd','date',filters.fim).replace('name="filterEnd"','data-plan-filter="fim"')}${select('Situação','situacao',Object.entries({ 'plano:pendente':'Planejamento pendente', 'plano:realizado':'Planejamento realizado', ...labels }).map(([key,label]) => `<option value="${key}" ${filters.situacao === key ? 'selected' : ''}>${esc(label)}</option>`).join(''))}<button class="btn btn-quiet" type="button" data-clear-filters>Limpar filtros</button></div>
      <div class="planning-toolbar"><div class="period-filter-tabs" role="group" aria-label="Visualização dos planejamentos">${[['lista','Lista'],['calendario','Calendário'],['dias','Dias de aula']].map(([key,label]) => `<button class="period-tab ${view === key ? 'active' : ''}" type="button" data-plan-view="${key}" aria-pressed="${view === key}">${label}</button>`).join('')}</div><span class="text-muted" role="status">${plans.length} planejamento${plans.length === 1 ? '' : 's'}</span></div>
      ${view === 'calendario' ? `<section class="planning-calendar" aria-label="Calendário de planejamentos"><div class="planning-toolbar"><button class="btn btn-secondary" type="button" data-month-step="-1" aria-label="Mês anterior" title="Mês anterior">‹</button><h3>${esc(month.toLocaleDateString('pt-BR',{month:'long',year:'numeric'}))}</h3><div><button class="btn btn-quiet" type="button" data-month-today>Hoje</button><button class="btn btn-secondary" type="button" data-month-step="1" aria-label="Próximo mês" title="Próximo mês">›</button></div></div><div class="planning-calendar-grid">${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(day => `<span class="calendar-weekday">${day}</span>`).join('')}${Array.from({length:start},() => '<span aria-hidden="true"></span>').join('')}${Array.from({length:days},(_,index) => { const date = dateKey(index+1); const entries = plans.filter(plan => String(plan.data_prevista).slice(0,10) === date); return `<button class="btn btn-quiet calendar-day ${entries.length ? 'has-plans' : ''}" type="button" data-calendar-date="${date}" aria-label="${esc(formatDate(date))}, ${entries.length} planejamentos"><strong>${index+1}</strong>${entries.length ? `<span>${entries.length} <span class="calendar-long-label">atividade${entries.length === 1 ? '' : 's'}</span></span><span class="calendar-long-label">${esc(entries[0].titulo)}</span>` : ''}</button>`; }).join('')}</div></section>` : ''}
      ${view === 'dias' ? dayMarkup(plans) : ''}
      <section class="planning-requests" aria-label="Solicitações dos planejamentos"><div class="planning-toolbar"><h3>Solicitações</h3><button class="btn btn-secondary" type="button" data-pending-only aria-pressed="${pendingOnly}">Pendências <span class="badge request-warning">${pending.length}</span></button></div>${unavailable ? '<p class="request-warning">Solicitações aguardam instalação pela coordenação.</p>' : displayedRows.length ? `<div class="planning-request-list">${displayedRows.map(row => { const plan = state.plans.find(item => item.id === row.planejamento_id); const turma = state.classes.find(item => item.id === plan?.turma_id); return `<button class="btn btn-quiet planning-request-row" type="button" data-request-detail="${esc(row.id)}"><span><strong>${esc(plan?.titulo || '')}</strong><span class="table-secondary-text">${esc(turma?.nome || '')} · ${esc(formatDate(row.data_utilizacao))} · ${esc(row.categoria === 'materiais' ? 'Materiais' : row.espaco)}</span></span>${badge(row.status)}</button>`; }).join('')}</div>` : '<p class="text-muted">Nenhuma solicitação para os filtros selecionados.</p>'}</section>`;
    document.querySelector('#plansBody').closest('article').hidden = view !== 'lista';
  }
  return {
    filteredPlans, mountWorkspace, rows: () => rows,
    materialFields: () => categoryFields('materiais', { data_prevista: '' }),
    bindMaterialItems(form) {
      form.addEventListener('click', event => {
        if (event.target.closest('#addRequestItem')) form.querySelector('#requestItems').insertAdjacentHTML('beforeend', item());
        const remove = event.target.closest('[data-remove-item]');
        if (remove && form.querySelectorAll('.request-item').length > 1) remove.closest('.request-item').remove();
      });
    },
    readMaterials(form) {
      return window.OrbitaOperations.materialRequest({
        planejamento_id: 'novo-planejamento',
        data_utilizacao: form.querySelector('[name="data_utilizacao"]').value,
        justificativa: form.querySelector('[name="justificativa"]').value,
        itens: [...form.querySelectorAll('.request-item')].map(row => Object.fromEntries([...row.querySelectorAll('input')].map(input => [input.name, input.value])))
      });
    },
    async load(plans) {
      rows = []; unavailable = false;
      if (!plans.length) return;
      const { data, error } = await db.from('orbita_solicitacoes').select('*').in('planejamento_id',plans.map(plan => plan.id)).order('criado_em');
      if (error) {
        if (['PGRST205','42P01'].includes(error.code)) { unavailable = true; return; }
        throw error;
      }
      rows = data || [];
    },
    summary(plan) {
      return `<div class="request-summary">${rows.filter(row => row.planejamento_id === plan.id).map(row => `<button class="btn btn-quiet request-summary-button" type="button" data-request-detail="${esc(row.id)}">${esc(row.categoria === 'materiais' ? 'Materiais' : row.espaco)} · ${badge(row.status)}${row.devolutiva ? `<span class="table-secondary-text">${esc(row.devolutiva)}</span>` : ''}</button>`).join('')}</div>`;
    },
    create(planId, category = 'materiais') {
      const plan = state.plans.find(plan => plan.id === planId);
      if (!plan) throw new Error('Planejamento não encontrado.');
      create(plan, category);
    }, detail
  };
};
