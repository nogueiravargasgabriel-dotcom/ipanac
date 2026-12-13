'use strict';

const SUPABASE_URL = 'https://gjynfkzjgcgljuzrnaob.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_GyS2P9k07rKFr7rWJOzWIQ_LOACEUZz';

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const academicReady = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = new URL('academics.js', document.baseURI).href;
  script.onload = () => resolve(window.OrbitaAcademics({db,state,escapeHtml,openModal,formatDate,isAdmin,refreshApplication,showMessage}));
  script.onerror = () => reject(new Error('Não foi possível carregar agenda e avaliações.'));
  document.head.append(script);
});

const secretariaReady = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = new URL('secretaria.js', document.baseURI).href;
  script.onload = () => resolve(window.OrbitaSecretaria({db,state,escapeHtml,openModal,showMessage}));
  script.onerror = () => reject(new Error('Não foi possível carregar a Secretaria.'));
  document.head.append(script);
});

const gradesReady = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = new URL('grades.js', document.baseURI).href;
  script.onload = () => resolve(window.OrbitaGrades({db,state,escapeHtml,openModal,isAdmin,showMessage,calendar:()=>institutionalCalendar}));
  script.onerror = () => reject(new Error('Não foi possível carregar as notas.'));
  document.head.append(script);
});

const inventoryReady = new Promise((resolve, reject) => {
  const rules = document.createElement('script');
  rules.src = new URL('inventory-utils.js', document.baseURI).href;
  rules.onerror = () => reject(new Error('Não foi possível carregar o estoque.'));
  rules.onload = () => {
    const script = document.createElement('script');
    script.src = new URL('inventory.js', document.baseURI).href;
    script.onerror = rules.onerror;
    script.onload = () => resolve(window.OrbitaInventory({ db, state, escapeHtml, openModal, formatDate, isAdmin, refreshApplication, showMessage, requestDetail: id => requestsReady.then(api => api.detail(id)) }));
    document.head.append(script);
  };
  document.head.append(rules);
});

const requestsReady = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = new URL('requests.js', document.baseURI).href;
  script.onload = () => resolve(window.OrbitaRequests({ db, state, escapeHtml, openModal, formatDate, isAdmin, refreshApplication, showMessage, stockAttend: id => inventoryReady.then(api => api.attend(id)) }));
  script.onerror = () => reject(new Error('Não foi possível carregar as solicitações.'));
  document.head.append(script);
});

let institutionalCalendar = null;
const calendarReady = new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = new URL('calendar.js', document.baseURI).href;
  script.onload = () => {
    institutionalCalendar = window.OrbitaCalendar({ db, state, escapeHtml, openModal, formatDate, isAdmin, refreshApplication, showMessage });
    resolve(institutionalCalendar);
  };
  script.onerror = () => reject(new Error('Não foi possível carregar o Calendário Institucional.'));
  document.head.append(script);
});

const WEEKDAYS = [
  { value: 0, label: 'Domingo' },
  { value: 1, label: 'Segunda-feira' },
  { value: 2, label: 'Terça-feira' },
  { value: 3, label: 'Quarta-feira' },
  { value: 4, label: 'Quinta-feira' },
  { value: 5, label: 'Sexta-feira' },
  { value: 6, label: 'Sábado' }
];

const STATUS = {
  P: { label: 'Presente', className: 'badge-present' },
  F: { label: 'Falta', className: 'badge-absent' },
  A: { label: 'Atraso', className: 'badge-late' },
  J: { label: 'Justificada', className: 'badge-justified' }
};

const state = {
  user: null,
  accessRole: null,
  selectedClasses: new Set(),
  selectedStudents: new Set(),
  classes: [],
  students: [],
  studentClasses: [],
  users: [],
  plans: [],
  lessons: [],
  attendance: [],
  classDays: [],
  scheduleMode: 'week',
  scheduleDay: new Date().getDay(),
  attendanceEditable: false,
  showInactiveStudents: false,
  dismissedPending: new Set(JSON.parse(localStorage.getItem('nac-dismissed-pending') || '[]')),
  sidebarCollapsed: localStorage.getItem('nac-sidebar-collapsed') === 'true'
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&',
    '<': '<',
    '>': '>',
    '"': '&quot;',
    "'": '&#039;'
  })[character]);
}

function todayLocal() {
  const date = new Date();
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function isAdmin() {
  return (state.accessRole || state.user?.role) === 'admin';
}

function showMessage(message, type = 'info') {
  const element = $('#globalMessage');

  if (!element) {
    console.error(message);
    return;
  }

  element.className = `alert alert-${type}`;
  element.textContent = message;
  element.hidden = false;

  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => {
    element.hidden = true;
  }, 6000);
}

function reportError(error, fallback = 'Ocorreu um erro.') {
  console.error(error);
  showMessage(error?.message || fallback, 'danger');
}

