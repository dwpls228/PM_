(() => {
  'use strict';

  const STORAGE_KEY = 'salim-records-v2';
  const LEGACY_STORAGE_KEY = 'salim-records-v1';
  const DEFAULT_DATA = {
    categories: {
      income: ['용돈', '월급', '기타 수입'],
      expense: ['월세', '공과금', '식비', '주거비', '보험비', '쇼핑', '교통비', '여가비', '생활용품비']
    },
    records: [],
    recurring: []
  };

  const $ = (selector) => document.querySelector(selector);
  const form = $('#record-form');
  const categorySelect = $('#record-category');
  const monthFilter = $('#month-filter');
  const formMessage = $('#form-message');
  const categoryMessage = $('#category-message');
  const recordList = $('#record-list');
  const chartStart = $('#chart-start-month');
  const chartEnd = $('#chart-end-month');
  const numberFormat = new Intl.NumberFormat('ko-KR');
  let editMode = false;
  let state = loadState();

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }

  function loadState() {
    try {
      let saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        saved = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!saved) return cloneDefaults();
        const old = JSON.parse(saved);
        const migrated = {
          categories: {
            income: Array.isArray(old.categories?.income) ? old.categories.income : [...DEFAULT_DATA.categories.income],
            expense: Array.isArray(old.categories?.expense) ? old.categories.expense : [...DEFAULT_DATA.categories.expense]
          },
          records: Array.isArray(old.records) ? old.records.filter(validRecord) : [],
          recurring: []
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
      const parsed = JSON.parse(saved);
      return {
        categories: {
          income: Array.isArray(parsed.categories?.income) ? parsed.categories.income : [...DEFAULT_DATA.categories.income],
          expense: Array.isArray(parsed.categories?.expense) ? parsed.categories.expense : [...DEFAULT_DATA.categories.expense]
        },
        records: Array.isArray(parsed.records) ? parsed.records.filter(validRecord) : [],
        recurring: Array.isArray(parsed.recurring)
          ? parsed.recurring.map((item) => {
            if (item?.startDate || !item?.startMonth) return item;
            return { ...item, startDate: `${item.startMonth}-01`, confirmations: {} };
          }).filter(validRecurring)
          : []
      };
    } catch (error) {
      return cloneDefaults();
    }
  }

  function validRecord(item) {
    return item && typeof item.id === 'string' && (item.type === 'income' || item.type === 'expense') &&
      typeof item.category === 'string' && typeof item.title === 'string' &&
      Number.isFinite(Number(item.amount)) && typeof item.date === 'string';
  }

  function validRecurring(item) {
    return item && typeof item.id === 'string' && (item.type === 'income' || item.type === 'expense') &&
      typeof item.category === 'string' && typeof item.title === 'string' &&
      Number.isFinite(Number(item.amount)) && Number.isInteger(Number(item.day)) &&
      Number(item.day) >= 1 && Number(item.day) <= 31 && typeof item.startDate === 'string';
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      return false;
    }
  }

  function todayISO() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function currentMonth() { return todayISO().slice(0, 7); }
  function selectedType() { return form.elements.type.value; }
  function selectedMonth() { return monthFilter.value || currentMonth(); }

  function renderCategorySelect() {
    const type = selectedType();
    const previous = categorySelect.value;
    categorySelect.replaceChildren();
    const options = state.categories[type];
    if (!options.length) {
      categorySelect.add(new Option('항목을 먼저 추가해 주세요', ''));
      categorySelect.disabled = true;
      return;
    }
    categorySelect.disabled = false;
    options.forEach((name) => categorySelect.add(new Option(name, name)));
    if (options.includes(previous)) categorySelect.value = previous;
  }

  function renderCategoryLists() {
    for (const type of ['income', 'expense']) {
      const list = $(`#${type}-category-list`);
      list.replaceChildren();
      state.categories[type].forEach((name) => {
        const item = document.createElement('li');
        item.className = 'category-chip';
        const label = document.createElement('span');
        label.textContent = name;
        const actions = document.createElement('div');
        actions.className = 'category-actions';
        const menuButton = document.createElement('button');
        menuButton.type = 'button';
        menuButton.className = 'category-menu-button';
        menuButton.textContent = '⋮';
        menuButton.title = '카테고리 작업';
        menuButton.setAttribute('aria-label', `${name} 카테고리 작업`);
        menuButton.setAttribute('aria-haspopup', 'menu');
        menuButton.setAttribute('aria-expanded', 'false');
        const menu = document.createElement('div');
        menu.className = 'category-action-menu';
        menu.setAttribute('role', 'menu');
        menu.hidden = true;
        const rename = document.createElement('button');
        rename.type = 'button';
        rename.textContent = '이름 변경';
        rename.setAttribute('role', 'menuitem');
        rename.addEventListener('click', () => renameCategory(type, name));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '삭제';
        remove.setAttribute('role', 'menuitem');
        remove.addEventListener('click', () => deleteCategory(type, name));
        menu.append(rename, remove);
        menuButton.addEventListener('click', (event) => {
          event.stopPropagation();
          const shouldOpen = menu.hidden;
          document.querySelectorAll('.category-action-menu').forEach((openMenu) => {
            openMenu.hidden = true;
            openMenu.parentElement.querySelector('.category-menu-button')?.setAttribute('aria-expanded', 'false');
          });
          menu.hidden = !shouldOpen;
          menuButton.setAttribute('aria-expanded', String(shouldOpen));
        });
        actions.append(menuButton, menu);
        item.append(label, actions);
        list.append(item);
      });
    }
  }

  function deleteCategory(type, name) {
    const isUsed = state.records.some((record) => record.type === type && record.category === name) ||
      state.recurring.some((item) => item.type === type && item.category === name);
    if (isUsed) return showCategoryMessage('기록이나 정기 항목에서 사용 중인 카테고리는 삭제할 수 없어요. 이름을 변경해 주세요.');
    if (state.categories[type].length <= 1) return showCategoryMessage('마지막 카테고리는 삭제할 수 없어요.');
    if (!window.confirm(`‘${name}’ 카테고리를 삭제할까요?`)) return;
    const before = JSON.stringify(state);
    state.categories[type] = state.categories[type].filter((category) => category !== name);
    if (!saveState()) {
      state = JSON.parse(before);
      return showCategoryMessage('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    }
    renderCategoryLists(); renderCategorySelect(); renderAll();
    showCategoryMessage('카테고리를 삭제했어요.', true);
  }

  function renameCategory(type, oldName) {
    const next = window.prompt('새 항목 이름을 입력해 주세요.', oldName);
    if (next === null) return;
    const newName = next.trim();
    if (!newName) return showCategoryMessage('항목 이름을 비워 둘 수 없어요.');
    if (state.categories[type].some((name) => name.toLocaleLowerCase() === newName.toLocaleLowerCase() && name !== oldName)) {
      return showCategoryMessage('이미 같은 이름의 항목이 있어요.');
    }
    const before = JSON.stringify(state);
    state.categories[type] = state.categories[type].map((name) => name === oldName ? newName : name);
    state.records.forEach((record) => { if (record.type === type && record.category === oldName) record.category = newName; });
    state.recurring.forEach((item) => { if (item.type === type && item.category === oldName) item.category = newName; });
    if (!saveState()) {
      state = JSON.parse(before);
      return showCategoryMessage('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    }
    renderCategoryLists(); renderCategorySelect(); renderAll();
    showCategoryMessage('항목 이름을 바꿨어요.', true);
  }

  function showCategoryMessage(message, success = false) {
    categoryMessage.textContent = message;
    categoryMessage.classList.toggle('success', success);
  }

  function addCategory(event) {
    event.preventDefault();
    const type = event.currentTarget.dataset.categoryType;
    const input = event.currentTarget.elements.categoryName;
    const name = input.value.trim();
    if (!name) return showCategoryMessage('항목 이름을 입력해 주세요.');
    if (state.categories[type].some((existing) => existing.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      return showCategoryMessage('이미 같은 이름의 항목이 있어요.');
    }
    state.categories[type].push(name);
    if (!saveState()) {
      state.categories[type].pop();
      return showCategoryMessage('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    }
    event.currentTarget.reset();
    renderCategoryLists(); renderCategorySelect(); renderCategorySummaries();
    showCategoryMessage('항목을 추가했어요.', true);
  }

  function monthParts(month) {
    const [year, number] = month.split('-').map(Number);
    return { year, month: number };
  }

  function shiftMonth(month, offset) {
    const { year, month: monthNumber } = monthParts(month);
    const date = new Date(year, monthNumber - 1 + offset, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function daysInMonth(month) {
    const { year, month: monthNumber } = monthParts(month);
    return new Date(year, monthNumber, 0).getDate();
  }

  function firstRecurringMonth(startDate, scheduledDay) {
    const month = startDate.slice(0, 7);
    const day = Math.min(scheduledDay, daysInMonth(month));
    const firstOccurrence = `${month}-${String(day).padStart(2, '0')}`;
    return firstOccurrence < startDate ? shiftMonth(month, 1) : month;
  }

  function recurringOccurrence(item, month) {
    if (month < item.startDate.slice(0, 7) || (item.stoppedFrom && month >= item.stoppedFrom)) return null;
    if (item.dismissedMonths?.includes(month)) return null;
    const lastDay = daysInMonth(month);
    const day = Math.min(Number(item.day), lastDay);
    const occurrenceDate = `${month}-${String(day).padStart(2, '0')}`;
    if (occurrenceDate < item.startDate) return null;
    const answer = item.confirmations?.[month];
    return {
      ...item,
      occurrenceId: `${item.id}-${month}`,
      month,
      occurrenceDate,
      noCalendarDay: Number(item.day) > lastDay,
      status: occurrenceDate > todayISO() ? 'pending' : answer === true ? 'actual' : 'confirmation',
      confirmationAnswer: answer === false ? 'notOccurred' : ''
    };
  }

  function monthEntries(month) {
    const actual = state.records.filter((item) => item.date.startsWith(month)).map((item) => ({ ...item, status: 'actual', source: 'record', occurrenceDate: item.date }));
    const repeats = state.recurring.map((item) => recurringOccurrence(item, month)).filter(Boolean).map((item) => ({ ...item, source: 'recurring' }));
    const unmaterializedRepeats = repeats.filter((item) => item.status === 'actual' &&
      !state.records.some((record) => record.recurringId === item.id && record.occurrenceMonth === month));
    return {
      confirmation: repeats.filter((item) => item.status === 'confirmation').sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate)),
      actual: [...actual, ...unmaterializedRepeats].sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate)),
      pending: repeats.filter((item) => item.status === 'pending').sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate))
    };
  }

  function actualEntries(month) {
    const items = monthEntries(month);
    return [...items.actual, ...items.pending.filter((item) => item.status === 'actual')];
  }

  function sumsFor(month) {
    const { actual } = monthEntries(month);
    const income = actual.filter((item) => item.type === 'income').reduce((sum, item) => sum + Number(item.amount), 0);
    const expense = actual.filter((item) => item.type === 'expense').reduce((sum, item) => sum + Number(item.amount), 0);
    return { income, expense, net: income - expense, count: actual.length };
  }

  function renderSummary() {
    const month = selectedMonth();
    const sums = sumsFor(month);
    $('#income-total').textContent = `${numberFormat.format(sums.income)}원`;
    $('#expense-total').textContent = `${numberFormat.format(sums.expense)}원`;
    $('#net-total').textContent = `${sums.net > 0 ? '+' : sums.net < 0 ? '−' : ''}${numberFormat.format(Math.abs(sums.net))}원`;
    const netCard = $('#net-total').closest('.summary-card');
    netCard.classList.toggle('positive', sums.net > 0);
    netCard.classList.toggle('negative', sums.net < 0);
    $('#period-caption').textContent = `${month.replace('-', '년 ')}월 기준 실제 반영 기록`;
  }

  function firstEntryMonth(anchor) {
    const months = [
      ...state.records.map((item) => item.date.slice(0, 7)),
      ...state.recurring.map((item) => item.startDate.slice(0, 7))
    ].filter((month) => month <= anchor);
    return months.length ? months.reduce((first, month) => month < first ? month : first) : anchor;
  }

  function renderChart() {
    const from = chartStart.value || firstEntryMonth(selectedMonth());
    const through = chartEnd.value || selectedMonth();
    const message = $('#chart-range-message');
    const chart = $('#monthly-chart');
    const scroll = $('#chart-scroll');
    chart.replaceChildren();
    if (from > through) {
      chart.style.width = '100%';
      chart.style.gridTemplateColumns = '1fr';
      message.textContent = '시작 월은 종료 월보다 앞서야 해요.';
      return;
    }
    message.textContent = '';
    const months = [];
    for (let month = from; month <= through; month = shiftMonth(month, 1)) months.push(month);
    const data = months.map((month) => ({ month, ...sumsFor(month) }));
    const maximum = Math.max(1, ...data.flatMap((item) => [item.income, item.expense]));
    chart.style.gridTemplateColumns = `repeat(${data.length}, minmax(88px, 1fr))`;
    chart.style.width = `${Math.max(scroll.clientWidth, data.length * 98 - 10)}px`;
    data.forEach((item) => {
      const column = document.createElement('div');
      column.className = 'chart-month';
      const net = document.createElement('div');
      net.className = `chart-net ${item.net > 0 ? 'positive' : item.net < 0 ? 'negative' : ''}`;
      net.textContent = item.count ? `순 ${item.net > 0 ? '+' : item.net < 0 ? '−' : ''}${numberFormat.format(Math.abs(item.net))}` : '기록 없음';
      const bars = document.createElement('div');
      bars.className = 'chart-bars';
      bars.setAttribute('aria-label', `${item.month}: 수입 ${numberFormat.format(item.income)}원, 지출 ${numberFormat.format(item.expense)}원`);
      bars.append(createBar('income', item.income, maximum, item.count === 0), createBar('expense', item.expense, maximum, item.count === 0));
      const values = document.createElement('div');
      values.className = 'chart-values';
      values.innerHTML = `<span>${item.count ? numberFormat.format(item.income) : '—'}</span><span>${item.count ? numberFormat.format(item.expense) : '—'}</span>`;
      const label = document.createElement('p');
      label.className = 'chart-month-label';
      label.textContent = `${item.month.slice(0, 4)}년 ${Number(item.month.slice(5))}월`;
      column.append(net, bars, values, label);
      chart.append(column);
    });
  }

  function setFullChartPeriod() {
    const end = selectedMonth();
    chartStart.value = firstEntryMonth(end);
    chartEnd.value = end;
    renderChart();
  }

  function createBar(type, value, maximum, noData) {
    const wrap = document.createElement('div');
    wrap.className = 'chart-bar-wrap';
    const bar = document.createElement('div');
    bar.className = `chart-bar ${noData ? 'no-data' : type}`;
    const height = value > 0 ? Math.max(4, value / maximum * 100) : 2;
    bar.style.height = `${height}%`;
    bar.title = `${type === 'income' ? '수입' : '지출'} ${numberFormat.format(value)}원`;
    bar.setAttribute('aria-label', `${type === 'income' ? '수입' : '지출'} ${numberFormat.format(value)}원`);
    wrap.append(bar);
    return wrap;
  }

  function renderCategorySummaries() {
    const month = selectedMonth();
    const actual = monthEntries(month).actual;
    for (const [type, listId] of [['income', 'income-summary'], ['expense', 'expense-summary']]) {
      const list = $(`#${listId}`);
      list.replaceChildren();
      const totals = new Map(state.categories[type].map((name) => [name, 0]));
      actual.filter((item) => item.type === type).forEach((item) => totals.set(item.category, (totals.get(item.category) || 0) + Number(item.amount)));
      if (!totals.size) {
        const empty = document.createElement('li');
        empty.className = 'amount-empty';
        empty.textContent = '분류 항목이 없어요.';
        list.append(empty);
      } else {
        totals.forEach((amount, name) => {
          const row = document.createElement('li');
          row.className = 'amount-row';
          const label = document.createElement('span'); label.textContent = name;
          const value = document.createElement('strong'); value.textContent = `${numberFormat.format(amount)}원`;
          row.append(label, value); list.append(row);
        });
      }
      const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
      const totalRow = document.createElement('li'); totalRow.className = 'amount-total';
      const totalLabel = document.createElement('span'); totalLabel.textContent = '총계';
      const totalAmount = document.createElement('strong'); totalAmount.textContent = `${numberFormat.format(total)}원`;
      totalRow.append(totalLabel, totalAmount); list.append(totalRow);
    }
  }

  function formatDate(dateString) {
    if (!dateString) return '';
    const [year, month, day] = dateString.split('-');
    return `${year}.${month}.${day}`;
  }

  function renderRecords() {
    const { confirmation, actual, pending } = monthEntries(selectedMonth());
    const all = [...confirmation, ...actual, ...pending];
    $('#record-count').textContent = `${all.length}건`;
    $('#edit-records').hidden = editMode || !(actual.length || pending.some((item) => item.source === 'recurring'));
    $('#record-edit-toolbar').hidden = !editMode;
    recordList.classList.toggle('editing', editMode);
    if (editMode) $('#select-all-records').textContent = '전체 선택';
    recordList.replaceChildren();
    if (!all.length) {
      const empty = document.createElement('div'); empty.className = 'empty-state';
      const icon = document.createElement('span'); icon.className = 'empty-icon'; icon.textContent = '₩';
      const title = document.createElement('strong'); title.textContent = '아직 내역이 없어요';
      const copy = document.createElement('p'); copy.textContent = '이 달에 수입이나 지출을 기록하면 여기에 표시돼요.';
      empty.append(icon, title, copy); recordList.append(empty); return;
    }
    all.forEach((item) => recordList.append(renderRecordRow(item)));
  }

  function renderRecordRow(item) {
    if (editMode && (item.status === 'actual' || (item.status === 'pending' && item.source === 'recurring'))) return renderEditableRecordRow(item);
    const pending = item.status === 'pending';
    const confirmation = item.status === 'confirmation';
    const recurringRecord = item.source === 'recurring' || Boolean(item.recurringId);
    const row = document.createElement('article');
    row.className = `record-row ${pending ? 'pending scheduled-entry' : ''} ${confirmation ? 'confirmation' : ''} ${recurringRecord ? 'recurring-row' : ''}`;
    const icon = document.createElement('span'); icon.className = `record-icon ${item.type}`; icon.setAttribute('aria-hidden', 'true'); icon.textContent = item.type === 'income' ? '↗' : '↘';
    const main = document.createElement('div'); main.className = 'record-main';
    const title = document.createElement('strong'); title.textContent = item.title;
    const meta = document.createElement('div'); meta.className = 'record-meta';
    const category = document.createElement('span'); category.textContent = item.category;
    const date = document.createElement('span');
    date.textContent = item.source === 'recurring' ? `${formatDate(item.occurrenceDate)} · 매월 ${item.day}일${item.noCalendarDay ? ' · 월말 적용' : ''}` : formatDate(item.occurrenceDate);
    meta.append(category, date); main.append(title, meta);
    const amount = document.createElement('span'); amount.className = `record-amount ${item.type}`;
    amount.textContent = `${item.type === 'income' ? '+' : '−'}${numberFormat.format(Number(item.amount))}원`;
    row.append(icon, main, amount);
    if (!editMode && item.source === 'recurring' && confirmation) {
      const actions = document.createElement('div'); actions.className = 'confirmation-actions';
      const occurred = document.createElement('button'); occurred.type = 'button'; occurred.className = 'confirm-occurrence-button';
      occurred.textContent = item.confirmationAnswer === 'notOccurred' ? '발생 확인' : '발생했어요';
      occurred.addEventListener('click', () => openOccurrenceEditor(item, actions));
      actions.append(occurred);
      if (item.confirmationAnswer !== 'notOccurred') {
        const notYet = document.createElement('button'); notYet.type = 'button'; notYet.className = 'not-occurred-button'; notYet.textContent = '아직 발생하지 않음';
        notYet.addEventListener('click', () => setOccurrenceConfirmation(item.id, item.month, false));
        actions.append(notYet);
      } else {
        const note = document.createElement('span'); note.className = 'not-occurred-label'; note.textContent = '아직 발생하지 않음';
        actions.append(note);
      }
      row.append(actions);
    }
    if (!editMode && item.source === 'recurring' && item.status !== 'actual') {
      const stop = document.createElement('button'); stop.type = 'button'; stop.className = 'stop-repeat-button'; stop.textContent = '다음 달부터 중단';
      stop.setAttribute('aria-label', `${item.title} 정기 발생을 다음 달부터 중단`);
      stop.addEventListener('click', () => stopRecurring(item.id)); row.append(stop);
    }
    return row;
  }

  function renderEditableRecordRow(item) {
    const row = document.createElement('article');
    const legacyRepeat = item.source === 'recurring';
    row.className = 'record-row record-edit-row';
    row.dataset.recordKey = legacyRepeat ? `repeat:${item.id}:${item.month}` : `record:${item.id}`;
    row.dataset.source = item.source;
    row.dataset.status = item.status;
    row.dataset.itemId = item.id;
    if (item.month) row.dataset.month = item.month;
    const selectLabel = document.createElement('label'); selectLabel.className = 'edit-select';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.className = 'delete-record-checkbox';
    checkbox.setAttribute('aria-label', `${item.title} 삭제 선택`);
    selectLabel.append(checkbox);
    const fields = document.createElement('div'); fields.className = 'record-edit-fields';
    const typeLabel = document.createElement('label'); typeLabel.className = 'edit-type'; typeLabel.append(document.createTextNode('구분'));
    const typeSelect = document.createElement('select'); typeSelect.dataset.field = 'type';
    [['income', '수입'], ['expense', '지출']].forEach(([value, label]) => typeSelect.add(new Option(label, value)));
    typeSelect.value = item.type; typeLabel.append(typeSelect);
    const categoryLabel = document.createElement('label'); categoryLabel.className = 'edit-category'; categoryLabel.append(document.createTextNode('분류'));
    const categorySelect = document.createElement('select'); categorySelect.dataset.field = 'category';
    populateEditCategories(categorySelect, item.type, item.category); categoryLabel.append(categorySelect);
    typeSelect.addEventListener('change', () => populateEditCategories(categorySelect, typeSelect.value, categorySelect.value));
    const titleLabel = document.createElement('label'); titleLabel.append(document.createTextNode('내역 제목'));
    const titleInput = document.createElement('input'); titleInput.type = 'text'; titleInput.maxLength = 60; titleInput.dataset.field = 'title'; titleInput.value = item.title;
    titleLabel.append(titleInput);
    const amountLabel = document.createElement('label'); amountLabel.append(document.createTextNode('금액'));
    const amountWrap = document.createElement('span'); amountWrap.className = 'edit-amount-wrap';
    const amountInput = document.createElement('input'); amountInput.type = 'text'; amountInput.inputMode = 'numeric'; amountInput.autocomplete = 'off'; amountInput.dataset.field = 'amount'; amountInput.value = numberFormat.format(Number(item.amount));
    amountInput.addEventListener('input', formatAmountInput);
    const won = document.createElement('span'); won.textContent = '원'; amountWrap.append(amountInput, won); amountLabel.append(amountWrap);
    const dateLabel = document.createElement('label'); dateLabel.append(document.createTextNode('발생일'));
    const dateInput = document.createElement('input'); dateInput.type = 'date'; dateInput.dataset.field = 'date'; dateInput.value = item.occurrenceDate;
    dateLabel.append(dateInput);
    fields.append(typeLabel, categoryLabel, titleLabel, amountLabel, dateLabel);
    row.append(selectLabel, fields);
    return row;
  }

  function populateEditCategories(select, type, selected) {
    select.replaceChildren();
    state.categories[type].forEach((name) => select.add(new Option(name, name)));
    if (state.categories[type].includes(selected)) select.value = selected;
  }

  function saveRecordEdits() {
    const rows = [...recordList.querySelectorAll('.record-edit-row')];
    const edits = [];
    for (const row of rows) {
      const value = (name) => row.querySelector(`[data-field="${name}"]`).value;
      const type = value('type');
      const category = value('category');
      const title = value('title').trim();
      const amount = Number(value('amount').replaceAll(',', ''));
      const date = value('date');
      if (!title || !state.categories[type]?.includes(category) || !Number.isSafeInteger(amount) || amount <= 0 || !date || Number.isNaN(Date.parse(`${date}T00:00:00`))) {
        $('#record-edit-message').textContent = '구분·카테고리·제목·금액·날짜를 확인해 주세요.';
        return;
      }
      edits.push({ row, type, category, title, amount, date });
    }
    const before = JSON.stringify(state);
    edits.forEach(({ row, type, category, title, amount, date }) => updateEditableRecord(row, { type, category, title, amount, date }));
    if (!saveState()) {
      state = JSON.parse(before);
      $('#record-edit-message').textContent = '수정 내용을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.';
      return;
    }
    editMode = false;
    renderAll();
    showFormMessage('수정 내용을 저장했어요.', true);
  }

  function deleteSelectedRecords() {
    const rows = [...recordList.querySelectorAll('.record-edit-row')]
      .filter((row) => row.querySelector('.delete-record-checkbox').checked);
    if (!rows.length) {
      $('#record-edit-message').textContent = '삭제할 내역을 먼저 선택해 주세요.';
      return;
    }
    const recurringPlans = rows.filter((row) => row.dataset.source === 'recurring' && row.dataset.status === 'pending').length;
    const recurringNote = recurringPlans ? ` 정기 항목 ${recurringPlans}개는 이후 예정도 중단됩니다.` : '';
    if (!window.confirm(`선택한 ${rows.length}건을 삭제할까요?${recurringNote}`)) return;
    const before = JSON.stringify(state);
    rows.forEach(deleteEditableRecord);
    if (!saveState()) {
      state = JSON.parse(before);
      $('#record-edit-message').textContent = '삭제하지 못했어요. 브라우저 저장 공간을 확인해 주세요.';
      return;
    }
    rows.forEach((row) => row.remove());
    const { confirmation, actual, pending } = monthEntries(selectedMonth());
    $('#record-count').textContent = `${confirmation.length + actual.length + pending.length}건`;
    renderSummary();
    renderChart();
    renderCategorySummaries();
    $('#record-edit-message').textContent = `선택한 ${rows.length}건을 삭제했어요. 수정 중인 내용은 ‘완료’를 눌러 저장하세요.`;
    if (!recordList.querySelector('.record-edit-row')) {
      editMode = false;
      renderRecords();
    }
  }

  function deleteEditableRecord(row) {
    if (row.dataset.source === 'recurring') {
      if (row.dataset.status === 'pending') {
        state.recurring = state.recurring.filter((item) => item.id !== row.dataset.itemId);
        return;
      }
      dismissRecurringOccurrence(row.dataset.itemId, row.dataset.month);
      return;
    }
    const record = state.records.find((item) => item.id === row.dataset.itemId);
    if (!record) return;
    if (record.recurringId) dismissRecurringOccurrence(record.recurringId, record.occurrenceMonth);
    state.records = state.records.filter((item) => item.id !== record.id);
  }

  function dismissRecurringOccurrence(id, month) {
    const item = state.recurring.find((entry) => entry.id === id);
    if (!item || !month) return;
    item.dismissedMonths ||= [];
    if (!item.dismissedMonths.includes(month)) item.dismissedMonths.push(month);
  }

  function updateEditableRecord(row, changes) {
    if (row.dataset.source === 'recurring') {
      const recurring = state.recurring.find((item) => item.id === row.dataset.itemId);
      if (!recurring) return;
      if (row.dataset.status === 'pending') {
        Object.assign(recurring, {
          type: changes.type, category: changes.category, title: changes.title,
          amount: changes.amount, startDate: changes.date,
          day: Number(changes.date.slice(-2))
        });
        return;
      }
      recurring.confirmations ||= {};
      recurring.confirmations[row.dataset.month] = true;
      state.records.push({
        id: makeId(), recurringId: recurring.id, occurrenceMonth: row.dataset.month,
        ...changes, createdAt: Date.now()
      });
      return;
    }
    const record = state.records.find((item) => item.id === row.dataset.itemId);
    if (record) Object.assign(record, changes);
  }

  function openOccurrenceEditor(item, actions) {
    if (actions.querySelector('.occurrence-editor')) return;
    actions.replaceChildren();
    const editor = document.createElement('form');
    editor.className = 'occurrence-editor';
    editor.innerHTML = `
      <p class="occurrence-editor-note">실제 발생한 날짜, 금액, 제목으로 고친 뒤 확인할 수 있어요.</p>
      <label>발생일 <input name="date" type="date" required></label>
      <label>금액 <span class="amount-input-wrap"><input name="amount" type="text" inputmode="numeric" autocomplete="off" required><span>원</span></span></label>
      <label>내역 제목 <input name="title" type="text" maxlength="60" required></label>
      <div class="occurrence-editor-actions"><button class="confirm-occurrence-button" type="submit">확인하고 반영</button><button class="not-occurred-button" type="button" data-cancel>취소</button></div>
      <p class="occurrence-editor-message" role="alert"></p>`;
    const dateField = editor.querySelector('[name="date"]');
    const amountField = editor.querySelector('[name="amount"]');
    const titleField = editor.querySelector('[name="title"]');
    dateField.value = item.occurrenceDate;
    amountField.value = numberFormat.format(Number(item.amount));
    titleField.value = item.title;
    amountField.addEventListener('input', formatAmountInput);
    editor.addEventListener('submit', (event) => {
      event.preventDefault();
      const title = titleField.value.trim();
      const date = dateField.value;
      const amount = Number(amountField.value.replaceAll(',', ''));
      const message = editor.querySelector('.occurrence-editor-message');
      if (!title) { message.textContent = '내역 제목을 입력해 주세요.'; return; }
      if (!date || Number.isNaN(Date.parse(`${date}T00:00:00`))) { message.textContent = '발생일을 확인해 주세요.'; return; }
      if (!Number.isSafeInteger(amount) || amount <= 0) { message.textContent = '금액은 0보다 큰 정수로 입력해 주세요.'; return; }
      confirmRecurringOccurrence(item, { title, date, amount });
    });
    editor.querySelector('[data-cancel]').addEventListener('click', () => renderAll());
    actions.append(editor);
    titleField.focus();
  }

  function confirmRecurringOccurrence(item, changes) {
    const recurring = state.recurring.find((entry) => entry.id === item.id);
    if (!recurring) return;
    const before = JSON.stringify(state);
    recurring.confirmations ||= {};
    recurring.confirmations[item.month] = true;
    state.records.push({
      id: makeId(), recurringId: recurring.id, occurrenceMonth: item.month, type: recurring.type,
      category: recurring.category, title: changes.title, amount: changes.amount, date: changes.date,
      createdAt: Date.now()
    });
    if (!saveState()) {
      state = JSON.parse(before);
      return showFormMessage('발생 내역을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    }
    renderAll();
    showFormMessage('발생 내역을 월별·분류별 합계에 반영했어요.', true);
  }

  function setOccurrenceConfirmation(id, month, occurred) {
    const item = state.recurring.find((entry) => entry.id === id);
    if (!item) return;
    const before = JSON.stringify(state);
    item.confirmations ||= {};
    item.confirmations[month] = occurred;
    if (!saveState()) {
      state = JSON.parse(before);
      return showFormMessage('발생 여부를 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    }
    renderAll();
    showFormMessage('확인 대기에 남겼어요. 실제 발생 후 다시 확인할 수 있어요.', true);
  }

  function stopRecurring(id) {
    const item = state.recurring.find((entry) => entry.id === id);
    if (!item) return;
    const month = shiftMonth(selectedMonth(), 1);
    if (!window.confirm(`현재 선택한 달까지 표시하고 ${month}부터 정기 발생을 멈출까요?`)) return;
    const previous = item.stoppedFrom;
    item.stoppedFrom = month;
    if (!saveState()) {
      item.stoppedFrom = previous;
      return showFormMessage('정기 발생 중단을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    }
    renderAll();
    showFormMessage(`${month}부터 정기 발생을 중단했어요.`, true);
  }

  function submitRecord(event) {
    event.preventDefault();
    const type = selectedType();
    const category = categorySelect.value;
    const title = $('#record-title-input').value.trim();
    const amount = Number($('#record-amount').value.replaceAll(',', ''));
    const startDate = $('#record-date').value;
    const repeats = $('#recurring-enabled').checked;
    const day = Number($('#recurring-day').value);
    if (!category || !state.categories[type].includes(category)) return showFormMessage('소득원 또는 지출 항목을 선택해 주세요.');
    if (!title) return showFormMessage('내역 제목을 입력해 주세요.');
    if (!Number.isFinite(amount) || amount <= 0) return showFormMessage('금액은 0보다 큰 숫자로 입력해 주세요.');
    if (!startDate || Number.isNaN(Date.parse(`${startDate}T00:00:00`))) return showFormMessage('발생일 또는 시작 월을 확인해 주세요.');
    if (repeats && (!Number.isInteger(day) || day < 1 || day > 31)) return showFormMessage('매월 발생일은 1일부터 31일까지 입력해 주세요.');

    if (repeats) {
      state.recurring.push({ id: makeId(), type, category, title, amount, day, startDate, stoppedFrom: '', confirmations: {} });
    } else {
      state.records.push({ id: makeId(), type, category, title, amount, date: startDate, createdAt: Date.now() });
    }
    if (!saveState()) {
      loadStateIntoMemory();
      return showFormMessage('이 브라우저에 저장하지 못했어요. 저장 공간 설정을 확인해 주세요.');
    }
    const newMonth = repeats ? firstRecurringMonth(startDate, day) : startDate.slice(0, 7);
    form.reset();
    $('#record-date').value = todayISO();
    $('#recurring-fields').hidden = true;
    document.querySelector('input[name="type"][value="income"]').checked = true;
    updateTypeSelection();
    monthFilter.value = newMonth;
    renderAll();
    showFormMessage(repeats ? '정기 항목을 등록했어요.' : '기록을 저장했어요.', true);
  }

  function loadStateIntoMemory() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) state = JSON.parse(saved);
    } catch (error) { /* Keep the current page usable; the save error is shown to the user. */ }
  }

  function makeId() {
    return globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function showFormMessage(message, success = false) {
    formMessage.textContent = message;
    formMessage.classList.toggle('success', success);
  }

  function formatAmountInput(event) {
    const input = event.currentTarget;
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;
    const digits = raw.replace(/\D/g, '');
    const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    input.value = formatted;
    let nextCaret = 0;
    let digitCount = 0;
    while (nextCaret < formatted.length && digitCount < digitsBeforeCaret) {
      if (/\d/.test(formatted[nextCaret])) digitCount += 1;
      nextCaret += 1;
    }
    input.setSelectionRange(nextCaret, nextCaret);
  }

  function updateTypeSelection() {
    document.querySelectorAll('[data-type-label]').forEach((label) => label.classList.toggle('selected', label.querySelector('input').checked));
    renderCategorySelect();
  }

  function renderAll() {
    renderSummary(); renderChart(); renderRecords(); renderCategorySummaries();
  }

  document.querySelectorAll('input[name="type"]').forEach((input) => input.addEventListener('change', updateTypeSelection));
  document.querySelectorAll('.category-form').forEach((categoryForm) => categoryForm.addEventListener('submit', addCategory));
  document.addEventListener('click', () => {
    document.querySelectorAll('.category-action-menu:not([hidden])').forEach((menu) => {
      menu.hidden = true;
      menu.parentElement.querySelector('.category-menu-button')?.setAttribute('aria-expanded', 'false');
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      document.querySelectorAll('.category-action-menu:not([hidden])').forEach((menu) => {
        menu.hidden = true;
        menu.parentElement.querySelector('.category-menu-button')?.setAttribute('aria-expanded', 'false');
      });
    }
  });
  form.addEventListener('submit', submitRecord);
  $('#record-amount').addEventListener('input', formatAmountInput);
  monthFilter.addEventListener('change', renderAll);
  chartStart.addEventListener('change', renderChart);
  chartEnd.addEventListener('change', renderChart);
  $('#chart-full-period').addEventListener('click', setFullChartPeriod);
  $('#edit-records').addEventListener('click', () => { $('#record-edit-message').textContent = ''; editMode = true; renderRecords(); });
  $('#select-all-records').addEventListener('click', () => {
    const boxes = [...recordList.querySelectorAll('.delete-record-checkbox:not(:disabled)')];
    const selectAll = boxes.some((box) => !box.checked);
    boxes.forEach((box) => { box.checked = selectAll; });
    $('#select-all-records').textContent = selectAll ? '전체 선택 해제' : '전체 선택';
    $('#record-edit-message').textContent = '';
  });
  $('#delete-selected-records').addEventListener('click', deleteSelectedRecords);
  $('#save-record-edit').addEventListener('click', saveRecordEdits);
  window.addEventListener('resize', renderChart);
  $('#recurring-enabled').addEventListener('change', (event) => { $('#recurring-fields').hidden = !event.target.checked; });

  monthFilter.value = currentMonth();
  chartStart.value = firstEntryMonth(currentMonth());
  chartEnd.value = currentMonth();
  $('#record-date').value = todayISO();
  updateTypeSelection();
  renderCategoryLists();
  renderAll();
  const now = new Date();
  const untilMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 250;
  window.setTimeout(() => { renderAll(); window.setInterval(renderAll, 60000); }, untilMidnight);
})();
