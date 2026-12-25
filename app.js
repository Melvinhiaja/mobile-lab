(() => {
  'use strict';

  // --- Navigation ---
  const VALID_PAGES = new Set(['dashboard', 'clock', 'calculator']);
  const pageSections = document.querySelectorAll('.page');
  const navButtons = document.querySelectorAll('.nav-item');

  function setPage(pageName) {
    const target = VALID_PAGES.has(pageName) ? pageName : 'dashboard';
    pageSections.forEach((section) => {
      section.classList.toggle('is-active', section.dataset.page === target);
    });
    navButtons.forEach((btn) => {
      const active = btn.dataset.nav === target;
      btn.classList.toggle('is-active', active);
      if (active) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
    if (window.location.hash !== `#${target}`) {
      try {
        history.replaceState(null, '', `#${target}`);
      } catch {
        window.location.hash = target;
      }
    }
  }

  document.addEventListener('click', (event) => {
    const navTrigger = event.target.closest('[data-nav]');
    if (navTrigger) {
      setPage(navTrigger.dataset.nav);
    }
  });

  window.addEventListener('hashchange', () => {
    setPage(window.location.hash.replace('#', ''));
  });

  // --- Real-Time Clock ---
  let use12Hour = false;
  const dashClockEl = document.getElementById('dash-clock');
  const dashDateEl = document.getElementById('dash-date');
  const mainClockEl = document.getElementById('main-clock');
  const mainPeriodEl = document.getElementById('main-period');
  const mainDateEl = document.getElementById('main-date');
  const mainTzEl = document.getElementById('main-tz');
  const formatToggleBtn = document.getElementById('format-toggle');

  const tzEls = {
    wib: document.getElementById('tz-wib'),
    wita: document.getElementById('tz-wita'),
    wit: document.getElementById('tz-wit'),
    utc: document.getElementById('tz-utc'),
  };

  function pad(num) {
    return String(num).padStart(2, '0');
  }

  function formatTime(date, is12h, timeZone) {
    const options = {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: is12h,
    };
    if (timeZone) options.timeZone = timeZone;
    const parts = new Intl.DateTimeFormat('en-GB', options).formatToParts(date);
    const get = (type) => parts.find((p) => p.type === type)?.value ?? '00';
    const time = `${get('hour')}:${get('minute')}:${get('second')}`;
    const period = is12h ? (get('dayPeriod') || '').toUpperCase() : '';
    return { time, period };
  }

  function formatDateID(date) {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }

  function updateClock() {
    const now = new Date();
    const localMain = formatTime(now, use12Hour);
    const local24 = formatTime(now, false);
    const dateStr = formatDateID(now);

    dashClockEl.textContent = local24.time;
    dashDateEl.textContent = dateStr;

    mainClockEl.textContent = localMain.time;
    mainDateEl.textContent = dateStr;

    if (use12Hour && localMain.period) {
      mainPeriodEl.textContent = localMain.period;
      mainPeriodEl.hidden = false;
    } else {
      mainPeriodEl.hidden = true;
    }

    tzEls.wib.textContent = formatTime(now, false, 'Asia/Jakarta').time;
    tzEls.wita.textContent = formatTime(now, false, 'Asia/Makassar').time;
    tzEls.wit.textContent = formatTime(now, false, 'Asia/Jayapura').time;
    tzEls.utc.textContent = formatTime(now, false, 'UTC').time;
  }

  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Lokal';
  const offsetMin = -new Date().getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  mainTzEl.textContent = `Zona waktu: ${deviceTz} (UTC${sign}${pad(Math.floor(absMin / 60))}:${pad(absMin % 60)})`;

  formatToggleBtn.addEventListener('click', () => {
    use12Hour = !use12Hour;
    formatToggleBtn.setAttribute('aria-pressed', String(use12Hour));
    formatToggleBtn.textContent = use12Hour ? 'Format: 12 Jam' : 'Format: 24 Jam';
    updateClock();
  });

  // --- Safe Expression Evaluator (no eval) ---
  function evaluateExpression(rawExpr) {
    const expr = rawExpr.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    if (!expr) return 0;
    if (!/^[0-9+\-*/.()]+$/.test(expr)) {
      throw new Error('Ekspresi tidak valid');
    }

    // Tokenize numbers and operators
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      const prev = tokens[tokens.length - 1];
      const isUnaryMinus =
        ch === '-' && (tokens.length === 0 || ['+', '-', '*', '/'].includes(prev));

      if (isUnaryMinus || /[0-9.]/.test(ch)) {
        let numStr = ch;
        i += 1;
        while (i < expr.length && /[0-9.]/.test(expr[i])) {
          numStr += expr[i];
          i += 1;
        }
        if ((numStr.match(/\./g) || []).length > 1 || numStr === '-' || numStr === '.') {
          throw new Error('Angka tidak valid');
        }
        const parsed = Number(numStr);
        if (!Number.isFinite(parsed)) {
          throw new Error('Angka tidak valid');
        }
        tokens.push(parsed);
      } else if (['+', '-', '*', '/'].includes(ch)) {
        if (tokens.length === 0 || typeof prev !== 'number') {
          throw new Error('Operator tidak valid');
        }
        tokens.push(ch);
        i += 1;
      } else {
        throw new Error('Karakter tidak didukung');
      }
    }

    if (typeof tokens[tokens.length - 1] !== 'number') {
      throw new Error('Ekspresi belum lengkap');
    }

    // Pass 1: * and /
    const additive = [tokens[0]];
    for (let idx = 1; idx < tokens.length; idx += 2) {
      const op = tokens[idx];
      const next = tokens[idx + 1];
      if (op === '*' || op === '/') {
        const left = additive.pop();
        if (op === '/' && next === 0) {
          throw new Error('Tidak bisa dibagi 0');
        }
        additive.push(op === '*' ? left * next : left / next);
      } else {
        additive.push(op, next);
      }
    }

    // Pass 2: + and -
    let total = additive[0];
    for (let idx = 1; idx < additive.length; idx += 2) {
      const op = additive[idx];
      const next = additive[idx + 1];
      total = op === '+' ? total + next : total - next;
    }

    if (!Number.isFinite(total)) {
      throw new Error('Hasil di luar batas');
    }
    return Math.round(total * 1e10) / 1e10;
  }

  // --- Calculator UI State ---
  let expression = '';
  let justEvaluated = false;
  const history = [];

  const exprEl = document.getElementById('calc-expr');
  const resultEl = document.getElementById('calc-result');
  const keysContainer = document.getElementById('calc-keys');
  const historyEl = document.getElementById('calc-history');
  const clearHistoryBtn = document.getElementById('clear-history');
  const dashCalcCountEl = document.getElementById('dash-calc-count');
  const dashLastCalcEl = document.getElementById('dash-last-calc');

  function prettyExpr(str) {
    return str.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  }

  function renderCalculator(displayValue, isError = false) {
    exprEl.textContent = prettyExpr(expression);
    resultEl.textContent = displayValue;
    resultEl.classList.toggle('is-error', isError);
  }

  function renderHistory() {
    dashCalcCountEl.textContent = String(history.length);
    if (history.length === 0) {
      historyEl.innerHTML = '<li class="muted-text">Belum ada riwayat perhitungan.</li>';
      dashLastCalcEl.textContent = 'Belum ada perhitungan di sesi ini.';
      return;
    }

    dashLastCalcEl.textContent = `${prettyExpr(history[0].expr)} = ${history[0].result}`;
    historyEl.innerHTML = '';
    history.slice(0, 12).forEach((item) => {
      const li = document.createElement('li');
      li.className = 'history-item';
      const span = document.createElement('span');
      span.textContent = prettyExpr(item.expr);
      const strong = document.createElement('strong');
      strong.textContent = `= ${item.result}`;
      li.append(span, strong);
      historyEl.appendChild(li);
    });
  }

  function appendValue(val) {
    const isOperator = ['+', '-', '*', '/'].includes(val);
    if (justEvaluated && !isOperator) {
      expression = '';
    }
    justEvaluated = false;

    if (isOperator) {
      if (!expression) {
        if (val === '-') expression = '-';
        renderCalculator(expression || '0');
        return;
      }
      if (['+', '-', '*', '/'].includes(expression.slice(-1))) {
        expression = expression.slice(0, -1) + val;
        renderCalculator(prettyExpr(expression));
        return;
      }
    }

    if (val === '.') {
      const lastNumber = expression.split(/[+\-*/]/).pop() || '';
      if (lastNumber.includes('.')) return;
      if (!lastNumber) expression += '0';
    }

    expression += val;
    renderCalculator(prettyExpr(expression));
  }

  function clearCalc() {
    expression = '';
    justEvaluated = false;
    renderCalculator('0');
  }

  function backspaceCalc() {
    if (justEvaluated) {
      clearCalc();
      return;
    }
    expression = expression.slice(0, -1);
    renderCalculator(expression ? prettyExpr(expression) : '0');
  }

  function applyPercent() {
    if (!expression) return;
    const match = expression.match(/(\d*\.?\d+)$/);
    if (!match) return;
    const num = Number(match[1]);
    if (!Number.isFinite(num)) return;
    const pct = String(Math.round((num / 100) * 1e10) / 1e10);
    expression = expression.slice(0, -match[1].length) + pct;
    renderCalculator(prettyExpr(expression));
  }

  function runEquals() {
    if (!expression) return;
    try {
      const result = evaluateExpression(expression);
      history.unshift({ expr: expression, result });
      renderHistory();
      exprEl.textContent = `${prettyExpr(expression)} =`;
      expression = String(result);
      justEvaluated = true;
      resultEl.textContent = String(result);
      resultEl.classList.remove('is-error');
    } catch (err) {
      resultEl.textContent = err.message || 'Error';
      resultEl.classList.add('is-error');
      justEvaluated = true;
    }
  }

  keysContainer.addEventListener('click', (event) => {
    const btn = event.target.closest('button');
    if (!btn) return;
    const { value, action } = btn.dataset;
    if (value !== undefined) appendValue(value);
    else if (action === 'clear') clearCalc();
    else if (action === 'backspace') backspaceCalc();
    else if (action === 'percent') applyPercent();
    else if (action === 'equals') runEquals();
  });

  clearHistoryBtn.addEventListener('click', () => {
    history.length = 0;
    renderHistory();
  });

  // Expose pure evaluator for Node-based automated checks if needed
  if (typeof window !== 'undefined') {
    window.MobileLab = { evaluateExpression, setPage };
  }

  // --- Init ---
  setPage(window.location.hash.replace('#', '') || 'dashboard');
  updateClock();
  renderHistory();
  setInterval(updateClock, 1000);
})();