function weekdayForDate(dateText) {
  const [year, month, day] = dateText.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function weekdayName(dayNumber) {
  return WEEKDAYS.find(day => day.value === Number(dayNumber))?.label ||
    'Dia desconhecido';
}

function formatDate(dateText) {
  if (!dateText) return '—';
  const [year, month, day] = String(dateText).slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

async function queryOrThrow(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/**
 * Chama uma Edge Function pelo cliente Supabase.
 * accessToken é enviado explicitamente quando a função exige sessão.
 */
async function invokeFunction(functionName, body, accessToken = null) {
  const options = { body };

  if (accessToken) {
    options.headers = {
      Authorization: `Bearer ${accessToken}`
    };
  }

  const { data, error } = await db.functions.invoke(functionName, options);

  if (error) {
    let detail = error.message || `Falha ao chamar ${functionName}.`;
    console.error(`Erro na função ${functionName}:`, error);

    if (error.name === 'FunctionsFetchError') {
      throw new Error(
        `Não foi possível contatar a função ${functionName}. Verifique se ela está publicada com esse nome e se o CORS permite este endereço do site.`
      );
    }
    const response = error.context;

    if (response && typeof response.clone === 'function') {
      try {
        const responseBody = await response.clone().json();
        if (responseBody?.error) detail = responseBody.error;
        else if (responseBody?.message) detail = `${responseBody.message} (HTTP ${response.status})`;
      } catch {
        // Se a resposta não for JSON, mantém a mensagem original.
      }
    }

    throw new Error(detail);
  }

  if (data?.error) throw new Error(data.error);
  return data;
}

/**
 * Carrega o perfil público associado à conta autenticada.
 */
async function loadProfile(authUser) {
  const { data, error } = await db
    .from('usuarios')
    .select('id,nome,usuario,email,role')
    .eq('id', authUser.id)
    .maybeSingle();

  if (error) {
    throw new Error(
      `Não foi possível consultar o perfil. Confira a política RLS de usuarios. ${error.message}`
    );
  }

  if (!data) {
    throw new Error(
      'Conta autenticada, mas o perfil não foi encontrado. O UUID em usuarios deve ser igual ao UUID da conta do Supabase Auth.'
    );
  }

  return data;
}

/**
 * Login por nome de usuário usando a Edge Function smooth-function.
 * Contas criadas pelo Orbita também podem autenticar diretamente pelo
 * e-mail interno quando a função estiver desatualizada ou indisponível.
 */
async function login(usuario, senha) {
  let result = null;
  let functionError = null;

  try {
    result = await invokeFunction('smooth-function', { usuario, senha });
  } catch (error) {
    functionError = error;
  }

  const accessToken = result?.access_token || result?.session?.access_token;
  const refreshToken = result?.refresh_token || result?.session?.refresh_token;

  if (accessToken && refreshToken) {
    const { data, error } = await db.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken
    });

    if (!error && data.user) {
      try {
        const profile = await loadProfile(data.user);
        profile.must_change_password =
          result.must_change_password === true ||
          result.user?.must_change_password === true ||
          data.user.app_metadata?.must_change_password === true;
        return profile;
      } catch (profileError) {
        await db.auth.signOut();
        throw profileError;
      }
    }

    functionError = new Error(
      `Não foi possível iniciar a sessão: ${error?.message || 'conta autenticada ausente.'}`
    );
  }

  const internalEmail = usuario.includes('@')
    ? usuario
    : `${usuario}@login.invalid`;
  const { data, error } = await db.auth.signInWithPassword({
    email: internalEmail,
    password: senha
  });

  if (error || !data.user) {
    throw functionError || new Error('Usuário ou senha inválidos.');
  }

  try {
    const profile = await loadProfile(data.user);
    profile.must_change_password =
      data.user.app_metadata?.must_change_password === true ||
      data.user.user_metadata?.must_change_password === true;
    return profile;
  } catch (profileError) {
    await db.auth.signOut();
    throw profileError;
  }
}

async function enterApplication(profile) {
  state.user = profile;
  state.accessRole = await (await academicReady).role(profile);

  const loginView = $('#loginView');
  const appView = $('#appView');

  if (loginView) loginView.hidden = true;
  if (appView) appView.hidden = false;

  if ($('#userName')) $('#userName').textContent = profile.nome || profile.usuario || 'Usuário';
  if ($('#userRole')) $('#userRole').textContent = isAdmin() ? 'Admin Master' : state.accessRole === 'reprografia' ? 'Reprografia' : state.accessRole === 'secretaria' ? 'Secretaria' : 'Professor';
  if ($('#userAvatar')) {
    $('#userAvatar').textContent =
      (profile.nome || profile.usuario || 'N').trim().charAt(0).toUpperCase();
  }

  $$('.admin-only').forEach(element => {
    element.hidden = !isAdmin();
  });

  $$('.plan-admin-only').forEach(element => {
    element.hidden = !isAdmin();
  });

  const repro = state.accessRole === 'reprografia';
  $$('#sideNav [data-view]').forEach(link => {
    if (link.dataset.view === 'secretaria') link.hidden = !isAdmin() && state.accessRole !== 'secretaria';
    else if (state.accessRole === 'secretaria') link.hidden = true;
    else if (link.dataset.view === 'reprografia') link.hidden = !repro;
    else if (repro) link.hidden = true;
  });
  navigate(state.accessRole === 'secretaria' ? 'secretaria' : repro ? 'reprografia' : 'dashboard');
  loadApplication().catch(error => {
    reportError(error, 'Não foi possível carregar os dados.');
  });

  if (profile.must_change_password) {
    showChangePasswordModal();
  }
}

async function logout() {
  const { error } = await db.auth.signOut();
  if (error) throw error;

  state.user = null;
  state.accessRole = null;
  state.selectedClasses.clear();
  state.selectedStudents.clear();

  if ($('#appView')) $('#appView').hidden = true;
  if ($('#loginView')) $('#loginView').hidden = false;
  if ($('#loginForm')) $('#loginForm').reset();
}

async function loadBaseData() {
  if (state.accessRole === 'secretaria') {
    state.classes = []; state.users = [state.user]; state.students = []; state.studentClasses = [];
    state.plans = []; state.lessons = []; state.attendance = []; state.classDays = [];
    await (await secretariaReady).load(); return;
  }
  const academic = await academicReady;
  await academic.load();
  if (state.accessRole === 'reprografia') {
    state.classes = []; state.users = [state.user]; state.students = []; state.studentClasses = [];
    state.plans = []; state.lessons = []; state.attendance = []; state.classDays = [];
    return;
  }
  let classQuery = db
    .from('turmas')
    .select('id,nome,modalidade,professor_id,ano_letivo,extraclasse');

  if (!isAdmin()) {
    const assigned = [...new Set(academic.lessons().filter(a => a.professor_id === state.user.id && a.situacao === 'ativo').map(a => a.turma_id))];
    classQuery = assigned.length ? classQuery.or(`professor_id.eq.${state.user.id},id.in.(${assigned.join(',')})`) : classQuery.eq('professor_id', state.user.id);
  }

  state.classes = await queryOrThrow(classQuery.order('nome'));
  const classIds = state.classes.map(item => item.id);

  state.users = isAdmin()
    ? await queryOrThrow(
        db.from('usuarios')
          .select('id,nome,usuario,email,role')
          .order('nome')
      )
      : [state.user];

  institutionalCalendar = await calendarReady;
  await institutionalCalendar.load();
  await (await inventoryReady).load();

  if (!classIds.length) {
    state.students = isAdmin() ? await queryOrThrow(db.from('estudantes').select('id,nome_completo,ativo').order('nome_completo')) : [];
    state.studentClasses = [];
    state.plans = [];
    state.lessons = [];
    state.attendance = [];
    state.classDays = [];
    return;
  }

  let diaryQuery = db.from('aulas_diario').select('id,turma_id,professor_id,planejamento_id,data_aula,conteudo_ministrado').in('turma_id',classIds);
  if (!isAdmin()) diaryQuery = diaryQuery.eq('professor_id',state.user.id);
  const [studentLinks, plans, lessons, classDays] = await Promise.all([
    queryOrThrow(
      db.from('estudantes_turmas')
        .select('estudante_id,turma_id')
        .in('turma_id', classIds)
    ),
    queryOrThrow(
      db.from('planejamentos')
        .select('id,turma_id,titulo,descricao,data_prevista,status')
        .in('turma_id', classIds)
        .order('data_prevista', { ascending: false })
    ),
    queryOrThrow(diaryQuery.order('data_aula', { ascending: false })),
    queryOrThrow(
      db.from('turma_dias_aula')
        .select('id,turma_id,dia_semana,horario,ativo')
        .in('turma_id', classIds)
        .eq('ativo', true)
        .order('dia_semana')
    )
  ]);

  state.studentClasses = studentLinks;
  state.plans = plans;
  state.lessons = lessons;
  state.classDays = classDays;

  const studentIds = [...new Set(studentLinks.map(link => link.estudante_id))];

  state.students = isAdmin()
    ? await queryOrThrow(db.from('estudantes').select('id,nome_completo,ativo').order('nome_completo'))
    : studentIds.length
    ? await queryOrThrow(
        db.from('estudantes')
          .select('id,nome_completo,ativo')
          .in('id', studentIds)
          .order('nome_completo')
      )
    : [];

  const lessonIds = state.lessons.map(lesson => lesson.id);

  state.attendance = lessonIds.length
    ? await queryOrThrow(
        db.from('frequencias')
          .select('id,aula_id,estudante_id,status')
          .in('aula_id', lessonIds)
      )
    : [];
}

function className(id) {
  return state.classes.find(item => item.id === id)?.nome || 'Turma removida';
}

function teacherName(id) {
  return state.users.find(item => item.id === id)?.nome ||
    (state.user?.id === id ? state.user.nome : 'Sem professor');
}

function studentIdsInClass(classId) {
  return state.studentClasses
    .filter(link => link.turma_id === classId)
    .map(link => link.estudante_id);
}

function studentClassesFor(studentId) {
  return state.studentClasses
    .filter(link => link.estudante_id === studentId)
    .map(link => link.turma_id);
}

function statusName(status) {
  return STATUS[status]?.label || status || 'Sem registro';
}

function statusBadge(status) {
  const item = STATUS[status];
  return `<span class="badge ${item?.className || 'badge-neutral'}">${escapeHtml(statusName(status))}</span>`;
}

function populateClassSelects() {
  const options = state.classes.map(turma =>
    `<option value="${escapeHtml(turma.id)}">${escapeHtml(turma.nome)}</option>`
  ).join('');

  const attendanceSelect = $('#attendanceClass');

  if (attendanceSelect) {
    const previousClass = attendanceSelect.value;
    attendanceSelect.innerHTML =
      options || '<option value="">Sem turmas disponíveis</option>';

    if (state.classes.some(item => item.id === previousClass)) {
      attendanceSelect.value = previousClass;
    }
  }

  const studentFilter = $('#studentClassFilter');

  if (studentFilter) {
    studentFilter.innerHTML =
      '<option value="">Todas as turmas</option>' + options;
  }
}

async function loadApplication() {
  await loadBaseData();
  if (state.accessRole === 'secretaria') return;
  await (await secretariaReady).load();
  await (await gradesReady).load();
  if (state.accessRole === 'reprografia') { (await academicReady).mount(); renderNotifications(); return; }
  populateClassSelects();

  await Promise.all([
    renderDashboard(),
    renderPlans(),
    renderCalendar(),
    inventoryReady.then(api => api.mount()),
    academicReady.then(api => api.mount()),
    gradesReady.then(api => api.mount()),
    renderStudents(),
    renderClasses(),
    renderUsers()
  ]);
  renderNotifications();

  if ($('#attendanceDate')) {
    $('#attendanceDate').value ||= todayLocal();
  }

  await loadAttendanceForm();
}

async function refreshApplication() {
  await loadBaseData();
  if (state.accessRole === 'secretaria') return;
  await (await secretariaReady).load();
  await (await gradesReady).load();
  if (state.accessRole === 'reprografia') { (await academicReady).mount(); renderNotifications(); return; }
  populateClassSelects();

  await Promise.all([
    renderDashboard(),
    renderPlans(),
    renderCalendar(),
    inventoryReady.then(api => api.mount()),
    academicReady.then(api => api.mount()),
    gradesReady.then(api => api.mount()),
    renderStudents(),
    renderClasses(),
    renderUsers()
  ]);
  renderNotifications();

  await loadAttendanceForm();
}

// Avisos derivados dos registros já autorizados para o usuário; a leitura fica neste aparelho.
const notifyIcons = {
  upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
  return: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  request: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2"/><path d="M9 11h6M9 15h4"/>',
  materials: '<path d="m3 7 9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10M7 5l9 4"/>',
  space: '<path d="M4 21V3h12v18M2 21h20M16 9h4v12M8 7h4M8 11h4M8 15h4"/>'
};
const notifyIcon = name => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${notifyIcons[name] || notifyIcons.check}</svg>`;
let notificationItems = [];
const seenKey = () => `orbita-notificacoes-vistas-${state.user?.id || ''}`;
function seenNotifications() {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch { return new Set(); }
}
async function renderNotifications() {
  if (!state.user) return;
  const [academic, requests] = await Promise.all([academicReady, requestsReady.catch(() => null)]);
  const role = isAdmin() ? 'admin' : state.accessRole === 'reprografia' ? 'reprografia' : 'professor';
  notificationItems = window.OrbitaAcademicRules.notifications({ role, userId: state.user.id, exams: academic.exams(), lessons: academic.lessons(), requests: role === 'reprografia' ? [] : (requests?.rows() || []) });
  const unread = window.OrbitaAcademicRules.unread(notificationItems, seenNotifications());
  const count = $('#notifyCount');
  if (count) { count.hidden = !unread; count.textContent = unread > 9 ? '9+' : String(unread); }
  $('#notifyButton')?.setAttribute('aria-label', unread ? `Notificações: ${unread} nova(s)` : 'Notificações');
  if (!$('#notifyPanel')?.hidden) drawNotificationPanel();
  renderDashboardSignals(role);
}
function drawNotificationPanel(previouslySeen = seenNotifications()) {
  const panel = $('#notifyPanel');
  if (!panel) return;
  panel.innerHTML = `<header class="notify-head"><strong>Notificações</strong><span class="text-muted">${notificationItems.length ? `${notificationItems.length} aviso(s)` : ''}</span></header>${notificationItems.length ? `<ul class="notify-list">${notificationItems.slice(0, 30).map(item => `<li><button class="notify-item tone-${item.tone}" type="button" data-notify-kind="${escapeHtml(item.target.kind)}" data-notify-id="${escapeHtml(item.target.id)}"><span class="notify-icon">${notifyIcon(item.icon)}</span><span class="notify-text"><strong>${escapeHtml(item.title)}${previouslySeen.has(item.key) ? '' : ' <span class="notify-new">Novo</span>'}</strong><span class="table-secondary-text">${escapeHtml(item.text)}</span><span class="table-secondary-text">${escapeHtml(item.at ? new Date(item.at).toLocaleString('pt-BR') : '')}</span></span></button></li>`).join('')}</ul>` : '<p class="text-muted notify-empty">Nenhuma novidade por aqui.</p>'}`;
}
function toggleNotifications(open) {
  const panel = $('#notifyPanel');
  const button = $('#notifyButton');
  if (!panel || !button) return;
  panel.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const before = seenNotifications();
  drawNotificationPanel(before);
  localStorage.setItem(seenKey(), JSON.stringify([...new Set([...before, ...notificationItems.map(item => item.key)])].slice(-400)));
  $('#notifyCount').hidden = true;
  $('#notifyButton').setAttribute('aria-label', 'Notificações');
}
async function openNotificationTarget(kind, id) {
  toggleNotifications(false);
  if (kind === 'request') { (await requestsReady).detail(id); return; }
  const academic = await academicReady;
  navigate(state.accessRole === 'reprografia' ? 'reprografia' : 'agenda');
  if (state.accessRole === 'reprografia') return;
  academic.showExams('');
  await academic.detail(id);
}
function renderDashboardSignals(role) {
  const root = $('#dashboardSignals');
  if (!root) return;
  const groups = role === 'admin'
    ? [['exam_pending', 'Provas para aprovar', 'upload', 'warning', 'pendente'], ['request_pending', 'Solicitações pendentes', 'request', 'warning', null]]
    : [['exam_returned', 'Provas devolvidas', 'return', 'danger', ''], ['exam_approved', 'Aguardando impressão', 'check', 'success', 'aprovada'], ['printed', 'Impressões prontas', 'printer', 'success', 'aprovada'], ['request_answered', 'Solicitações respondidas', 'request', 'success', null]];
  const cards = groups.map(([group, label, icon, tone, status]) => ({ group, label, icon, tone, status, items: notificationItems.filter(item => item.group === group) })).filter(card => card.items.length || role === 'admin');
  root.hidden = !cards.length;
  root.innerHTML = cards.map(card => `<button class="dashboard-signal tone-${card.items.length ? card.tone : 'neutral'}" type="button" data-signal-group="${card.group}"${card.status !== null ? ` data-signal-status="${card.status}"` : ''}><span class="notify-icon">${notifyIcon(card.icon)}</span><span><strong class="dashboard-signal-count">${card.items.length}</strong><span class="dashboard-signal-label">${escapeHtml(card.label)}</span></span></button>`).join('');
}


function attendanceRecordsForLesson(lessonId) {
  return state.attendance.filter(record => record.aula_id === lessonId);
}

function lessonHasAttendance(lesson) {
  const records = attendanceRecordsForLesson(lesson.id);
  const expectedStudents = state.students.filter(student =>
    student.ativo && studentIdsInClass(lesson.turma_id).includes(student.id)
  ).length;
  return expectedStudents > 0 && records.length >= expectedStudents;
}

function pendingAttendanceItems() {
  const today = todayLocal();
  const items = [];
  const lessonsByClassDate = new Map(
    state.lessons.map(lesson => [`${lesson.turma_id}|${String(lesson.data_aula).slice(0, 10)}`, lesson])
  );
  const plannedDates = new Set(state.plans.map(plan =>
    `${plan.turma_id}|${String(plan.data_prevista || '').slice(0, 10)}`
  ));
  const itemByClassDate = new Map();

  const addPending = (classId, date, title) => {
    if (!date || date > today || institutionalCalendar?.isBlocked(classId, date)) return;
    const key = `${classId}|${date}`;
    const lesson = lessonsByClassDate.get(key);
    if (lesson && lessonHasAttendance(lesson)) return;
    itemByClassDate.set(key, {
      key,
      turma_id: classId,
      date,
      titulo: title,
    });
  };

  // Any past or current plan without a complete attendance record is pending.
  for (const plan of state.plans) {
    const date = String(plan.data_prevista || '').slice(0, 10);
    addPending(plan.turma_id, date, plan.titulo || 'Aula planejada');
  }

  // Find missed recurring class days in the recent 90 days, excluding dates
  // already covered by a plan (those were handled above).
  const todayDate = new Date(`${today}T00:00:00Z`);
  for (const classDay of state.classDays) {
    if (classDay.ativo === false) continue;
    for (let daysBack = 0; daysBack < 90; daysBack++) {
      const dateObject = new Date(todayDate.getTime() - daysBack * 86400000);
      if (dateObject.getUTCDay() !== Number(classDay.dia_semana)) continue;
      const date = dateObject.toISOString().slice(0, 10);
      const key = `${classDay.turma_id}|${date}`;
      if (plannedDates.has(key)) continue;
      addPending(classDay.turma_id, date, 'Aula prevista no dia da turma');
    }
  }

  return [...itemByClassDate.values()]
    .filter(item => !state.dismissedPending.has(item.key))
    .sort((a, b) => a.date.localeCompare(b.date));
}
function renderPendingAttendanceAlerts() {
  const pending = pendingAttendanceItems();
  const card = $('#pendingAttendancesCard');
  const list = $('#pendingAttendancesList');
  const countBadge = $('#pendingCountBadge');
  const navBadge = $('#pendingNavBadge');
  const banner = $('#attendancePendingBanner');

  if (countBadge) countBadge.textContent = `${pending.length} pendente${pending.length === 1 ? '' : 's'}`;
  if (navBadge) {
    navBadge.textContent = String(pending.length);
    navBadge.hidden = pending.length === 0;
  }
  if (card) card.hidden = pending.length === 0;
  if (list) {
    list.innerHTML = pending.length
      ? pending.map(item => `
        <div class="pending-list-item">
          <div>
            <div class="pending-info-title">${escapeHtml(item.titulo)}</div>
            <div class="pending-info-subtitle">${escapeHtml(className(item.turma_id))} · ${escapeHtml(formatDate(item.date))}</div>
          </div>
          <div class="pending-actions"><button class="btn btn-secondary btn-sm" type="button" data-open-pending="${escapeHtml(item.turma_id)}" data-pending-date="${escapeHtml(item.date)}">Registrar chamada</button><button class="btn btn-quiet btn-sm pending-dismiss" type="button" data-dismiss-pending="${escapeHtml(item.key)}" aria-label="Dispensar chamada pendente" title="Dispensar chamada pendente">Marcar como concluída</button></div>
        </div>
      `).join('')
      : '<div class="empty-state">Nenhuma chamada pendente.</div>';
  }
  if (banner) {
    banner.hidden = pending.length === 0;
    banner.textContent = pending.length
      ? `Atenção: há ${pending.length} aula${pending.length === 1 ? '' : 's'} com chamada pendente. Consulte o painel inicial para ver os detalhes.`
      : '';
  }
}

function scheduleDays() {
  const days = isAdmin() ? WEEKDAYS : window.OrbitaBulk.professorScheduleDays(WEEKDAYS,state.classDays,state.classes,state.user?.id);
  if (!days.some(day => day.value === state.scheduleDay)) state.scheduleDay = days[0]?.value ?? 0;
  return state.scheduleMode === 'day' ? days.filter(day => day.value === state.scheduleDay) : days;
}

async function downloadScheduleJpeg() {
  const button = $('#downloadSchedule');
  button.disabled = true;
  try {
    await document.fonts.ready;
    const days = scheduleDays();
    const columnWidth = state.scheduleMode === 'day' ? 900 : 320;
    const gap = 16, padding = 32;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível gerar a imagem.');
    const tokens = getComputedStyle(document.documentElement);
    const color = name => tokens.getPropertyValue(name).trim();
    const wrap = (text, width) => {
      const lines = []; let line = '';
      for (const char of String(text)) {
        if (ctx.measureText(line + char).width > width && line) { lines.push(line); line = ''; }
        line += char;
      }
      if (line) lines.push(line);
      return lines;
    };
    ctx.font = '18px Arial';
    const columns = days.map(day => ({ day, cards: window.OrbitaBulk.scheduleEntries(state.classes, isAdmin() ? state.classDays : state.classDays.filter(item => state.classes.some(c => c.id === item.turma_id && c.professor_id === state.user?.id)), day.value).map(({item, turma}) => {
      const details = [turma.nome, turma.modalidade || 'Sem modalidade', item.horario || 'Horário não informado', teacherName(turma.professor_id), `${studentIdsInClass(turma.id).filter(id => state.students.some(student => student.id === id && student.ativo)).length} estudantes ativos · ${turma.ano_letivo ?? '—'}`];
      return details.map(text => wrap(text, columnWidth - 48));
    }) }));
    const cardHeight = card => card.reduce((height, lines) => height + lines.length * 26 + 8, 24);
    const height = 180 + Math.max(100, ...columns.map(col => col.cards.reduce((sum, card) => sum + cardHeight(card) + gap, 0)));
    const width = padding * 2 + days.length * columnWidth + (days.length - 1) * gap;
    canvas.width = width * 2; canvas.height = height * 2;
    ctx.scale(2, 2);
    ctx.fillStyle = color('--bg-surface'); ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = color('--primary-navy'); ctx.font = 'bold 30px Arial';
    ctx.fillText('Orbita — Grade de atividades', padding, 48);
    ctx.font = '18px Arial'; ctx.fillStyle = color('--text-muted');
    ctx.fillText(state.scheduleMode === 'week' ? 'Semana' : weekdayName(state.scheduleDay), padding, 80);
    columns.forEach(({day, cards}, index) => {
      const x = padding + index * (columnWidth + gap);
      ctx.fillStyle = color('--primary-navy'); ctx.font = 'bold 20px Arial';
      ctx.fillText(day.label, x + 12, 126);
      let y = 148;
      if (!cards.length) { ctx.font = '18px Arial'; ctx.fillStyle = color('--text-muted'); ctx.fillText('Sem aula', x + 12, y + 24); }
      cards.forEach(card => {
        const h = cardHeight(card);
        ctx.fillStyle = color('--bg-body'); ctx.fillRect(x, y, columnWidth, h);
        ctx.strokeStyle = color('--border-color'); ctx.strokeRect(x, y, columnWidth, h);
        let textY = y + 28;
        card.forEach((lines, field) => {
          ctx.font = field === 0 ? 'bold 18px Arial' : '18px Arial';
          ctx.fillStyle = color(field === 0 ? '--primary-navy' : '--text-main');
          lines.forEach(line => { ctx.fillText(line, x + 16, textY); textY += 26; });
          textY += 8;
        });
        y += h + gap;
      });
    });
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.98));
    if (!blob) throw new Error('A grade é grande demais para gerar uma imagem neste navegador. Tente a visualização diária.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url;
    link.download = `orbita-grade-${state.scheduleMode === 'week' ? 'semanal' : 'dia-' + state.scheduleDay}.jpg`;
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally { button.disabled = false; }
}

async function renderDashboard() {
  if (!$('#kpiStudents')) return;
  simplifyTeacherDashboard();
  renderPendingAttendanceAlerts();
  renderPlanningAvailability();

  const activeStudents = state.students.filter(student => student.ativo);
  const totalRecords = state.attendance.length;
  const presentRecords = state.attendance.filter(item => item.status === 'P').length;
  const attendanceRate = totalRecords
    ? Math.round((presentRecords / totalRecords) * 100)
    : 0;

  const completedPlans = state.plans.filter(plan => plan.status === 'realizado').length;
  const planRate = state.plans.length
    ? Math.round((completedPlans / state.plans.length) * 100)
    : 0;

  $('#kpiStudents').textContent = String(activeStudents.length);
  $('#kpiAttendance').textContent = `${attendanceRate}%`;
  $('#kpiLessons').textContent = String(state.lessons.length);
  $('#kpiPlans').textContent = `${planRate}%`;

  if ($('#recentLessonsBody')) {
    $('#recentLessonsBody').innerHTML = state.lessons.length
      ? state.lessons.slice(0, 7).map(lesson => {
          const recordCount = state.attendance.filter(
            item => item.aula_id === lesson.id
          ).length;

          return `<tr>
            <td>${escapeHtml(formatDate(lesson.data_aula))}</td>
            <td>${escapeHtml(className(lesson.turma_id))}</td>
            <td>${escapeHtml(teacherName(lesson.professor_id))}</td>
            <td>${recordCount}</td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="4"><div class="empty-state">Ainda não há chamadas registradas.</div></td></tr>';
  }

  if (!$('#activeSearchList')) return;

  const alertRows = activeStudents.map(student => {
    const studentLessons = state.attendance
      .filter(record => record.estudante_id === student.id)
      .map(record => ({
        ...record,
        lesson: state.lessons.find(lesson => lesson.id === record.aula_id)
      }))
      .filter(record => record.lesson)
      .sort((a, b) => b.lesson.data_aula.localeCompare(a.lesson.data_aula));

    if (!studentLessons.length) return null;

    const presentCount = studentLessons.filter(record => record.status === 'P').length;
    const rate = Math.round((presentCount / studentLessons.length) * 100);
    let consecutiveAbsences = 0;

    for (const record of studentLessons) {
      if (record.status === 'F') consecutiveAbsences++;
      else break;
    }

    if (rate >= 75 && consecutiveAbsences < 2) return null;

    const reason = consecutiveAbsences >= 2
      ? `${consecutiveAbsences} faltas seguidas`
      : `Frequência de ${rate}%`;

    const names = studentClassesFor(student.id).map(className).join(', ');

    return `<div class="alert-student">
      <div>
        <p class="alert-student-name">${escapeHtml(student.nome_completo)}</p>
        <p class="alert-student-detail">${escapeHtml(names)}</p>
      </div>
      <span class="badge badge-absent">${escapeHtml(reason)}</span>
    </div>`;
  }).filter(Boolean);

  $('#activeSearchList').innerHTML = alertRows.length
    ? alertRows.join('')
    : '<div class="empty-state"><p class="empty-state-title">Sem alertas no momento</p><p class="empty-state-copy">Não foram encontrados casos abaixo dos critérios de acompanhamento.</p></div>';
}

