(() => {
  const KEYS = {
    WEIGHTS: 'ironlog_bodyweight_v1',
    GOAL: 'ironlog_weight_goal_v1'
  };

  let entries = loadJSON(KEYS.WEIGHTS, []);
  let weightGoal = loadJSON(KEYS.GOAL, null);
  let rangeDays = 30; // 14 | 30 | 90 | 0 (all)

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveAll() {
    entries.sort((a, b) => a.date.localeCompare(b.date));
    localStorage.setItem(KEYS.WEIGHTS, JSON.stringify(entries));
    localStorage.setItem(KEYS.GOAL, JSON.stringify(weightGoal));
  }

  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function fmt(n, dec = 1) {
    return Number(n).toFixed(dec).replace('.', ',');
  }

  function fmtShortDate(dateKey) {
    const [, m, d] = dateKey.split('-');
    return `${d}/${m}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toast(msg, type = 'default') {
    if (window.IronLogToast) window.IronLogToast(msg, type);
  }

  function getLatestWeight() {
    if (!entries.length) return null;
    return entries[entries.length - 1].weight;
  }

  function compute7DayAverage(list, upToIndex) {
    const targetMs = new Date(`${list[upToIndex].date}T12:00:00`).getTime();
    const minMs = targetMs - 6 * 24 * 60 * 60 * 1000;
    let sum = 0;
    let count = 0;
    for (let i = upToIndex; i >= 0; i--) {
      const ms = new Date(`${list[i].date}T12:00:00`).getTime();
      if (ms < minMs) break;
      sum += list[i].weight;
      count += 1;
    }
    return count > 0 ? sum / count : list[upToIndex].weight;
  }

  function getWeeklyRate() {
    if (entries.length < 2) return null;
    const latest = entries[entries.length - 1];
    const latestMs = new Date(`${latest.date}T12:00:00`).getTime();
    // Look back up to 28 days for trend
    let earliest = entries[0];
    for (let i = entries.length - 2; i >= 0; i--) {
      const ms = new Date(`${entries[i].date}T12:00:00`).getTime();
      const diffDays = (latestMs - ms) / (24 * 60 * 60 * 1000);
      earliest = entries[i];
      if (diffDays >= 7) break;
    }
    const spanDays =
      (latestMs - new Date(`${earliest.date}T12:00:00`).getTime()) / (24 * 60 * 60 * 1000);
    if (spanDays < 1) return null;
    return ((latest.weight - earliest.weight) / spanDays) * 7;
  }

  function render() {
    const container = document.getElementById('weightContent');
    if (!container) return;

    const latest = entries.length ? entries[entries.length - 1] : null;
    const prev = entries.length >= 2 ? entries[entries.length - 2] : null;
    const diffPrev = latest && prev ? latest.weight - prev.weight : null;
    const avg7 = entries.length ? compute7DayAverage(entries, entries.length - 1) : null;
    const weeklyRate = getWeeklyRate();
    const todayKey = toDateKey(new Date());

    const diffLabel =
      diffPrev === null
        ? 'Primeiro registo'
        : `${diffPrev > 0 ? '+' : ''}${fmt(diffPrev)} kg vs anterior`;

    let thirdLabel = 'Tendência / Sem.';
    let thirdVal = '—';
    let thirdSub = 'Regista ≥ 2 dias';
    if (weightGoal && latest) {
      const rem = weightGoal - latest.weight;
      thirdLabel = `Meta (${fmt(weightGoal)} kg)`;
      thirdVal = `${rem > 0 ? '+' : ''}${fmt(rem)} kg`;
      thirdSub = weeklyRate !== null ? `Ritmo: ${weeklyRate > 0 ? '+' : ''}${fmt(weeklyRate, 2)} kg/sem` : 'Distância à meta';
    } else if (weeklyRate !== null) {
      thirdVal = `${weeklyRate > 0 ? '+' : ''}${fmt(weeklyRate, 2)} kg`;
      thirdSub = 'Média por semana';
    }

    container.innerHTML = `
      <div class="card">
        <h3 class="card-title">Registar Peso Corporal</h3>
        <form id="bodyWeightForm" class="weight-form">
          <div class="form-row">
            <div class="form-group">
              <label class="field-label" for="bwWeightInput">Peso (kg)</label>
              <input
                type="number"
                inputmode="decimal"
                step="0.1"
                min="25"
                max="300"
                id="bwWeightInput"
                class="text-input"
                placeholder="${latest ? fmt(latest.weight) : '75.0'}"
                required
              />
            </div>
            <div class="form-group">
              <label class="field-label" for="bwDateInput">Data</label>
              <input type="date" id="bwDateInput" class="text-input" value="${todayKey}" required />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="field-label" for="bwNoteInput">Nota (opcional)</label>
              <input type="text" id="bwNoteInput" class="text-input" placeholder="Ex.: Em jejum" />
            </div>
            <div class="form-group">
              <label class="field-label" for="bwGoalInput">Meta (kg, opcional)</label>
              <input
                type="number"
                inputmode="decimal"
                step="0.1"
                min="25"
                max="300"
                id="bwGoalInput"
                class="text-input"
                placeholder="Ex.: 80.0"
                value="${weightGoal ? weightGoal : ''}"
              />
            </div>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Guardar Pesagem</button>
        </form>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">Peso Atual</div>
          <div class="stat-val">${latest ? `${fmt(latest.weight)} kg` : '—'}</div>
          <div class="stat-sub">${diffLabel}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Média 7 Dias</div>
          <div class="stat-val">${avg7 !== null ? `${fmt(avg7)} kg` : '—'}</div>
          <div class="stat-sub">Tendência real</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">${thirdLabel}</div>
          <div class="stat-val">${thirdVal}</div>
          <div class="stat-sub">${thirdSub}</div>
        </div>
      </div>

      <div class="card chart-card">
        <div class="card-header-row">
          <h3>Evolução do Peso</h3>
          <div class="segmented" id="weightRangeToggle">
            <button class="seg-btn ${rangeDays === 14 ? 'active' : ''}" data-days="14">14D</button>
            <button class="seg-btn ${rangeDays === 30 ? 'active' : ''}" data-days="30">30D</button>
            <button class="seg-btn ${rangeDays === 90 ? 'active' : ''}" data-days="90">90D</button>
            <button class="seg-btn ${rangeDays === 0 ? 'active' : ''}" data-days="0">Tudo</button>
          </div>
        </div>
        <div class="chart-container" id="bodyWeightChart"></div>
        <div class="chart-legend">
          <span><i class="legend-line line-daily"></i>Pesagem</span>
          <span><i class="legend-line line-avg"></i>Média 7 dias</span>
          ${weightGoal ? `<span><i class="legend-line line-goal"></i>Meta (${fmt(weightGoal)} kg)</span>` : ''}
        </div>
      </div>

      <div class="card">
        <h3 class="card-title">Histórico de Pesagens</h3>
        <div id="bodyWeightTableWrap"></div>
      </div>
    `;

    renderChart();
    renderTable();

    // Events
    document.getElementById('bodyWeightForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const wVal = parseFloat(String(document.getElementById('bwWeightInput').value).replace(',', '.'));
      const dVal = document.getElementById('bwDateInput').value;
      const nVal = document.getElementById('bwNoteInput').value.trim();
      const gRaw = document.getElementById('bwGoalInput').value.trim();

      if (!wVal || !dVal) return;

      weightGoal = gRaw ? parseFloat(gRaw.replace(',', '.')) : null;
      const rounded = Math.round(wVal * 10) / 10;
      const existingIdx = entries.findIndex((x) => x.date === dVal);
      if (existingIdx >= 0) {
        entries[existingIdx] = { date: dVal, weight: rounded, note: nVal };
      } else {
        entries.push({ date: dVal, weight: rounded, note: nVal });
      }
      saveAll();
      render();
      toast(`Pesagem guardada: ${fmt(rounded)} kg`, 'success');
    });

    document.querySelectorAll('#weightRangeToggle .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        rangeDays = Number(btn.dataset.days);
        render();
      });
    });
  }

  function renderChart() {
    const container = document.getElementById('bodyWeightChart');
    if (!entries.length) {
      container.innerHTML = `<div class="empty-state">Regista o teu peso corporal para ver o gráfico de evolução e média móvel.</div>`;
      return;
    }

    let slice = entries;
    if (rangeDays > 0) {
      const cutoff = Date.now() - rangeDays * 24 * 60 * 60 * 1000;
      const filtered = entries.filter((e) => new Date(`${e.date}T12:00:00`).getTime() >= cutoff);
      slice = filtered.length ? filtered : entries.slice(-rangeDays);
    }

    const withAvg = slice.map((item) => {
      const fullIdx = entries.findIndex((x) => x.date === item.date);
      return {
        ...item,
        avg7: compute7DayAverage(entries, fullIdx)
      };
    });

    const W = 620;
    const H = 220;
    const pad = { top: 22, right: 24, bottom: 32, left: 48 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allVals = withAvg.flatMap((x) => [x.weight, x.avg7]);
    if (weightGoal) allVals.push(weightGoal);

    let minV = Math.min(...allVals);
    let maxV = Math.max(...allVals);
    if (minV === maxV) {
      minV = Math.max(0, minV - 2);
      maxV = maxV + 2;
    } else {
      const margin = Math.max(0.5, (maxV - minV) * 0.18);
      minV = Math.max(0, minV - margin);
      maxV = maxV + margin;
    }

    const getX = (i) =>
      withAvg.length === 1 ? pad.left + plotW / 2 : pad.left + (i / (withAvg.length - 1)) * plotW;
    const getY = (v) => pad.top + plotH - ((v - minV) / (maxV - minV)) * plotH;

    const pts = withAvg.map((x, i) => ({
      x: getX(i),
      y: getY(x.weight),
      avgY: getY(x.avg7),
      w: x.weight,
      date: fmtShortDate(x.date)
    }));

    function buildSmoothPath(pointsArr, yKey) {
      if (pointsArr.length < 2) return '';
      let d = `M ${pointsArr[0].x},${pointsArr[0][yKey]}`;
      for (let i = 0; i < pointsArr.length - 1; i++) {
        const p0 = pointsArr[i === 0 ? i : i - 1];
        const p1 = pointsArr[i];
        const p2 = pointsArr[i + 1];
        const p3 = pointsArr[i + 2 < pointsArr.length ? i + 2 : i + 1];
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1[yKey] + (p2[yKey] - p0[yKey]) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2[yKey] - (p3[yKey] - p1[yKey]) / 6;
        d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x},${p2[yKey]}`;
      }
      return d;
    }

    const dailyPath = buildSmoothPath(pts, 'y');
    const avgPath = buildSmoothPath(pts, 'avgY');
    const areaPath =
      pts.length > 1
        ? `${dailyPath} L ${pts[pts.length - 1].x},${pad.top + plotH} L ${pts[0].x},${pad.top + plotH} Z`
        : '';

    let gridHtml = '';
    for (let i = 0; i <= 4; i++) {
      const val = minV + ((maxV - minV) / 4) * i;
      const y = getY(val);
      gridHtml += `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="rgba(148,163,184,0.1)" stroke-dasharray="3 4" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="11">${fmt(val)}</text>
      `;
    }

    const goalLineHtml = weightGoal
      ? `<line x1="${pad.left}" y1="${getY(weightGoal)}" x2="${W - pad.right}" y2="${getY(
          weightGoal
        )}" stroke="#fbbf24" stroke-width="1.6" stroke-dasharray="5 5" opacity="0.85" />`
      : '';

    const labelStep = Math.max(1, Math.ceil(pts.length / 7));
    const dotsHtml = pts
      .map((p, idx) => {
        const showLabel = idx === 0 || idx === pts.length - 1 || idx % labelStep === 0;
        return `
        <g>
          ${showLabel ? `<circle cx="${p.x}" cy="${p.y}" r="7.5" fill="rgba(56,189,248,0.16)" />` : ''}
          <circle cx="${p.x}" cy="${p.y}" r="${pts.length > 25 ? 3.2 : 4.2}" fill="#38bdf8" stroke="#06090f" stroke-width="1.8" />
          ${
            showLabel
              ? `<text x="${p.x}" y="${p.y - 11}" text-anchor="middle" fill="#f1f5f9" font-size="10.5" font-weight="700">${fmt(p.w)}</text>
                 <text x="${p.x}" y="${H - 8}" text-anchor="middle" fill="#64748b" font-size="10">${p.date}</text>`
              : ''
          }
        </g>`;
      })
      .join('');

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="bwGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.28" />
            <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
          </linearGradient>
        </defs>
        ${gridHtml}
        ${goalLineHtml}
        ${areaPath ? `<path d="${areaPath}" fill="url(#bwGrad)" />` : ''}
        ${
          dailyPath
            ? `<path d="${dailyPath}" fill="none" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
               <path d="${avgPath}" fill="none" stroke="#34d399" stroke-width="2.2" stroke-dasharray="6 4" stroke-linecap="round" />`
            : ''
        }
        ${dotsHtml}
      </svg>
    `;
  }

  function renderTable() {
    const wrap = document.getElementById('bodyWeightTableWrap');
    if (!entries.length) {
      wrap.innerHTML = `<div class="empty-state">Sem pesagens registadas ainda.</div>`;
      return;
    }

    const rows = [...entries]
      .map((item, idx) => {
        const prev = idx > 0 ? entries[idx - 1] : null;
        const delta = prev ? item.weight - prev.weight : null;
        return { ...item, delta };
      })
      .reverse();

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Peso</th>
            <th>Var.</th>
            <th>Nota</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td>${fmtShortDate(r.date)}</td>
              <td><strong>${fmt(r.weight)} kg</strong></td>
              <td class="${r.delta === null ? 'muted' : r.delta > 0 ? 'text-success' : r.delta < 0 ? 'text-warning' : ''}">
                ${r.delta === null ? '—' : `${r.delta > 0 ? '+' : ''}${fmt(r.delta)}`}
              </td>
              <td class="muted">${esc(r.note || '—')}</td>
              <td style="text-align:right;">
                <button class="remove-set-btn delete-bw-btn" data-date="${r.date}" title="Apagar">&times;</button>
              </td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll('.delete-bw-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        entries = entries.filter((x) => x.date !== btn.dataset.date);
        saveAll();
        render();
        toast('Pesagem removida.');
      });
    });
  }

  window.IronLogWeight = {
    render,
    getLatestWeight,
    exportState: () => ({ bodyWeights: entries, weightGoal }),
    importState: (parsed) => {
      if (Array.isArray(parsed.bodyWeights)) entries = parsed.bodyWeights;
      if (parsed.weightGoal !== undefined) weightGoal = parsed.weightGoal;
      saveAll();
    },
    clearAll: () => {
      entries = [];
      saveAll();
    }
  };
})();
