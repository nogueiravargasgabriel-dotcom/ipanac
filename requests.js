'use strict';
window.OrbitaRequests = function({ db, state, escapeHtml: esc, openModal, formatDate, isAdmin, refreshApplication }) {
  let rows = [];
  let unavailable = false;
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
    const next = Object.keys(labels).filter(status => {
      try { return window.OrbitaOperations.assertRequestTransition(row.status,status,'Devolutiva'); } catch { return false; }
    });
    const canReply = isAdmin() && next.length > 0;
    openModal(row.categoria === 'materiais' ? 'Materiais e equipamentos' : `Reserva: ${row.espaco}`, `<div class="request-detail">${badge(row.status)}<p><strong>${esc(state.plans.find(plan => plan.id === row.planejamento_id)?.titulo || '')}</strong> · ${esc(formatDate(row.data_utilizacao))}</p>${row.categoria === 'materiais' ? `<p>${esc(row.justificativa)}</p><ul>${row.itens.map(item => `<li>${esc(item.nome)} — ${esc(item.quantidade)} ${esc(item.unidade)}${item.especificacao ? ` · ${esc(item.especificacao)}` : ''}</li>`).join('')}</ul>` : `<p>${esc(row.horario_inicio.slice(0,5))}–${esc(row.horario_fim.slice(0,5))} · ${esc(row.participantes)} participantes</p><p>${esc(row.descricao || '')}</p><p>${esc(row.necessidades_adicionais || '')}</p>${isAdmin() ? conflictMarkup(row) : ''}`}<p class="request-${tone(row.status)} request-feedback">${esc(row.devolutiva || 'Aguardando devolutiva da coordenação.')}</p><h3>Histórico</h3><ol class="request-history">${(history || []).map(entry => `<li>${esc(new Date(entry.criado_em).toLocaleString('pt-BR'))} · ${badge(entry.status)}<p>${esc(entry.devolutiva || '')}</p></li>`).join('')}</ol>${canReply ? `<form id="requestReply" class="form-grid"><label class="form-field full-width"><span class="form-label">Devolutiva da coordenação</span><select class="form-control" name="status">${next.map(status => `<option value="${status}">${esc(labels[status])}</option>`).join('')}</select></label>${text('Observações / motivo','devolutiva')}</form>` : ''}</div>`, async () => {
      if (!canReply) return true;
      const values = Object.fromEntries(new FormData(document.querySelector('#requestReply')));
      window.OrbitaOperations.assertRequestTransition(row.status,values.status,values.devolutiva);
      if (['aprovada_parcialmente','ajustes_solicitados'].includes(values.status) && !values.devolutiva.trim()) throw new Error('Informe a devolutiva.');
      const { error } = await db.rpc('orbita_responder_solicitacao',{ solicitacao: row.id, situacao: values.status, resposta: values.devolutiva, status_anterior: row.status });
      if (error) throw error;
      await refreshApplication();
      return true;
    });
    const save = document.querySelector('[data-save-modal]');
    save.textContent = 'Enviar devolutiva'; save.hidden = !canReply;
  }
  return {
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
    create(planId) {
      const plan = state.plans.find(plan => plan.id === planId);
      if (!plan) throw new Error('Planejamento não encontrado.');
      create(plan);
    }, detail
  };
};
