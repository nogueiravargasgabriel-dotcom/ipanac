'use strict';
window.OrbitaCalendar = function({ db, state, escapeHtml: esc, openModal, formatDate, isAdmin, refreshApplication, showMessage }) {
  const categories = {
    feriado_nacional: 'Feriado nacional', feriado_estadual: 'Feriado estadual', feriado_municipal: 'Feriado municipal',
    recesso: 'Recesso escolar', ferias: 'Férias', formacao_pedagogica: 'Formação pedagógica',
    evento_institucional: 'Evento institucional', sem_atividades: 'Dia sem atividades extraclasse', suspensao: 'Suspensão excepcional'
  };
  const actionLabels = { cadastro: 'Cadastro', edicao: 'Edição', cancelamento: 'Cancelamento', reativacao: 'Reativação' };
  let rows = [];
  let periodRows = [];
  let unavailable = false;
  let periodsUnavailable = false;
  let view = 'mensal';
  let cursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const filters = { categoria: '', situacao: '', turma: '' };
  const dateValue = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const utcDate = text => new Date(`${text}T00:00:00Z`);
  const classById = id => state.classes.find(item => item.id === id);
  const scopeMatches = (event, classId) => {
    if (!classId) return true;
    const turma = classById(classId);
    if (!turma) return false;
    return event.abrangencia === 'institucional' ||
      (event.abrangencia === 'turmas' && (event.turma_ids || []).includes(classId)) ||
      (event.abrangencia === 'modalidades' && (event.modalidades || []).includes(turma.modalidade));
  };
  const visibleRows = () => rows.filter(event =>
    (!filters.categoria || event.categoria === filters.categoria) &&
    (!filters.situacao || event.situacao === filters.situacao) && scopeMatches(event, filters.turma));
  const onDate = (events, date) => events.filter(event => event.data_inicio <= date && event.data_final >= date);
  const blockers = (classId, date) => {
    const turma = classById(classId);
    if (!turma || !date) return [];
    return window.OrbitaOperations.blockingEventsOnDate(rows, utcDate(date), turma);
  };
  const categoryOptions = selected => Object.entries(categories).map(([key,label]) => `<option value="${key}" ${selected === key ? 'selected' : ''}>${esc(label)}</option>`).join('');
  const scopeText = event => event.abrangencia === 'institucional' ? 'Toda a instituição' : event.abrangencia === 'turmas'
    ? (event.turma_ids || []).map(id => classById(id)?.nome || 'Turma removida').join(', ')
    : (event.modalidades || []).join(', ');
  const badge = event => `<span class="badge ${event.situacao === 'cancelado' ? 'badge-neutral' : event.bloqueia_aulas ? 'badge-absent' : 'badge-completed'}">${event.situacao === 'cancelado' ? 'Cancelado' : event.bloqueia_aulas ? 'Sem aula' : 'Informativo'}</span>`;
  const field = (label, name, type, value, extra = '') => `<label class="form-field"><span class="form-label">${label}</span><input class="form-control" name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;

  function scopeFields(scope, event = {}) {
    if (scope === 'institucional') return '<p class="text-muted full-width">O registro será aplicado a toda a instituição.</p>';
    if (scope === 'turmas') return `<fieldset class="calendar-scope full-width"><legend>Turmas</legend>${state.classes.map(turma => `<label><input type="checkbox" name="turma_ids" value="${esc(turma.id)}" ${(event.turma_ids || []).includes(turma.id) ? 'checked' : ''}> ${esc(turma.nome)}</label>`).join('') || '<p>Nenhuma turma disponível.</p>'}</fieldset>`;
    const modalities = [...new Set(state.classes.map(turma => turma.modalidade).filter(Boolean))].sort((a,b) => a.localeCompare(b,'pt-BR'));
    return `<fieldset class="calendar-scope full-width"><legend>Modalidades / grupos</legend>${modalities.map(name => `<label><input type="checkbox" name="modalidades" value="${esc(name)}" ${(event.modalidades || []).includes(name) ? 'checked' : ''}> ${esc(name)}</label>`).join('') || '<p>Nenhuma modalidade cadastrada nas turmas.</p>'}</fieldset>`;
  }
  function blockHint(category) {
    const blocks = ['feriado_nacional','feriado_estadual','feriado_municipal','recesso','ferias','sem_atividades','suspensao'].includes(category);
    return blocks ? 'Esta categoria bloqueia aulas e atualiza os indicadores.' : 'Este registro será apenas informativo e não reduzirá as aulas.';
  }
  function installationContent() {
    return `<p>O Calendário Institucional ainda precisa ser ativado no banco existente.</p>${isAdmin() ? '<a class="btn btn-secondary" href="/downloads/orbita-calendario-institucional.sql" download>Baixar instalação SQL</a>' : '<p>A coordenação precisa concluir a instalação.</p>'}`;
  }
  function form(event = null) {
    if (!isAdmin()) throw new Error('Apenas a coordenação pode cadastrar eventos.');
    if (unavailable) {
      openModal('Calendário Institucional — instalação pendente', installationContent(), async () => true);
      document.querySelector('[data-save-modal]').hidden = true;
      return;
    }
    const current = event || { nome:'', data_inicio:dateValue(cursor), data_final:dateValue(cursor), categoria:'feriado_nacional', descricao:'', abrangencia:'institucional', turma_ids:[], modalidades:[] };
    openModal(event ? 'Editar evento institucional' : 'Novo evento institucional', `<form id="calendarEventForm" class="form-grid">
      <label class="form-field full-width"><span class="form-label">Nome do evento</span><input class="form-control" name="nome" required maxlength="200" value="${esc(current.nome)}"></label>
      ${field('Data inicial','data_inicio','date',current.data_inicio,'required')}${field('Data final','data_final','date',current.data_final,'required')}
      <label class="form-field"><span class="form-label">Categoria</span><select class="form-control" name="categoria" required>${categoryOptions(current.categoria)}</select></label>
      <label class="form-field"><span class="form-label">Abrangência</span><select class="form-control" name="abrangencia" required><option value="institucional" ${current.abrangencia === 'institucional' ? 'selected' : ''}>Toda a instituição</option><option value="turmas" ${current.abrangencia === 'turmas' ? 'selected' : ''}>Turmas selecionadas</option><option value="modalidades" ${current.abrangencia === 'modalidades' ? 'selected' : ''}>Modalidades / grupos</option></select></label>
      <label class="form-field full-width"><span class="form-label">Descrição</span><textarea class="form-control" name="descricao" rows="3">${esc(current.descricao || '')}</textarea></label>
      <div id="calendarScopeFields" class="full-width">${scopeFields(current.abrangencia,current)}</div>
      <p id="calendarBlockHint" class="alert alert-info full-width">${blockHint(current.categoria)}</p>
    </form>`, async () => {
      const formElement = document.querySelector('#calendarEventForm');
      if (!formElement.reportValidity()) return false;
      const values = Object.fromEntries(new FormData(formElement));
      const dados = window.OrbitaOperations.calendarEvent({ ...values,
        turma_ids: [...formElement.querySelectorAll('[name="turma_ids"]:checked')].map(input => input.value),
        modalidades: [...formElement.querySelectorAll('[name="modalidades"]:checked')].map(input => input.value)
      });
      delete dados.bloqueia_aulas;
      const { error } = await db.rpc('orbita_salvar_evento_calendario',{ dados, evento: event?.id || null });
      if (error) throw error;
      await refreshApplication();
      showMessage(event ? 'Evento atualizado e indicadores recalculados.' : 'Evento cadastrado e indicadores recalculados.','success');
      return true;
    });
    document.querySelector('[data-save-modal]').textContent = event ? 'Salvar alterações' : 'Cadastrar evento';
    const formElement = document.querySelector('#calendarEventForm');
    formElement.querySelector('[name="abrangencia"]').addEventListener('change', change => {
      document.querySelector('#calendarScopeFields').innerHTML = scopeFields(change.target.value);
    });
    formElement.querySelector('[name="categoria"]').addEventListener('change', change => {
      document.querySelector('#calendarBlockHint').textContent = blockHint(change.target.value);
    });
  }
  async function detail(id) {
    const event = rows.find(item => item.id === id);
    if (!event) throw new Error('Evento não encontrado.');
    const { data: history, error } = await db.from('orbita_calendario_historico').select('acao,dados,criado_em').eq('evento_id',id).order('criado_em');
    if (error) throw error;
    openModal(event.nome, `<div class="calendar-event-detail">${badge(event)}<p><strong>${esc(categories[event.categoria])}</strong></p><p>${esc(formatDate(event.data_inicio))}${event.data_final !== event.data_inicio ? ` a ${esc(formatDate(event.data_final))}` : ''}</p><p>${esc(event.descricao || 'Sem descrição.')}</p><p><strong>Abrangência:</strong> ${esc(scopeText(event))}</p>${event.bloqueia_aulas && event.situacao === 'ativo' ? '<p class="calendar-block-reason">As aulas nesse período não entram no total para execução.</p>' : ''}<h3>Histórico de alterações</h3><ol class="request-history">${(history || []).map(item => `<li>${esc(new Date(item.criado_em).toLocaleString('pt-BR'))} · ${esc(actionLabels[item.acao] || item.acao)}</li>`).join('') || '<li>Nenhum histórico disponível.</li>'}</ol>${isAdmin() ? `<form id="calendarStatusForm"><label class="form-field"><span class="form-label">Situação</span><select class="form-control" name="situacao"><option value="ativo" ${event.situacao === 'ativo' ? 'selected' : ''}>Ativo</option><option value="cancelado" ${event.situacao === 'cancelado' ? 'selected' : ''}>Cancelado</option></select></label></form><button id="editCalendarEvent" class="btn btn-secondary" type="button">Editar dados do evento</button>` : ''}</div>`, async () => {
      if (!isAdmin()) return true;
      const situacao = new FormData(document.querySelector('#calendarStatusForm')).get('situacao');
      if (situacao === event.situacao) return true;
      const { error: statusError } = await db.rpc('orbita_situacao_evento_calendario',{ evento:id, situacao });
      if (statusError) throw statusError;
      await refreshApplication();
      showMessage(situacao === 'cancelado' ? 'Evento cancelado; as aulas voltaram ao cálculo.' : 'Evento reativado; os bloqueios foram recalculados.','success');
      return true;
    });
    const save = document.querySelector('[data-save-modal]');
    save.hidden = !isAdmin(); save.textContent = 'Salvar situação';
    document.querySelector('#editCalendarEvent')?.addEventListener('click',() => form(event));
  }
  function monthGrid(year, month, annual = false) {
    const first = new Date(year,month,1);
    const days = new Date(year,month+1,0).getDate();
    const events = visibleRows();
    const cells = Array.from({length:days},(_,index) => {
      const date = `${year}-${String(month+1).padStart(2,'0')}-${String(index+1).padStart(2,'0')}`;
      const automatic = window.OrbitaOperations.automaticCalendarDay(date);
      const holidayNames = automatic.holidays.map(holiday => holiday.nome);
      const daily = onDate(events,date);
      const blocked = daily.some(event => event.situacao === 'ativo' && event.bloqueia_aulas);
      const classes = `${automatic.weekend ? 'is-weekend' : ''} ${holidayNames.length ? 'is-national-holiday' : ''} ${blocked ? 'is-blocked' : daily.length ? 'has-event' : ''}`;
      const description = [...(automatic.weekend ? [automatic.weekday === 6 ? 'Sábado' : 'Domingo'] : []), ...holidayNames, ...daily.map(event => event.nome)].join(', ');
      if (annual) return `<span class="annual-day ${classes}" title="${esc(description)}" aria-label="${esc(`${formatDate(date)}${description ? ': ' + description : ''}`)}">${index+1}</span>`;
      return `<div class="institutional-day ${classes}" data-calendar-date="${date}" title="${esc(description)}"><strong>${index+1}</strong>${holidayNames.length ? `<button class="calendar-holiday-label" type="button" data-calendar-holiday="${date}" title="${esc(holidayNames.join(', '))}" aria-label="${esc(holidayNames.join(', '))}"><span class="holiday-full-name">${esc(holidayNames.join(', '))}</span><span class="holiday-short-name">Feriado</span></button>` : ''}${daily.slice(0,2).map(event => `<button class="calendar-event-chip ${event.situacao === 'cancelado' ? 'is-canceled' : ''}" type="button" data-calendar-event="${esc(event.id)}" title="${esc(event.nome)}">${esc(event.nome)}</button>`).join('')}${daily.length > 2 ? `<span class="text-muted">+${daily.length-2} registro(s)</span>` : ''}</div>`;
    }).join('');
    return `<div class="${annual ? 'annual-mini-grid' : 'institutional-calendar-grid'}">${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(day => `<span class="calendar-weekday">${day}</span>`).join('')}${Array.from({length:first.getDay()},() => '<span aria-hidden="true"></span>').join('')}${cells}</div>`;
  }
  function annualSummary() {
    const year = cursor.getFullYear();
    const classes = filters.turma ? state.classes.filter(item => item.id === filters.turma) : state.classes;
    return classes.reduce((total,turma) => {
      const summary = window.OrbitaOperations.lessonSummary({ dataInicial:`${year}-01-01`,dataFinal:`${year}-12-31`,turma,diasAula:state.classDays,eventos:rows });
      return { previstas:total.previstas+summary.previstas,bloqueadas:total.bloqueadas+summary.bloqueadas,executaveis:total.executaveis+summary.executaveis };
    },{previstas:0,bloqueadas:0,executaveis:0});
  }
  function periods(year = null) {
    return periodRows.filter(period => year === null || period.ano === Number(year)).sort((a,b) => a.ano - b.ano || a.numero - b.numero);
  }
  function periodFields(regime, year, existing = []) {
    const defaults = window.OrbitaOperations.defaultAcademicPeriods(year,regime);
    return defaults.map(item => {
      const current = existing.find(period => period.numero === item.numero) || item;
      return `<fieldset class="academic-period-fieldset"><legend>${esc(item.nome)}</legend>${field('Início',`inicio_${item.numero}`,'date',current.data_inicio,'required')}${field('Fim',`fim_${item.numero}`,'date',current.data_final,'required')}</fieldset>`;
    }).join('');
  }
  function periodForm(year = cursor.getFullYear()) {
    if (!isAdmin()) throw new Error('Apenas a coordenação pode configurar os períodos letivos.');
    if (periodsUnavailable) {
      openModal('Períodos letivos — instalação pendente', `<p>Ative a configuração no banco existente para salvar os períodos.</p><a class="btn btn-secondary" href="/downloads/orbita-periodos-letivos.sql" download>Baixar instalação SQL</a>`, async () => true);
      document.querySelector('[data-save-modal]').hidden = true;
      return;
    }
    const initialYear = Number(year);
    const existing = periods(initialYear);
    const initialRegime = existing[0]?.regime || 'bimestre';
    openModal('Configurar períodos letivos', `<form id="academicPeriodForm" class="form-grid">
      ${field('Ano letivo','ano','number',initialYear,'min="2000" max="2100" required')}
      <label class="form-field"><span class="form-label">Regime</span><select class="form-control" name="regime" required>${['bimestre','trimestre','semestre'].map(regime => `<option value="${regime}" ${initialRegime === regime ? 'selected' : ''}>${regime.charAt(0).toUpperCase()+regime.slice(1)}</option>`).join('')}</select></label>
      <p class="text-muted full-width">Defina as datas de cada período. Elas organizam os dias de aula e os arquivos para assinatura.</p>
      <div id="academicPeriodFields" class="academic-period-fields">${periodFields(initialRegime,initialYear,existing)}</div>
    </form>`, async () => {
      const formElement = document.querySelector('#academicPeriodForm');
      if (!formElement.reportValidity()) return false;
      const values = Object.fromEntries(new FormData(formElement));
      const quantidade = window.OrbitaOperations.defaultAcademicPeriods(Number(values.ano),values.regime).length;
      const dados = window.OrbitaOperations.academicPeriods({ ano:Number(values.ano), regime:values.regime,
        periodos:Array.from({length:quantidade},(_,index) => ({ numero:index+1, data_inicio:values[`inicio_${index+1}`], data_final:values[`fim_${index+1}`] })) });
      const { error } = await db.rpc('orbita_salvar_periodos_letivos',{ ano:dados.ano, regime:dados.regime, periodos:dados.periodos });
      if (error) throw error;
      await refreshApplication();
      showMessage(`${dados.periodos.length} períodos letivos de ${dados.ano} salvos.`,'success');
      return true;
    });
    document.querySelector('[data-save-modal]').textContent = 'Salvar períodos letivos';
    const formElement = document.querySelector('#academicPeriodForm');
    const redrawFields = () => {
      const selectedYear = Number(formElement.elements.ano.value) || initialYear;
      document.querySelector('#academicPeriodFields').innerHTML = periodFields(formElement.elements.regime.value,selectedYear);
    };
    formElement.elements.regime.addEventListener('change',redrawFields);
    formElement.elements.ano.addEventListener('change',redrawFields);
  }
  function periodSummary(year) {
    const configured = periods(year);
    if (!configured.length && !isAdmin()) return '';
    return `<section class="academic-period-config" aria-label="Períodos letivos de ${year}"><div class="planning-toolbar"><div><h3>Períodos letivos de ${year}</h3><p class="text-muted">${configured.length ? `Regime por ${esc(configured[0].regime)}. Use estes períodos em Planejamentos → Dias de aula.` : 'Nenhum período configurado para este ano.'}</p></div>${isAdmin() ? `<button class="btn btn-secondary" type="button" data-configure-periods="${year}">${configured.length ? 'Editar períodos' : 'Configurar períodos'}</button>` : ''}</div>${configured.length ? `<div class="academic-period-list">${configured.map(period => `<span class="academic-period-chip"><strong>${esc(window.OrbitaOperations.academicPeriodLabel(period.regime,period.numero))}</strong>${esc(formatDate(period.data_inicio))} a ${esc(formatDate(period.data_final))}</span>`).join('')}</div>` : ''}</section>`;
  }
  function mount() {
    const root = document.querySelector('#calendarWorkspace');
    if (!root) return;
    const summary = annualSummary();
    const year = cursor.getFullYear();
    root.innerHTML = `${unavailable ? `<div class="alert alert-warning">${installationContent()}</div>` : ''}
      ${periodSummary(year)}
      <div class="institutional-filters"><label class="form-field"><span class="form-label">Turma</span><select class="form-control" data-calendar-filter="turma"><option value="">Todas as turmas</option>${state.classes.map(turma => `<option value="${esc(turma.id)}" ${filters.turma === turma.id ? 'selected' : ''}>${esc(turma.nome)}</option>`).join('')}</select></label><label class="form-field"><span class="form-label">Categoria</span><select class="form-control" data-calendar-filter="categoria"><option value="">Todas</option>${categoryOptions(filters.categoria)}</select></label><label class="form-field"><span class="form-label">Situação</span><select class="form-control" data-calendar-filter="situacao"><option value="">Todas</option><option value="ativo" ${filters.situacao === 'ativo' ? 'selected' : ''}>Ativo</option><option value="cancelado" ${filters.situacao === 'cancelado' ? 'selected' : ''}>Cancelado</option></select></label><button class="btn btn-quiet" type="button" data-calendar-clear>Limpar filtros</button></div>
      <div class="calendar-summary" aria-label="Aulas previstas em ${year}"><article><span>Aulas pela grade</span><strong>${summary.previstas}</strong></article><article><span>Datas bloqueadas</span><strong>${summary.bloqueadas}</strong></article><article><span>Aulas para execução</span><strong>${summary.executaveis}</strong></article></div>
      <div class="calendar-legend"><span class="weekend-legend">Final de semana</span><span class="holiday-legend">Feriado nacional</span><span class="blocked-legend">Bloqueio institucional</span></div>
      <div class="planning-toolbar"><div class="period-filter-tabs" role="group" aria-label="Visualização do calendário"><button class="period-tab ${view === 'mensal' ? 'active' : ''}" type="button" data-calendar-view="mensal" aria-pressed="${view === 'mensal'}">Mensal</button><button class="period-tab ${view === 'anual' ? 'active' : ''}" type="button" data-calendar-view="anual" aria-pressed="${view === 'anual'}">Anual</button></div><span class="text-muted">${visibleRows().length} registro(s)</span></div>
      ${view === 'mensal' ? `<section><div class="planning-toolbar"><button class="btn btn-secondary" type="button" data-calendar-step="-1" aria-label="Mês anterior">‹</button><h3>${esc(cursor.toLocaleDateString('pt-BR',{month:'long',year:'numeric'}))}</h3><div><button class="btn btn-quiet" type="button" data-calendar-today>Hoje</button><button class="btn btn-secondary" type="button" data-calendar-step="1" aria-label="Próximo mês">›</button></div></div>${monthGrid(year,cursor.getMonth())}</section>` : `<section><div class="planning-toolbar"><button class="btn btn-secondary" type="button" data-calendar-step="-12" aria-label="Ano anterior">‹</button><h3>${year}</h3><button class="btn btn-secondary" type="button" data-calendar-step="12" aria-label="Próximo ano">›</button></div><div class="annual-calendar-grid">${Array.from({length:12},(_,month) => `<button class="annual-month" type="button" data-calendar-month="${month}"><strong>${esc(new Date(year,month,1).toLocaleDateString('pt-BR',{month:'long'}))}</strong>${monthGrid(year,month,true)}</button>`).join('')}</div></section>`}
      <p class="text-muted">Dias bloqueados permanecem visíveis. Eventos e formações são informativos; cancelamentos removem o bloqueio sem apagar o histórico.</p>`;
  }
  function bind() {
    const root = document.querySelector('#calendarWorkspace');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = 'true';
    root.addEventListener('change',event => {
      const key = event.target.dataset.calendarFilter;
      if (key) { filters[key] = event.target.value; mount(); }
    });
    root.addEventListener('click',event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.configurePeriods) { periodForm(Number(button.dataset.configurePeriods)); return; }
      if (button.dataset.calendarView) view = button.dataset.calendarView;
      else if (button.dataset.calendarStep) cursor = new Date(cursor.getFullYear(),cursor.getMonth()+Number(button.dataset.calendarStep),1);
      else if (button.hasAttribute('data-calendar-today')) cursor = new Date(new Date().getFullYear(),new Date().getMonth(),1);
      else if (button.hasAttribute('data-calendar-clear')) Object.keys(filters).forEach(key => filters[key] = '');
      else if (button.dataset.calendarMonth !== undefined) { cursor = new Date(cursor.getFullYear(),Number(button.dataset.calendarMonth),1); view = 'mensal'; }
      else if (button.dataset.calendarHoliday) {
        const date = button.dataset.calendarHoliday;
        const names = window.OrbitaOperations.automaticCalendarDay(date).holidays.map(holiday => holiday.nome);
        openModal(names.join(', '), `<p>${esc(formatDate(date))}</p><p>Feriado nacional brasileiro</p>`, async () => true);
        const save = document.querySelector('[data-save-modal]');
        if (save) save.hidden = true;
        return;
      }
      else if (button.dataset.calendarEvent) { detail(button.dataset.calendarEvent).catch(error => showMessage(error.message,'danger')); return; }
      else return;
      mount();
    });
  }
  return {
    async load() {
      const { data,error } = await db.from('orbita_calendario_eventos').select('*').order('data_inicio');
      if (error) {
        if (['PGRST205','42P01'].includes(error.code)) { rows=[]; unavailable=true; return; }
        throw error;
      }
      rows=data || []; unavailable=false;
      const periodResult = await db.from('orbita_periodos_letivos').select('ano,regime,numero,data_inicio,data_final').order('ano').order('numero');
      if (periodResult.error) {
        if (['PGRST205','42P01'].includes(periodResult.error.code)) { periodRows=[]; periodsUnavailable=true; return; }
        throw periodResult.error;
      }
      periodRows=periodResult.data || []; periodsUnavailable=false;
    },
    mount() { bind(); mount(); },
    form,
    periodForm,
    periods,
    blockers,
    isBlocked(classId,date) { return blockers(classId,date).length > 0; },
    assertDate(classId,date) {
      const events = blockers(classId,date);
      if (events.length) throw new Error(`Data bloqueada pelo Calendário Institucional: ${events.map(event => event.nome).join(', ')}.`);
    },
    planningSummary(plans) {
      const blocked = plans.filter(plan => blockers(plan.turma_id,String(plan.data_prevista).slice(0,10)).length);
      return `<div class="calendar-summary planning-impact"><article><span>Planejamentos</span><strong>${plans.length}</strong></article><article><span>Bloqueados pelo calendário</span><strong>${blocked.length}</strong></article><article><span>Para execução</span><strong>${plans.length-blocked.length}</strong></article></div>`;
    },
    planBlockMarkup(plan) {
      const events = blockers(plan.turma_id,String(plan.data_prevista).slice(0,10));
      return events.length ? `<span class="calendar-block-reason">Sem atividades: ${esc(events.map(event => event.nome).join(', '))}</span>` : '';
    }
  };
};
