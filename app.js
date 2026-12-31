// Главный контроллер приложения «Уютный Дневник Чтения»
(() => {
  const MONTHS_RU = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ];

  let state = DiaryStorage.loadState();
  let currentLibraryMode = 'year_shelf'; // 'year_shelf' | 'month_shelf' | 'wishlist' | 'archive' | 'all'
  let currentLibraryTab = 'all';

  // Состояние редактора книги + стек Undo
  let editorDraft = null;
  let editorInitialSnapshot = '';
  let editorUndoStack = [];
  let isNewBook = false;

  // ==================== УТИЛИТЫ ====================
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getMoscowNow() {
    // Получаем точное время в Europe/Moscow (UTC+3), независимо от часового пояса устройства
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false
    }).formatToParts(now);

    const map = {};
    parts.forEach(p => { map[p.type] = Number(p.value); });
    return {
      year: map.year,
      month: map.month, // 1..12
      day: map.day,
      hour: map.hour === 24 ? 0 : map.hour,
      minute: map.minute,
      second: map.second
    };
  }

  function getSeasonByMonth(month1to12) {
    if (month1to12 === 12 || month1to12 <= 2) return 'winter';
    if (month1to12 >= 3 && month1to12 <= 5) return 'spring';
    if (month1to12 >= 6 && month1to12 <= 8) return 'summer';
    return 'autumn';
  }

  function formatDurationMin(totalMin) {
    const m = Math.max(0, Number(totalMin) || 0);
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return `${h} ч ${rem} мин`;
  }

  // ==================== СИНХРОНИЗАЦИЯ И СОХРАНЕНИЕ ====================
  function updateSyncBadge(text, isSynced) {
    const badge = document.getElementById('sync-badge');
    badge.textContent = text;
    badge.classList.toggle('synced', !!isSynced);
  }

  async function saveStateAndSync() {
    DiaryStorage.saveLocal(state);
    renderRoom();

    const { supabaseUrl, supabaseKey, roomCode } = state.settings;
    if (supabaseUrl && supabaseKey && roomCode) {
      updateSyncBadge('Синхронизация...', false);
      try {
        await DiaryStorage.pushToSupabase(state);
        updateSyncBadge('Синхронизировано', true);
      } catch (err) {
        console.warn('Sync push error:', err);
        updateSyncBadge('Офлайн (локально)', false);
      }
    } else {
      updateSyncBadge('Локально', false);
    }
  }

  async function runAutoPull(silent = true) {
    const { supabaseUrl, supabaseKey, roomCode } = state.settings;
    if (!supabaseUrl || !supabaseKey || !roomCode) {
      updateSyncBadge('Локально', false);
      return;
    }

    try {
      const res = await DiaryStorage.pullFromSupabase(state);
      if (res.ok) {
        if (res.merged) {
          renderRoom();
          if (!silent) showToast('Библиотека обновлена с другого устройства');
        } else if (res.remoteEmpty && state.books.length) {
          await DiaryStorage.pushToSupabase(state);
        }
        updateSyncBadge('Синхронизировано', true);
      }
    } catch (err) {
      console.warn('Sync pull error:', err);
      updateSyncBadge('Офлайн (локально)', false);
      if (!silent) showToast('Не удалось подключиться к облаку');
    }
  }

  // ==================== КОМНАТА: ЧАСЫ, СЕЗОН, ВЕЧЕР, ШКАФ, КАЛЕНДАРЬ ====================
  function updateClockAndEnvironment() {
    const msk = getMoscowNow();

    // Часы (неинтерактивные, просто показывают время; стрелки по текущему МСК времени)
    const hourDeg = ((msk.hour % 12) + msk.minute / 60) * 30;
    const minDeg = msk.minute * 6;
    document.getElementById('clock-hour-hand').style.transform = `rotate(${hourDeg}deg)`;
    document.getElementById('clock-minute-hand').style.transform = `rotate(${minDeg}deg)`;
    document.getElementById('clock-digital-hint').textContent =
      `${String(msk.hour).padStart(2, '0')}:${String(msk.minute).padStart(2, '0')} МСК`;

    // После 20:00 по МСК (или при тестовом переключателе) включаем вечернее освещение
    const isEvening = state.settings.forceEvening || msk.hour >= 20 || msk.hour < 6;
    document.body.classList.toggle('theme-evening', isEvening);
    document.body.classList.toggle('theme-day', !isEvening);
    document.body.classList.toggle('eink-mode', !!state.settings.einkMode);

    // Окно по сезону
    const winEl = document.getElementById('room-window');
    winEl.classList.remove('season-winter', 'season-spring', 'season-summer', 'season-autumn');
    const season = getSeasonByMonth(msk.month);
    winEl.classList.add(`season-${season}`);

    // Лёгкие сезонные частицы в окне (снежинки зимой, листочки осенью)
    const particlesEl = winEl.querySelector('.season-particles');
    if (particlesEl) {
      if (season === 'winter') {
        particlesEl.innerHTML = [
          [32, 30], [74, 52], [118, 28], [164, 48], [192, 74], [52, 92], [140, 86]
        ].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#FFFFFF" opacity="0.85" />`).join('');
      } else if (season === 'autumn') {
        particlesEl.innerHTML = [
          [40, 46], [96, 62], [156, 38], [184, 70]
        ].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="3" ry="1.8" fill="#E38748" opacity="0.85" />`).join('');
      } else if (season === 'spring') {
        particlesEl.innerHTML = [
          [48, 42], [112, 54], [168, 40]
        ].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5" fill="#FAD2DB" opacity="0.9" />`).join('');
      } else {
        particlesEl.innerHTML = '';
      }
    }
  }

  function renderCalendarInRoom() {
    const msk = getMoscowNow();
    const year = msk.year;
    const monthIdx = msk.month - 1;

    document.getElementById('cal-month-name').textContent = MONTHS_RU[monthIdx];

    // Дни месяца, в которые была дочитана книга -> лапки
    const pawDays = new Set();
    state.books.forEach(b => {
      if (b.status === 'read' && b.finishedAt) {
        const d = new Date(b.finishedAt);
        if (d.getFullYear() === year && d.getMonth() === monthIdx) {
          pawDays.add(d.getDate());
        }
      }
    });

    const firstDay = new Date(year, monthIdx, 1).getDay(); // 0=Вс .. 6=Сб
    const startOffset = firstDay === 0 ? 6 : firstDay - 1; // Пн=0
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

    const grid = document.getElementById('cal-days-grid');
    let html = '';
    for (let i = 0; i < startOffset; i++) {
      html += '<span class="cal-day"></span>';
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const classes = ['cal-day'];
      if (d === msk.day) classes.push('today');
      if (pawDays.has(d)) classes.push('has-paw');
      html += `<span class="${classes.join(' ')}">${d}</span>`;
    }
    grid.innerHTML = html;
  }

  function renderBookcaseInRoom() {
    const currentYear = getMoscowNow().year;
    // В верхних полках шкафа — прочитанные книги текущего года (до 150 книг, слева направо по 50 на полку)
    const yearReadBooks = state.books
      .filter(b => b.status === 'read' && DiaryCharts.getBookYear(b) === currentYear)
      .slice(0, 150);

    const rows = [
      document.getElementById('shelf-row-0'),
      document.getElementById('shelf-row-1'),
      document.getElementById('shelf-row-2')
    ];
    rows.forEach(r => { r.innerHTML = ''; });

    yearReadBooks.forEach((book, index) => {
      const rowIndex = Math.min(2, Math.floor(index / 50));
      const spine = document.createElement('div');
      spine.className = 'spine-book';
      const st = book.spine || DiaryStorage.randomSpineStyle();
      // Если книг на полке много (>25), слегка ужимаем ширину, чтобы влезли все 50
      const w = yearReadBooks.length > 75 ? Math.max(4, Math.min(st.width, 6)) : st.width;
      spine.style.width = `${w}px`;
      spine.style.height = `${st.heightPct}%`;
      spine.style.backgroundColor = st.color;
      spine.title = book.title;
      rows[rowIndex].appendChild(spine);
    });
  }

  function renderMonthShelfInRoom() {
    const msk = getMoscowNow();
    const monthBooks = state.books.filter(b => {
      if (b.status === 'wishlist') return false;
      const dStr = b.finishedAt || b.startedAt || b.addedAt;
      if (!dStr) return false;
      const d = new Date(dStr);
      return d.getFullYear() === msk.year && (d.getMonth() + 1) === msk.month;
    }).slice(0, 14);

    const container = document.getElementById('month-shelf-books');
    container.innerHTML = monthBooks.map(b => {
      const st = b.spine || DiaryStorage.randomSpineStyle();
      return `<div class="month-shelf-spine" style="background:${st.color};height:${Math.round(st.heightPct * 0.54)}px" title="${escapeHtml(b.title)}"></div>`;
    }).join('');
  }

  function renderArmchairAndBasket() {
    const readingTextBooks = state.books.filter(b => b.status === 'reading' && b.format !== 'audiobook');
    const readingAudioBooks = state.books.filter(b => b.status === 'reading' && b.format === 'audiobook');
    const wishlistCount = state.books.filter(b => b.status === 'wishlist').length;

    const bookBadge = document.getElementById('chair-book-label');
    if (readingTextBooks.length) {
      bookBadge.textContent = readingTextBooks.length > 1 ? `${readingTextBooks.length} кн.` : 'Читаю';
      bookBadge.classList.remove('hidden');
    } else {
      bookBadge.classList.add('hidden');
    }

    const audioBadge = document.getElementById('chair-audio-label');
    if (readingAudioBooks.length) {
      audioBadge.textContent = readingAudioBooks.length > 1 ? `${readingAudioBooks.length} аудио` : 'Аудио';
      audioBadge.classList.remove('hidden');
    } else {
      audioBadge.classList.add('hidden');
    }

    const basketBadge = document.getElementById('basket-count-badge');
    if (wishlistCount > 0) {
      basketBadge.textContent = wishlistCount;
      basketBadge.classList.remove('hidden');
    } else {
      basketBadge.classList.add('hidden');
    }
  }

  function renderRoom() {
    updateClockAndEnvironment();
    renderCalendarInRoom();
    renderBookcaseInRoom();
    renderMonthShelfInRoom();
    renderArmchairAndBasket();
  }

  // ==================== БИБЛИОТЕКА / ШКАФ / ПОЛКА МЕСЯЦА / АРХИВ / ВИШЛИСТ ====================
  function openLibrary(mode, initialTab) {
    currentLibraryMode = mode;
    const modal = document.getElementById('library-modal');
    const titleEl = document.getElementById('library-title');
    const tabsEl = document.getElementById('library-tabs');
    const spotlightEl = document.getElementById('library-reading-spotlight');

    // Обновляем список жанров в фильтре
    const genreSelect = document.getElementById('lib-filter-genre');
    const prevGenre = genreSelect.value;
    genreSelect.innerHTML = '<option value="">Все жанры</option>' +
      state.genres.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
    genreSelect.value = prevGenre;

    if (mode === 'year_shelf') {
      titleEl.textContent = 'Мой книжный шкаф';
      tabsEl.classList.remove('hidden');
      spotlightEl.classList.remove('hidden');
      // В книжном шкафу текущего года — вкладки Читаю, Прочитано, Вишлист, Серии + Все (кроме брошенных)
      currentLibraryTab = initialTab || 'all';
    } else if (mode === 'month_shelf') {
      titleEl.textContent = `Книги за ${MONTHS_RU[getMoscowNow().month - 1].toLowerCase()}`;
      tabsEl.classList.add('hidden');
      spotlightEl.classList.add('hidden');
      currentLibraryTab = 'all';
    } else if (mode === 'wishlist') {
      titleEl.textContent = 'Корзинка: Хочу прочитать';
      tabsEl.classList.add('hidden');
      spotlightEl.classList.add('hidden');
      currentLibraryTab = 'wishlist';
    } else if (mode === 'archive') {
      titleEl.textContent = 'Архив (прошлые годы и брошенные)';
      tabsEl.classList.add('hidden');
      spotlightEl.classList.add('hidden');
      currentLibraryTab = 'archive';
    } else {
      titleEl.textContent = 'Мои книги';
      tabsEl.classList.remove('hidden');
      spotlightEl.classList.remove('hidden');
      currentLibraryTab = initialTab || 'all';
    }

    renderLibraryContent();
    modal.classList.remove('hidden');
  }

  function getFilteredBooksForLibrary() {
    const msk = getMoscowNow();
    const q = document.getElementById('lib-search-input').value.trim().toLowerCase();
    const sortBy = document.getElementById('lib-filter-sort').value;
    const genreFilter = document.getElementById('lib-filter-genre').value;
    const ratingFilter = document.getElementById('lib-filter-rating').value;
    const typeFilter = document.getElementById('lib-filter-type').value;

    let list = [...state.books];

    // Ограничение по режиму входа из комнаты
    if (currentLibraryMode === 'year_shelf') {
      // Все книги текущего года, кроме брошенных
      list = list.filter(b => {
        if (b.status === 'dropped') return false;
        if (b.status === 'wishlist' || b.status === 'reading') return true;
        return DiaryCharts.getBookYear(b) === msk.year;
      });
    } else if (currentLibraryMode === 'month_shelf') {
      // ВСЕ книги этого месяца: читаемые, прочитанные и брошенные
      list = list.filter(b => {
        if (b.status === 'wishlist') return false;
        const dStr = b.finishedAt || b.startedAt || b.addedAt;
        if (!dStr) return false;
        const d = new Date(dStr);
        return d.getFullYear() === msk.year && (d.getMonth() + 1) === msk.month;
      });
    } else if (currentLibraryMode === 'wishlist') {
      list = list.filter(b => b.status === 'wishlist');
    } else if (currentLibraryMode === 'archive') {
      list = list.filter(b => b.status === 'dropped' || (b.status === 'read' && DiaryCharts.getBookYear(b) < msk.year));
    }

    // Фильтр по вкладке
    if (currentLibraryTab === 'reading') list = list.filter(b => b.status === 'reading');
    else if (currentLibraryTab === 'read') list = list.filter(b => b.status === 'read');
    else if (currentLibraryTab === 'wishlist') list = list.filter(b => b.status === 'wishlist');
    else if (currentLibraryTab === 'dropped') list = list.filter(b => b.status === 'dropped');
    else if (currentLibraryTab === 'series') list = list.filter(b => (b.seriesName || '').trim() !== '');

    // Поиск
    if (q) {
      list = list.filter(b =>
        (b.title || '').toLowerCase().includes(q) ||
        (b.author || '').toLowerCase().includes(q) ||
        (b.seriesName || '').toLowerCase().includes(q)
      );
    }

    if (genreFilter) {
      list = list.filter(b => (b.genres || []).includes(genreFilter));
    }
    if (ratingFilter !== '') {
      list = list.filter(b => Number(b.rating) === Number(ratingFilter));
    }
    if (typeFilter) {
      list = list.filter(b => b.format === typeFilter);
    }

    // Сортировка
    list.sort((a, b) => {
      if (sortBy === 'date_asc') return new Date(a.addedAt) - new Date(b.addedAt);
      if (sortBy === 'rating_desc') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'author_asc') return (a.author || '').localeCompare(b.author || '', 'ru');
      return new Date(b.addedAt) - new Date(a.addedAt);
    });

    return list;
  }

  function renderBookTileHTML(book) {
    const stars = book.rating > 0 ? '★'.repeat(book.rating) + '☆'.repeat(5 - book.rating) : '';
    const isSquare = book.format === 'audiobook';
    const formatIcon = book.format === 'audiobook' ? '🎧' : (book.format === 'ebook' ? '📱' : '📖');
    return `
      <div class="book-tile" data-book-id="${book.id}">
        <div class="book-tile-stars">${stars}</div>
        <div class="book-tile-cover-wrap ${isSquare ? 'square' : ''}">
          ${book.coverUrl
            ? `<img src="${escapeHtml(book.coverUrl)}" alt="${escapeHtml(book.title)}" loading="lazy" />`
            : `<div class="book-tile-fallback">${escapeHtml(book.title)}</div>`}
          <span class="book-tile-badge">${formatIcon}</span>
        </div>
        <div class="book-tile-title">${escapeHtml(book.title)}</div>
      </div>
    `;
  }

  function renderLibraryContent() {
    // Обновляем активную вкладку
    document.querySelectorAll('#library-tabs .pill-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === currentLibraryTab);
      // В режиме шкафа текущего года прячем вкладку «Брошенные», т.к. по ТЗ в шкафу все книги года кроме брошенных
      if (btn.dataset.tab === 'dropped') {
        btn.classList.toggle('hidden', currentLibraryMode === 'year_shelf');
      }
    });

    // Spotlight карточка "Читаю сейчас"
    const spotlightEl = document.getElementById('library-reading-spotlight');
    const readingBooks = state.books.filter(b => b.status === 'reading');
    if ((currentLibraryMode === 'year_shelf' || currentLibraryMode === 'all') && readingBooks.length) {
      spotlightEl.innerHTML = readingBooks.map(b => {
        let pct = 0;
        let progressText = '';
        if (b.format === 'audiobook') {
          pct = b.audioDurationMin ? Math.min(100, Math.round((b.audioListenedMin / b.audioDurationMin) * 100)) : 0;
          const leftMin = Math.max(0, (b.audioDurationMin || 0) - (b.audioListenedMin || 0));
          progressText = b.audioDurationMin ? `осталось ~${formatDurationMin(leftMin)}` : 'Аудиокнига';
        } else {
          pct = b.pagesTotal ? Math.min(100, Math.round((b.pagesRead / b.pagesTotal) * 100)) : 0;
          progressText = b.pagesTotal ? `${b.pagesRead} из ${b.pagesTotal} стр.` : 'В процессе чтения';
        }
        return `
          <div class="spotlight-card" data-book-id="${b.id}">
            ${b.coverUrl
              ? `<img class="spotlight-cover ${b.format === 'audiobook' ? 'square' : ''}" src="${escapeHtml(b.coverUrl)}" alt="" />`
              : `<div class="spotlight-cover ${b.format === 'audiobook' ? 'square' : ''}" style="display:flex;align-items:center;justify-content:center;padding:6px;font-size:11px;text-align:center;font-weight:700">${escapeHtml(b.title)}</div>`}
            <div class="spotlight-info">
              <div class="spotlight-eyebrow">${b.format === 'audiobook' ? '🎧 СЛУШАЮ СЕЙЧАС' : '📖 ЧИТАЮ СЕЙЧАС'}</div>
              <div class="spotlight-title">${escapeHtml(b.title)}</div>
              <div class="spotlight-author">${escapeHtml(b.author || 'Автор не указан')}</div>
              <div class="mood-pill-row">
                ${(b.moods || []).slice(0, 3).map(m => `<span class="mood-pill">${escapeHtml(m)}</span>`).join('')}
              </div>
              <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
              <div class="progress-caption">${progressText}</div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      spotlightEl.innerHTML = '';
    }

    const filtered = getFilteredBooksForLibrary();
    document.getElementById('library-counter').textContent = `${filtered.length} книг(и)`;

    const container = document.getElementById('library-shelves-container');

    if (currentLibraryTab === 'series') {
      // Группируем по сериям
      const seriesMap = {};
      filtered.forEach(b => {
        const sName = (b.seriesName || '').trim();
        if (!sName) return;
        if (!seriesMap[sName]) seriesMap[sName] = [];
        seriesMap[sName].push(b);
      });
      const seriesNames = Object.keys(seriesMap).sort((a, b) => a.localeCompare(b, 'ru'));
      if (!seriesNames.length) {
        container.innerHTML = '<p class="chart-hint">Пока нет книг с указанной серией. Укажите серию и номер в карточке книги!</p>';
      } else {
        container.innerHTML = seriesNames.map(sName => {
          const items = seriesMap[sName].sort((a, b) => (parseFloat(a.seriesNumber) || 999) - (parseFloat(b.seriesNumber) || 999));
          return `
            <div class="series-card">
              <div class="series-header">
                <span class="series-title">📚 ${escapeHtml(sName)}</span>
                <span class="chart-hint">${items.length} кн.</span>
              </div>
              <div class="shelf-books-row">
                ${items.map(b => {
                  const numBadge = b.seriesNumber ? `#${escapeHtml(b.seriesNumber)} ` : '';
                  return renderBookTileHTML({ ...b, title: numBadge + b.title });
                }).join('')}
              </div>
              <div class="shelf-plank"></div>
            </div>
          `;
        }).join('');
      }
    } else if (!filtered.length) {
      container.innerHTML = '<p class="chart-hint">Здесь пока пусто. Нажмите «+», чтобы добавить книгу.</p>';
    } else {
      // Разбиваем на деревянные полки по 6 книг для уюта
      const chunkSize = 6;
      let html = '';
      for (let i = 0; i < filtered.length; i += chunkSize) {
        const chunk = filtered.slice(i, i + chunkSize);
        html += `
          <div class="shelf-block">
            <div class="shelf-books-row">${chunk.map(renderBookTileHTML).join('')}</div>
            <div class="shelf-plank"></div>
          </div>
        `;
      }
      container.innerHTML = html;
    }

    // Клики на карточки книг
    container.querySelectorAll('.book-tile').forEach(tile => {
      tile.addEventListener('click', () => openBookEditor(tile.dataset.bookId));
    });
    spotlightEl.querySelectorAll('.spotlight-card').forEach(card => {
      card.addEventListener('click', () => openBookEditor(card.dataset.bookId));
    });
  }

  // ==================== СТАТИСТИКА ====================
  function openStatsModal() {
    const yearsSet = new Set([getMoscowNow().year]);
    state.books.forEach(b => {
      if (b.status === 'read') yearsSet.add(DiaryCharts.getBookYear(b));
    });
    const years = Array.from(yearsSet).sort((a, b) => b - a);

    const select = document.getElementById('stats-year-select');
    select.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');

    const renderForSelectedYear = () => {
      DiaryCharts.renderStats(state.books, Number(select.value), (bookId) => {
        openBookEditor(bookId);
      });
    };

    select.onchange = renderForSelectedYear;
    renderForSelectedYear();
    document.getElementById('stats-modal').classList.remove('hidden');
  }

  // ==================== РЕДАКТОР КНИГИ + UNDO + ПОИСК В ИНТЕРНЕТЕ ====================
  function pushUndoSnapshot() {
    if (!editorDraft) return;
    const snap = JSON.stringify(editorDraft);
    if (editorUndoStack[editorUndoStack.length - 1] !== snap) {
      editorUndoStack.push(snap);
      if (editorUndoStack.length > 40) editorUndoStack.shift();
    }
  }

  function syncDraftFromInputs() {
    if (!editorDraft) return;
    editorDraft.title = document.getElementById('field-title').value;
    editorDraft.author = document.getElementById('field-author').value;
    editorDraft.startedAt = document.getElementById('field-started-at').value;
    editorDraft.finishedAt = document.getElementById('field-finished-at').value;
    editorDraft.pagesTotal = Number(document.getElementById('field-pages-total').value) || 0;
    editorDraft.pagesRead = Number(document.getElementById('field-pages-read').value) || 0;

    const durH = Number(document.getElementById('field-audio-hours').value) || 0;
    const durM = Number(document.getElementById('field-audio-minutes').value) || 0;
    editorDraft.audioDurationMin = durH * 60 + durM;

    const lisH = Number(document.getElementById('field-audio-listened-h').value) || 0;
    const lisM = Number(document.getElementById('field-audio-listened-m').value) || 0;
    editorDraft.audioListenedMin = lisH * 60 + lisM;

    editorDraft.seriesName = document.getElementById('field-series-name').value;
    editorDraft.seriesNumber = document.getElementById('field-series-number').value;
    editorDraft.description = document.getElementById('field-description').value;
    editorDraft.characters = document.getElementById('field-characters').value;
    editorDraft.plot = document.getElementById('field-plot').value;
    editorDraft.review = document.getElementById('field-review').value;
  }

  function renderEditorFromDraft() {
    const b = editorDraft;
    document.getElementById('editor-title').textContent = isNewBook ? 'Новая книга' : 'Редактировать';
    document.getElementById('btn-editor-delete').classList.toggle('hidden', isNewBook);

    // Обложка
    const coverBox = document.getElementById('editor-cover-preview');
    coverBox.classList.toggle('square', b.format === 'audiobook');
    coverBox.innerHTML = b.coverUrl
      ? `<img src="${escapeHtml(b.coverUrl)}" alt="Обложка" />`
      : '<span class="cover-placeholder">Нет обложки</span>';

    document.getElementById('field-title').value = b.title || '';
    document.getElementById('field-author').value = b.author || '';
    document.getElementById('field-started-at').value = b.startedAt || '';
    document.getElementById('field-finished-at').value = b.finishedAt || '';

    // Статусы
    document.querySelectorAll('#status-chips .chip-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.status === b.status);
    });

    // Звезды
    document.querySelectorAll('#rating-stars-input .star-btn').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.val) <= (b.rating || 0));
    });

    // Формат и язык
    document.querySelectorAll('#format-chips .chip-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.format === b.format);
    });
    document.querySelectorAll('#language-chips .chip-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.lang === b.language);
    });

    // Страницы vs Аудио
    const isAudio = b.format === 'audiobook';
    document.getElementById('pages-fields').classList.toggle('hidden', isAudio);
    document.getElementById('audio-fields').classList.toggle('hidden', !isAudio);

    document.getElementById('field-pages-total').value = b.pagesTotal || '';
    document.getElementById('field-pages-read').value = b.pagesRead || '';

    document.getElementById('field-audio-hours').value = b.audioDurationMin ? Math.floor(b.audioDurationMin / 60) : '';
    document.getElementById('field-audio-minutes').value = b.audioDurationMin ? (b.audioDurationMin % 60) : '';
    document.getElementById('field-audio-listened-h').value = b.audioListenedMin ? Math.floor(b.audioListenedMin / 60) : '';
    document.getElementById('field-audio-listened-m').value = b.audioListenedMin ? (b.audioListenedMin % 60) : '';

    // Серии
    document.getElementById('field-series-name').value = b.seriesName || '';
    document.getElementById('field-series-number').value = b.seriesNumber || '';
    const existingSeries = Array.from(new Set(state.books.map(x => (x.seriesName || '').trim()).filter(Boolean)));
    document.getElementById('series-datalist').innerHTML = existingSeries.map(s => `<option value="${escapeHtml(s)}">`).join('');

    // Жанры
    const selGenresEl = document.getElementById('selected-genres-chips');
    selGenresEl.innerHTML = (b.genres || []).map(g => `
      <span class="editable-chip">${escapeHtml(g)} <button type="button" data-remove-genre="${escapeHtml(g)}">✕</button></span>
    `).join('');
    selGenresEl.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        pushUndoSnapshot();
        editorDraft.genres = editorDraft.genres.filter(x => x !== btn.dataset.removeGenre);
        renderEditorFromDraft();
      });
    });

    // Настроение
    const moodsEl = document.getElementById('mood-chips-selector');
    moodsEl.innerHTML = state.moods.map(m => {
      const active = (b.moods || []).includes(m);
      return `<button type="button" class="chip-btn ${active ? 'active' : ''}" data-mood="${escapeHtml(m)}">${escapeHtml(m)}</button>`;
    }).join('');
    moodsEl.querySelectorAll('.chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        pushUndoSnapshot();
        const m = btn.dataset.mood;
        if (editorDraft.moods.includes(m)) {
          editorDraft.moods = editorDraft.moods.filter(x => x !== m);
        } else {
          editorDraft.moods.push(m);
        }
        renderEditorFromDraft();
      });
    });

    document.getElementById('field-description').value = b.description || '';
    document.getElementById('field-characters').value = b.characters || '';
    document.getElementById('field-plot').value = b.plot || '';
    document.getElementById('field-review').value = b.review || '';

    renderQuotesEditor();
  }

  function renderQuotesEditor() {
    const listEl = document.getElementById('quotes-list-editor');
    const quotes = editorDraft.quotes || [];
    if (!quotes.length) {
      listEl.innerHTML = '<div class="chart-hint">Нажмите «+ Добавить цитату», чтобы сохранить любимую строчку.</div>';
      return;
    }

    listEl.innerHTML = quotes.map((q, idx) => `
      <div class="quote-row">
        <textarea rows="2" data-quote-idx="${idx}" placeholder="Текст цитаты...">${escapeHtml(q)}</textarea>
        <button type="button" class="icon-btn danger-btn" data-del-quote="${idx}" title="Удалить цитату">✕</button>
      </div>
    `).join('');

    listEl.querySelectorAll('textarea').forEach(ta => {
      ta.addEventListener('focus', () => pushUndoSnapshot());
      ta.addEventListener('input', () => {
        editorDraft.quotes[Number(ta.dataset.quoteIdx)] = ta.value;
      });
    });

    listEl.querySelectorAll('[data-del-quote]').forEach(btn => {
      btn.addEventListener('click', () => {
        pushUndoSnapshot();
        editorDraft.quotes.splice(Number(btn.dataset.delQuote), 1);
        renderQuotesEditor();
      });
    });
  }

  function openBookEditor(bookId = null, defaults = {}) {
    isNewBook = !bookId;
    if (bookId) {
      const existing = state.books.find(b => b.id === bookId);
      if (!existing) return;
      editorDraft = JSON.parse(JSON.stringify(existing));
    } else {
      const msk = getMoscowNow();
      const today = `${msk.year}-${String(msk.month).padStart(2, '0')}-${String(msk.day).padStart(2, '0')}`;
      editorDraft = DiaryStorage.normalizeBook({
        id: DiaryStorage.uid(),
        title: '',
        status: defaults.status || 'reading',
        format: defaults.format || 'paper',
        startedAt: today,
        addedAt: new Date().toISOString()
      });
    }

    editorInitialSnapshot = JSON.stringify(editorDraft);
    editorUndoStack = [editorInitialSnapshot];
    document.getElementById('internet-book-query').value = '';
    document.getElementById('internet-book-results').classList.add('hidden');
    document.getElementById('internet-book-results').innerHTML = '';

    renderEditorFromDraft();
    document.getElementById('book-editor-modal').classList.remove('hidden');
  }

  function renderGenreDropdown(filterText = '') {
    const listEl = document.getElementById('genre-dropdown-list');
    const q = filterText.trim().toLowerCase();
    const matches = state.genres.filter(g => g.toLowerCase().includes(q));

    if (!matches.length) {
      listEl.innerHTML = '<div class="dropdown-item">Жанр не найден (добавьте в Настройках)</div>';
    } else {
      listEl.innerHTML = matches.map(g => `<div class="dropdown-item" data-genre-pick="${escapeHtml(g)}">${escapeHtml(g)}</div>`).join('');
      listEl.querySelectorAll('[data-genre-pick]').forEach(item => {
        item.addEventListener('click', () => {
          pushUndoSnapshot();
          const g = item.dataset.genrePick;
          if (!editorDraft.genres.includes(g)) {
            editorDraft.genres.push(g);
          }
          document.getElementById('genre-dropdown-search').value = '';
          listEl.classList.add('hidden');
          renderEditorFromDraft();
        });
      });
    }
    listEl.classList.remove('hidden');
  }

  // ==================== ОБЛОЖКА ИЗ ГАЛЕРЕИ И ИЗ ИНТЕРНЕТА ====================
  function compressImageToDataUrl(file, maxSide = 480) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function runCoverSearch() {
    const query = document.getElementById('cover-search-input').value.trim();
    const grid = document.getElementById('cover-search-grid');
    if (!query) return;
    grid.innerHTML = '<div class="chart-hint">Ищем обложки...</div>';

    const { isAudiobook, covers } = await DiaryAPI.searchCovers(query);
    if (!covers.length) {
      grid.innerHTML = '<div class="chart-hint">Обложки не найдены. Попробуйте другое написание или загрузите из галереи.</div>';
      return;
    }

    grid.innerHTML = covers.map(c => `
      <div class="cover-option ${isAudiobook || c.square ? 'square' : ''}" data-cover-url="${escapeHtml(c.url)}" title="${escapeHtml(c.title)}">
        <img src="${escapeHtml(c.url)}" alt="" loading="lazy" />
      </div>
    `).join('');

    grid.querySelectorAll('.cover-option').forEach(opt => {
      opt.addEventListener('click', () => {
        pushUndoSnapshot();
        editorDraft.coverUrl = opt.dataset.coverUrl;
        document.getElementById('cover-picker-dialog').classList.add('hidden');
        renderEditorFromDraft();
      });
    });
  }

  // ==================== НАСТРОЙКИ ====================
  function renderSettingsDialog() {
    const gList = document.getElementById('settings-genres-list');
    gList.innerHTML = state.genres.map(g => `
      <span class="editable-chip">${escapeHtml(g)} <button type="button" data-del-genre="${escapeHtml(g)}">✕</button></span>
    `).join('');
    gList.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        state.genres = state.genres.filter(x => x !== btn.dataset.delGenre);
        renderSettingsDialog();
        saveStateAndSync();
      });
    });

    const mList = document.getElementById('settings-moods-list');
    mList.innerHTML = state.moods.map(m => `
      <span class="editable-chip">${escapeHtml(m)} <button type="button" data-del-mood="${escapeHtml(m)}">✕</button></span>
    `).join('');
    mList.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        state.moods = state.moods.filter(x => x !== btn.dataset.delMood);
        renderSettingsDialog();
        saveStateAndSync();
      });
    });

    document.getElementById('sync-supabase-url').value = state.settings.supabaseUrl || '';
    document.getElementById('sync-supabase-key').value = state.settings.supabaseKey || '';
    document.getElementById('sync-room-code').value = state.settings.roomCode || '';
    document.getElementById('chk-eink-mode').checked = !!state.settings.einkMode;
    document.getElementById('chk-force-evening').checked = !!state.settings.forceEvening;
  }

  // ==================== КРЕСЛО: ОТКРЫТИЕ ОБЫЧНОЙ КНИГИ ИЛИ АУДИОКНИГИ ====================
  function openChairItem(isAudiobook) {
    const list = state.books.filter(b =>
      b.status === 'reading' && (isAudiobook ? b.format === 'audiobook' : b.format !== 'audiobook')
    );

    if (list.length === 0) {
      openBookEditor(null, { status: 'reading', format: isAudiobook ? 'audiobook' : 'paper' });
      return;
    }
    if (list.length === 1) {
      openBookEditor(list[0].id);
      return;
    }

    document.getElementById('chair-picker-title').textContent = isAudiobook ? 'Мои аудиокниги сейчас' : 'Мои книги сейчас';
    const pickerList = document.getElementById('chair-picker-list');
    pickerList.innerHTML = list.map(b => `
      <div class="spotlight-card" data-pick-book="${b.id}">
        <div class="spotlight-info">
          <div class="spotlight-title">${escapeHtml(b.title)}</div>
          <div class="spotlight-author">${escapeHtml(b.author || '')}</div>
        </div>
      </div>
    `).join('');
    pickerList.querySelectorAll('[data-pick-book]').forEach(el => {
      el.addEventListener('click', () => {
        document.getElementById('chair-picker-dialog').classList.add('hidden');
        openBookEditor(el.dataset.pickBook);
      });
    });
    document.getElementById('chair-picker-dialog').classList.remove('hidden');
  }

  // ==================== ПРИВЯЗКА СОБЫТИЙ ====================
  function bindEvents() {
    // Навигация из комнаты
    document.getElementById('room-calendar').addEventListener('click', openStatsModal);
    document.getElementById('btn-open-stats-top').addEventListener('click', openStatsModal);

    document.getElementById('bookcase-shelves-btn').addEventListener('click', () => openLibrary('year_shelf', 'all'));
    document.getElementById('bookcase-archive-btn').addEventListener('click', () => openLibrary('archive'));
    document.getElementById('room-month-shelf').addEventListener('click', () => openLibrary('month_shelf'));
    document.getElementById('room-basket').addEventListener('click', () => openLibrary('wishlist'));
    document.getElementById('btn-open-library').addEventListener('click', () => openLibrary('all', 'all'));

    document.getElementById('chair-book-btn').addEventListener('click', () => openChairItem(false));
    document.getElementById('chair-headphones-btn').addEventListener('click', () => openChairItem(true));

    document.getElementById('btn-add-book-top').addEventListener('click', () => openBookEditor(null));
    document.getElementById('room-corner-add-btn').addEventListener('click', () => openBookEditor(null));
    document.getElementById('btn-add-from-library').addEventListener('click', () => openBookEditor(null));

    // Котик мурчит при нажатии
    document.getElementById('room-cat').addEventListener('click', () => {
      CatPurrAudio.playPurr(3.0);
      const bubble = document.getElementById('cat-purr-bubble');
      bubble.classList.remove('hidden');
      clearTimeout(bindEvents._catTimer);
      bindEvents._catTimer = setTimeout(() => bubble.classList.add('hidden'), 2600);
    });

    // Режим E-Ink в верхней панели
    document.getElementById('btn-toggle-eink').addEventListener('click', () => {
      state.settings.einkMode = !state.settings.einkMode;
      saveStateAndSync();
      showToast(state.settings.einkMode ? 'Включён режим E-Ink для Onyx Boox' : 'Включена обычная цветовая тема');
    });

    // Закрытие полноэкранных модалок кнопкой Назад
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.close).classList.add('hidden');
      });
    });

    // Вкладки и фильтры в библиотеке
    document.querySelectorAll('#library-tabs .pill-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        currentLibraryTab = btn.dataset.tab;
        renderLibraryContent();
      });
    });

    ['lib-search-input', 'lib-filter-sort', 'lib-filter-genre', 'lib-filter-rating', 'lib-filter-type'].forEach(id => {
      document.getElementById(id).addEventListener('input', renderLibraryContent);
      document.getElementById(id).addEventListener('change', renderLibraryContent);
    });

    document.getElementById('btn-toggle-search').addEventListener('click', () => {
      document.getElementById('library-search-panel').classList.toggle('hidden');
    });

    // Поиск книг в интернете из редактора
    document.getElementById('btn-search-internet-books').addEventListener('click', async () => {
      const q = document.getElementById('internet-book-query').value.trim();
      if (!q) return;
      const box = document.getElementById('internet-book-results');
      box.classList.remove('hidden');
      box.innerHTML = '<div class="chart-hint">Ищем книгу в интернете...</div>';

      const items = await DiaryAPI.searchBooks(q);
      if (!items.length) {
        box.innerHTML = '<div class="chart-hint">Ничего не найдено. Вы можете ввести книгу вручную ниже.</div>';
        return;
      }

      box.innerHTML = items.map((item, idx) => `
        <div class="internet-book-item" data-idx="${idx}">
          ${item.coverUrl ? `<img src="${escapeHtml(item.coverUrl)}" alt="" />` : '<div style="width:40px;height:58px;background:#DFCBB9;border-radius:4px"></div>'}
          <div>
            <div style="font-weight:700;font-size:13.5px">${escapeHtml(item.title)}</div>
            <div style="font-size:12px;color:#846A5B">${escapeHtml(item.author)} · ${item.source}</div>
          </div>
        </div>
      `).join('');

      box.querySelectorAll('.internet-book-item').forEach(row => {
        row.addEventListener('click', async () => {
          const picked = items[Number(row.dataset.idx)];
          pushUndoSnapshot();
          editorDraft.title = picked.title;
          editorDraft.author = picked.author;
          if (picked.coverUrl) editorDraft.coverUrl = picked.coverUrl;
          if (picked.pagesTotal) editorDraft.pagesTotal = picked.pagesTotal;
          if (picked.language) editorDraft.language = picked.language;
          if (picked.isAudio) editorDraft.format = 'audiobook';
          if (picked.description) {
            editorDraft.description = picked.description;
          } else if (picked.workKey) {
            const desc = await DiaryAPI.fetchOpenLibraryDescription(picked.workKey);
            if (desc) editorDraft.description = desc;
          }
          box.classList.add('hidden');
          renderEditorFromDraft();
          showToast('Данные книги подтянуты!');
        });
      });
    });

    // Поиск обложки в интернете (с автоподстановкой audiobook если формат Аудио)
    document.getElementById('btn-find-cover-online').addEventListener('click', () => {
      syncDraftFromInputs();
      const baseQuery = [editorDraft.title, editorDraft.author].filter(Boolean).join(' ').trim();
      const suffix = editorDraft.format === 'audiobook' && !/audiobook/i.test(baseQuery) ? ' audiobook' : '';
      document.getElementById('cover-search-input').value = (baseQuery + suffix).trim();
      document.getElementById('cover-search-grid').innerHTML = '';
      document.getElementById('cover-picker-dialog').classList.remove('hidden');
      if (baseQuery) runCoverSearch();
    });

    document.getElementById('btn-run-cover-search').addEventListener('click', runCoverSearch);
    document.getElementById('btn-close-cover-picker').addEventListener('click', () => {
      document.getElementById('cover-picker-dialog').classList.add('hidden');
    });

    // Загрузка обложки из галереи
    document.getElementById('input-cover-gallery').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        pushUndoSnapshot();
        editorDraft.coverUrl = await compressImageToDataUrl(file);
        renderEditorFromDraft();
        showToast('Обложка загружена из галереи');
      } catch (_) {
        showToast('Не удалось прочитать изображение');
      }
      e.target.value = '';
    });

    // Поля ввода в редакторе (записываем Undo при фокусе перед правкой)
    [
      'field-title', 'field-author', 'field-started-at', 'field-finished-at',
      'field-pages-total', 'field-pages-read', 'field-audio-hours', 'field-audio-minutes',
      'field-audio-listened-h', 'field-audio-listened-m', 'field-series-name', 'field-series-number',
      'field-description', 'field-characters', 'field-plot', 'field-review'
    ].forEach(id => {
      const el = document.getElementById(id);
      el.addEventListener('focus', () => {
        syncDraftFromInputs();
        pushUndoSnapshot();
      });
      el.addEventListener('input', syncDraftFromInputs);
    });

    // Статус, рейтинг, формат, язык
    document.querySelectorAll('#status-chips .chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        syncDraftFromInputs();
        pushUndoSnapshot();
        editorDraft.status = btn.dataset.status;
        if ((editorDraft.status === 'read' || editorDraft.status === 'dropped') && !editorDraft.finishedAt) {
          const msk = getMoscowNow();
          editorDraft.finishedAt = `${msk.year}-${String(msk.month).padStart(2, '0')}-${String(msk.day).padStart(2, '0')}`;
        }
        renderEditorFromDraft();
      });
    });

    document.querySelectorAll('#rating-stars-input .star-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        syncDraftFromInputs();
        pushUndoSnapshot();
        editorDraft.rating = Number(btn.dataset.val);
        renderEditorFromDraft();
      });
    });

    document.getElementById('btn-clear-rating').addEventListener('click', () => {
      syncDraftFromInputs();
      pushUndoSnapshot();
      editorDraft.rating = 0;
      renderEditorFromDraft();
    });

    document.querySelectorAll('#format-chips .chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        syncDraftFromInputs();
        pushUndoSnapshot();
        editorDraft.format = btn.dataset.format;
        renderEditorFromDraft();
      });
    });

    document.querySelectorAll('#language-chips .chip-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        syncDraftFromInputs();
        pushUndoSnapshot();
        editorDraft.language = btn.dataset.lang;
        renderEditorFromDraft();
      });
    });

    // Поиск по выпадающему списку жанров
    const genreInput = document.getElementById('genre-dropdown-search');
    genreInput.addEventListener('focus', () => renderGenreDropdown(genreInput.value));
    genreInput.addEventListener('input', () => renderGenreDropdown(genreInput.value));
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.searchable-dropdown')) {
        document.getElementById('genre-dropdown-list').classList.add('hidden');
      }
    });

    // Цитаты (+ новая цитата)
    document.getElementById('btn-add-quote-row').addEventListener('click', () => {
      syncDraftFromInputs();
      pushUndoSnapshot();
      editorDraft.quotes.push('');
      renderQuotesEditor();
    });

    // Кнопка Отменить последнее действие (Undo)
    document.getElementById('btn-editor-undo').addEventListener('click', () => {
      syncDraftFromInputs();
      const current = JSON.stringify(editorDraft);
      while (editorUndoStack.length > 1 && editorUndoStack[editorUndoStack.length - 1] === current) {
        editorUndoStack.pop();
      }
      if (editorUndoStack.length > 0) {
        const prev = editorUndoStack.length > 1 ? editorUndoStack.pop() : editorUndoStack[0];
        editorDraft = JSON.parse(prev);
        renderEditorFromDraft();
        showToast('Последнее действие отменено');
      }
    });

    // Закрыть без сохранения
    document.getElementById('btn-editor-close-nosave').addEventListener('click', () => {
      syncDraftFromInputs();
      const changed = JSON.stringify(editorDraft) !== editorInitialSnapshot;
      if (changed && !confirm('Закрыть окно без сохранения изменений?')) return;
      document.getElementById('book-editor-modal').classList.add('hidden');
    });

    // Сохранить книгу
    document.getElementById('btn-editor-save').addEventListener('click', () => {
      syncDraftFromInputs();
      if (!editorDraft.title.trim()) {
        showToast('Введите название книги');
        return;
      }
      editorDraft.quotes = (editorDraft.quotes || []).map(q => q.trim()).filter(Boolean);
      const normalized = DiaryStorage.normalizeBook(editorDraft);
      const idx = state.books.findIndex(b => b.id === normalized.id);
      if (idx >= 0) {
        state.books[idx] = normalized;
      } else {
        state.books.unshift(normalized);
      }

      document.getElementById('book-editor-modal').classList.add('hidden');
      saveStateAndSync();
      if (!document.getElementById('library-modal').classList.contains('hidden')) {
        renderLibraryContent();
      }
      if (!document.getElementById('stats-modal').classList.contains('hidden')) {
        openStatsModal();
      }
      showToast('Книга сохранена!');
    });

    // Удалить книгу
    document.getElementById('btn-editor-delete').addEventListener('click', () => {
      if (!confirm('Удалить эту книгу из дневника?')) return;
      state.books = state.books.filter(b => b.id !== editorDraft.id);
      document.getElementById('book-editor-modal').classList.add('hidden');
      saveStateAndSync();
      if (!document.getElementById('library-modal').classList.contains('hidden')) {
        renderLibraryContent();
      }
      showToast('Книга удалена');
    });

    // Настройки
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      renderSettingsDialog();
      document.getElementById('settings-dialog').classList.remove('hidden');
    });
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      document.getElementById('settings-dialog').classList.add('hidden');
    });
    document.getElementById('btn-close-chair-picker').addEventListener('click', () => {
      document.getElementById('chair-picker-dialog').classList.add('hidden');
    });

    document.getElementById('btn-add-genre').addEventListener('click', () => {
      const val = document.getElementById('new-genre-input').value.trim();
      if (!val || state.genres.includes(val)) return;
      state.genres.push(val);
      document.getElementById('new-genre-input').value = '';
      renderSettingsDialog();
      saveStateAndSync();
    });

    document.getElementById('btn-add-mood').addEventListener('click', () => {
      const val = document.getElementById('new-mood-input').value.trim();
      if (!val || state.moods.includes(val)) return;
      state.moods.push(val);
      document.getElementById('new-mood-input').value = '';
      renderSettingsDialog();
      saveStateAndSync();
    });

    document.getElementById('btn-save-sync').addEventListener('click', async () => {
      state.settings.supabaseUrl = document.getElementById('sync-supabase-url').value.trim();
      state.settings.supabaseKey = document.getElementById('sync-supabase-key').value.trim();
      state.settings.roomCode = document.getElementById('sync-room-code').value.trim();
      DiaryStorage.saveLocal(state);
      await runAutoPull(false);
      await saveStateAndSync();
      showToast('Настройки синхронизации сохранены');
    });

    document.getElementById('btn-sync-now').addEventListener('click', async () => {
      await runAutoPull(false);
      await saveStateAndSync();
    });

    document.getElementById('chk-eink-mode').addEventListener('change', (e) => {
      state.settings.einkMode = e.target.checked;
      saveStateAndSync();
    });

    document.getElementById('chk-force-evening').addEventListener('change', (e) => {
      state.settings.forceEvening = e.target.checked;
      DiaryStorage.saveLocal(state);
      updateClockAndEnvironment();
    });

    // Экспорт / Импорт JSON
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `reading-diary-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });

    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed.books)) {
          state.books = parsed.books.map(DiaryStorage.normalizeBook);
          if (Array.isArray(parsed.genres)) state.genres = parsed.genres;
          if (Array.isArray(parsed.moods)) state.moods = parsed.moods;
          renderSettingsDialog();
          await saveStateAndSync();
          showToast('Бэкап успешно загружен!');
        }
      } catch (_) {
        showToast('Ошибка чтения файла бэкапа');
      }
      e.target.value = '';
    });
  }

  // ==================== ЗАПУСК ====================
  function init() {
    bindEvents();
    renderRoom();
    runAutoPull(true);

    // Обновление часов и проверки вечернего времени (>20:00 МСК) каждые 15 секунд
    setInterval(updateClockAndEnvironment, 15000);

    // Периодическая фоновая синхронизация при возврате на вкладку
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        updateClockAndEnvironment();
        runAutoPull(true);
      }
    });

    // Регистрация Service Worker для PWA (установка на iPhone и Onyx Boox)
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