function plansForClassDate(classId, dateText) {
  return state.plans.filter(plan =>
    plan.turma_id === classId &&
    plan.data_prevista === dateText
  );
}

async function checkScheduledDay(classId, dateText) {
  if (!classId || !dateText) {
    return { scheduled: true, message: '' };
  }
  const blockers = institutionalCalendar?.blockers(classId, dateText) || [];
  if (blockers.length) {
    return { scheduled: false, blocked: true, message: `Data sem atividades pedagógicas: ${blockers.map(event => event.nome).join(', ')}. O dia permanece no calendário, mas não conta como aula para execução.` };
  }
  const matchingPlans = plansForClassDate(classId, dateText);
  if (matchingPlans.length) {
    return { scheduled: true, message: `Planejamento vinculado para ${formatDate(dateText)}: ${escapeHtml(matchingPlans[0].titulo || '')}` };
  }
  return {
    scheduled: true,
    message: 'Chamada liberada para registro normal (sem planejamento vinculado).'
  };
}


function renderAttendanceClassSchedule(classId, selectedDate) {
  const root = $('#attendanceClassScheduleBar');
  if (!root) return;
  const classDays = state.classDays.filter(item => item.turma_id === classId && item.ativo !== false);
  if (!classId || !classDays.length) {
    root.hidden = true;
    root.innerHTML = '';
    return;
  }
  const selectedWeekday = selectedDate ? weekdayForDate(selectedDate) : null;
  root.hidden = false;
  root.innerHTML = `<strong>📅 Dias de aula desta turma:</strong>
    <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;">
      ${WEEKDAYS.map(day => {
        const entries = classDays.filter(item => Number(item.dia_semana) === day.value);
        const classes = ['day-chip'];
        if (entries.length) classes.push('active');
        if (selectedWeekday === day.value) classes.push('selected-day');
        return `<span class="${classes.join(' ')}">
          ${escapeHtml(day.label.replace('-feira', ''))}
          ${entries.map(item => item.horario ? `<span class="day-time">${escapeHtml(item.horario)}</span>` : '<span class="day-badge-dot">AULA</span>').join('')}
        </span>`;
      }).join('')}
    </div>`;
}

async function loadAttendanceForm() {
  if (!$('#attendanceClass') || !$('#attendanceStudentsBody')) return;

  const classId = $('#attendanceClass').value;
  const dateText = $('#attendanceDate')?.value || todayLocal();
  renderAttendanceClassSchedule(classId, dateText);

  $('#attendanceStudentsBody').innerHTML = '';

  if ($('#attendanceNotice')) $('#attendanceNotice').hidden = true;
  if ($('#scheduledDayNotice')) $('#scheduledDayNotice').hidden = true;

  if ($('#attendancePlan')) {
    $('#attendancePlan').innerHTML =
      '<option value="">Sem planejamento vinculado</option>';
  }

  if (!classId) return;

  const plansForClass = state.plans.filter(plan => plan.turma_id === classId);
  const plansForDate = plansForClassDate(classId, dateText);

  if ($('#attendancePlan')) {
    $('#attendancePlan').innerHTML += plansForClass.map(plan =>
      `<option value="${escapeHtml(plan.id)}">${escapeHtml(formatDate(plan.data_prevista))} — ${escapeHtml(plan.titulo)}</option>`
    ).join('');
  }

  const check = await checkScheduledDay(classId, dateText);

  if ($('#scheduledDayNotice')) {
    $('#scheduledDayNotice').textContent = check.message;
    $('#scheduledDayNotice').className = check.scheduled
      ? 'alert alert-info mb-2'
      : 'alert alert-warning mb-2';
    $('#scheduledDayNotice').hidden = false;
  }

  const { data: lesson, error } = await db
    .from('aulas_diario')
    .select('id,turma_id,professor_id,planejamento_id,data_aula,conteudo_ministrado')
    .eq('turma_id', classId)
    .eq('data_aula', dateText)
    .maybeSingle();

  if (error) throw error;

  const saved = lesson
    ? await queryOrThrow(
        db.from('frequencias')
          .select('estudante_id,status')
          .eq('aula_id', lesson.id)
      )
    : [];

  const classStudentIds = studentIdsInClass(classId);
  const students = state.students.filter(student =>
    classStudentIds.includes(student.id) && student.ativo
  );

  // Professores podem criar chamadas apenas em datas planejadas.
  // Chamadas existentes são consultáveis; edição fica restrita ao Admin.
  state.attendanceEditable = !check.blocked && (isAdmin()
    ? true
    : !lesson);

  if (lesson) {
    if ($('#attendanceNotes')) {
      $('#attendanceNotes').value = lesson.conteudo_ministrado || '';
    }
    if ($('#attendancePlan')) {
      $('#attendancePlan').value = lesson.planejamento_id || '';
    }

    if ($('#attendanceNotice')) {
      $('#attendanceNotice').textContent = isAdmin()
        ? 'A chamada já foi registrada. Como Admin Master, você pode alterar e salvar novamente.'
        : 'A chamada já foi registrada nesta data e está disponível para consulta.';
      $('#attendanceNotice').hidden = false;
    }
  } else if ($('#attendanceNotes')) {
    $('#attendanceNotes').value = '';
  }

  const hasStudentColumn = Boolean(
    $('#attendanceStudentsBody')?.closest('table')?.querySelector('thead th:nth-child(2)')
      ?.textContent.toLowerCase().includes('matrícula')
  );

  if ($('#attendanceStudentsBody')) {
    $('#attendanceStudentsBody').innerHTML = students.length
      ? students.map(student => {
          const savedRecord = saved.find(item => item.estudante_id === student.id);
          const selectedStatus = savedRecord?.status || 'P';
          const disabled = state.attendanceEditable ? '' : 'disabled';

          return `<tr data-student-id="${escapeHtml(student.id)}">
            <td>
              <span class="table-primary-text attendance-student-name">
                ${escapeHtml(student.nome_completo)}
              </span>
            </td>
            ${hasStudentColumn ? '<td>—</td>' : ''}
            <td>
              <div class="attendance-status-options">
                ${Object.entries(STATUS).map(([code, item]) => `
                  <button
                    type="button"
                    class="status-option ${selectedStatus === code ? 'selected' : ''}"
                    data-status="${code}"
                    aria-label="${item.label}"
                    aria-pressed="${selectedStatus === code}"
                    ${disabled}>
                    ${code}
                  </button>
                `).join('')}
              </div>
            </td>
          </tr>`;
        }).join('')
      : `<tr><td colspan="${hasStudentColumn ? 3 : 2}"><div class="empty-state">Não há estudantes ativos nesta turma.</div></td></tr>`;
  }

  if ($('#attendancePlan')) $('#attendancePlan').disabled = !state.attendanceEditable;
  if ($('#attendanceNotes')) $('#attendanceNotes').readOnly = !state.attendanceEditable;
  if ($('#saveAttendanceButton')) $('#saveAttendanceButton').hidden = !state.attendanceEditable;
}

