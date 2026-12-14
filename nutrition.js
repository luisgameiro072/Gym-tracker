(() => {
  const KEYS = {
    LOGS: 'ironlog_nutrition_v1',
    GOALS: 'ironlog_nutrition_goals_v1',
    CUSTOM_FOODS: 'ironlog_custom_foods_v1',
    GEMINI_KEY: 'ironlog_gemini_key_v1'
  };

  let logs = loadJSON(KEYS.LOGS, {});
  let goals = loadJSON(KEYS.GOALS, { ...DEFAULT_NUTRITION_GOALS });
  let customFoods = loadJSON(KEYS.CUSTOM_FOODS, []);
  let selectedDate = toDateKey(new Date());
  let activeMealId = 'lunch';

  // Picker state
  let onlineResults = [];
  let selectedFoodItem = null;
  let foodModalTab = 'search'; // 'search' | 'manual'

  // Scanner state
  let scannerMode = 'barcode'; // 'barcode' | 'photo'
  let mediaStream = null;
  let barcodeLoopId = null;
  let html5QrInstance = null;
  let html5QrScriptPromise = null;
  let isScanningBusy = false;
  let aiDetectedFoods = [];
  let pendingPhotoBase64 = null;

  // --- Helpers ---
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveAll() {
    localStorage.setItem(KEYS.LOGS, JSON.stringify(logs));
    localStorage.setItem(KEYS.GOALS, JSON.stringify(goals));
    localStorage.setItem(KEYS.CUSTOM_FOODS, JSON.stringify(customFoods));
  }

  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftDateKey(dateKey, deltaDays) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return toDateKey(dt);
  }

  function formatDateLabel(dateKey) {
    const today = toDateKey(new Date());
    const yesterday = shiftDateKey(today, -1);
    const tomorrow = shiftDateKey(today, 1);
    if (dateKey === today) return 'Hoje';
    if (dateKey === yesterday) return 'Ontem';
    if (dateKey === tomorrow) return 'Amanhã';
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('pt-PT', {
      weekday: 'short',
      day: '2-digit',
      month: 'short'
    });
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function num(n, dec = 0) {
    const v = Number(n) || 0;
    return dec === 0 ? Math.round(v).toLocaleString('pt-PT') : v.toFixed(dec).replace('.', ',');
  }

  function toast(msg, type = 'default') {
    if (window.IronLogToast) window.IronLogToast(msg, type);
  }

  function beepSuccess() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1046;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // ignore
    }
    if (navigator.vibrate) navigator.vibrate(60);
  }

  function getDayEntries(dateKey = selectedDate) {
    return Array.isArray(logs[dateKey]) ? logs[dateKey] : [];
  }

  function computeTotals(entries) {
    return entries.reduce(
      (acc, e) => {
        acc.kcal += Number(e.kcal) || 0;
        acc.protein += Number(e.protein) || 0;
        acc.carbs += Number(e.carbs) || 0;
        acc.fat += Number(e.fat) || 0;
        return acc;
      },
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }

  function scaleFood(per100, grams) {
    const factor = (Number(grams) || 0) / 100;
    return {
      kcal: Math.round((Number(per100.kcal) || 0) * factor),
      protein: Number(((Number(per100.protein) || 0) * factor).toFixed(1)),
      carbs: Number(((Number(per100.carbs) || 0) * factor).toFixed(1)),
      fat: Number(((Number(per100.fat) || 0) * factor).toFixed(1))
    };
  }

  function cacheCustomFood(food) {
    if (!food || !food.name) return;
    const key = food.barcode ? `bc:${food.barcode}` : food.name.toLowerCase().trim();
    const existingIdx = customFoods.findIndex((f) =>
      food.barcode ? f.barcode === food.barcode : f.name.toLowerCase().trim() === key
    );
    const entry = {
      id: food.id || `cf-${Date.now()}`,
      barcode: food.barcode || '',
      name: food.name,
      brand: food.brand || 'Personalizado',
      kcal: Number(food.kcal) || 0,
      protein: Number(food.protein) || 0,
      carbs: Number(food.carbs) || 0,
      fat: Number(food.fat) || 0,
      defaultGrams: Number(food.defaultGrams) || 100
    };
    if (existingIdx >= 0) {
      customFoods[existingIdx] = entry;
    } else {
      customFoods.unshift(entry);
      if (customFoods.length > 80) customFoods.pop();
    }
    saveAll();
  }

  function addEntryToDay(mealId, foodPer100, grams) {
    const g = Math.max(1, Number(grams) || 100);
    const scaled = scaleFood(foodPer100, g);
    if (!Array.isArray(logs[selectedDate])) logs[selectedDate] = [];
    logs[selectedDate].push({
      id: `food-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      meal: mealId,
      name: foodPer100.name,
      brand: foodPer100.brand || '',
      grams: g,
      kcal: scaled.kcal,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fat: scaled.fat,
      per100: {
        kcal: Number(foodPer100.kcal) || 0,
        protein: Number(foodPer100.protein) || 0,
        carbs: Number(foodPer100.carbs) || 0,
        fat: Number(foodPer100.fat) || 0
      }
    });
    saveAll();
    render();
  }

  // --- Render Nutrition View ---
  function render() {
    const container = document.getElementById('nutritionContent');
    if (!container) return;

    const entries = getDayEntries(selectedDate);
    const totals = computeTotals(entries);
    const calPct = goals.calories > 0 ? Math.min(100, (totals.kcal / goals.calories) * 100) : 0;
    const calDiff = Math.round(goals.calories - totals.kcal);
    const overCal = calDiff < 0;

    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (calPct / 100) * circumference;

    const pPct = goals.protein > 0 ? Math.min(100, (totals.protein / goals.protein) * 100) : 0;
    const cPct = goals.carbs > 0 ? Math.min(100, (totals.carbs / goals.carbs) * 100) : 0;
    const fPct = goals.fat > 0 ? Math.min(100, (totals.fat / goals.fat) * 100) : 0;

    const mealsHtml = MEAL_CATEGORIES.map((meal) => {
      const mealEntries = entries.filter((e) => e.meal === meal.id);
      const mTot = computeTotals(mealEntries);

      const itemsHtml = mealEntries.length
        ? mealEntries
            .map(
              (item) => `
          <div class="meal-food-row">
            <div class="meal-food-info">
              <div class="meal-food-name">${esc(item.name)}</div>
              <div class="meal-food-meta">
                ${num(item.grams)}g · P ${num(item.protein, 1)}g · H ${num(item.carbs, 1)}g · G ${num(item.fat, 1)}g
              </div>
            </div>
            <div class="meal-food-right">
              <strong>${num(item.kcal)} kcal</strong>
              <button class="remove-set-btn delete-food-btn" data-id="${item.id}" title="Remover">&times;</button>
            </div>
          </div>
        `
            )
            .join('')
        : `<div class="meal-empty">Sem alimentos registados</div>`;

      return `
        <article class="card meal-card">
          <div class="meal-card-head">
            <div>
              <h3 class="meal-title"><span class="meal-icon-badge">${meal.icon}</span> ${esc(meal.label)}</h3>
              <div class="meal-sub">${num(mTot.kcal)} kcal · P ${num(mTot.protein, 0)}g · H ${num(mTot.carbs, 0)}g · G ${num(mTot.fat, 0)}g</div>
            </div>
            <div class="meal-head-btns">
              <button class="small-icon-btn open-scan-meal-btn" data-meal="${meal.id}" title="Scan câmara">📷</button>
              <button class="small-icon-btn primary-chip open-add-meal-btn" data-meal="${meal.id}">+ Adicionar</button>
            </div>
          </div>
          <div class="meal-items">${itemsHtml}</div>
        </article>
      `;
    }).join('');

    container.innerHTML = `
      <div class="date-nav-bar">
        <button class="icon-btn" id="nutriPrevDay" aria-label="Dia anterior">‹</button>
        <div class="date-nav-center">
          <strong>${esc(formatDateLabel(selectedDate))}</strong>
          <span>${selectedDate}</span>
        </div>
        <button class="icon-btn" id="nutriNextDay" aria-label="Dia seguinte">›</button>
      </div>

      <div class="card macro-dashboard">
        <div class="macro-ring-wrap">
          <svg class="macro-ring-svg" viewBox="0 0 128 128">
            <defs>
              <linearGradient id="calRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="${overCal ? '#ef4444' : '#3b82f6'}" />
                <stop offset="55%" stop-color="${overCal ? '#f97316' : '#06b6d4'}" />
                <stop offset="100%" stop-color="${overCal ? '#fb7185' : '#10b981'}" />
              </linearGradient>
            </defs>
            <circle cx="64" cy="64" r="${radius}" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="10.5" />
            <circle
              cx="64" cy="64" r="${radius}"
              fill="none"
              stroke="url(#calRingGrad)"
              stroke-width="10.5"
              stroke-linecap="round"
              stroke-dasharray="${circumference}"
              stroke-dashoffset="${strokeDashoffset}"
              transform="rotate(-90 64 64)"
              style="transition: stroke-dashoffset 0.45s cubic-bezier(0.16, 1, 0.3, 1);"
            />
          </svg>
          <div class="macro-ring-center">
            <strong>${num(totals.kcal)}</strong>
            <span>/ ${num(goals.calories)} kcal</span>
            <small class="${overCal ? 'text-danger' : 'text-success'}">
              ${overCal ? `+${num(Math.abs(calDiff))} acima` : `Faltam ${num(calDiff)}`}
            </small>
          </div>
        </div>

        <div class="macro-bars">
          <div class="macro-bar-item">
            <div class="macro-bar-top">
              <span class="macro-name"><i class="dot dot-protein"></i>Proteína</span>
              <span class="macro-vals"><strong>${num(totals.protein, 0)}g</strong> / ${num(goals.protein)}g</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill fill-protein" style="width:${pPct}%"></div>
            </div>
          </div>

          <div class="macro-bar-item">
            <div class="macro-bar-top">
              <span class="macro-name"><i class="dot dot-carbs"></i>Hidratos</span>
              <span class="macro-vals"><strong>${num(totals.carbs, 0)}g</strong> / ${num(goals.carbs)}g</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill fill-carbs" style="width:${cPct}%"></div>
            </div>
          </div>

          <div class="macro-bar-item">
            <div class="macro-bar-top">
              <span class="macro-name"><i class="dot dot-fat"></i>Gordura</span>
              <span class="macro-vals"><strong>${num(totals.fat, 0)}g</strong> / ${num(goals.fat)}g</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill fill-fat" style="width:${fPct}%"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="nutri-quick-actions">
        <button class="btn btn-primary" id="openScannerTopBtn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
            <circle cx="12" cy="13" r="4"/>
          </svg>
          Scan Câmara
        </button>
        <button class="btn btn-secondary" id="openAddFoodTopBtn">+ Alimento</button>
        <button class="btn btn-secondary" id="openMacroGoalsBtn" title="Editar metas">⚙ Metas</button>
      </div>

      <div class="nutri-secondary-row">
        <button class="link-btn" id="copyYesterdayBtn">↻ Copiar refeições do dia anterior</button>
      </div>

      <div class="meals-list">${mealsHtml}</div>
    `;

    // Wire nutrition events
    document.getElementById('nutriPrevDay').addEventListener('click', () => {
      selectedDate = shiftDateKey(selectedDate, -1);
      render();
    });
    document.getElementById('nutriNextDay').addEventListener('click', () => {
      selectedDate = shiftDateKey(selectedDate, 1);
      render();
    });
    document.getElementById('openScannerTopBtn').addEventListener('click', () => openScannerModal(activeMealId));
    document.getElementById('openAddFoodTopBtn').addEventListener('click', () => openFoodModal(activeMealId));
    document.getElementById('openMacroGoalsBtn').addEventListener('click', openGoalsModal);
    document.getElementById('copyYesterdayBtn').addEventListener('click', copyPreviousDay);

    container.querySelectorAll('.open-add-meal-btn').forEach((btn) => {
      btn.addEventListener('click', () => openFoodModal(btn.dataset.meal));
    });
    container.querySelectorAll('.open-scan-meal-btn').forEach((btn) => {
      btn.addEventListener('click', () => openScannerModal(btn.dataset.meal));
    });
    container.querySelectorAll('.delete-food-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        logs[selectedDate] = getDayEntries(selectedDate).filter((e) => e.id !== btn.dataset.id);
        saveAll();
        render();
      });
    });
  }

  function copyPreviousDay() {
    const prevKey = shiftDateKey(selectedDate, -1);
    const prevEntries = getDayEntries(prevKey);
    if (prevEntries.length === 0) {
      toast('Não existem refeições registadas no dia anterior.');
      return;
    }
    if (getDayEntries(selectedDate).length > 0 && !confirm('Adicionar as refeições do dia anterior ao dia atual?')) {
      return;
    }
    if (!Array.isArray(logs[selectedDate])) logs[selectedDate] = [];
    for (const item of prevEntries) {
      logs[selectedDate].push({
        ...JSON.parse(JSON.stringify(item)),
        id: `food-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      });
    }
    saveAll();
    render();
    toast('Refeições copiadas!', 'success');
  }

  // --- Food Picker Modal (Search + Manual + Portion Confirm) ---
  function openFoodModal(mealId, preselectedFood = null) {
    activeMealId = mealId || 'lunch';
    selectedFoodItem = preselectedFood;
    foodModalTab = 'search';
    onlineResults = [];
    document.getElementById('foodMealSelect').value = activeMealId;
    document.getElementById('foodSearchInput').value = '';
    document.getElementById('foodModal').classList.remove('hidden');
    updateFoodModalUI();
  }

  function closeFoodModal() {
    document.getElementById('foodModal').classList.add('hidden');
    selectedFoodItem = null;
  }

  function updateFoodModalUI() {
    const searchPane = document.getElementById('foodSearchPane');
    const manualPane = document.getElementById('foodManualPane');
    const confirmPane = document.getElementById('foodConfirmPane');
    const tabsBar = document.getElementById('foodModalTabs');

    if (selectedFoodItem) {
      tabsBar.classList.add('hidden');
      searchPane.classList.add('hidden');
      manualPane.classList.add('hidden');
      confirmPane.classList.remove('hidden');
      renderFoodConfirmPane();
      return;
    }

    tabsBar.classList.remove('hidden');
    confirmPane.classList.add('hidden');

    document.querySelectorAll('#foodModalTabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === foodModalTab);
    });

    if (foodModalTab === 'search') {
      searchPane.classList.remove('hidden');
      manualPane.classList.add('hidden');
      renderFoodSearchResults();
    } else {
      searchPane.classList.add('hidden');
      manualPane.classList.remove('hidden');
    }
  }

  function renderFoodSearchResults() {
    const q = (document.getElementById('foodSearchInput').value || '').trim().toLowerCase();
    const listEl = document.getElementById('foodSearchResults');

    const localPool = [...customFoods, ...COMMON_FOODS_PT];
    const filteredLocal = q
      ? localPool.filter(
          (f) => f.name.toLowerCase().includes(q) || (f.brand || '').toLowerCase().includes(q)
        )
      : localPool.slice(0, 18);

    const combined = [...filteredLocal, ...onlineResults];

    if (combined.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Sem resultados locais. Clica em <strong>Pesquisar Online (PT)</strong> ou cria manualmente.</div>`;
      return;
    }

    listEl.innerHTML = combined
      .map(
        (f, idx) => `
      <button type="button" class="food-result-item" data-idx="${idx}">
        <div class="food-result-main">
          <strong>${esc(f.name)}</strong>
          <span>${esc(f.brand || 'Base')} · 100g: P ${num(f.protein, 1)}g · H ${num(f.carbs, 1)}g · G ${num(f.fat, 1)}g</span>
        </div>
        <div class="food-result-kcal">${num(f.kcal)} kcal</div>
      </button>
    `
      )
      .join('');

    listEl.querySelectorAll('.food-result-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        selectedFoodItem = combined[idx];
        updateFoodModalUI();
      });
    });
  }

  async function searchOpenFoodFactsOnline() {
    const q = (document.getElementById('foodSearchInput').value || '').trim();
    if (q.length < 2) {
      toast('Escreve pelo menos 2 letras para pesquisar online.');
      return;
    }
    const btn = document.getElementById('searchOnlineFoodBtn');
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'A pesquisar...';

    try {
      const url = `https://pt.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
        q
      )}&search_simple=1&action=process&json=1&page_size=12&fields=code,product_name,brands,nutriments,serving_quantity`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Erro de rede');
      const data = await res.json();
      const products = Array.isArray(data.products) ? data.products : [];

      onlineResults = products
        .filter((p) => p.product_name && p.nutriments)
        .map((p) => parseOpenFoodFactsProduct(p))
        .filter((p) => p && (p.kcal > 0 || p.protein > 0 || p.carbs > 0 || p.fat > 0));

      if (onlineResults.length === 0) {
        toast('Nenhum produto encontrado no Open Food Facts PT.');
      }
      renderFoodSearchResults();
    } catch {
      toast('Não foi possível pesquisar online (verifica a ligação à internet).');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  function parseOpenFoodFactsProduct(product, fallbackBarcode = '') {
    if (!product) return null;
    const n = product.nutriments || {};
    let kcal = Number(n['energy-kcal_100g'] ?? n['energy-kcal']);
    if (!Number.isFinite(kcal) || kcal <= 0) {
      const kj = Number(n['energy-kj_100g'] ?? n['energy_100g']);
      kcal = Number.isFinite(kj) && kj > 0 ? Math.round(kj / 4.184) : 0;
    }
    const protein = Number(n.proteins_100g ?? n.proteins) || 0;
    const carbs = Number(n.carbohydrates_100g ?? n.carbohydrates) || 0;
    const fat = Number(n.fat_100g ?? n.fat) || 0;
    const servingG = Number(product.serving_quantity) || 100;

    return {
      id: `off-${product.code || fallbackBarcode || Date.now()}`,
      barcode: String(product.code || fallbackBarcode || ''),
      name: product.product_name || product.product_name_pt || 'Produto sem nome',
      brand: product.brands ? `${product.brands} (OFF)` : 'Open Food Facts',
      kcal: Math.round(kcal),
      protein: Number(protein.toFixed(1)),
      carbs: Number(carbs.toFixed(1)),
      fat: Number(fat.toFixed(1)),
      defaultGrams: servingG > 0 && servingG <= 1000 ? Math.round(servingG) : 100
    };
  }

  function renderFoodConfirmPane() {
    const f = selectedFoodItem;
    const gramsInput = document.getElementById('foodConfirmGrams');
    gramsInput.value = f.defaultGrams || 100;

    document.getElementById('foodConfirmName').textContent = f.name;
    document.getElementById('foodConfirmBrand').textContent = `${f.brand || 'Base'} · por 100g: ${num(
      f.kcal
    )} kcal`;

    function refreshPreview() {
      const g = Math.max(0, parseFloat(gramsInput.value) || 0);
      const s = scaleFood(f, g);
      document.getElementById('foodConfirmPreview').innerHTML = `
        <div class="mini-stat"><div class="mini-stat-label">Calorias</div><div class="mini-stat-value">${num(s.kcal)}</div></div>
        <div class="mini-stat"><div class="mini-stat-label">Proteína</div><div class="mini-stat-value text-protein">${num(s.protein, 1)}g</div></div>
        <div class="mini-stat"><div class="mini-stat-label">Hidratos</div><div class="mini-stat-value text-carbs">${num(s.carbs, 1)}g</div></div>
        <div class="mini-stat"><div class="mini-stat-label">Gordura</div><div class="mini-stat-value text-fat">${num(s.fat, 1)}g</div></div>
      `;
    }

    gramsInput.oninput = refreshPreview;
    document.querySelectorAll('#foodQuickGrams .timer-chip').forEach((chip) => {
      chip.onclick = () => {
        gramsInput.value = chip.dataset.g === 'serving' ? f.defaultGrams || 100 : chip.dataset.g;
        refreshPreview();
      };
    });

    refreshPreview();
  }

  // --- Camera Scanner Modal (Barcode + AI Photo) ---
  function openScannerModal(mealId) {
    activeMealId = mealId || 'lunch';
    scannerMode = 'barcode';
    aiDetectedFoods = [];
    pendingPhotoBase64 = null;
    document.getElementById('scannerMealSelect').value = activeMealId;
    document.getElementById('manualBarcodeInput').value = '';
    document.getElementById('scannerStatus').textContent = 'Aponta a câmara para o código de barras do produto.';
    document.getElementById('aiPhotoPreviewWrap').classList.add('hidden');
    document.getElementById('aiResultsContainer').innerHTML = '';
    document.getElementById('geminiApiKeyInput').value = localStorage.getItem(KEYS.GEMINI_KEY) || '';
    document.getElementById('scannerModal').classList.remove('hidden');
    switchScannerMode('barcode');
  }

  function closeScannerModal() {
    stopCameraScanner();
    document.getElementById('scannerModal').classList.add('hidden');
  }

  function switchScannerMode(mode) {
    scannerMode = mode;
    document.querySelectorAll('#scannerModeTabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    const barcodePane = document.getElementById('scannerBarcodePane');
    const photoPane = document.getElementById('scannerPhotoPane');

    if (mode === 'barcode') {
      barcodePane.classList.remove('hidden');
      photoPane.classList.add('hidden');
      startBarcodeCamera();
    } else {
      stopCameraScanner();
      barcodePane.classList.add('hidden');
      photoPane.classList.remove('hidden');
    }
  }

  function loadHtml5QrcodeLib() {
    if (window.Html5Qrcode) return Promise.resolve();
    if (html5QrScriptPromise) return html5QrScriptPromise;
    html5QrScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Falha ao carregar biblioteca de leitura de códigos.'));
      document.head.appendChild(s);
    });
    return html5QrScriptPromise;
  }

  async function startBarcodeCamera() {
    stopCameraScanner();
    const statusEl = document.getElementById('scannerStatus');
    const videoEl = document.getElementById('scannerVideo');
    const viewportEl = document.getElementById('scannerViewport');
    const html5Region = document.getElementById('html5QrRegion');

    if (!window.isSecureContext) {
      statusEl.innerHTML =
        '⚠️ A câmara ao vivo requer abrir a app em <strong>HTTPS</strong> ou <strong>localhost</strong>. Usa o botão <strong>Tirar Foto ao Código</strong> ou escreve o código EAN em baixo.';
      viewportEl.classList.add('hidden');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusEl.textContent = 'Câmara indisponível neste navegador. Usa a opção de foto ou código manual.';
      viewportEl.classList.add('hidden');
      return;
    }

    viewportEl.classList.remove('hidden');
    statusEl.textContent = 'A iniciar câmara traseira...';

    // Path 1: Native BarcodeDetector API (Chrome Android / Edge — super fast)
    if ('BarcodeDetector' in window) {
      try {
        html5Region.classList.add('hidden');
        videoEl.classList.remove('hidden');
        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128']
        });
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false
        });
        videoEl.srcObject = mediaStream;
        await videoEl.play();
        statusEl.textContent = 'Aponta a câmara para o código de barras...';

        const scanFrame = async () => {
          if (!mediaStream || isScanningBusy) return;
          try {
            if (videoEl.readyState === videoEl.HAVE_ENOUGH_DATA) {
              const codes = await detector.detect(videoEl);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                handleBarcodeDetected(codes[0].rawValue);
                return;
              }
            }
          } catch {
            // continue polling
          }
          barcodeLoopId = setTimeout(scanFrame, 220);
        };
        barcodeLoopId = setTimeout(scanFrame, 300);
        return;
      } catch (err) {
        stopCameraScanner();
        if (err && err.name === 'NotAllowedError') {
          statusEl.textContent = 'Permissão da câmara recusada. Permite o acesso ou digita o código EAN abaixo.';
          viewportEl.classList.add('hidden');
          return;
        }
      }
    }

    // Path 2: Fallback via html5-qrcode (iOS Safari / Firefox)
    try {
      videoEl.classList.add('hidden');
      html5Region.classList.remove('hidden');
      statusEl.textContent = 'A preparar leitor de códigos (compatível com iOS/Safari)...';
      await loadHtml5QrcodeLib();
      html5QrInstance = new window.Html5Qrcode('html5QrRegion');
      await html5QrInstance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 130 } },
        (decodedText) => handleBarcodeDetected(decodedText),
        () => {}
      );
      statusEl.textContent = 'Aponta a câmara para o código de barras...';
    } catch {
      viewportEl.classList.add('hidden');
      statusEl.textContent =
        'Não foi possível abrir a câmara ao vivo. Podes tirar uma foto do código ou digitá-lo manualmente abaixo.';
    }
  }

  function stopCameraScanner() {
    if (barcodeLoopId) {
      clearTimeout(barcodeLoopId);
      barcodeLoopId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    const videoEl = document.getElementById('scannerVideo');
    if (videoEl) videoEl.srcObject = null;

    if (html5QrInstance) {
      const inst = html5QrInstance;
      html5QrInstance = null;
      inst.stop().then(() => inst.clear()).catch(() => {});
    }
  }

  async function scanBarcodeFromImageFile(file) {
    if (!file) return;
    const statusEl = document.getElementById('scannerStatus');
    statusEl.textContent = 'A ler código de barras da foto...';

    // Try native BarcodeDetector on ImageBitmap first
    if ('BarcodeDetector' in window && window.createImageBitmap) {
      try {
        const bmp = await createImageBitmap(file);
        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128']
        });
        const codes = await detector.detect(bmp);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          handleBarcodeDetected(codes[0].rawValue);
          return;
        }
      } catch {
        // fall through to html5-qrcode
      }
    }

    try {
      await loadHtml5QrcodeLib();
      const tempId = 'html5QrFileScratch';
      let el = document.getElementById(tempId);
      if (!el) {
        el = document.createElement('div');
        el.id = tempId;
        el.style.display = 'none';
        document.body.appendChild(el);
      }
      const qr = new window.Html5Qrcode(tempId);
      const decoded = await qr.scanFile(file, false);
      qr.clear();
      handleBarcodeDetected(decoded);
    } catch {
      statusEl.textContent = 'Não consegui ler o código na foto. Tenta aproximar mais ou digita os números EAN.';
      toast('Código não detetado na foto.');
    }
  }

  async function handleBarcodeDetected(rawCode) {
    const code = String(rawCode || '').replace(/\D/g, '');
    if (!code || isScanningBusy) return;
    isScanningBusy = true;
    stopCameraScanner();
    beepSuccess();

    const statusEl = document.getElementById('scannerStatus');
    statusEl.textContent = `Código ${code} detetado! A procurar produto...`;

    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`);
      const data = await res.json();

      if (data && data.status === 1 && data.product) {
        const parsed = parseOpenFoodFactsProduct(data.product, code);
        cacheCustomFood(parsed);
        const targetMeal = document.getElementById('scannerMealSelect').value || activeMealId;
        closeScannerModal();
        openFoodModal(targetMeal, parsed);
        toast(`Encontrado: ${parsed.name}`, 'success');
      } else {
        statusEl.textContent = `Produto (${code}) não encontrado no Open Food Facts. Podes adicioná-lo manualmente.`;
        toast('Produto não encontrado na base de dados.');
      }
    } catch {
      statusEl.textContent = 'Erro de rede ao consultar o Open Food Facts.';
      toast('Sem ligação à internet para consultar o código.');
    } finally {
      isScanningBusy = false;
    }
  }

  // --- AI Photo Analysis (Optional Gemini Interactions API) ---
  function compressImageToBase64(file, maxDim = 1024) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          resolve({ dataUrl, base64: dataUrl.split(',')[1] });
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function analyzePhotoWithGemini() {
    const apiKey = (document.getElementById('geminiApiKeyInput').value || '').trim();
    if (!apiKey) {
      toast('Cola primeiro a tua chave Gemini API para analisar fotos com IA.');
      return;
    }
    if (!pendingPhotoBase64) {
      toast('Tira ou escolhe primeiro uma foto do prato ou rótulo.');
      return;
    }

    localStorage.setItem(KEYS.GEMINI_KEY, apiKey);
    const btn = document.getElementById('analyzeAiPhotoBtn');
    const resultsEl = document.getElementById('aiResultsContainer');
    btn.disabled = true;
    btn.textContent = 'A analisar foto...';
    resultsEl.innerHTML = `<div class="empty-state">A identificar alimentos e estimar macros...</div>`;

    try {
      const body = {
        model: 'gemini-4-hydrogen',
        store: false,
        input: [
          {
            type: 'text',
            text:
              'Analisa esta foto (pode ser um prato de comida ou uma tabela nutricional de embalagem). ' +
              'Identifica cada alimento visível em Português de Portugal e estima a quantidade em gramas (grams) e os macros TOTAIS dessa porção (kcal, protein, carbs, fat). ' +
              'Se for uma tabela nutricional, lê os valores exatos da porção indicada (ou por 100g).'
          },
          {
            type: 'image',
            data: pendingPhotoBase64,
            mime_type: 'image/jpeg'
          }
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    grams: { type: 'number' },
                    kcal: { type: 'number' },
                    protein: { type: 'number' },
                    carbs: { type: 'number' },
                    fat: { type: 'number' }
                  },
                  required: ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat']
                }
              }
            },
            required: ['items']
          }
        }
      };

      const res = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `Erro HTTP ${res.status}`);
      }

      const data = await res.json();
      let textOut = '';
      if (Array.isArray(data.steps)) {
        for (const step of data.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const part of step.content) {
              if (part.type === 'text' && part.text) textOut += part.text;
            }
          }
        }
      }
      const parsed = JSON.parse(textOut);
      aiDetectedFoods = Array.isArray(parsed.items) ? parsed.items : [];

      if (aiDetectedFoods.length === 0) {
        resultsEl.innerHTML = `<div class="empty-state">Não foram identificados alimentos na foto.</div>`;
      } else {
        renderAiResults();
      }
    } catch (err) {
      resultsEl.innerHTML = `<div class="empty-state">Erro na análise IA: ${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ Analisar Foto com IA';
    }
  }

  function renderAiResults() {
    const resultsEl = document.getElementById('aiResultsContainer');
    resultsEl.innerHTML = `
      <div class="ai-results-list">
        ${aiDetectedFoods
          .map(
            (item, i) => `
          <label class="ai-food-check-row">
            <input type="checkbox" class="ai-item-cb" data-idx="${i}" checked />
            <div>
              <strong>${esc(item.name)}</strong> (${num(item.grams)}g)
              <div class="meal-food-meta">${num(item.kcal)} kcal · P ${num(item.protein, 1)}g · H ${num(item.carbs, 1)}g · G ${num(item.fat, 1)}g</div>
            </div>
          </label>
        `
          )
          .join('')}
      </div>
      <button type="button" class="btn btn-primary" id="confirmAiFoodsBtn" style="width:100%;margin-top:10px;">
        Adicionar Selecionados à Refeição
      </button>
    `;

    document.getElementById('confirmAiFoodsBtn').addEventListener('click', () => {
      const mealId = document.getElementById('scannerMealSelect').value || activeMealId;
      let added = 0;
      resultsEl.querySelectorAll('.ai-item-cb:checked').forEach((cb) => {
        const item = aiDetectedFoods[Number(cb.dataset.idx)];
        if (!item) return;
        const g = Math.max(1, Number(item.grams) || 100);
        const factor = 100 / g;
        addEntryToDay(
          mealId,
          {
            name: item.name,
            brand: 'Scan IA',
            kcal: (Number(item.kcal) || 0) * factor,
            protein: (Number(item.protein) || 0) * factor,
            carbs: (Number(item.carbs) || 0) * factor,
            fat: (Number(item.fat) || 0) * factor
          },
          g
        );
        added += 1;
      });
      if (added > 0) {
        closeScannerModal();
        toast(`${added} alimento(s) adicionado(s)!`, 'success');
      }
    });
  }

  // --- Macro Goals Modal ---
  function openGoalsModal() {
    document.getElementById('goalCaloriesInput').value = goals.calories;
    document.getElementById('goalProteinInput').value = goals.protein;
    document.getElementById('goalCarbsInput').value = goals.carbs;
    document.getElementById('goalFatInput').value = goals.fat;

    const latestW = window.IronLogWeight?.getLatestWeight?.();
    const calcWeightInput = document.getElementById('calcWeightInput');
    if (latestW && !calcWeightInput.value) calcWeightInput.value = latestW;

    document.getElementById('macroGoalsModal').classList.remove('hidden');
  }

  function closeGoalsModal() {
    document.getElementById('macroGoalsModal').classList.add('hidden');
  }

  function autoCalculateMacros() {
    const w = parseFloat(String(document.getElementById('calcWeightInput').value).replace(',', '.'));
    if (!w || w < 30 || w > 250) {
      toast('Indica um peso corporal válido (em kg).');
      return;
    }
    const mode = document.getElementById('calcGoalMode').value;
    // Estimativa prática para quem treina 4-5x/sem: manutenção ~33 kcal/kg
    let kcal = Math.round(w * 33);
    if (mode === 'bulk') kcal = Math.round(kcal * 1.12);
    if (mode === 'cut') kcal = Math.round(kcal * 0.84);

    const protein = Math.round(w * 2.0);
    const fat = Math.round(w * 0.85);
    const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));

    document.getElementById('goalCaloriesInput').value = kcal;
    document.getElementById('goalProteinInput').value = protein;
    document.getElementById('goalCarbsInput').value = carbs;
    document.getElementById('goalFatInput').value = fat;
    toast('Metas calculadas! Clica em Guardar para aplicar.', 'success');
  }

  // --- Bind Modal Events Once ---
  function init() {
    // Food Modal
    document.getElementById('closeFoodModal').addEventListener('click', closeFoodModal);
    document.getElementById('foodModal').addEventListener('click', (e) => {
      if (e.target.id === 'foodModal') closeFoodModal();
    });
    document.querySelectorAll('#foodModalTabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        foodModalTab = btn.dataset.tab;
        updateFoodModalUI();
      });
    });
    document.getElementById('foodSearchInput').addEventListener('input', () => {
      onlineResults = [];
      renderFoodSearchResults();
    });
    document.getElementById('searchOnlineFoodBtn').addEventListener('click', searchOpenFoodFactsOnline);
    document.getElementById('foodConfirmBackBtn').addEventListener('click', () => {
      selectedFoodItem = null;
      updateFoodModalUI();
    });
    document.getElementById('foodConfirmAddBtn').addEventListener('click', () => {
      if (!selectedFoodItem) return;
      const grams = Math.max(1, parseFloat(document.getElementById('foodConfirmGrams').value) || 100);
      const mealId = document.getElementById('foodMealSelect').value || activeMealId;
      addEntryToDay(mealId, selectedFoodItem, grams);
      closeFoodModal();
      toast(`${selectedFoodItem.name} adicionado!`, 'success');
    });

    document.getElementById('manualFoodForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('manFoodName').value.trim();
      const grams = Math.max(1, parseFloat(document.getElementById('manFoodGrams').value) || 100);
      const kcal = parseFloat(document.getElementById('manFoodKcal').value) || 0;
      const protein = parseFloat(document.getElementById('manFoodProtein').value) || 0;
      const carbs = parseFloat(document.getElementById('manFoodCarbs').value) || 0;
      const fat = parseFloat(document.getElementById('manFoodFat').value) || 0;
      const per100Mode = document.getElementById('manFoodPer100').checked;

      const factor = per100Mode ? 1 : 100 / grams;
      const foodPer100 = {
        name,
        brand: 'Manual',
        kcal: Number((kcal * factor).toFixed(1)),
        protein: Number((protein * factor).toFixed(1)),
        carbs: Number((carbs * factor).toFixed(1)),
        fat: Number((fat * factor).toFixed(1)),
        defaultGrams: grams
      };

      cacheCustomFood(foodPer100);
      const mealId = document.getElementById('foodMealSelect').value || activeMealId;
      addEntryToDay(mealId, foodPer100, grams);
      e.target.reset();
      document.getElementById('manFoodGrams').value = '100';
      closeFoodModal();
      toast(`${name} adicionado e guardado!`, 'success');
    });

    // Scanner Modal
    document.getElementById('closeScannerModal').addEventListener('click', closeScannerModal);
    document.getElementById('scannerModal').addEventListener('click', (e) => {
      if (e.target.id === 'scannerModal') closeScannerModal();
    });
    document.querySelectorAll('#scannerModeTabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchScannerMode(btn.dataset.mode));
    });
    document.getElementById('manualBarcodeBtn').addEventListener('click', () => {
      const code = document.getElementById('manualBarcodeInput').value.trim();
      if (!code) {
        toast('Escreve um código de barras (ex.: 5601012011509).');
        return;
      }
      handleBarcodeDetected(code);
    });
    document.getElementById('barcodePhotoInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) scanBarcodeFromImageFile(file);
      e.target.value = '';
    });
    document.getElementById('aiFoodPhotoInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const { dataUrl, base64 } = await compressImageToBase64(file);
        pendingPhotoBase64 = base64;
        document.getElementById('aiPhotoPreviewImg').src = dataUrl;
        document.getElementById('aiPhotoPreviewWrap').classList.remove('hidden');
        document.getElementById('aiResultsContainer').innerHTML = '';
      } catch {
        toast('Erro ao carregar a imagem.');
      }
      e.target.value = '';
    });
    document.getElementById('analyzeAiPhotoBtn').addEventListener('click', analyzePhotoWithGemini);

    // Goals Modal
    document.getElementById('closeMacroGoalsModal').addEventListener('click', closeGoalsModal);
    document.getElementById('cancelMacroGoalsBtn').addEventListener('click', closeGoalsModal);
    document.getElementById('macroGoalsModal').addEventListener('click', (e) => {
      if (e.target.id === 'macroGoalsModal') closeGoalsModal();
    });
    document.getElementById('autoCalcMacrosBtn').addEventListener('click', autoCalculateMacros);
    document.getElementById('macroGoalsForm').addEventListener('submit', (e) => {
      e.preventDefault();
      goals = {
        calories: Math.max(800, parseInt(document.getElementById('goalCaloriesInput').value, 10) || 2600),
        protein: Math.max(20, parseInt(document.getElementById('goalProteinInput').value, 10) || 165),
        carbs: Math.max(20, parseInt(document.getElementById('goalCarbsInput').value, 10) || 315),
        fat: Math.max(15, parseInt(document.getElementById('goalFatInput').value, 10) || 75)
      };
      saveAll();
      closeGoalsModal();
      render();
      toast('Metas de macros guardadas!', 'success');
    });
  }

  window.IronLogNutrition = {
    init,
    render,
    exportState: () => ({ nutritionLogs: logs, nutritionGoals: goals, customFoods }),
    importState: (parsed) => {
      if (parsed.nutritionLogs && typeof parsed.nutritionLogs === 'object') logs = parsed.nutritionLogs;
      if (parsed.nutritionGoals && typeof parsed.nutritionGoals === 'object') goals = parsed.nutritionGoals;
      if (Array.isArray(parsed.customFoods)) customFoods = parsed.customFoods;
      saveAll();
    },
    clearLogs: () => {
      logs = {};
      saveAll();
    }
  };
})();
