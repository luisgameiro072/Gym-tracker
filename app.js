(() => {
  const STORAGE_KEYS = {
    PLAN: 'ironlog_plan_v1',
    HISTORY: 'ironlog_history_v1',
    DRAFT: 'ironlog_draft_v1',
    ACTIVE_DAY: 'ironlog_active_day_v1'
  };

  // --- State ---
  let plan = loadJSON(STORAGE_KEYS.PLAN, clone(DEFAULT_WORKOUT_PLAN));
  let history = loadJSON(STORAGE_KEYS.HISTORY, []);
  let drafts = loadJSON(STORAGE_KEYS.DRAFT, {});
  let activeDayId = localStorage.getItem(STORAGE_KEYS.ACTIVE_DAY) || plan[0]?.id || 'day-1';
  let planEditDayId = activeDayId;
  let currentView = 'train';
  let currentProgressSubTab = 'loads';
  let currentChartMetric = 'maxWeight';

  // Session timer state
  let sessionStartMs = null;
  let sessionClockInterval = null;

  // Rest timer state
  let restTotalSec = 0;
  let restRemainingSec = 0;
  let restInterval = null;

  // --- Utilities ---
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEYS.PLAN, JSON.stringify(plan));
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
    localStorage.setItem(STORAGE_KEYS.DRAFT, JSON.stringify(drafts));
    localStorage.setItem(STORAGE_KEYS.ACTIVE_DAY, activeDayId);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function formatDatePT(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-PT', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  function formatShortDate(iso) {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
  }

  function formatNumber(n) {
    if (!Number.isFinite(n)) return '0';
    return Number.isInteger(n) ? n.toLocaleString('pt-PT') : n.toFixed(1).replace('.', ',');
  }

  function calcEst1RM(weight, reps) {
    if (!weight || !reps) return 0;
    if (reps === 1) return weight;
    return weight * (1 + reps / 30);
  }

  function showToast(msg, type = 'default') {
    const container = document.getElementById('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  window.IronLogToast = showToast;

  function playBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [0, 0.18].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = idx === 0 ? 740 : 980;
        gain.gain.setValueAtTime(0.14, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.17);
      });
    } catch {
      // ignore
    }
  }

  // --- History Helpers ---
  function getExerciseRecords(exerciseId, exerciseName) {
    const records = [];
    for (const session of history) {
      const match = session.exercises.find(
        (e) => e.id === exerciseId || (exerciseName && e.name.toLowerCase() === exerciseName.toLowerCase())
      );
      if (match && match.sets.length > 0) {
        const maxWeight = Math.max(...match.sets.map((s) => s.weight));
        const est1rm = Math.max(...match.sets.map((s) => calcEst1RM(s.weight, s.reps)));
        const volume = match.sets.reduce((acc, s) => acc + s.weight * s.reps, 0);
        records.push({
          date: session.date,
          sets: match.sets,
          maxWeight,
          est1rm,
          volume
        });
      }
    }
    return records.sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  function getLastExerciseLog(exercise) {
    const recs = getExerciseRecords(exercise.id, exercise.name);
    return recs.length ? recs[recs.length - 1] : null;
  }

  function shouldSuggestOverload(exercise, lastLog) {
    if (!lastLog || !lastLog.sets.length) return false;
    if (lastLog.sets.length < exercise.sets) return false;
    return lastLog.sets.every((s) => s.reps >= exercise.repMax && s.weight > 0);
  }

  // --- Draft Management ---
  function getActiveDay() {
    let day = plan.find((d) => d.id === activeDayId);
    if (!day) {
      day = plan[0];
      activeDayId = day.id;
    }
    return day;
  }

  function ensureDraftForDay(day) {
    if (!drafts[day.id]) {
      drafts[day.id] = {};
    }
    for (const ex of day.exercises) {
      if (!drafts[day.id][ex.id] || !Array.isArray(drafts[day.id][ex.id])) {
        const last = getLastExerciseLog(ex);
        const rows = [];
        for (let i = 0; i < ex.sets; i++) {
          const prevSet = last?.sets[i] || last?.sets[last.sets.length - 1];
          rows.push({
            weight: prevSet ? String(prevSet.weight) : '',
            reps: '',
            done: false
          });
        }
        drafts[day.id][ex.id] = rows;
      }
    }
    return drafts[day.id];
  }

  function startSessionClockIfNeeded() {
    if (sessionStartMs) return;
    sessionStartMs = Date.now();
    const clockEl = document.getElementById('sessionClock');
    const textEl = document.getElementById('sessionClockText');
    clockEl.classList.remove('hidden');
    sessionClockInterval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - sessionStartMs) / 1000);
      textEl.textContent = formatTime(elapsedSec);
    }, 1000);
  }

  function stopSessionClock() {
    sessionStartMs = null;
    if (sessionClockInterval) {
      clearInterval(sessionClockInterval);
      sessionClockInterval = null;
    }
    document.getElementById('sessionClock').classList.add('hidden');
    document.getElementById('sessionClockText').textContent = '00:00';
  }

  // --- Rest Timer ---
  function startRestTimer(seconds) {
    stopRestTimer(false);
    restTotalSec = Math.max(15, seconds);
    restRemainingSec = restTotalSec;
    updateRestTimerUI();
    document.getElementById('restTimerBar').classList.remove('hidden');

    restInterval = setInterval(() => {
      restRemainingSec -= 1;
      if (restRemainingSec <= 0) {
        stopRestTimer(false);
        playBeep();
        showToast('Descanso terminado! Próxima série.', 'success');
      } else {
        updateRestTimerUI();
      }
    }, 1000);
  }

  function adjustRestTimer(delta) {
    restRemainingSec = Math.max(5, restRemainingSec + delta);
    if (restRemainingSec > restTotalSec) restTotalSec = restRemainingSec;
    updateRestTimerUI();
  }

  function stopRestTimer(silent = true) {
    if (restInterval) {
      clearInterval(restInterval);
      restInterval = null;
    }
    document.getElementById('restTimerBar').classList.add('hidden');
    if (!silent) return;
  }

  function updateRestTimerUI() {
    document.getElementById('restTimerDisplay').textContent = formatTime(restRemainingSec);
    const pct = restTotalSec > 0 ? (restRemainingSec / restTotalSec) * 100 : 0;
    document.getElementById('restTimerProgress').style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }

  // --- Render: Train View ---
  function renderDaySelector(containerId, selectedId, onSelect) {
    const el = document.getElementById(containerId);
    el.innerHTML = plan
      .map(
        (d) => `
      <button class="day-pill ${d.id === selectedId ? 'active' : ''}" data-day-id="${d.id}">
        <span class="day-pill-top">${escapeHtml(d.shortName)}${d.optional ? ' · Opt' : ''}</span>
        <span class="day-pill-title">${escapeHtml(d.title)}</span>
        <span class="day-pill-focus">${escapeHtml(d.focus)}</span>
      </button>
    `
      )
      .join('');

    el.querySelectorAll('.day-pill').forEach((btn) => {
      btn.addEventListener('click', () => onSelect(btn.dataset.dayId));
    });
  }

  function renderWorkoutSummary() {
    const day = getActiveDay();
    const draft = ensureDraftForDay(day);
    let doneSets = 0;
    let totalSets = 0;
    let volume = 0;

    for (const ex of day.exercises) {
      const rows = draft[ex.id] || [];
      totalSets += rows.length;
      for (const r of rows) {
        if (r.done) {
          doneSets += 1;
          const w = parseFloat(String(r.weight).replace(',', '.')) || 0;
          const reps = parseInt(r.reps, 10) || 0;
          volume += w * reps;
        }
      }
    }

    const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;

    document.getElementById('workoutSummaryStrip').innerHTML = `
      <div class="summary-hero-top">
        <div>
          <div class="summary-hero-title">${escapeHtml(day.shortName)} · ${escapeHtml(day.title)}</div>
          <div class="summary-hero-sub">Foco: ${escapeHtml(day.focus)}</div>
        </div>
        <div class="summary-pct-pill ${pct === 100 && totalSets > 0 ? 'complete' : ''}">${pct}% feito</div>
      </div>
      <div class="session-progress-track">
        <div class="session-progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="summary-metrics-row">
        <div class="mini-stat">
          <div class="mini-stat-label">Séries</div>
          <div class="mini-stat-value">${doneSets} / ${totalSets}</div>
        </div>
        <div class="mini-stat">
          <div class="mini-stat-label">Volume</div>
          <div class="mini-stat-value">${formatNumber(Math.round(volume))} kg</div>
        </div>
        <div class="mini-stat">
          <div class="mini-stat-label">Exercícios</div>
          <div class="mini-stat-value">${day.exercises.length}</div>
        </div>
      </div>
    `;
  }

  function renderTrainView() {
    const day = getActiveDay();
    const draft = ensureDraftForDay(day);

    renderDaySelector('daySelector', activeDayId, (id) => {
      activeDayId = id;
      saveState();
      renderTrainView();
    });

    renderWorkoutSummary();

    const listEl = document.getElementById('exerciseList');
    if (day.exercises.length === 0) {
      listEl.innerHTML = `<div class="card empty-state">Sem exercícios neste dia. Vai ao separador <strong>Plano</strong> para adicionar.</div>`;
      return;
    }

    listEl.innerHTML = day.exercises
      .map((ex) => {
        const rows = draft[ex.id] || [];
        const lastLog = getLastExerciseLog(ex);
        const overload = shouldSuggestOverload(ex, lastLog);
        const allDone = rows.length > 0 && rows.every((r) => r.done);

        const lastText = lastLog
          ? lastLog.sets.map((s) => `${formatNumber(s.weight)}kg×${s.reps}`).join(' · ')
          : 'Sem registo anterior';

        const rowsHtml = rows
          .map((row, idx) => {
            const prevSet = lastLog?.sets[idx];
            const weightPh = prevSet ? formatNumber(prevSet.weight) : 'kg';
            const repsPh = prevSet ? String(prevSet.reps) : `${ex.repMin}-${ex.repMax}`;
            return `
              <div class="set-row ${row.done ? 'done' : ''}" data-ex-id="${ex.id}" data-set-idx="${idx}">
                <div class="set-num">${idx + 1}</div>
                <input
                  type="number"
                  inputmode="decimal"
                  step="0.5"
                  min="0"
                  class="set-input weight-input"
                  placeholder="${escapeHtml(weightPh)}"
                  value="${escapeHtml(row.weight)}"
                  aria-label="Peso série ${idx + 1}"
                />
                <input
                  type="number"
                  inputmode="numeric"
                  min="0"
                  class="set-input reps-input"
                  placeholder="${escapeHtml(repsPh)}"
                  value="${escapeHtml(row.reps)}"
                  aria-label="Repetições série ${idx + 1}"
                />
                <button class="check-btn" title="Marcar série concluída" aria-label="Marcar série ${idx + 1}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </button>
                <button class="remove-set-btn" title="Remover série" aria-label="Remover série ${idx + 1}">&times;</button>
              </div>
            `;
          })
          .join('');

        return `
          <article class="exercise-card ${allDone ? 'all-done' : ''}" data-ex-id="${ex.id}" data-muscle="${escapeHtml(ex.muscle)}">
            <div class="exercise-head">
              <div>
                <h3 class="exercise-name">${escapeHtml(ex.name)}</h3>
                <div class="exercise-meta">
                  <span class="badge badge-muscle">${escapeHtml(ex.muscle)}</span>
                  <span class="badge">${ex.sets} × ${ex.repMin}–${ex.repMax} reps</span>
                  <span class="badge">${ex.restSec}s descanso</span>
                  ${overload ? `<span class="badge badge-overload">↑ Subir carga!</span>` : ''}
                </div>
              </div>
            </div>

            ${ex.note ? `<p class="exercise-note">Nota: ${escapeHtml(ex.note)}</p>` : ''}

            <div class="last-session-bar">
              <span>Último: <strong>${escapeHtml(lastText)}</strong></span>
            </div>

            <div class="sets-header">
              <span>Série</span>
              <span>Peso (kg)</span>
              <span>Reps</span>
              <span>Feito</span>
              <span></span>
            </div>

            <div class="sets-body">${rowsHtml}</div>

            <div class="exercise-card-footer">
              <button class="link-btn add-set-btn" data-ex-id="${ex.id}">+ Adicionar série</button>
              <button class="timer-trigger-btn" data-rest="${ex.restSec}">⏱ Descanso ${ex.restSec}s</button>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('.set-row').forEach((rowEl) => {
      const exId = rowEl.dataset.exId;
      const idx = parseInt(rowEl.dataset.setIdx, 10);
      const ex = day.exercises.find((e) => e.id === exId);

      const weightInput = rowEl.querySelector('.weight-input');
      const repsInput = rowEl.querySelector('.reps-input');
      const checkBtn = rowEl.querySelector('.check-btn');
      const removeBtn = rowEl.querySelector('.remove-set-btn');

      weightInput.addEventListener('input', () => {
        startSessionClockIfNeeded();
        draft[exId][idx].weight = weightInput.value;
        saveState();
        renderWorkoutSummary();
      });

      repsInput.addEventListener('input', () => {
        startSessionClockIfNeeded();
        draft[exId][idx].reps = repsInput.value;
        saveState();
        renderWorkoutSummary();
      });

      checkBtn.addEventListener('click', () => {
        startSessionClockIfNeeded();
        const item = draft[exId][idx];
        if (!item.done && !item.reps) {
          item.reps = String(ex.repMin);
          repsInput.value = item.reps;
        }
        item.done = !item.done;
        rowEl.classList.toggle('done', item.done);

        const card = rowEl.closest('.exercise-card');
        const allDoneNow = draft[exId].every((r) => r.done);
        card.classList.toggle('all-done', allDoneNow);

        if (item.done) {
          startRestTimer(ex.restSec);
        }

        saveState();
        renderWorkoutSummary();
      });

      removeBtn.addEventListener('click', () => {
        if (draft[exId].length <= 1) {
          showToast('Mantém pelo menos 1 série.');
          return;
        }
        draft[exId].splice(idx, 1);
        saveState();
        renderTrainView();
      });
    });

    listEl.querySelectorAll('.add-set-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exId = btn.dataset.exId;
        const rows = draft[exId];
        const prev = rows[rows.length - 1];
        rows.push({ weight: prev ? prev.weight : '', reps: '', done: false });
        saveState();
        renderTrainView();
      });
    });

    listEl.querySelectorAll('.timer-trigger-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        startRestTimer(parseInt(btn.dataset.rest, 10) || 90);
      });
    });
  }

  function finishWorkout() {
    const day = getActiveDay();
    const draft = ensureDraftForDay(day);

    const loggedExercises = [];
    let totalVolume = 0;
    let totalSets = 0;
    let newPRs = 0;

    for (const ex of day.exercises) {
      const rows = (draft[ex.id] || []).filter((r) => {
        const reps = parseInt(r.reps, 10) || 0;
        return r.done && reps > 0;
      });

      if (rows.length > 0) {
        const prevRecords = getExerciseRecords(ex.id, ex.name);
        const prevMaxWeight = prevRecords.length
          ? Math.max(...prevRecords.map((r) => r.maxWeight))
          : 0;

        const cleanSets = rows.map((r) => ({
          weight: parseFloat(String(r.weight).replace(',', '.')) || 0,
          reps: parseInt(r.reps, 10) || 0
        }));

        const sessionMax = Math.max(...cleanSets.map((s) => s.weight));
        if (prevMaxWeight > 0 && sessionMax > prevMaxWeight) {
          newPRs += 1;
        }

        totalSets += cleanSets.length;
        totalVolume += cleanSets.reduce((acc, s) => acc + s.weight * s.reps, 0);

        loggedExercises.push({
          id: ex.id,
          name: ex.name,
          muscle: ex.muscle,
          sets: cleanSets
        });
      }
    }

    if (loggedExercises.length === 0) {
      showToast('Marca pelo menos 1 série concluída (✓) com repetições antes de guardar.');
      return;
    }

    const durationSec = sessionStartMs ? Math.floor((Date.now() - sessionStartMs) / 1000) : 0;

    const session = {
      id: `sess-${Date.now()}`,
      date: new Date().toISOString(),
      dayId: day.id,
      dayTitle: `${day.shortName} — ${day.title}`,
      durationSec,
      totalVolume: Math.round(totalVolume),
      totalSets,
      newPRs,
      exercises: loggedExercises
    };

    history.unshift(session);
    delete drafts[day.id];
    stopSessionClock();
    stopRestTimer();
    saveState();

    renderTrainView();
    showToast(
      newPRs > 0
        ? `Treino guardado! 🏆 ${newPRs} novo(s) recorde(s) pessoal(is)!`
        : `Treino guardado! ${totalSets} séries · ${formatNumber(Math.round(totalVolume))} kg.`,
      'success'
    );
  }

  // --- Render: Progress & History View ---
  function getAllKnownExercises() {
    const map = new Map();
    for (const day of plan) {
      for (const ex of day.exercises) {
        if (!map.has(ex.id)) {
          map.set(ex.id, { id: ex.id, name: ex.name, muscle: ex.muscle });
        }
      }
    }
    for (const sess of history) {
      for (const ex of sess.exercises) {
        if (!map.has(ex.id)) {
          map.set(ex.id, { id: ex.id, name: ex.name, muscle: ex.muscle });
        }
      }
    }
    return Array.from(map.values());
  }

  function renderProgressView() {
    document.querySelectorAll('#progressSubTabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.subtab === currentProgressSubTab);
    });
    document.getElementById('subtab-loads').classList.toggle('hidden', currentProgressSubTab !== 'loads');
    document.getElementById('subtab-history').classList.toggle('hidden', currentProgressSubTab !== 'history');

    if (currentProgressSubTab === 'history') {
      renderHistoryView();
      return;
    }

    const selectEl = document.getElementById('progressExerciseSelect');
    const exercises = getAllKnownExercises();
    const prevValue = selectEl.value;

    selectEl.innerHTML = exercises
      .map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml(e.name)} (${escapeHtml(e.muscle)})</option>`)
      .join('');

    if (prevValue && exercises.some((e) => e.id === prevValue)) {
      selectEl.value = prevValue;
    } else {
      const withData = exercises.find((e) => getExerciseRecords(e.id, e.name).length > 0);
      if (withData) selectEl.value = withData.id;
    }

    const selected = exercises.find((e) => e.id === selectEl.value) || exercises[0];
    if (!selected) return;

    const records = getExerciseRecords(selected.id, selected.name);

    const bestWeight = records.length ? Math.max(...records.map((r) => r.maxWeight)) : 0;
    const best1rm = records.length ? Math.max(...records.map((r) => r.est1rm)) : 0;
    const bestVol = records.length ? Math.max(...records.map((r) => r.volume)) : 0;

    document.getElementById('progressStatsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Melhor Carga (PR)</div>
        <div class="stat-val">${formatNumber(bestWeight)} kg</div>
        <div class="stat-sub">${records.length} sessões</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">1RM Estimado</div>
        <div class="stat-val">${formatNumber(best1rm)} kg</div>
        <div class="stat-sub">Fórmula Epley</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Melhor Volume</div>
        <div class="stat-val">${formatNumber(Math.round(bestVol))} kg</div>
        <div class="stat-sub">Numa sessão</div>
      </div>
    `;

    renderSVGChart(records, currentChartMetric);

    const tableWrap = document.getElementById('exerciseHistoryTable');
    if (records.length === 0) {
      tableWrap.innerHTML = `<div class="empty-state">Ainda sem registos para este exercício. Conclui um treino para ver a tua evolução!</div>`;
    } else {
      const reversed = [...records].reverse();
      tableWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Séries</th>
              <th>Máx</th>
              <th>1RM Est.</th>
            </tr>
          </thead>
          <tbody>
            ${reversed
              .map(
                (r) => `
              <tr>
                <td>${formatShortDate(r.date)}</td>
                <td>${r.sets.map((s) => `${formatNumber(s.weight)}×${s.reps}`).join(', ')}</td>
                <td><strong>${formatNumber(r.maxWeight)} kg</strong></td>
                <td>${formatNumber(r.est1rm)} kg</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  function renderSVGChart(records, metric) {
    const container = document.getElementById('progressChart');
    if (records.length === 0) {
      container.innerHTML = `<div class="empty-state">Sem dados suficientes para desenhar o gráfico.</div>`;
      return;
    }

    const values = records.map((r) => {
      if (metric === 'est1rm') return Number(r.est1rm.toFixed(1));
      if (metric === 'volume') return Math.round(r.volume);
      return r.maxWeight;
    });

    const W = 620;
    const H = 220;
    const pad = { top: 24, right: 24, bottom: 34, left: 46 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    let minV = Math.min(...values);
    let maxV = Math.max(...values);
    if (minV === maxV) {
      minV = Math.max(0, minV - 5);
      maxV = maxV + 5;
    } else {
      const margin = (maxV - minV) * 0.15;
      minV = Math.max(0, minV - margin);
      maxV = maxV + margin;
    }

    const getX = (i) =>
      records.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (records.length - 1)) * plotW;
    const getY = (v) => pad.top + plotH - ((v - minV) / (maxV - minV)) * plotH;

    const points = values.map((v, i) => ({ x: getX(i), y: getY(v), v, date: formatShortDate(records[i].date) }));

    function buildSmoothPath(pts) {
      if (pts.length < 2) return '';
      let d = `M ${pts[0].x},${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i === 0 ? i : i - 1];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;
        d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x},${p2.y}`;
      }
      return d;
    }

    const linePath = buildSmoothPath(points);
    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x},${pad.top + plotH} L ${points[0].x},${pad.top + plotH} Z`
        : '';

    const gridSteps = 4;
    let gridHtml = '';
    for (let i = 0; i <= gridSteps; i++) {
      const val = minV + ((maxV - minV) / gridSteps) * i;
      const y = getY(val);
      gridHtml += `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="rgba(148,163,184,0.1)" stroke-dasharray="3 4" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="11">${Math.round(val)}</text>
      `;
    }

    const dotsHtml = points
      .map(
        (p) => `
      <g>
        <circle cx="${p.x}" cy="${p.y}" r="8" fill="rgba(56,189,248,0.16)" />
        <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#38bdf8" stroke="#06090f" stroke-width="2" />
        <text x="${p.x}" y="${p.y - 12}" text-anchor="middle" fill="#f1f5f9" font-size="11" font-weight="700">${formatNumber(p.v)}</text>
        <text x="${p.x}" y="${H - 8}" text-anchor="middle" fill="#64748b" font-size="10.5">${p.date}</text>
      </g>
    `
      )
      .join('');

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.32" />
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
          </linearGradient>
          <linearGradient id="chartStrokeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#3b82f6" />
            <stop offset="55%" stop-color="#06b6d4" />
            <stop offset="100%" stop-color="#10b981" />
          </linearGradient>
        </defs>
        ${gridHtml}
        ${areaPath ? `<path d="${areaPath}" fill="url(#chartGrad)" />` : ''}
        ${
          linePath
            ? `<path d="${linePath}" fill="none" stroke="url(#chartStrokeGrad)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />`
            : ''
        }
        ${dotsHtml}
      </svg>
    `;
  }

  function renderHistoryView() {
    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thisWeek = history.filter((h) => new Date(h.date).getTime() >= weekAgo).length;
    const totalVol = history.reduce((acc, h) => acc + (h.totalVolume || 0), 0);

    document.getElementById('historyOverviewStats').innerHTML = `
      <div class="stat-card">
        <div class="stat-label">Total Treinos</div>
        <div class="stat-val">${history.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Últimos 7 Dias</div>
        <div class="stat-val">${thisWeek}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Volume Total</div>
        <div class="stat-val">${totalVol >= 1000 ? `${(totalVol / 1000).toFixed(1).replace('.', ',')} t` : `${totalVol} kg`}</div>
      </div>
    `;

    const listEl = document.getElementById('historyList');
    if (history.length === 0) {
      listEl.innerHTML = `<div class="card empty-state">Ainda não tens treinos guardados. Vai ao separador <strong>Treinar</strong> e regista o teu primeiro treino!</div>`;
      return;
    }

    listEl.innerHTML = history
      .map(
        (sess) => `
      <article class="history-card">
        <div class="history-card-head">
          <div>
            <h3 class="history-title">${escapeHtml(sess.dayTitle)}</h3>
            <div class="history-date">${formatDatePT(sess.date)}</div>
          </div>
          <button class="small-icon-btn danger delete-history-btn" data-id="${sess.id}">Apagar</button>
        </div>
        <div class="history-chips">
          <span class="badge">${sess.totalSets} séries</span>
          <span class="badge">${formatNumber(sess.totalVolume)} kg volume</span>
          ${sess.durationSec > 0 ? `<span class="badge">⏱ ${formatTime(sess.durationSec)}</span>` : ''}
          ${sess.newPRs > 0 ? `<span class="badge badge-pr">🏆 ${sess.newPRs} PR</span>` : ''}
        </div>
        <div class="history-exercises">
          ${sess.exercises
            .map(
              (ex) => `
            <div class="history-ex-row">
              <span>${escapeHtml(ex.name)}</span>
              <span class="history-ex-sets">${ex.sets.map((s) => `${formatNumber(s.weight)}×${s.reps}`).join(' · ')}</span>
            </div>
          `
            )
            .join('')}
        </div>
      </article>
    `
      )
      .join('');

    listEl.querySelectorAll('.delete-history-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!confirm('Queres apagar este registo de treino?')) return;
        history = history.filter((h) => h.id !== btn.dataset.id);
        saveState();
        renderHistoryView();
        showToast('Registo apagado.');
      });
    });
  }

  // --- Render: Plan View ---
  function renderPlanView() {
    renderDaySelector('planDaySelector', planEditDayId, (id) => {
      planEditDayId = id;
      renderPlanView();
    });

    const day = plan.find((d) => d.id === planEditDayId) || plan[0];
    const listEl = document.getElementById('planExerciseList');

    if (day.exercises.length === 0) {
      listEl.innerHTML = `<div class="card empty-state">Nenhum exercício neste dia. Clica em "+ Adicionar Exercício".</div>`;
      return;
    }

    listEl.innerHTML = day.exercises
      .map(
        (ex) => `
      <div class="plan-item">
        <div class="plan-item-info">
          <h4>${escapeHtml(ex.name)}</h4>
          <div class="exercise-meta">
            <span class="badge badge-muscle">${escapeHtml(ex.muscle)}</span>
            <span class="badge">${ex.sets} × ${ex.repMin}–${ex.repMax}</span>
            <span class="badge">${ex.restSec}s</span>
          </div>
        </div>
        <div class="plan-item-actions">
          <button class="small-icon-btn edit-ex-btn" data-id="${ex.id}">Editar</button>
          <button class="small-icon-btn danger delete-ex-btn" data-id="${ex.id}">Remover</button>
        </div>
      </div>
    `
      )
      .join('');

    listEl.querySelectorAll('.edit-ex-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = day.exercises.find((e) => e.id === btn.dataset.id);
        if (ex) openExerciseModal(ex);
      });
    });

    listEl.querySelectorAll('.delete-ex-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!confirm('Remover este exercício do plano?')) return;
        day.exercises = day.exercises.filter((e) => e.id !== btn.dataset.id);
        if (drafts[day.id]) delete drafts[day.id][btn.dataset.id];
        saveState();
        renderPlanView();
        showToast('Exercício removido.');
      });
    });
  }

  // --- Modals ---
  function openExerciseModal(exercise = null) {
    document.getElementById('exerciseModalTitle').textContent = exercise
      ? 'Editar Exercício'
      : 'Adicionar Exercício';
    document.getElementById('exFormId').value = exercise ? exercise.id : '';
    document.getElementById('exFormName').value = exercise ? exercise.name : '';
    document.getElementById('exFormSets').value = exercise ? exercise.sets : 3;
    document.getElementById('exFormRepMin').value = exercise ? exercise.repMin : 8;
    document.getElementById('exFormRepMax').value = exercise ? exercise.repMax : 12;
    document.getElementById('exFormRest').value = exercise ? exercise.restSec : 90;
    document.getElementById('exFormMuscle').value = exercise ? exercise.muscle : 'Peito';
    document.getElementById('exFormNote').value = exercise ? exercise.note || '' : '';
    document.getElementById('exerciseModal').classList.remove('hidden');
  }

  function closeExerciseModal() {
    document.getElementById('exerciseModal').classList.add('hidden');
  }

  // --- Navigation ---
  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${viewName}`).classList.add('active');

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    if (viewName === 'train') renderTrainView();
    if (viewName === 'nutrition' && window.IronLogNutrition) window.IronLogNutrition.render();
    if (viewName === 'weight' && window.IronLogWeight) window.IronLogWeight.render();
    if (viewName === 'progress') renderProgressView();
    if (viewName === 'plan') renderPlanView();
  }

  // --- Init Events ---
  function init() {
    if (window.IronLogNutrition) window.IronLogNutrition.init();

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.querySelectorAll('#progressSubTabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentProgressSubTab = btn.dataset.subtab;
        renderProgressView();
      });
    });

    document.getElementById('finishWorkoutBtn').addEventListener('click', finishWorkout);
    document.getElementById('resetSessionBtn').addEventListener('click', () => {
      if (!confirm('Limpar os valores preenchidos desta sessão?')) return;
      delete drafts[activeDayId];
      stopSessionClock();
      stopRestTimer();
      saveState();
      renderTrainView();
      showToast('Sessão limpa.');
    });

    document.getElementById('timerSubBtn').addEventListener('click', () => adjustRestTimer(-15));
    document.getElementById('timerAddBtn').addEventListener('click', () => adjustRestTimer(15));
    document.getElementById('timerSkipBtn').addEventListener('click', () => stopRestTimer());

    document.getElementById('progressExerciseSelect').addEventListener('change', renderProgressView);
    document.querySelectorAll('#chartMetricToggle .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentChartMetric = btn.dataset.metric;
        document.querySelectorAll('#chartMetricToggle .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderProgressView();
      });
    });

    document.getElementById('addExerciseBtn').addEventListener('click', () => openExerciseModal(null));
    document.getElementById('restoreDefaultPlanBtn').addEventListener('click', () => {
      if (!confirm('Repor o plano padrão Upper/Lower + Dia 5? O teu histórico de treinos será mantido.')) return;
      plan = clone(DEFAULT_WORKOUT_PLAN);
      drafts = {};
      saveState();
      renderPlanView();
      showToast('Plano padrão reposto.', 'success');
    });

    document.getElementById('closeExerciseModal').addEventListener('click', closeExerciseModal);
    document.getElementById('cancelExerciseModal').addEventListener('click', closeExerciseModal);
    document.getElementById('exerciseForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const day = plan.find((d) => d.id === planEditDayId);
      const id = document.getElementById('exFormId').value;
      const data = {
        id: id || `ex-${Date.now()}`,
        name: document.getElementById('exFormName').value.trim(),
        sets: Math.max(1, parseInt(document.getElementById('exFormSets').value, 10) || 3),
        repMin: Math.max(1, parseInt(document.getElementById('exFormRepMin').value, 10) || 8),
        repMax: Math.max(1, parseInt(document.getElementById('exFormRepMax').value, 10) || 12),
        restSec: Math.max(15, parseInt(document.getElementById('exFormRest').value, 10) || 90),
        muscle: document.getElementById('exFormMuscle').value,
        note: document.getElementById('exFormNote').value.trim()
      };
      if (data.repMax < data.repMin) data.repMax = data.repMin;

      if (id) {
        const idx = day.exercises.findIndex((x) => x.id === id);
        if (idx >= 0) day.exercises[idx] = data;
      } else {
        day.exercises.push(data);
      }

      if (drafts[day.id]) delete drafts[day.id][data.id];
      saveState();
      closeExerciseModal();
      renderPlanView();
      showToast('Exercício guardado!', 'success');
    });

    // Backup modal (unified across workout + nutrition + body weight)
    const backupModal = document.getElementById('backupModal');
    document.getElementById('openBackupBtn').addEventListener('click', () => backupModal.classList.remove('hidden'));
    document.getElementById('closeBackupModal').addEventListener('click', () => backupModal.classList.add('hidden'));

    document.getElementById('exportDataBtn').addEventListener('click', () => {
      const nutriState = window.IronLogNutrition ? window.IronLogNutrition.exportState() : {};
      const weightState = window.IronLogWeight ? window.IronLogWeight.exportState() : {};
      const payload = {
        version: 2,
        exportedAt: new Date().toISOString(),
        plan,
        history,
        ...nutriState,
        ...weightState
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ironlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup completo exportado!', 'success');
    });

    document.getElementById('importDataInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (Array.isArray(parsed.plan)) plan = parsed.plan;
          if (Array.isArray(parsed.history)) history = parsed.history;
          if (window.IronLogNutrition) window.IronLogNutrition.importState(parsed);
          if (window.IronLogWeight) window.IronLogWeight.importState(parsed);
          drafts = {};
          saveState();
          backupModal.classList.add('hidden');
          switchView(currentView);
          showToast('Backup importado com sucesso!', 'success');
        } catch {
          showToast('Ficheiro inválido. Escolhe um backup .json do IronLog.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('clearAllHistoryBtn').addEventListener('click', () => {
      if (!confirm('Tens a certeza que queres apagar TODO o histórico de treinos? Esta ação não pode ser desfeita.')) return;
      history = [];
      saveState();
      backupModal.classList.add('hidden');
      switchView(currentView);
      showToast('Histórico apagado.');
    });

    [document.getElementById('exerciseModal'), backupModal].forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    renderTrainView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