async function saveAttendance(event) {
  event.preventDefault();

  const classId = $('#attendanceClass').value;
  const dateText = $('#attendanceDate').value;

  if (!classId || !dateText) {
    throw new Error('Selecione uma turma e uma data.');
  }
  institutionalCalendar?.assertDate(classId, dateText);

  if (!isAdmin()) {
    const assignedClass = state.classes.some(item =>
      item.id === classId && item.professor_id === state.user.id
    );

    if (!assignedClass) {
      throw new Error('Você não está atribuído como professor titular desta turma.');
    }

    // Chamadas podem ser registradas independentemente do planejamento ou da grade semanal.
  }

  const selectedPlanId = $('#attendancePlan')?.value || null;

  if (selectedPlanId) {
    const selectedPlan = state.plans.find(plan =>
      plan.id === selectedPlanId &&
      plan.turma_id === classId &&
      plan.data_prevista === dateText
    );

    if (!selectedPlan) {
      throw new Error('O planejamento selecionado não corresponde à turma e à data da chamada.');
    }
  }

  const { data: existing, error: findError } = await db
    .from('aulas_diario')
    .select('id')
    .eq('turma_id', classId)
    .eq('data_aula', dateText)
    .maybeSingle();

  if (findError) throw findError;

  if (existing && !isAdmin()) {
    throw new Error('Já existe uma chamada para esta turma e data.');
  }

  let lessonId;

  if (existing) {
    const { error } = await db
      .from('aulas_diario')
      .update({
        planejamento_id: selectedPlanId,
        conteudo_ministrado: $('#attendanceNotes')?.value.trim() || null
      })
      .eq('id', existing.id);

    if (error) throw error;
    lessonId = existing.id;
  } else {
    const { data, error } = await db
      .from('aulas_diario')
      .insert({
        turma_id: classId,
        professor_id: state.user.id,
        planejamento_id: selectedPlanId,
        data_aula: dateText,
        conteudo_ministrado: $('#attendanceNotes')?.value.trim() || null
      })
      .select('id')
      .single();

    if (error?.code === '23505') {
      throw new Error('Já existe uma chamada para esta turma e data. Atualize a tela.');
    }
    if (error) throw error;
    lessonId = data.id;
  }

  const attendanceRows = $$('#attendanceStudentsBody tr[data-student-id]')
    .map(row => ({
      aula_id: lessonId,
      estudante_id: row.dataset.studentId,
      status: $('.status-option.selected', row)?.dataset.status || 'P'
    }));

  if (attendanceRows.length) {
    const { error } = await db
      .from('frequencias')
      .upsert(attendanceRows, { onConflict: 'aula_id,estudante_id' });

    if (error) throw error;
  }

  state.dismissedPending.delete(`${classId}|${dateText}`);
  localStorage.setItem('nac-dismissed-pending', JSON.stringify([...state.dismissedPending]));
  await refreshApplication();
  showMessage('Chamada salva com sucesso.');
}

