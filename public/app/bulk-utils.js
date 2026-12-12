'use strict';

window.OrbitaBulk = {
  classNames(text) {
    const names = String(text).split(/\r?\n/).map(name => name.trim()).filter(Boolean);
    if (!names.length) throw new Error('Informe ao menos uma turma.');
    if (names.some(name => name.length > 200)) throw new Error('O nome de cada turma deve ter até 200 caracteres.');
    if (new Set(names.map(name => name.toLocaleLowerCase('pt-BR'))).size !== names.length) {
      throw new Error('Há nomes de turmas repetidos na lista.');
    }
    return names;
  },
  visibleSelection(selected, visibleIds) {
    return visibleIds.filter(id => selected.has(id));
  },
  professorScheduleDays(weekdays,classDays,classes,userId) {
    const own = new Set(classes.filter(turma => turma.professor_id === userId).map(turma => turma.id));
    const days = new Set(classDays.filter(day => day.ativo !== false && own.has(day.turma_id)).map(day => Number(day.dia_semana)));
    return weekdays.filter(day => days.has(day.value));
  },
  scheduleEntries(classes, classDays, day) {
    return classDays.filter(item => Number(item.dia_semana) === Number(day) && item.ativo !== false)
      .map(item => ({ item, turma: classes.find(turma => turma.id === item.turma_id) }))
      .filter(entry => entry.turma)
      .sort((a, b) => String(a.item.horario || '99').localeCompare(String(b.item.horario || '99')) || a.turma.nome.localeCompare(b.turma.nome, 'pt-BR'));
  },
  // Organiza os planejamentos de uma turma pelos dias de aula ativos dentro de um período.
  classDayOrganization({ turma, classDays, plans, start, end, blockers = () => [] }) {
    const parse = text => {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
      const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
      if (!date || date.toISOString().slice(0, 10) !== text) throw new Error('Informe um período válido.');
      return date;
    };
    const first = parse(start), last = parse(end);
    if (last < first) throw new Error('A data final deve ser igual ou posterior à inicial.');
    if ((last - first) / 86400000 > 366) throw new Error('Escolha um período de até um ano.');
    const days = classDays.filter(day => day.turma_id === turma.id && day.ativo !== false);
    const own = plans.filter(plan => plan.turma_id === turma.id)
      .map(plan => ({ ...plan, data: String(plan.data_prevista || '').slice(0, 10) }))
      .filter(plan => plan.data >= start && plan.data <= end)
      .sort((a, b) => a.data.localeCompare(b.data) || String(a.titulo).localeCompare(String(b.titulo), 'pt-BR'));
    const dias = [];
    for (let date = first; date <= last; date = new Date(date.getTime() + 86400000)) {
      const data = date.toISOString().slice(0, 10);
      const matches = days.filter(day => Number(day.dia_semana) === date.getUTCDay());
      if (!matches.length) continue;
      dias.push({
        data,
        horarios: matches.map(day => day.horario).filter(Boolean),
        bloqueios: blockers(data),
        planos: own.filter(plan => plan.data === data)
      });
    }
    const classDates = new Set(dias.map(day => day.data));
    return { dias, fora: own.filter(plan => !classDates.has(plan.data)) };
  },
  // Gera um PDF A4 simples (Helvetica, WinAnsi) com linhas de assinatura ao final de cada turma.
  availablePlanningDays({ turma, classDays, start, end, periods = [], blockers = () => [] }) {
    if (turma.ano_letivo && Number(turma.ano_letivo) !== Number(start.slice(0, 4))) return [];
    const { dias } = this.classDayOrganization({ turma, classDays, plans: [], start, end, blockers });
    return dias.filter(day => !day.bloqueios.length && (!periods.length || periods.some(period => period.data_inicio <= day.data && period.data_final >= day.data)));
  },
  signaturePdf({ titulo, secoes, emitidoEm }, measure = (text, size) => String(text).length * size * 0.52) {
    const W = 595, H = 842, M = 50, bottom = 60;
    const special = { '–': 150, '—': 151, '•': 149, '‘': 145, '’': 146, '“': 147, '”': 148, '…': 133, 'ª': 170, 'º': 186 };
    const encode = text => [...String(text)].map(char => {
      const code = special[char] ?? char.charCodeAt(0);
      return code < 256 ? String.fromCharCode(code) : '?';
    }).join('').replace(/[\\()]/g, char => `\\${char}`);
    const wrap = (text, size, width) => {
      const lines = [];
      for (const paragraph of String(text).split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
          const next = line ? `${line} ${word}` : word;
          if (line && measure(next, size) > width) { lines.push(line); line = word; } else line = next;
        }
        lines.push(line);
      }
      return lines;
    };
    const pages = [];
    let ops = null, y = 0;
    const newPage = () => { ops = []; pages.push(ops); y = H - M; };
    const text = (value, x, size, bold = false, gray = false) => {
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${gray ? '0.35 0.35 0.4' : '0.05 0.07 0.2'} rg ${x} ${y.toFixed(1)} Td (${encode(value)}) Tj ET`);
    };
    const block = (value, { size = 10, bold = false, gray = false, indent = 0, gap = 4 } = {}) => {
      const lines = wrap(value, size, W - 2 * M - indent);
      for (const line of lines) {
        if (y - size < bottom) newPage();
        y -= size + 3; text(line, M + indent, size, bold, gray);
      }
      y -= gap;
    };
    const rule = () => { ops.push(`0.75 0.77 0.82 RG 0.5 w ${M} ${y.toFixed(1)} m ${W - M} ${y.toFixed(1)} l S`); y -= 8; };
    for (const secao of secoes) {
      newPage();
      block(titulo, { size: 15, bold: true, gap: 6 });
      block(`Turma: ${secao.turma}`, { size: 11, bold: true, gap: 2 });
      block(`Professor(a): ${secao.professor || 'Não definido'}`, { gap: 2 });
      block(`Período: ${secao.periodo}`, { gap: 2 });
      if (secao.horarios) block(`Dias de aula: ${secao.horarios}`, { gap: 2 });
      block(`Emitido em ${emitidoEm}`, { size: 9, gray: true, gap: 8 });
      rule();
      if (!secao.dias.length) block('Nenhum dia de aula cadastrado no período.', { gray: true });
      for (const dia of secao.dias) {
        if (y - 40 < bottom) newPage();
        block(`${dia.rotulo}${dia.horarios ? ` · ${dia.horarios}` : ''}`, { size: 11, bold: true, gap: 2 });
        if (dia.bloqueio) block(`Sem aula: ${dia.bloqueio}`, { indent: 12, gray: true, gap: 2 });
        if (!dia.planos.length && !dia.bloqueio) block('Sem planejamento registrado.', { indent: 12, gray: true, gap: 2 });
        for (const plano of dia.planos) {
          block(`• ${plano.titulo} (${plano.situacao})`, { indent: 12, gap: 1 });
          if (plano.descricao) block(plano.descricao, { indent: 22, size: 9, gray: true, gap: 1 });
        }
        y -= 6;
      }
      if (secao.fora.length) {
        rule();
        block('Planejamentos fora dos dias de aula', { size: 11, bold: true, gap: 2 });
        for (const plano of secao.fora) block(`• ${plano.rotulo} — ${plano.titulo} (${plano.situacao})`, { indent: 12, gap: 1 });
      }
      if (y - 130 < bottom) newPage();
      y -= 70;
      const half = (W - 2 * M - 40) / 2;
      ops.push(`0.05 0.07 0.2 RG 0.8 w ${M} ${y} m ${M + half} ${y} l S ${M + half + 40} ${y} m ${W - M} ${y} l S`);
      y -= 14;
      text('Professor(a) responsável', M, 10, true);
      text('Coordenação pedagógica', M + half + 40, 10, true);
      y -= 13;
      text(secao.professor || '', M, 9, false, true);
      y -= 30;
      text('Data: ____/____/________', M, 10);
      text('Data: ____/____/________', M + half + 40, 10);
    }
    pages.forEach((page, index) => {
      page.push(`BT /F1 8 Tf 0.35 0.35 0.4 rg ${M} 30 Td (${encode(`Orbita · Página ${index + 1} de ${pages.length}`)}) Tj ET`);
    });
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    const kids = [];
    for (const page of pages) {
      const stream = page.join('\n');
      objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objects.length} 0 R >>`);
      kids.push(`${objects.length} 0 R`);
    }
    objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n';
    const offsets = objects.map((body, index) => { const at = out.length; out += `${index + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(at => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Uint8Array.from(out, char => char.charCodeAt(0));
  }

};

(function operationsRules() {
  function validDate(value) {
    const text = String(value || '');
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (!match) throw new Error('Informe uma data válida.');
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
      throw new Error('Informe uma data válida.');
    }
    return date;
  }

  function dateText(date) {
    return date.toISOString().slice(0, 10);
  }

  function addDays(date, amount) {
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + amount);
    return next;
  }

  function minutes(value) {
    const match = /^(\d{2}):(\d{2})(?::00)?$/.exec(String(value || ''));
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
      throw new Error('Informe um horário válido.');
    }
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function eventIsActive(event) {
    return event.ativo !== false && event.cancelado !== true && event.situacao !== 'cancelado';
  }

  function eventApplies(event, turma) {
    if (!eventIsActive(event)) return false;
    if (event.abrangencia === 'institucional') return true;
    if (event.abrangencia === 'turmas') return (event.turma_ids || []).includes(turma.id);
    if (event.abrangencia === 'modalidades') return (event.modalidades || []).includes(turma.modalidade);
    return false;
  }

  function eventsOnDate(events, date, turma) {
    return (events || []).filter(event =>
      eventApplies(event, turma) &&
      validDate(event.data_inicio) <= date &&
      validDate(event.data_final) >= date
    );
  }

  function blockingEventsOnDate(events, date, turma) {
    return eventsOnDate(events, date, turma).filter(event => event.bloqueia_aulas === true);
  }

  window.OrbitaOperations = {
    nationalHolidays(year) {
      if (!Number.isInteger(year) || year < 1900 || year > 9999) throw new Error('Ano inválido.');
      // Gregorian Easter (Meeus/Jones/Butcher); Paixão de Cristo is two days earlier.
      const a = year % 19, b = Math.floor(year / 100), c = year % 100;
      const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
      const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
      const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
      const m = Math.floor((a + 11 * h + 22 * l) / 451);
      const month = Math.floor((h + l - 7 * m + 114) / 31);
      const day = (h + l - 7 * m + 114) % 31 + 1;
      const fixed = [
        ['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'],
        ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência do Brasil'],
        ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'],
        ['11-15', 'Proclamação da República'], ['12-25', 'Natal']
      ];
      if (year >= 2024) fixed.push(['11-20', 'Dia Nacional de Zumbi e da Consciência Negra']);
      return [
        ...fixed.map(([date, nome]) => ({ data: `${year}-${date}`, nome })),
        { data: dateText(addDays(new Date(Date.UTC(year, month - 1, day)), -2)), nome: 'Paixão de Cristo' }
      ].sort((left, right) => left.data.localeCompare(right.data));
    },
    automaticCalendarDay(text) {
      const date = validDate(text);
      const weekday = date.getUTCDay();
      return {
        weekend: weekday === 0 || weekday === 6,
        weekday,
        holidays: this.nationalHolidays(date.getUTCFullYear()).filter(holiday => holiday.data === text)
      };
    },
    calendarEvent(event) {
      const nome = String(event.nome || '').trim();
      if (!nome || nome.length > 200) throw new Error('Informe o nome do evento com até 200 caracteres.');
      const inicio = validDate(event.data_inicio);
      const fim = validDate(event.data_final);
      if (fim < inicio) throw new Error('A data final deve ser posterior ou igual à data inicial.');
      const categorias = ['feriado_nacional','feriado_estadual','feriado_municipal','recesso','ferias','formacao_pedagogica','evento_institucional','sem_atividades','suspensao'];
      if (!categorias.includes(event.categoria)) throw new Error('Selecione uma categoria válida.');
      if (!['institucional','turmas','modalidades'].includes(event.abrangencia)) throw new Error('Selecione uma abrangência válida.');
      const turma_ids = [...new Set((event.turma_ids || []).map(String))];
      const modalidades = [...new Set((event.modalidades || []).map(item => String(item).trim()).filter(Boolean))];
      if (event.abrangencia === 'turmas' && !turma_ids.length) throw new Error('Selecione ao menos uma turma.');
      if (event.abrangencia === 'modalidades' && !modalidades.length) throw new Error('Selecione ao menos uma modalidade.');
      const situacao = event.situacao || 'ativo';
      if (!['ativo','cancelado'].includes(situacao)) throw new Error('Situação inválida.');
      return {
        nome,
        data_inicio: event.data_inicio,
        data_final: event.data_final,
        categoria: event.categoria,
        descricao: String(event.descricao || '').trim(),
        abrangencia: event.abrangencia,
        turma_ids: event.abrangencia === 'turmas' ? turma_ids : [],
        modalidades: event.abrangencia === 'modalidades' ? modalidades : [],
        situacao,
        bloqueia_aulas: ['feriado_nacional','feriado_estadual','feriado_municipal','recesso','ferias','sem_atividades','suspensao'].includes(event.categoria)
      };
    },

    academicPeriodLabel(regime, numero) {
      const names = { bimestre: 'bimestre', trimestre: 'trimestre', semestre: 'semestre' };
      if (!names[regime] || !Number.isInteger(Number(numero))) throw new Error('Período letivo inválido.');
      return `${Number(numero)}º ${names[regime]}`;
    },

    defaultAcademicPeriods(ano, regime) {
      const ranges = {
        bimestre: [['01-01','03-31'],['04-01','06-30'],['07-01','09-30'],['10-01','12-31']],
        trimestre: [['01-01','04-30'],['05-01','08-31'],['09-01','12-31']],
        semestre: [['01-01','06-30'],['07-01','12-31']]
      };
      if (!ranges[regime]) throw new Error('Selecione bimestre, trimestre ou semestre.');
      return ranges[regime].map(([inicio, fim], index) => ({ numero: index + 1, nome: this.academicPeriodLabel(regime, index + 1), data_inicio: `${ano}-${inicio}`, data_final: `${ano}-${fim}` }));
    },

    academicPeriods({ ano, regime, periodos }) {
      const year = Number(ano);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error('Informe um ano letivo válido.');
      const expected = { bimestre: 4, trimestre: 3, semestre: 2 }[regime];
      if (!expected) throw new Error('Selecione bimestre, trimestre ou semestre.');
      if (!Array.isArray(periodos) || periodos.length !== expected) throw new Error(`Informe as datas dos ${expected} períodos letivos.`);
      let previousEnd = '';
      const normalized = periodos.map((periodo, index) => {
        const numero = index + 1;
        if (periodo.numero !== undefined && Number(periodo.numero) !== numero) throw new Error('Os períodos devem estar numerados em sequência.');
        validDate(periodo.data_inicio); validDate(periodo.data_final);
        if (periodo.data_inicio.slice(0,4) !== String(year) || periodo.data_final.slice(0,4) !== String(year)) throw new Error('Todas as datas devem pertencer ao ano letivo informado.');
        if (periodo.data_final < periodo.data_inicio) throw new Error(`${this.academicPeriodLabel(regime,numero)}: a data final deve ser igual ou posterior à inicial.`);
        if (previousEnd && periodo.data_inicio <= previousEnd) throw new Error('Os períodos letivos não podem se sobrepor.');
        previousEnd = periodo.data_final;
        return { numero, nome: this.academicPeriodLabel(regime,numero), data_inicio: periodo.data_inicio, data_final: periodo.data_final };
      });
      return { ano: year, regime, periodos: normalized };
    },

    eventApplies,
    blockingEventsOnDate,

    materialItems(items) {
      if (!Array.isArray(items) || !items.length) throw new Error('Adicione ao menos um material ou equipamento.');
      return items.map(item => {
        const nome = String(item.nome || '').trim();
        const unidade = String(item.unidade || '').trim();
        const quantidade = Number(item.quantidade);
        if (!nome) throw new Error('Informe o nome de todos os itens.');
        if (!Number.isInteger(quantidade) || quantidade <= 0) throw new Error('A quantidade deve ser um número inteiro maior que zero.');
        if (!unidade) throw new Error('Informe a unidade de medida de todos os itens.');
        return {
          nome,
          quantidade,
          unidade,
          especificacao: String(item.especificacao || '').trim()
        };
      });
    },

    materialRequest(request) {
      if (!String(request.planejamento_id || '').trim()) throw new Error('Vincule a solicitação a um planejamento.');
      validDate(request.data_utilizacao);
      const justificativa = String(request.justificativa || '').trim();
      if (!justificativa) throw new Error('Informe a justificativa pedagógica.');
      return {
        planejamento_id: request.planejamento_id,
        data_utilizacao: request.data_utilizacao,
        justificativa,
        itens: this.materialItems(request.itens)
      };
    },

    spaceRequest(request) {
      if (!String(request.planejamento_id || '').trim()) throw new Error('Vincule a reserva a um planejamento.');
      const espaco = String(request.espaco || '').trim();
      if (!espaco) throw new Error('Informe o espaço desejado.');
      const participantes = Number(request.participantes);
      if (!Number.isInteger(participantes) || participantes <= 0) throw new Error('Informe um número de participantes maior que zero.');
      this.reservationInterval(request);
      return {
        planejamento_id: request.planejamento_id,
        espaco,
        data_utilizacao: request.data_utilizacao,
        horario_inicio: request.horario_inicio,
        horario_fim: request.horario_fim,
        participantes,
        descricao: String(request.descricao || '').trim(),
        necessidades_adicionais: String(request.necessidades_adicionais || '').trim()
      };
    },

    reservationInterval(reservation) {
      validDate(reservation.data_utilizacao);
      const inicio = minutes(reservation.horario_inicio);
      const fim = minutes(reservation.horario_fim);
      if (fim <= inicio) throw new Error('O horário de término deve ser posterior ao horário de início.');
      return { inicio, fim };
    },

    reservationConflicts(reservations, candidate) {
      const interval = this.reservationInterval(candidate);
      const occupiedStatuses = new Set(['pendente', 'ajustes_solicitados', 'aprovada', 'aprovada_parcialmente', 'em_atendimento', 'concluida']);
      const spaceKey = row => row.espaco_id || String(row.espaco || '').trim().toLocaleLowerCase('pt-BR');
      return (reservations || []).filter(item => {
        if (item.id === candidate.id || spaceKey(item) !== spaceKey(candidate) || item.data_utilizacao !== candidate.data_utilizacao || !occupiedStatuses.has(item.status)) return false;
        const other = this.reservationInterval(item);
        return interval.inicio < other.fim && interval.fim > other.inicio;
      });
    },

    eventsOnDate,

    lessonSummary({ dataInicial, dataFinal, turma, diasAula, eventos, reposicoes = [] }) {
      const start = validDate(dataInicial);
      const end = validDate(dataFinal);
      if (end < start) throw new Error('A data final deve ser posterior ou igual à data inicial.');
      const activeDays = new Set((diasAula || [])
        .filter(day => day.turma_id === turma.id && day.ativo !== false)
        .map(day => Number(day.dia_semana)));
      const scheduledDates = [];
      const blockedDates = [];
      const blockReasons = {};

      for (let date = start; date <= end; date = addDays(date, 1)) {
        if (!activeDays.has(date.getUTCDay())) continue;
        const text = dateText(date);
        scheduledDates.push(text);
        const blocking = blockingEventsOnDate(eventos, date, turma);
        if (blocking.length) {
          blockedDates.push(text);
          blockReasons[text] = blocking.map(event => event.nome);
        }
      }

      const blockedSet = new Set(blockedDates);
      const relevantReplacements = reposicoes.filter(item => item.turma_id === turma.id && blockedSet.has(item.data_original));
      const confirmed = new Set();
      for (const item of relevantReplacements) {
        if (item.status !== 'confirmada') continue;
        const date = validDate(item.data_reposicao);
        if (date < start || date > end || blockingEventsOnDate(eventos, date, turma).length) continue;
        confirmed.add(`${item.data_original}|${item.data_reposicao}`);
      }

      return {
        previstas: scheduledDates.length,
        bloqueadas: blockedDates.length,
        executaveis: scheduledDates.length - blockedDates.length + confirmed.size,
        diasBloqueados: blockedDates,
        motivosBloqueio: blockReasons,
        reposicoesPendentes: relevantReplacements.filter(item => item.status === 'pendente').length
      };
    },

    assertRequestTransition(current, next, reason = '') {
      const transitions = {
        pendente: ['aprovada', 'aprovada_parcialmente', 'recusada', 'ajustes_solicitados', 'cancelada'],
        ajustes_solicitados: ['pendente', 'cancelada'],
        aprovada: ['em_atendimento', 'concluida', 'cancelada'],
        aprovada_parcialmente: ['em_atendimento', 'concluida', 'cancelada'],
        em_atendimento: ['concluida', 'cancelada'],
        recusada: [],
        concluida: [],
        cancelada: []
      };
      if (!(transitions[current] || []).includes(next)) throw new Error('Essa mudança de situação não é permitida.');
      if (next === 'recusada' && !String(reason).trim()) throw new Error('Informe o motivo da recusa.');
      return true;
    }
  };
})();

(function spreadsheetImportRules() {
  function normalized(value) {
    return String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }

  function normalizedRow(row) {
    return Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [normalized(key), String(value ?? '').trim()]));
  }

  function list(value) {
    return String(value || '').split(/[|;]/).map(item => item.trim()).filter(Boolean);
  }

  function schedule(value, line) {
    const weekdays = new Map([
      ['domingo', 0], ['dom', 0],
      ['segunda', 1], ['segunda_feira', 1], ['seg', 1],
      ['terca', 2], ['terca_feira', 2], ['ter', 2],
      ['quarta', 3], ['quarta_feira', 3], ['qua', 3],
      ['quinta', 4], ['quinta_feira', 4], ['qui', 4],
      ['sexta', 5], ['sexta_feira', 5], ['sex', 5],
      ['sabado', 6], ['sab', 6]
    ]);
    return list(value).map(item => {
      const match = /^(.+?)\s+(\d{2}:\d{2})$/.exec(item);
      const day = match ? weekdays.get(normalized(match[1])) : undefined;
      if (day === undefined || !match || !/^([01]\d|2[0-3]):[0-5]\d$/.test(match[2])) {
        throw new Error(`Linha ${line}: use dias e horários como "Segunda 14:00 | Quarta 15:30".`);
      }
      return { dia_semana: day, horario: match[2], ativo: true };
    });
  }

  window.OrbitaImports = {
    classRows(rows, users, existingClasses = []) {
      const teachers = (users || []).filter(user => user.role === 'professor');
      const existingNames = new Set((existingClasses || []).map(item => normalized(item.nome)));
      const importedNames = new Set();
      return (rows || []).map(normalizedRow).filter(row => Object.values(row).some(Boolean)).map((row, index) => {
        const line = index + 2;
        const nome = String(row.nome || '').trim();
        if (!nome || nome.length > 200) throw new Error(`Linha ${line}: informe um nome de turma com até 200 caracteres.`);
        const nameKey = normalized(nome);
        if (existingNames.has(nameKey)) throw new Error(`Linha ${line}: a turma "${nome}" já está cadastrada.`);
        if (importedNames.has(nameKey)) throw new Error(`Linha ${line}: a turma "${nome}" aparece mais de uma vez na planilha.`);
        importedNames.add(nameKey);

        const professor = normalized(row.professor);
        const teacher = professor ? teachers.find(user => normalized(user.usuario) === professor || normalized(user.email) === professor) : null;
        if (professor && !teacher) throw new Error(`Linha ${line}: educador não encontrado. Use o usuário ou e-mail de um professor já cadastrado.`);
        const ano_letivo = row.ano_letivo ? Number(row.ano_letivo) : new Date().getFullYear();
        if (!Number.isInteger(ano_letivo) || ano_letivo < 2000 || ano_letivo > 2100) throw new Error(`Linha ${line}: informe um ano letivo válido.`);

        const extra = normalized(row.extraclasse) || 'nao';
        if (!['sim','nao','true','false','1','0'].includes(extra)) throw new Error(`Linha ${line}: extraclasse deve ser Sim ou Não.`);
        return {
          nome,
          extraclasse: ['sim','true','1'].includes(extra),
          modalidade: String(row.modalidade || '').trim() || null,
          professor_id: teacher?.id || null,
          ano_letivo,
          dias: schedule(row.dias_horarios, line)
        };
      });
    },

    planRows(rows, classes, existingPlans = []) {
      const classesByName = new Map((classes || []).map(item => [normalized(item.nome), item]));
      const existing = new Set((existingPlans || []).map(plan => `${plan.turma_id}|${plan.data_prevista}|${normalized(plan.titulo)}`));
      const imported = new Set();
      function dateValue(value, line) {
        const text = String(value || '').trim();
        const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
        const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : text;
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
        if (!match) throw new Error(`Linha ${line}: use a data no formato AAAA-MM-DD ou DD/MM/AAAA.`);
        const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
        if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) {
          throw new Error(`Linha ${line}: informe uma data prevista válida.`);
        }
        return iso;
      }
      return (rows || []).map(normalizedRow).filter(row => Object.values(row).some(Boolean)).map((row, index) => {
        const line = index + 2;
        const turma = classesByName.get(normalized(row.turma));
        if (!turma) throw new Error(`Linha ${line}: a turma "${row.turma || ''}" não foi encontrada ou não está atribuída a você.`);
        const titulo = String(row.titulo || '').trim();
        if (!titulo || titulo.length > 200) throw new Error(`Linha ${line}: informe um título com até 200 caracteres.`);
        const data_prevista = dateValue(row.data_prevista, line);
        const key = `${turma.id}|${data_prevista}|${normalized(titulo)}`;
        if (existing.has(key)) throw new Error(`Linha ${line}: esse planejamento já está cadastrado.`);
        if (imported.has(key)) throw new Error(`Linha ${line}: esse planejamento aparece mais de uma vez na planilha.`);
        imported.add(key);
        return {
          turma_id: turma.id,
          titulo,
          data_prevista,
          descricao: String(row.descricao || '').trim() || null,
          status: 'pendente'
        };
      });
    },

    studentRows(rows, classes) {
      const classesByName = new Map((classes || []).map(item => [normalized(item.nome), item]));
      return (rows || []).map(normalizedRow).filter(row => Object.values(row).some(Boolean)).map((row, index) => {
        const line = index + 2;
        const nome_completo = String(row.nome_completo || '').trim();
        if (!nome_completo || nome_completo.length > 200) throw new Error(`Linha ${line}: informe o nome completo do estudante com até 200 caracteres.`);
        const classNames = list(row.turmas);
        const turmaIds = [...new Set(classNames.map(name => {
          const turma = classesByName.get(normalized(name));
          if (!turma) throw new Error(`Linha ${line}: a turma "${name}" não foi encontrada. Cadastre a turma antes da importação.`);
          return turma.id;
        }))];
        const activeText = normalized(row.ativo) || 'sim';
        if (!['sim', 's', 'yes', 'true', '1', 'nao', 'n', 'no', 'false', '0'].includes(activeText)) {
          throw new Error(`Linha ${line}: o campo ativo deve conter Sim ou Não.`);
        }
        return { nome_completo, ativo: !['nao', 'n', 'no', 'false', '0'].includes(activeText), turmaIds };
      });
    }
  };
})();
// Apelido antigo: mantém funcionando qualquer código que ainda use o nome anterior.
window.IPANACBulk = window.OrbitaBulk;