async function renderPlans() {
  if (!$('#plansBody')) return;
  const [requests, calendar] = await Promise.all([requestsReady, calendarReady]);
  await requests.load(state.plans);
  const draw = () => {
    requests.mountWorkspace(draw, calendar);
    const plans = requests.filteredPlans();
    if ($('#planningImpact')) $('#planningImpact').innerHTML = calendar.planningSummary(plans);
    $('#plansBody').innerHTML = plans.length
      ? plans.map(plan => {
        const blocked = calendar.isBlocked(plan.turma_id, String(plan.data_prevista).slice(0, 10));
        return `<tr class="${blocked ? 'plan-blocked' : ''}">
          <td>${escapeHtml(formatDate(plan.data_prevista))}${calendar.planBlockMarkup(plan)}</td>
          <td>${escapeHtml(className(plan.turma_id))}</td>
          <td>
            <span class="table-primary-text">${escapeHtml(plan.titulo)}</span>
            <span class="table-secondary-text">${escapeHtml(plan.descricao || '')}</span>
            ${requests.summary(plan)}
          </td>
          <td>
            ${blocked ? '<span class="badge badge-absent">Bloqueado</span>' : ''}
            <span class="badge ${plan.status === 'realizado' ? 'badge-completed' : 'badge-pending'}">
              ${plan.status === 'realizado' ? 'Realizado' : 'Pendente'}
            </span>
          </td>
          <td>
            ${blocked
              ? '<span class="table-secondary-text">Reagende a atividade antes de solicitar recursos ou concluir.</span>'
              : `<button class="btn btn-secondary btn-sm" type="button" data-plan-request="${escapeHtml(plan.id)}">Solicitar recursos para esta atividade</button>
                ${plan.status === 'pendente' && isAdmin()
                  ? `<button class="btn btn-secondary btn-sm" type="button" data-complete-plan="${escapeHtml(plan.id)}">Marcar realizado</button>`
                  : ''}`}
          </td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="5"><div class="empty-state">Nenhum planejamento para os filtros selecionados.</div></td></tr>';
  };
  draw();

  const button = $('#newPlanButton');
  if (button) button.hidden = false;
}

async function renderCalendar() {
  const calendar = await calendarReady;
  calendar.mount();
}

async function renderStudents() {
  if (!$('#studentsBody')) return;

  const filter = $('#studentClassFilter');
  const selectedClass = filter?.value || '';

  const visibleStudents = state.students.filter(student => {
    const ids = studentClassesFor(student.id);
    const matchesClass = !selectedClass || ids.includes(selectedClass);
    const matchesActive = isAdmin() && state.showInactiveStudents
      ? true
      : student.ativo;
    return matchesClass && matchesActive;
  });

  $('#studentsBody').innerHTML = visibleStudents.length
    ? visibleStudents.map(student => {
        const ids = studentClassesFor(student.id);
        const classesText = ids.map(className).join(', ');
        const records = state.attendance.filter(record =>
          record.estudante_id === student.id
        );
        const rate = records.length
          ? Math.round((records.filter(record => record.status === 'P').length / records.length) * 100)
          : null;

        return `<tr>
          ${isAdmin() ? `<td class="selection-cell"><input type="checkbox" data-select-student="${escapeHtml(student.id)}" aria-label="Selecionar ${escapeHtml(student.nome_completo)}" ${state.selectedStudents.has(student.id) ? 'checked' : ''}></td>` : ''}
          <td>
            <span class="table-primary-text">${escapeHtml(student.nome_completo)}</span>
            <br>
            <button
              class="btn btn-quiet btn-sm"
              type="button"
              data-student-history="${escapeHtml(student.id)}">
              Ver histórico
            </button>
          </td>
          <td>${escapeHtml(classesText || 'Sem turma')}</td>
          <td>
            ${rate === null
              ? 'Sem registros'
              : `<span class="badge ${rate < 75 ? 'badge-absent' : 'badge-present'}">${rate}%</span>`}
          </td>
          <td>
            <span class="badge ${student.ativo ? 'badge-present' : 'badge-neutral'}">
              ${student.ativo ? 'Ativo' : 'Inativo'}
            </span>
          </td>
          ${isAdmin()
            ? `<td>
                <button class="btn btn-secondary btn-sm" type="button" data-edit-student="${escapeHtml(student.id)}">Gerenciar turmas</button>
                <button class="btn btn-secondary btn-sm" type="button" data-toggle-student="${escapeHtml(student.id)}" data-active="${student.ativo}">
                  ${student.ativo ? 'Inativar' : 'Reativar'}
                </button>
              </td>`
            : ''}
        </tr>`;
      }).join('')
    : `<tr><td colspan="${isAdmin() ? 6 : 4}"><div class="empty-state">Nenhum estudante encontrado.</div></td></tr>`;

  updateBulkSelection('students');
  const header = $('#view-estudantes .page-header');
  if (header && isAdmin() && !$('#toggleInactiveStudents')) {
    const button = document.createElement('button');
    button.id = 'toggleInactiveStudents';
    button.type = 'button';
    button.className = 'btn btn-secondary';
    button.textContent = state.showInactiveStudents
      ? 'Ocultar inativos'
      : 'Mostrar inativos';
    button.addEventListener('click', async () => {
      state.showInactiveStudents = !state.showInactiveStudents;
      button.textContent = state.showInactiveStudents
        ? 'Ocultar inativos'
        : 'Mostrar inativos';
      await renderStudents();
    });

    const actions = header.querySelector('.student-actions');
    (actions || header).append(button);
  }

  if ($('#toggleInactiveStudents')) {
    $('#toggleInactiveStudents').textContent = state.showInactiveStudents
      ? 'Ocultar inativos'
      : 'Mostrar inativos';
  }
}

async function toggleStudentActive(studentId, currentlyActive) {
  if (!isAdmin()) {
    throw new Error('Apenas o Admin Master pode alterar a situação de estudantes.');
  }

  const student = state.students.find(item => item.id === studentId);
  if (!student) throw new Error('Estudante não encontrado.');

  const { error } = await db
    .from('estudantes')
    .update({ ativo: !currentlyActive })
    .eq('id', studentId);

  if (error) throw error;

  recordStudentEvent(currentlyActive ? 'inactivated' : 'reactivated', student.id, student.nome_completo);
  await refreshApplication();
  showMessage(
    currentlyActive
      ? 'Estudante inativado. Ele não aparecerá nas chamadas.'
      : 'Estudante reativado.'
  );
}

function showStudentHistory(studentId) {
  const student = state.students.find(item => item.id === studentId);
  if (!student) throw new Error('Estudante não encontrado.');

  const rows = state.attendance
    .filter(record => record.estudante_id === studentId)
    .map(record => {
      const lesson = state.lessons.find(item => item.id === record.aula_id);
      return lesson ? { ...record, lesson } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.lesson.data_aula.localeCompare(a.lesson.data_aula));

  const totals = rows.reduce((counts, record) => { counts[record.status] = (counts[record.status] || 0) + 1; return counts; }, { P: 0, F: 0, A: 0, J: 0 });
  const summary = `<div class="student-attendance-summary"><div class="student-stat stat-present"><strong>${totals.P}</strong><span>Presenças</span></div><div class="student-stat stat-absent"><strong>${totals.F}</strong><span>Faltas</span></div><div class="student-stat stat-late"><strong>${totals.A}</strong><span>Atrasos</span></div><div class="student-stat stat-justified"><strong>${totals.J}</strong><span>Justificadas</span></div></div>`;

  const history = rows.length
    ? `<div class="table-wrap"><table class="data-table">
        <thead><tr><th>Data</th><th>Turma</th><th>Status</th></tr></thead>
        <tbody>${rows.map(record => `
          <tr>
            <td>${escapeHtml(formatDate(record.lesson.data_aula))}</td>
            <td>${escapeHtml(className(record.lesson.turma_id))}</td>
            <td>${statusBadge(record.status)}</td>
          </tr>
        `).join('')}</tbody>
      </table></div>`
    : '<div class="empty-state">Ainda não há registros de frequência para este estudante.</div>';

  openModal(`Frequência: ${student.nome_completo}`, `${summary}${history}`, async () => true);
}

function studentClassOptions(selected = []) {
  return state.classes.map(turma => `
    <label class="form-field">
      <span>
        <input type="checkbox" name="turmas" value="${escapeHtml(turma.id)}"
          ${selected.includes(turma.id) ? 'checked' : ''}>
        ${escapeHtml(turma.nome)}
      </span>
    </label>
  `).join('');
}

async function createStudent() {
  if (!isAdmin()) {
    throw new Error('Apenas o Admin Master pode cadastrar estudantes.');
  }

  openModal('Cadastrar estudante', `
    <form id="studentForm" class="form-grid">
      <label class="form-field full-width">
        <span class="form-label">Nome completo</span>
        <input class="form-control" name="nome_completo" required maxlength="200">
      </label>
      <div class="form-field full-width">
        <span class="form-label">Turmas</span>
        ${studentClassOptions() || '<p class="text-muted">Cadastre uma turma antes de vincular estudantes.</p>'}
      </div>
    </form>
  `, async () => {
    const form = $('#studentForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const { data: student, error } = await db
      .from('estudantes')
      .insert({
        nome_completo: String(values.get('nome_completo') || '').trim(),
        ativo: true
      })
      .select('id')
      .single();

    if (error) throw error;

    const turmaIds = values.getAll('turmas').map(String);

    if (turmaIds.length) {
      const { error: linkError } = await db
        .from('estudantes_turmas')
        .insert(turmaIds.map(turmaId => ({
          estudante_id: student.id,
          turma_id: turmaId
        })));

      if (linkError) throw linkError;
    }

    await refreshApplication();
    return true;
  });
}

async function createStudentsBulk() {
  if (!isAdmin()) {
    throw new Error('Apenas o Admin Master pode cadastrar estudantes.');
  }

  openModal('Cadastrar estudantes por lista', `
    <form id="bulkStudentForm" class="form-grid">
      <label class="form-field full-width">
        <span class="form-label">Turmas para vincular</span>
        ${studentClassOptions() || '<p class="text-muted">Cadastre uma turma primeiro.</p>'}
      </label>
      <label class="form-field full-width">
        <span class="form-label">Tabela de estudantes</span>
        <textarea class="form-control" name="lista" rows="10" required
          placeholder="Cole uma coluna copiada do Excel/Sheets, incluindo o cabeçalho da turma e os nomes."></textarea>
      </label>
      <p class="text-muted full-width">Cole uma coluna copiada do Excel ou Google Sheets. Se o cabeçalho não corresponder a uma turma existente, será criado como o nome de uma nova turma.</p>
    </form>
  `, async () => {
    const form = $('#bulkStudentForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const rows = String(values.get('lista') || '').trim().split(/\r?\n/).map(line => line.split(/\t|;/).map(cell => cell.trim()).filter(Boolean)).filter(row => row.length);
    let names = rows.flat();
    let turmaIds = values.getAll('turmas').map(String);
    const header = rows[0]?.[0] || '';
    const matchedClass = state.classes.find(turma => turma.nome.trim().toLocaleLowerCase('pt-BR') === header.toLocaleLowerCase('pt-BR'));
    if (!turmaIds.length && header && !matchedClass && rows.length > 1) {
      const { data: createdClass, error: classError } = await db.from('turmas').insert({ nome: header, professor_id: state.user.id, ativo: true }).select('id').single();
      if (classError) throw classError;
      turmaIds = [createdClass.id];
      names = rows.slice(1).flat();
    } else if (matchedClass) {
      turmaIds = [...new Set([...turmaIds, matchedClass.id])];
      names = rows.slice(1).flat();
    }
    if (!names.length) throw new Error('Cole uma tabela com ao menos um nome de estudante.');

    const students = names.map(nome => ({
      nome_completo: nome,
      ativo: true
    }));

    const { data: inserted, error } = await db
      .from('estudantes')
      .insert(students)
      .select('id');

    if (error) throw error;


    if (turmaIds.length && inserted?.length) {
      const links = inserted.flatMap(student =>
        turmaIds.map(turmaId => ({
          estudante_id: student.id,
          turma_id: turmaId
        }))
      );

      const { error: linkError } = await db
        .from('estudantes_turmas')
        .insert(links);

      if (linkError) throw linkError;
    }

    await refreshApplication();
    showMessage(`${inserted?.length || 0} estudante(s) cadastrado(s).`);
    return true;
  });
}

async function readSpreadsheetRows(file, sheetName) {
  if (!file) throw new Error('Selecione uma planilha XLSX ou XLS.');
  if (file.size > 5 * 1024 * 1024) throw new Error('A planilha deve ter no máximo 5 MB.');
  if (!window.XLSX) throw new Error('O leitor de planilhas não foi carregado. Verifique sua conexão e tente novamente.');
  const workbook = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error(`A aba "${sheetName}" não foi encontrada. Use o modelo XLSX do Orbita.`);
  return window.XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
}

async function insertImportedClasses(entries) {
  if (!entries.length) throw new Error('A aba Turmas não contém cadastros para importar.');
  const { data: inserted, error } = await db.from('turmas').insert(entries.map(entry => ({
    nome: entry.nome,
    modalidade: entry.modalidade,
    professor_id: entry.professor_id,
    ano_letivo: entry.ano_letivo,
    extraclasse: entry.extraclasse
  }))).select('id,nome');
  if (error) throw error;
  if (inserted?.length !== entries.length) {
    await refreshApplication();
    throw new Error('Não foi possível confirmar todas as turmas importadas. Revise a lista antes de tentar novamente.');
  }

  const byName = new Map(inserted.map(item => [item.nome.toLocaleLowerCase('pt-BR'), item.id]));
  const days = entries.flatMap(entry => {
    const turmaId = byName.get(entry.nome.toLocaleLowerCase('pt-BR'));
    return entry.dias.map(day => ({ ...day, turma_id: turmaId }));
  });
  if (days.length) {
    const { error: dayError } = await db.from('turma_dias_aula').insert(days);
    if (dayError) {
      await refreshApplication();
      showMessage(`${inserted.length} turma(s) importada(s), mas os dias não foram salvos: ${dayError.message}. Configure os dias em Editar turma; não repita a importação.`, 'warning');
      return;
    }
  }
  await refreshApplication();
  showMessage(`${inserted.length} turma(s) importada(s) com sucesso.`);
}

async function insertImportedStudents(entries) {
  if (!entries.length) throw new Error('A aba Estudantes não contém cadastros para importar.');
  const { data: inserted, error } = await db.from('estudantes').insert(entries.map(entry => ({
    nome_completo: entry.nome_completo,
    ativo: entry.ativo
  }))).select('id');
  if (error) throw error;
  if (inserted?.length !== entries.length) {
    await refreshApplication();
    throw new Error('Não foi possível confirmar todos os estudantes importados. Revise a lista antes de tentar novamente.');
  }

  const links = entries.flatMap((entry, index) => entry.turmaIds.map(turma_id => ({
    estudante_id: inserted[index].id,
    turma_id
  })));
  if (links.length) {
    const { error: linkError } = await db.from('estudantes_turmas').insert(links);
    if (linkError) {
      await refreshApplication();
      showMessage(`${inserted.length} estudante(s) importado(s), mas os vínculos não foram salvos: ${linkError.message}. Revise os cadastros; não repita a importação.`, 'warning');
      return;
    }
  }
  await refreshApplication();
  showMessage(`${inserted.length} estudante(s) importado(s) com sucesso.`);
}

async function insertImportedPlans(entries) {
  if (!entries.length) throw new Error('A aba Planejamentos não contém registros para importar.');
  entries.forEach(entry => institutionalCalendar?.assertDate(entry.turma_id, entry.data_prevista));
  const { data: inserted, error } = await db.from('planejamentos').insert(entries).select('id');
  if (error) throw error;
  if (inserted?.length !== entries.length) {
    await refreshApplication();
    throw new Error('Não foi possível confirmar todos os planejamentos importados. Revise a lista antes de tentar novamente.');
  }
  await refreshApplication();
  showMessage(`${inserted.length} planejamento(s) importado(s) como pendente(s).`);
}

function importSpreadsheet(kind) {
  if (kind !== 'plans' && !isAdmin()) throw new Error('Apenas o Admin Master pode importar esses cadastros.');
  const isClass = kind === 'classes';
  const isStudent = kind === 'students';
  const sheetName = isClass ? 'Turmas' : isStudent ? 'Estudantes' : 'Planejamentos';
  const title = isClass ? 'turmas' : isStudent ? 'estudantes' : 'planejamentos';
  openModal(`Importar ${title} por planilha`, `
    <div class="spreadsheet-intro">
      <p>Baixe o modelo, preencha a aba <strong>${sheetName}</strong> e selecione o arquivo. Todos os dados serão validados antes da gravação.</p>
      <a class="btn btn-secondary spreadsheet-download" href="/downloads/orbita-modelo-importacao.xlsx" download="orbita-modelo-importacao.xlsx">Baixar modelo XLSX</a>
    </div>
    <form id="spreadsheetImportForm" class="form-grid">
      <label class="form-field full-width spreadsheet-file">
        <span class="form-label">Planilha preenchida</span>
        <input class="form-control" name="planilha" type="file" accept=".xlsx,.xls" required>
      </label>
    </form>
    <p class="spreadsheet-note">A importação apenas cria cadastros. Ela não altera nem exclui registros existentes.</p>
  `, async () => {
    const form = $('#spreadsheetImportForm');
    if (!form.reportValidity()) return false;
    const file = new FormData(form).get('planilha');
    const rows = await readSpreadsheetRows(file, sheetName);
    if (isClass) {
      const entries = window.OrbitaImports.classRows(rows, state.users, state.classes);
      await insertImportedClasses(entries);
    } else if (isStudent) {
      const entries = window.OrbitaImports.studentRows(rows, state.classes);
      await insertImportedStudents(entries);
    } else {
      const entries = window.OrbitaImports.planRows(rows, state.classes, state.plans);
      await insertImportedPlans(entries);
    }
    return true;
  });
  const saveButton = $('[data-save-modal]');
  if (saveButton) saveButton.textContent = 'Validar e importar';
}

async function editStudentClasses(studentId) {
  if (!isAdmin()) {
    throw new Error('Apenas o Admin Master pode alterar turmas.');
  }

  const student = state.students.find(item => item.id === studentId);
  if (!student) throw new Error('Estudante não encontrado.');

  const currentIds = studentClassesFor(studentId);

  openModal(`Turmas de ${student.nome_completo}`, `
    <form id="studentClassesForm">
      ${studentClassOptions(currentIds) || '<p class="text-muted">Não há turmas cadastradas.</p>'}
    </form>
  `, async () => {
    const selected = new Set(
      new FormData($('#studentClassesForm')).getAll('turmas').map(String)
    );
    const previous = new Set(studentClassesFor(studentId));
    const toDelete = [...previous].filter(id => !selected.has(id));
    const toInsert = [...selected]
      .filter(id => !previous.has(id))
      .map(turmaId => ({ estudante_id: studentId, turma_id: turmaId }));

    if (toDelete.length) {
      const { error } = await db.from('estudantes_turmas')
        .delete()
        .eq('estudante_id', studentId)
        .in('turma_id', toDelete);

      if (error) throw error;
    }

    if (toInsert.length) {
      const { error } = await db.from('estudantes_turmas').insert(toInsert);
      if (error) throw error;
    }

    await refreshApplication();
    return true;
  });
}

async function renderClasses() {
  if (!$('#classesBody')) return;

  const daysByClass = new Map();
  for (const item of state.classDays) {
    const current = daysByClass.get(item.turma_id) || [];
    current.push(item);
    daysByClass.set(item.turma_id, current);
  }

  $('#classesBody').innerHTML = state.classes.length
    ? state.classes.map(turma => {
        const days = daysByClass.get(turma.id) || [];
        const dayBadges = days.length
          ? days.sort((a, b) => Number(a.dia_semana) - Number(b.dia_semana)).map(item => `
              <span class="badge badge-class-day">${escapeHtml(weekdayName(item.dia_semana))}${item.horario ? ` · ${escapeHtml(item.horario)}` : ''}</span>
            `).join(' ')
          : '<span class="text-muted">Não configurados</span>';
        return `<tr>
          ${isAdmin() ? `<td class="selection-cell"><input type="checkbox" data-select-class="${escapeHtml(turma.id)}" aria-label="Selecionar ${escapeHtml(turma.nome)}" ${state.selectedClasses.has(turma.id) ? 'checked' : ''}></td>` : ''}
          <td><span class="table-primary-text">${escapeHtml(turma.nome)}</span><span class="badge badge-neutral">${turma.extraclasse ? 'Extraclasse' : 'Regular'}</span></td>
          <td>${escapeHtml(turma.modalidade || '—')}</td>
          <td>${escapeHtml(teacherName(turma.professor_id))}</td>
          <td>${dayBadges}</td>
          <td>${escapeHtml(turma.ano_letivo ?? '—')}</td>
          <td>${isAdmin()
            ? `<button class="btn btn-secondary btn-sm" type="button" data-edit-class="${escapeHtml(turma.id)}">Editar turma</button>`
            : '—'}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="7"><div class="empty-state">Nenhuma turma cadastrada.</div></td></tr>';
  updateBulkSelection('classes');
}

function updateBulkSelection(kind) {
  const isClass = kind === 'classes';
  const selected = isClass ? state.selectedClasses : state.selectedStudents;
  const field = isClass ? 'class' : 'student';
  const checks = $$(`[data-select-${field}]`);
  const visibleIds = checks.map(check => isClass ? check.dataset.selectClass : check.dataset.selectStudent);
  const visibleSelected = window.OrbitaBulk.visibleSelection(selected, visibleIds);
  // Selection is always scoped to the current visible list.
  selected.clear(); visibleSelected.forEach(id => selected.add(id));
  const all = $(isClass ? '#selectAllClasses' : '#selectAllStudents');
  all.checked = checks.length > 0 && selected.size === checks.length;
  all.indeterminate = selected.size > 0 && selected.size < checks.length;
  all.disabled = checks.length === 0;
  const button = $(isClass ? '#deleteClassesButton' : '#deleteStudentsButton');
  button.disabled = selected.size === 0;
  button.textContent = `Excluir selecionados (${selected.size})`;
}

async function deleteSelected(kind) {
  if (!isAdmin()) throw new Error('Apenas o Admin Master pode excluir cadastros.');
  updateBulkSelection(kind);
  const isClass = kind === 'classes';
  const selected = isClass ? state.selectedClasses : state.selectedStudents;
  const ids = [...selected];
  if (!ids.length) return;
  const records = (isClass ? state.classes : state.students).filter(row => ids.includes(row.id));
  openModal(`Excluir ${ids.length} ${isClass ? 'turma(s)' : 'estudante(s)'}`, `
    <div class="alert alert-danger">Exclusão definitiva. Os vínculos e registros relacionados poderão ser removidos pelas regras do banco. ${isClass ? 'Os estudantes não serão excluídos.' : 'O histórico de frequência poderá ser removido.'}</div>
    <ul>${records.map(row => `<li>${escapeHtml(isClass ? row.nome : row.nome_completo)}</li>`).join('')}</ul>
    <label class="confirmation-label"><input id="confirmBulkDelete" type="checkbox"> Confirmo a exclusão definitiva dos cadastros listados.</label>
  `, async () => {
    if (!$('#confirmBulkDelete').checked) throw new Error('Confirme a exclusão para continuar.');
    const { data, error } = await db.from(isClass ? 'turmas' : 'estudantes').delete().in('id', ids).select('id');
    if (error) throw new Error(`Nenhuma exclusão foi confirmada. O banco pode impedir a remoção de cadastros com vínculos: ${error.message}`);
    const deleted = new Set((data || []).map(row => row.id));
    deleted.forEach(id => selected.delete(id));
    await refreshApplication();
    if (deleted.size !== ids.length) {
      showMessage(`${deleted.size} de ${ids.length} cadastro(s) excluído(s). Os demais não foram autorizados pelo banco.`, 'warning');
    } else showMessage(`${deleted.size} cadastro(s) excluído(s).`);
    return true;
  });
  const button = $('[data-save-modal]');
  button.textContent = 'Excluir definitivamente'; button.className = 'btn btn-danger';
}

function dayCheckboxes(selectedDays = []) {
  const selectedMap = new Map();
  if (Array.isArray(selectedDays)) {
    selectedDays.forEach(item => {
      if (typeof item === 'object' && item !== null) {
        selectedMap.set(Number(item.dia_semana), item.horario || '');
      } else {
        selectedMap.set(Number(item), '');
      }
    });
  }

  return `
    <div class="day-checkboxes-grid" style="display:grid;gap:8px;">
      ${WEEKDAYS.map(day => {
        const isChecked = selectedMap.has(day.value);
        const horarioVal = selectedMap.get(day.value) || '';
        return `
          <div class="day-checkbox-row" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 10px;border-radius:8px;background:var(--cosmic-raised);border:1px solid var(--border-color);">
            <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;margin:0;font-weight:600;">
              <input type="checkbox" name="dias" value="${day.value}" ${isChecked ? 'checked' : ''} onchange="this.closest('.day-checkbox-row').querySelector('.day-time-input').disabled = !this.checked">
              ${escapeHtml(day.label)}
            </label>
            <input class="form-control form-control-sm day-time-input" name="horario_dia_${day.value}" type="text" placeholder="Horário (ex: 14:00 - 15:30)" value="${escapeHtml(horarioVal)}" style="max-width:180px;height:32px;font-size:12px;" ${isChecked ? '' : 'disabled'}>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function createClass(bulk = false) {
  if (!isAdmin()) throw new Error('Apenas o Admin Master pode criar turmas.');

  const academic = await academicReady;
  const teachers = state.users.filter(user => user.role === 'professor' && !academic.roles().some(r => r.usuario_id === user.id));
  const teacherOptions = '<option value="">Sem professor atribuído</option>' +
    teachers.map(user =>
      `<option value="${escapeHtml(user.id)}">${escapeHtml(user.nome)} (${escapeHtml(user.usuario || 'sem usuário')})</option>`
    ).join('');

  openModal(bulk ? 'Cadastrar turmas em bloco' : 'Criar turma', `
    <form id="classForm" class="form-grid">
      <label class="form-field">
        <span class="form-label">${bulk ? 'Nomes das turmas (uma por linha)' : 'Nome da turma'}</span>
        ${bulk ? '<textarea class="form-control" name="nome" rows="8" required placeholder="Turma A\nTurma B\nTurma C"></textarea>' : '<input class="form-control" name="nome" required>'}
      </label>
      <label class="form-field">
        <span class="form-label">Modalidade</span>
        <input class="form-control" name="modalidade">
      </label>
      <label class="form-field full-width">
        <span class="form-label">Professor titular</span>
        <select class="form-control" name="professor_id">${teacherOptions}</select>
      </label>
      <label class="form-field">
        <span class="form-label">Ano letivo</span>
        <input class="form-control" name="ano_letivo" type="number" value="${new Date().getFullYear()}" required>
      </label>
      <label class="academic-checkbox full-width"><input type="checkbox" name="extraclasse"> Turma extraclasse</label>
      <div class="form-field full-width">
        <span class="form-label">Dias recorrentes previstos (opcionais para extraclasse)</span>
        ${dayCheckboxes()}
      </div>
    </form>
  `, async () => {
    const form = $('#classForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const names = window.OrbitaBulk.classNames(values.get('nome'));
    const rows = names.map(nome => ({
      nome,
      modalidade: String(values.get('modalidade') || '').trim() || null,
      professor_id: String(values.get('professor_id') || '') || null,
      ano_letivo: Number(values.get('ano_letivo')),
      extraclasse: values.get('extraclasse') === 'on'
    }));
    const { data: inserted, error } = await db.from('turmas').insert(rows).select('id');
    if (error) throw error;
    if (inserted?.length !== names.length) throw new Error('Não foi possível confirmar todas as turmas cadastradas. Atualize a página antes de tentar novamente.');
    const days = values.getAll('dias').map(Number);
    if (days.length) {
      const { error: dayError } = await db.from('turma_dias_aula').insert(
        inserted.flatMap(turma => days.map(day => ({
          turma_id: turma.id, dia_semana: day,
          horario: String(values.get(`horario_dia_${day}`) || '').trim() || null,
          ativo: true
        })))
      );
      if (dayError) {
        await refreshApplication();
        showMessage(`${inserted.length} turma(s) cadastrada(s), mas os dias não foram salvos: ${dayError.message}. Configure os dias em Editar turma; não repita o cadastro.`, 'warning');
        return true;
      }
    }
    showMessage(`${inserted.length} turma(s) cadastrada(s).`);

    await refreshApplication();
    return true;
  });
}

async function editClass(classId) {
  if (!isAdmin()) throw new Error('Apenas o Admin Master pode alterar turmas.');

  const turma = state.classes.find(item => item.id === classId);
  if (!turma) throw new Error('Turma não encontrada.');

  const academic = await academicReady;
  const teachers = state.users.filter(user => user.role === 'professor' && !academic.roles().some(r => r.usuario_id === user.id));
  const teacherOptions = '<option value="">Sem professor atribuído</option>' +
    teachers.map(user =>
      `<option value="${escapeHtml(user.id)}" ${user.id === turma.professor_id ? 'selected' : ''}>${escapeHtml(user.nome)} (${escapeHtml(user.usuario || 'sem usuário')})</option>`
    ).join('');

  const selectedDays = state.classDays
    .filter(item => item.turma_id === classId && item.ativo !== false)
    .map(item => ({ dia_semana: Number(item.dia_semana), horario: item.horario || '' }));

  openModal(`Editar turma: ${turma.nome}`, `
    <form id="editClassForm" class="form-grid">
      <label class="form-field">
        <span class="form-label">Nome da turma</span>
        <input class="form-control" name="nome" value="${escapeHtml(turma.nome)}" required>
      </label>
      <label class="form-field">
        <span class="form-label">Modalidade</span>
        <input class="form-control" name="modalidade" value="${escapeHtml(turma.modalidade || '')}">
      </label>
      <label class="form-field full-width">
        <span class="form-label">Professor titular</span>
        <select class="form-control" name="professor_id">${teacherOptions}</select>
      </label>
      <label class="form-field">
        <span class="form-label">Ano letivo</span>
        <input class="form-control" name="ano_letivo" type="number" value="${escapeHtml(turma.ano_letivo ?? '')}" required>
      </label>
      <label class="academic-checkbox full-width"><input type="checkbox" name="extraclasse" ${turma.extraclasse ? 'checked' : ''}> Turma extraclasse</label>
      <div class="form-field full-width">
        <span class="form-label">Dias recorrentes previstos (opcionais para extraclasse)</span>
        ${dayCheckboxes(selectedDays)}
      </div>
    </form>
  `, async () => {
    const form = $('#editClassForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const { error: updateError } = await db.from('turmas').update({
      nome: String(values.get('nome') || '').trim(),
      modalidade: String(values.get('modalidade') || '').trim() || null,
      professor_id: String(values.get('professor_id') || '') || null,
      ano_letivo: Number(values.get('ano_letivo')),
      extraclasse: values.get('extraclasse') === 'on'
    }).eq('id', classId);

    if (updateError) throw updateError;

    const selected = new Set(values.getAll('dias').map(Number));

    const { error: deactivateError } = await db.from('turma_dias_aula')
      .update({ ativo: false })
      .eq('turma_id', classId);

    if (deactivateError) throw deactivateError;

    for (const day of selected) {
      const { error } = await db.from('turma_dias_aula').upsert(
        { turma_id: classId, dia_semana: day, horario: String(values.get(`horario_dia_${day}`) || '').trim() || null, ativo: true },
        { onConflict: 'turma_id,dia_semana' }
      );

      if (error) throw error;
    }

    await refreshApplication();
    return true;
  });
}

async function renderUsers() {
  if (!$('#usersBody')) return;

  const academic = await academicReady;
  $('#usersBody').innerHTML = state.users.length
    ? state.users.map(user => `
        <tr>
          <td><span class="table-primary-text">${escapeHtml(user.nome)}</span></td>
          <td>${escapeHtml(user.usuario || '—')}</td>
          <td><span class="badge badge-neutral">${user.role === 'admin' ? 'Admin Master' : academic.roles().find(r => r.usuario_id === user.id)?.papel === 'secretaria' ? 'Secretaria' : academic.isRepro(user.id) ? 'Reprografia' : 'Professor'}</span>${user.role !== 'admin' ? `<button class="btn btn-quiet btn-sm" type="button" data-academic-role="${escapeHtml(user.id)}">Alterar perfil</button>` : ''}</td>
          <td><button class="btn btn-secondary btn-sm" type="button" data-reset-password="${escapeHtml(user.id)}" aria-label="Redefinir senha de ${escapeHtml(user.nome)}">Redefinir senha</button></td>
        </tr>
      `).join('')
    : '<tr><td colspan="4"><div class="empty-state">Nenhum educador cadastrado.</div></td></tr>';
}

async function resetEducatorPassword(userId) {
  if (!isAdmin()) {
    throw new Error('Apenas o Admin Master pode redefinir senhas.');
  }

  const user = state.users.find(item => item.id === userId);
  if (!user) throw new Error('Educador não encontrado. Atualize a página e tente novamente.');

  openModal('Redefinir senha', `
    <p>Deseja redefinir a senha de <strong>${escapeHtml(user.nome)}</strong> (${escapeHtml(user.usuario || 'sem usuário')})?</p>
    <div class="alert alert-info mt-2">
      A senha temporária será <strong>orbit@123</strong>. O usuário deverá criar uma nova senha no próximo acesso.
    </div>
  `, async () => {
    const { data: { session }, error: sessionError } = await db.auth.getSession();

    if (sessionError) {
      throw new Error(`Não foi possível verificar a sessão: ${sessionError.message}`);
    }
    if (!session?.access_token) {
      throw new Error('Sua sessão expirou. Entre novamente.');
    }

    await invokeFunction('clever-task', {
      acao: 'resetar_senha',
      usuario_id: user.id
    }, session.access_token);

    showMessage(`Senha de ${user.nome} redefinida para orbit@123. A troca será exigida no próximo acesso.`, 'success');
    return true;
  });

  const saveButton = $('[data-save-modal]');
  saveButton.textContent = 'Redefinir senha';
  saveButton.classList.remove('btn-primary');
  saveButton.classList.add('btn-danger');
}

async function createEducator() {
  if (!isAdmin()) {
    throw new Error('Apenas o Admin Master pode cadastrar educadores.');
  }

  openModal('Cadastrar educador', `
    <form id="educatorForm" class="form-grid">
      <label class="form-field full-width">
        <span class="form-label">Nome</span>
        <input class="form-control" name="nome" required maxlength="120">
      </label>
      <label class="form-field full-width">
        <span class="form-label">Usuário</span>
        <input
          class="form-control"
          name="usuario"
          required
          minlength="3"
          maxlength="40"
          pattern="[a-zA-Z0-9._-]+"
          autocomplete="off">
      </label>
      <label class="form-field full-width">
        <span class="form-label">Senha inicial</span>
        <input
          class="form-control"
          name="senha"
          type="password"
          minlength="8"
          required
          autocomplete="new-password">
      </label>
    </form>
    <div class="alert alert-info mt-2">
      O educador deverá trocar a senha no primeiro acesso.
    </div>
  `, async () => {
    const form = $('#educatorForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const payload = {
      nome: String(values.get('nome') || '').trim(),
      usuario: String(values.get('usuario') || '').trim().toLowerCase(),
      senha: String(values.get('senha') || '')
    };

    const { data: { session }, error: sessionError } = await db.auth.getSession();

    if (sessionError) {
      throw new Error(`Não foi possível verificar a sessão: ${sessionError.message}`);
    }

    if (!session?.access_token) {
      throw new Error('Sua sessão expirou. Entre novamente.');
    }

    const result = await invokeFunction(
      'clever-task',
      payload,
      session.access_token
    );

    await refreshApplication();
    showMessage(`Educador ${result?.user?.nome || payload.nome} cadastrado.`);
    return true;
  });
}

function simplifyTeacherDashboard() {
  const dashboard = $('#view-dashboard');
  if (!dashboard) return;
  const teacher = !isAdmin() && state.accessRole !== 'reprografia';
  dashboard.classList.toggle('teacher-dashboard', teacher);
  dashboard.querySelector('.page-title').textContent = teacher ? 'Meu painel' : 'Painel Geral';
  dashboard.querySelector('.page-description').hidden = teacher;
  let tools = $('#teacherDashboardTools');
  if (!tools) {
    tools = document.createElement('nav'); tools.id = 'teacherDashboardTools';
    tools.setAttribute('aria-label', 'Acessos rápidos');
    tools.className = 'teacher-dashboard-tools';
    tools.innerHTML = `<button class="btn btn-secondary" type="button" data-dashboard-action="chamada">${notifyIcon('check')}Registrar chamada</button><button class="btn btn-secondary" type="button" data-dashboard-action="planejamento">${notifyIcon('request')}Enviar planejamento</button><button class="btn btn-secondary" type="button" data-dashboard-action="materiais">${notifyIcon('materials')}Solicitar materiais</button><button class="btn btn-secondary" type="button" data-dashboard-action="espaco">${notifyIcon('space')}Solicitar espaço</button><button class="btn btn-secondary" type="button" data-dashboard-action="avaliacao">${notifyIcon('upload')}Enviar instrumento avaliativo</button>`;
    dashboard.querySelector('.page-header').after(tools);
    tools.addEventListener('click', event => {
      const button = event.target.closest('[data-dashboard-action]');
      if (!button) return;
      const action = button.dataset.dashboardAction;
      if (action === 'chamada') navigate('chamada');
      else if (action === 'planejamento') createPlan().catch(reportError);
      else if (action === 'avaliacao') academicReady.then(api => api.send()).catch(reportError);
      else if (['materiais', 'espaco'].includes(action)) openDashboardRequest(action).catch(reportError);
    });
  }
  tools.hidden = !teacher;
  let followup = $('#teacherStudentFollowup');
  if (!followup) {
    followup = document.createElement('details'); followup.id = 'teacherStudentFollowup';
    followup.className = 'teacher-student-followup';
    followup.innerHTML = '<summary>Acompanhamento dos estudantes</summary>';
    dashboard.append(followup);
  }
  followup.hidden = true;
  const radar = $('#cardActiveSearch');
  if (teacher) {
    if (radar && radar.parentElement !== followup) followup.append(radar);
    const pending = $('#pendingAttendancesCard');
    if (pending && !pending.dataset.teacherCompact) {
      pending.classList.add('is-collapsed'); pending.dataset.teacherCompact = 'true';
    }
  } else {
    if (radar && radar.parentElement === followup) dashboard.querySelector('.dashboard-grid')?.append(radar);
    const pending = $('#pendingAttendancesCard');
    if (pending?.dataset.teacherCompact) { pending.classList.remove('is-collapsed'); delete pending.dataset.teacherCompact; }
  }
}

async function openDashboardRequest(category) {
  const plans = state.plans.filter(plan => state.classes.some(turma => turma.id === plan.turma_id && turma.professor_id === state.user?.id))
    .sort((a, b) => String(b.data_prevista).localeCompare(String(a.data_prevista)));
  if (!plans.length) {
    showMessage('Cadastre um planejamento antes de solicitar materiais ou espaços.', 'warning');
    return;
  }
  const requests = await requestsReady;
  openModal(category === 'espaco' ? 'Solicitar espaço' : 'Solicitar materiais', `<form id="dashboardRequestForm"><label class="form-field"><span class="form-label">Planejamento</span><select class="form-control" name="planejamento" required><option value="">Selecione o planejamento</option>${plans.map(plan => `<option value="${escapeHtml(plan.id)}">${escapeHtml(state.classes.find(turma => turma.id === plan.turma_id)?.nome || '')} · ${escapeHtml(formatDate(plan.data_prevista))} · ${escapeHtml(plan.titulo)}</option>`).join('')}</select></label></form>`, async () => {
    const form = $('#dashboardRequestForm');
    if (!form.reportValidity()) return false;
    const id = new FormData(form).get('planejamento');
    if (!plans.some(plan => plan.id === id)) throw new Error('Selecione um planejamento da sua turma.');
    setTimeout(() => { try { requests.create(id, category); } catch (error) { reportError(error); } }, 0);
    return true;
  });
  $('[data-save-modal]').textContent = 'Continuar';
}

let planningMonth = todayLocal().slice(0, 7);
let planningClass = '';
function availablePlanningDates(turmaId, month) {
  const turma = state.classes.find(item => item.id === turmaId && item.professor_id === state.user?.id);
  if (!turma || !/^\d{4}-\d{2}$/.test(month)) return [];
  const [year, number] = month.split('-').map(Number);
  const end = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  return window.OrbitaBulk.availablePlanningDays({ turma, classDays: state.classDays, start: `${month}-01`, end,
    periods: institutionalCalendar?.periods(year) || [], blockers: date => institutionalCalendar?.blockers(turma.id, date) || [] });
}
function renderPlanningAvailability() {
  let root = $('#dashboardPlanning');
  if (!root) {
    root = document.createElement('section'); root.id = 'dashboardPlanning';
    root.setAttribute('aria-label', 'Dias disponíveis para planejamento');
    $('#dashboardSignals')?.after(root);
    root.addEventListener('change', event => {
      if (event.target.id === 'dashboardPlanningMonth') planningMonth = event.target.value || todayLocal().slice(0, 7);
      if (event.target.id === 'dashboardPlanningClass') planningClass = event.target.value;
      renderPlanningAvailability();
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('[data-plan-date]');
      if (button) createPlan({ turmaId: planningClass, date: button.dataset.planDate }).catch(reportError);
    });
  }
  root.hidden = isAdmin() || state.accessRole === 'reprografia';
  if (root.hidden) return;
  const turmas = state.classes.filter(turma => turma.professor_id === state.user?.id);
  if (!turmas.some(turma => turma.id === planningClass)) planningClass = turmas[0]?.id || '';
  const dates = availablePlanningDates(planningClass, planningMonth);
  root.innerHTML = `<div class="planning-toolbar"><h3>Planejar aulas</h3><div class="academic-period-selector"><label class="form-field"><span class="form-label">Turma</span><select id="dashboardPlanningClass" class="form-control">${turmas.map(turma => `<option value="${escapeHtml(turma.id)}" ${turma.id === planningClass ? 'selected' : ''}>${escapeHtml(turma.nome)}</option>`).join('')}</select></label><label class="form-field"><span class="form-label">Mês</span><input id="dashboardPlanningMonth" class="form-control" type="month" value="${escapeHtml(planningMonth)}"></label></div></div><div class="planning-request-list">${dates.length ? dates.map(day => {
    const plans = plansForClassDate(planningClass, day.data);
    return `<div class="planning-request-row teacher-class-row"><span class="teacher-class-date" aria-hidden="true"><strong>${Number(day.data.slice(8))}</strong><span>${escapeHtml(new Date(`${day.data}T00:00:00Z`).toLocaleDateString('pt-BR', {month:'short', timeZone:'UTC'}))}</span></span><span class="teacher-class-info"><strong>${escapeHtml(new Date(`${day.data}T00:00:00Z`).toLocaleDateString('pt-BR', {weekday:'long', day:'2-digit', month:'2-digit', timeZone:'UTC'}))}</strong><span class="table-secondary-text">${escapeHtml(day.horarios.join(', '))}</span><span class="teacher-plan-state ${plans.length ? 'is-planned' : ''}">${plans.length ? `${notifyIcon('check')}${escapeHtml(plans.map(plan => plan.titulo).join(' · '))} <span class="teacher-plan-count">· ${plans.length} planejamento(s)</span>` : 'Sem planejamento'}</span></span><button class="btn ${plans.length ? 'btn-secondary' : 'btn-primary'} btn-sm" type="button" data-plan-date="${day.data}" aria-label="Cadastrar planejamento para ${escapeHtml(formatDate(day.data))}"><span aria-hidden="true">＋</span> Planejar</button></div>`;
  }).join('') : '<p class="empty-state">Nenhum dia de aula disponível neste mês.</p>'}</div>`;
}

async function createPlan(prefill = {}) {
  if (!state.classes.length) {
    throw new Error('Não há turmas disponíveis para criar um planejamento.');
  }

  const availableClasses = isAdmin()
    ? state.classes
    : state.classes.filter(item => item.professor_id === state.user.id);
  if (!availableClasses.length) {
    throw new Error('Você não está atribuído como professor titular de nenhuma turma.');
  }

  const options = availableClasses.map(turma =>
    `<option value="${escapeHtml(turma.id)}" ${turma.id === prefill.turmaId ? 'selected' : ''}>${escapeHtml(turma.nome)}</option>`
  ).join('');
  const requests = await requestsReady;

  openModal('Novo planejamento e materiais', `
    <form id="planForm" class="form-grid">
      <label class="form-field full-width">
        <span class="form-label">Turma</span>
        <select class="form-control" name="turma_id" required>${options}</select>
      </label>
      <label class="form-field">
        <span class="form-label">Título</span>
        <input class="form-control" name="titulo" required maxlength="200">
      </label>
      <label class="form-field">
        <span class="form-label">${isAdmin() ? 'Data prevista — libera a chamada nessa data' : 'Dia de aula disponível'}</span>
        ${isAdmin() ? '<input class="form-control" name="data_prevista" type="date" required>' : '<select class="form-control" name="data_prevista" required></select>'}
      </label>
      ${isAdmin() ? '' : `<label class="form-field"><span class="form-label">Mês das aulas</span><input class="form-control" id="planAvailableMonth" type="month" value="${escapeHtml(prefill.date?.slice(0, 7) || planningMonth)}" required></label>`}
      <label class="form-field full-width">
        <span class="form-label">Descrição</span>
        <textarea class="form-control" name="descricao"></textarea>
      </label>
      <label class="form-field full-width">
        <span><input id="includePlanMaterials" type="checkbox"> Solicitar materiais e equipamentos</span>
      </label>
      <fieldset id="planMaterials" class="form-grid full-width" hidden disabled>
        <legend>Materiais e equipamentos</legend>
        ${requests.materialFields()}
      </fieldset>
    </form>
  `, async () => {
    const form = $('#planForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const turmaId = String(values.get('turma_id') || '');
    if (!isAdmin() && !availableClasses.some(item => item.id === turmaId)) {
      throw new Error('Você não tem permissão para planejar essa turma.');
    }
    if (!isAdmin() && !availablePlanningDates(turmaId, $('#planAvailableMonth').value).some(day => day.data === values.get('data_prevista'))) {
      throw new Error('Selecione um dia de aula disponível para esta turma.');
    }
    institutionalCalendar?.assertDate(turmaId, String(values.get('data_prevista') || ''));

    const dados = {
      turma_id: turmaId,
      titulo: String(values.get('titulo') || '').trim(),
      descricao: String(values.get('descricao') || '').trim() || null,
      data_prevista: values.get('data_prevista')
    };
    const materiais = $('#includePlanMaterials').checked ? requests.readMaterials(form) : null;
    const { error } = await db.rpc('orbita_criar_planejamento', {
      dados, materiais
    });

    if (error) {
      if (['PGRST202','42883'].includes(error.code)) {
        throw new Error('Falta instalar o complemento Planejamento e Materiais no SQL Editor. Peça à coordenação o arquivo orbita-planejamento-materiais.sql.');
      }
      throw error;
    }

    await refreshApplication();
    showMessage(materiais ? 'Planejamento salvo e materiais solicitados.' : 'Planejamento salvo.', 'success');
    return true;
  });
  const form = $('#planForm');
  requests.bindMaterialItems(form);
  if (!isAdmin()) {
    const dateSelect = form.querySelector('[name="data_prevista"]');
    const updateDates = (preferred = dateSelect.value) => {
      const dates = availablePlanningDates(form.querySelector('[name="turma_id"]').value, $('#planAvailableMonth').value);
      dateSelect.innerHTML = dates.length ? dates.map(day => `<option value="${day.data}">${escapeHtml(formatDate(day.data))}${day.horarios.length ? ` · ${escapeHtml(day.horarios.join(', '))}` : ''}</option>`).join('') : '<option value="">Nenhum dia de aula disponível</option>';
      if (dates.some(day => day.data === preferred)) dateSelect.value = preferred;
      $('[data-save-modal]').disabled = !dates.length;
      if ($('#includePlanMaterials').checked) form.querySelector('[name="data_utilizacao"]').value = dateSelect.value;
    };
    form.querySelector('[name="turma_id"]').addEventListener('change', () => updateDates());
    $('#planAvailableMonth').addEventListener('change', () => updateDates());
    dateSelect.addEventListener('change', () => { if ($('#includePlanMaterials').checked) form.querySelector('[name="data_utilizacao"]').value = dateSelect.value; });
    updateDates(prefill.date || '');
  }
  $('#includePlanMaterials').addEventListener('change', event => {
    const enabled = event.target.checked;
    $('#planMaterials').hidden = !enabled;
    $('#planMaterials').disabled = !enabled;
    const date = form.querySelector('[name="data_utilizacao"]');
    if (enabled && !date.value) date.value = form.querySelector('[name="data_prevista"]').value;
    $('[data-save-modal]').textContent = enabled ? 'Salvar e enviar solicitação' : 'Salvar planejamento';
  });
  $('[data-save-modal]').textContent = 'Salvar planejamento';
}

function openModal(title, content, onSave) {
  const root = $('#modalRoot');
  if (!root) throw new Error('O elemento modalRoot não foi encontrado no index.html.');

  root.innerHTML = `
    <div class="modal-backdrop" role="presentation">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <header class="modal-header">
          <h2 id="modalTitle" class="modal-title">${escapeHtml(title)}</h2>
          <button class="btn btn-quiet" type="button" data-close-modal>Fechar</button>
        </header>
        <div class="modal-body">${content}</div>
        <footer class="modal-footer">
          <button class="btn btn-secondary" type="button" data-close-modal>Cancelar</button>
          <button class="btn btn-primary" type="button" data-save-modal>Salvar</button>
        </footer>
      </section>
    </div>
  `;

  root.querySelectorAll('[data-close-modal]').forEach(button => {
    button.addEventListener('click', () => {
      root.innerHTML = '';
    });
  });

  root.querySelector('[data-save-modal]').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;

    try {
      if (await onSave()) root.innerHTML = '';
    } catch (error) {
      reportError(error);
    } finally {
      button.disabled = false;
    }
  });
}

function showChangePasswordModal() {
  openModal('Troca obrigatória de senha', `
    <form id="changePasswordForm" class="form-grid">
      <label class="form-field full-width">
        <span class="form-label">Nova senha</span>
        <input
          class="form-control"
          name="senha_nova"
          type="password"
          minlength="8"
          autocomplete="new-password"
          required>
      </label>
      <label class="form-field full-width">
        <span class="form-label">Confirme a nova senha</span>
        <input
          class="form-control"
          name="confirmacao"
          type="password"
          minlength="8"
          autocomplete="new-password"
          required>
      </label>
    </form>
    <div class="alert alert-info mt-2">
      Você precisa criar uma nova senha para continuar.
    </div>
  `, async () => {
    const form = $('#changePasswordForm');
    if (!form.reportValidity()) return false;

    const values = new FormData(form);
    const senhaNova = String(values.get('senha_nova') || '');
    const confirmacao = String(values.get('confirmacao') || '');

    if (senhaNova !== confirmacao) {
      throw new Error('As senhas não coincidem.');
    }

    const { data: { session }, error: sessionError } = await db.auth.getSession();

    if (sessionError) {
      throw new Error(`Não foi possível verificar a sessão: ${sessionError.message}`);
    }

    if (!session?.access_token) {
      throw new Error('Sua sessão expirou. Entre novamente.');
    }

    await invokeFunction(
      'quick-service',
      { senha_nova: senhaNova },
      session.access_token
    );

    state.user.must_change_password = false;
    showMessage('Senha alterada com sucesso.');
    return true;
  });
}

async function markPlanCompleted(planId) {
  const plan = state.plans.find(item => item.id === planId);
  if (!plan) throw new Error('Planejamento não encontrado.');
  institutionalCalendar?.assertDate(plan.turma_id, String(plan.data_prevista).slice(0, 10));
  if (!isAdmin()) {
    const assignedClass = state.classes.some(item =>
      item.id === plan.turma_id && item.professor_id === state.user.id
    );
    if (!assignedClass) throw new Error('Você não tem permissão para alterar este planejamento.');
  }

  const { error } = await db.from('planejamentos')
    .update({ status: 'realizado' })
    .eq('id', planId);

  if (error) throw error;

  await refreshApplication();
  showMessage('Planejamento atualizado.');
}

async function exportCsv() {
  const classId = $('#attendanceClass')?.value;
  if (!classId) throw new Error('Selecione uma turma para exportar.');

  const students = state.students.filter(student =>
    student.ativo && studentIdsInClass(classId).includes(student.id)
  );

  const lessons = state.lessons
    .filter(lesson => lesson.turma_id === classId)
    .sort((a, b) => a.data_aula.localeCompare(b.data_aula));

  const rows = [['Estudante', 'Data', 'Status']];

  for (const lesson of lessons) {
    for (const student of students) {
      const record = state.attendance.find(item =>
        item.aula_id === lesson.id && item.estudante_id === student.id
      );

      rows.push([
        student.nome_completo,
        lesson.data_aula,
        record ? statusName(record.status) : 'Sem registro'
      ]);
    }
  }

  const csv = '\uFEFF' + rows
    .map(row => row.map(value =>
      `"${String(value).replaceAll('"', '""')}"`
    ).join(','))
    .join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = `frequencia-${classId}-${todayLocal()}.csv`;
  link.click();

  URL.revokeObjectURL(url);
}

function navigate(view) {
  const titles = {
    dashboard: 'Dashboard',
    chamada: 'Chamada diária',
    planejamentos: 'Planejamentos',
    calendario: 'Calendário Institucional',
    agenda: 'Agenda e avaliações',
    notas: 'Notas dos estudantes',
    secretaria: 'Secretaria',
    reprografia: 'Reprografia',
    estoque: 'Estoque Institucional',
    estudantes: 'Estudantes',
    turmas: 'Turmas e dias de aula',
    usuarios: 'Educadores'
  };

  if (state.accessRole === 'secretaria') view = 'secretaria';
  if (view === 'secretaria' && !isAdmin() && state.accessRole !== 'secretaria') view = 'dashboard';
  if (state.accessRole === 'reprografia' && view !== 'reprografia') view = 'reprografia';
  if (view === 'reprografia' && state.accessRole !== 'reprografia') view = 'agenda';
  if (['turmas', 'usuarios', 'estudantes', 'estoque'].includes(view) && !isAdmin()) {
    showMessage('Você não tem permissão para acessar esta área.', 'danger');
    view = 'dashboard';
  }

  $$('.spa-view').forEach(section => {
    section.hidden = section.id !== `view-${view}`;
  });

  $$('.nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.view === view);
  });

  if ($('#topbarTitle')) {
    $('#topbarTitle').textContent = titles[view] || 'NAC';
  }
}

function bind(selector, eventName, handler) {
  const element = $(selector);
  if (element) element.addEventListener(eventName, handler);
}

bind('#loginForm', 'submit', async event => {
  event.preventDefault();

  const form = event.currentTarget;
  const values = new FormData(form);
  const button = form.querySelector('button[type="submit"]');
  const message = $('#loginMessage');

  if (button) button.disabled = true;
  if (message) message.hidden = true;

  try {
    const usernameField = form.querySelector('[name="usuario"]');
    const emailField = form.querySelector('[name="email"]');
    const username = String(
      values.get('usuario') || values.get('email') || ''
    ).trim().toLowerCase();

    if (!username) {
      throw new Error('Informe seu nome de usuário.');
    }

    // O smooth-function espera a chave usuario, mesmo se o HTML antigo
    // ainda tiver um campo chamado email.
    const profile = await login(
      usernameField || !emailField ? username : username,
      String(values.get('senha') || '')
    );

    form.reset();
    await enterApplication(profile);
  } catch (error) {
    if (message) {
      message.textContent = error.message || 'Não foi possível entrar.';
      message.hidden = false;
    } else {
      reportError(error);
    }
  } finally {
    if (button) button.disabled = false;
  }
});

bind('#logoutButton', 'click', () => logout().catch(reportError));
bind('#logoutButtonTop', 'click', () => logout().catch(reportError));

bind('#sideNav', 'click', event => {
  const link = event.target.closest('[data-view]');
  if (!link) return;
  event.preventDefault();
  navigate(link.dataset.view);
});

bind('#attendanceClass', 'change', () => {
  loadAttendanceForm().catch(reportError);
});

bind('#attendanceDate', 'change', () => {
  loadAttendanceForm().catch(reportError);
});

bind('#attendanceForm', 'submit', event => {
  saveAttendance(event).catch(reportError);
});

bind('#attendanceStudentsBody', 'click', event => {
  const clicked = event.target.closest('.status-option');
  if (!clicked || !state.attendanceEditable) return;

  const row = clicked.closest('tr');

  $$('.status-option', row).forEach(button => {
    const selected = button === clicked;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
});

bind('#newUserButton', 'click', () => createEducator().catch(reportError));
bind('#newClassButton', 'click', () => createClass().catch(reportError));
bind('#newClassesBulkButton', 'click', () => createClass(true).catch(reportError));
bind('#deleteClassesButton', 'click', () => deleteSelected('classes').catch(reportError));
bind('#deleteStudentsButton', 'click', () => deleteSelected('students').catch(reportError));
bind('#downloadSchedule', 'click', () => downloadScheduleJpeg().catch(reportError));
for (const [kind, field, allId] of [['classes', 'class', '#selectAllClasses'], ['students', 'student', '#selectAllStudents']]) {
  bind(allId, 'change', event => {
    if (!isAdmin()) return;
    const selected = kind === 'classes' ? state.selectedClasses : state.selectedStudents;
    $$(`[data-select-${field}]`).forEach(check => {
      check.checked = event.target.checked;
      const id = field === 'class' ? check.dataset.selectClass : check.dataset.selectStudent;
      if (check.checked) selected.add(id); else selected.delete(id);
    });
    updateBulkSelection(kind);
  });
  bind(kind === 'classes' ? '#classesBody' : '#studentsBody', 'change', event => {
    const check = event.target.closest(`[data-select-${field}]`);
    if (!check || !isAdmin()) return;
    const selected = kind === 'classes' ? state.selectedClasses : state.selectedStudents;
    const id = field === 'class' ? check.dataset.selectClass : check.dataset.selectStudent;
    if (check.checked) selected.add(id); else selected.delete(id);
    updateBulkSelection(kind);
  });
}
bind('#newStudentButton', 'click', () => createStudent().catch(reportError));
bind('#newStudentsBulkButton', 'click', () => createStudentsBulk().catch(reportError));
bind('#importClassesButton', 'click', () => academicReady.then(api => api.importSchedule()).catch(reportError));
bind('#importStudentsButton', 'click', () => importSpreadsheet('students'));
bind('#importPlansButton', 'click', () => importSpreadsheet('plans'));
bind('#newPlanButton', 'click', () => createPlan().catch(reportError));
bind('#newCalendarEventButton', 'click', () => calendarReady.then(calendar => calendar.form()).catch(reportError));
bind('#configurePeriodsButton', 'click', () => calendarReady.then(calendar => calendar.periodForm()).catch(reportError));
bind('#newAcademicLessonButton', 'click', () => academicReady.then(api => api.aulaForm()).catch(reportError));
bind('#importAcademicScheduleButton', 'click', () => academicReady.then(api => api.importSchedule()).catch(reportError));
bind('#activateAcademicStorageButton', 'click', () => academicReady.then(api => api.activate()).catch(reportError));
bind('#usersBody', 'click', event => {
  const resetButton = event.target.closest('[data-reset-password]');
  if (resetButton) {
    if (isAdmin()) resetEducatorPassword(resetButton.dataset.resetPassword).catch(reportError);
    return;
  }
  const button = event.target.closest('[data-academic-role]');
  if (button && isAdmin()) academicReady.then(api => api.defineRole(button.dataset.academicRole,api.isRepro(button.dataset.academicRole))).catch(reportError);
});
bind('#newStockMaterialButton', 'click', () => inventoryReady.then(stock => stock.form()).catch(reportError));

document.addEventListener('click', event => {
  const dismissButton = event.target.closest('[data-dismiss-pending]');
  if (dismissButton) {
    const key = dismissButton.dataset.dismissPending;
    state.dismissedPending.add(key);
    localStorage.setItem('nac-dismissed-pending', JSON.stringify([...state.dismissedPending]));
    renderPendingAttendanceAlerts();
    showMessage('Chamada marcada como concluída e removida da lista pendente.');
    return;
  }
  const button = event.target.closest('[data-open-pending]');
  if (!button) return;
  const classId = button.dataset.openPending;
  const date = button.dataset.pendingDate;
  navigate('chamada');
  if ($('#attendanceClass')) $('#attendanceClass').value = classId;
  if ($('#attendanceDate')) $('#attendanceDate').value = date;
  loadAttendanceForm().catch(reportError);
});
bind('#exportCsvButton', 'click', () => exportCsv().catch(reportError));
bind('#sidebarToggle', 'click', () => {
  state.sidebarCollapsed = !state.sidebarCollapsed;
  document.body.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
  localStorage.setItem('nac-sidebar-collapsed', String(state.sidebarCollapsed));
});
if (state.sidebarCollapsed) document.body.classList.add('sidebar-collapsed');

bind('#studentClassFilter', 'change', () => {
  renderStudents().catch(reportError);
});

bind('#classesBody', 'click', event => {
  const button = event.target.closest('[data-edit-class]');
  if (button && isAdmin()) {
    editClass(button.dataset.editClass).catch(reportError);
  }
});

bind('#studentsBody', 'click', event => {
  const historyButton = event.target.closest('[data-student-history]');

  if (historyButton) {
    showStudentHistory(historyButton.dataset.studentHistory);
    return;
  }

  const editButton = event.target.closest('[data-edit-student]');

  if (editButton && isAdmin()) {
    editStudentClasses(editButton.dataset.editStudent).catch(reportError);
    return;
  }

  const toggleButton = event.target.closest('[data-toggle-student]');

  if (toggleButton && isAdmin()) {
    toggleStudentActive(
      toggleButton.dataset.toggleStudent,
      toggleButton.dataset.active === 'true'
    ).catch(reportError);
  }
});

bind('#plansBody', 'click', event => {
  const request = event.target.closest('[data-plan-request]');
  if (request) { requestsReady.then(api => api.create(request.dataset.planRequest)).catch(reportError); return; }
  const detail = event.target.closest('[data-request-detail]');
  if (detail) { requestsReady.then(api => api.detail(detail.dataset.requestDetail)).catch(reportError); return; }
  const button = event.target.closest('[data-complete-plan]');
  if (button && isAdmin()) {
    markPlanCompleted(button.dataset.completePlan).catch(reportError);
  }
});


// Listener para abas de período de movimentação de estudantes
document.addEventListener('click', event => {
  const periodTab = event.target.closest('#studentPeriodFilter .period-tab');
  if (periodTab) {
    renderStudentMovements(periodTab.dataset.period);
    return;
  }

  const editTimeBtn = event.target.closest('[data-edit-day-time]');
  if (editTimeBtn) {
    editDayTime(
      editTimeBtn.dataset.editDayTime,
      editTimeBtn.dataset.dayName,
      editTimeBtn.dataset.turmaName,
      editTimeBtn.dataset.currentTime
    ).catch(reportError);
    return;
  }

  const openClassAttBtn = event.target.closest('[data-open-class-attendance]');
  if (openClassAttBtn) {
    const classId = openClassAttBtn.dataset.openClassAttendance;
    navigate('chamada');
    if ($('#attendanceClass')) $('#attendanceClass').value = classId;
    if ($('#attendanceDate')) $('#attendanceDate').value = todayLocal();
    loadAttendanceForm().catch(reportError);
    return;
  }

  const toggleCardBtn = event.target.closest('.btn-card-toggle, .collapsible-header');
  if (toggleCardBtn) {
    if (!event.target.closest('.btn-card-toggle') && event.target.closest('button, select, input, a, label')) return;
    const card = toggleCardBtn.closest('.collapsible-card');
    if (card) {
      card.classList.toggle('is-collapsed');
      const cardId = card.dataset.cardId || card.id;
      if (cardId) {
        try {
          const map = JSON.parse(localStorage.getItem('nac_collapsed_cards') || '{}');
          map[cardId] = card.classList.contains('is-collapsed');
          localStorage.setItem('nac_collapsed_cards', JSON.stringify(map));
        } catch {}
      }
    }
  }
});

(async function restoreAuthSession() {
  if ($('#attendanceDate')) {
    $('#attendanceDate').value = todayLocal();
  }

  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    const authUser = data.session?.user;
    if (!authUser) return;

    const profile = await loadProfile(authUser);
    profile.must_change_password =
      authUser.app_metadata?.must_change_password === true;

    await enterApplication(profile);
  } catch (error) {
    console.error('Não foi possível restaurar a sessão:', error);
    await db.auth.signOut().catch(() => {});

    if ($('#loginView')) $('#loginView').hidden = false;
    if ($('#appView')) $('#appView').hidden = true;

    if ($('#loginMessage')) {
      $('#loginMessage').textContent =
        error.message || 'Não foi possível restaurar a sessão.';
      $('#loginMessage').hidden = false;
    }
  }
})();
document.addEventListener('click', event => {
  const bell = event.target.closest('#notifyButton');
  if (bell) { toggleNotifications($('#notifyPanel').hidden); return; }
  const item = event.target.closest('[data-notify-id]');
  if (item) { openNotificationTarget(item.dataset.notifyKind, item.dataset.notifyId).catch(reportError); return; }
  if (!event.target.closest('#notifyPanel') && !$('#notifyPanel')?.hidden) toggleNotifications(false);
  const signal = event.target.closest('[data-signal-group]');
  if (!signal) return;
  const items = notificationItems.filter(entry => entry.group === signal.dataset.signalGroup);
  if (items.length === 1) { openNotificationTarget(items[0].target.kind, items[0].target.id).catch(reportError); return; }
  if (signal.dataset.signalStatus === undefined) { navigate('planejamentos'); return; }
  navigate('agenda');
  academicReady.then(api => api.showExams(signal.dataset.signalStatus)).catch(reportError);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('#notifyPanel')?.hidden) { toggleNotifications(false); $('#notifyButton')?.focus(); }
});
