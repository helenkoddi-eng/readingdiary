// Отрисовка графиков статистики чтения (по месяцам, по рейтингу+брошенные с drill-down, круговые диаграммы форматов и языков)
window.DiaryCharts = (() => {
  const MONTHS_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

  function getBookYear(book) {
    const d = book.finishedAt || book.startedAt || book.addedAt;
    if (!d) return new Date().getFullYear();
    return new Date(d).getFullYear();
  }

  function renderPieSVG(container, items) {
    const total = items.reduce((sum, i) => sum + i.value, 0);
    if (!total) {
      container.innerHTML = '<div class="chart-hint">Пока недостаточно данных</div>';
      return;
    }

    const size = 140;
    const cx = 70, cy = 70, r = 56;
    let cumulative = 0;

    const paths = items.filter(i => i.value > 0).map(item => {
      const pct = item.value / total;
      const startAngle = cumulative * 2 * Math.PI - Math.PI / 2;
      cumulative += pct;
      const endAngle = cumulative * 2 * Math.PI - Math.PI / 2;

      if (pct >= 0.9999) {
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${item.color}" />`;
      }

      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = pct > 0.5 ? 1 : 0;

      return `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${item.color}" stroke="#FFFDF9" stroke-width="2" />`;
    }).join('');

    const legendHtml = items.map(item => {
      const pct = total ? Math.round((item.value / total) * 100) : 0;
      return `
        <div class="legend-row">
          <span class="legend-dot" style="background:${item.color}"></span>
          <span>${item.label}: <b>${item.value}</b> (${pct}%)</span>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        ${paths}
        <circle cx="${cx}" cy="${cy}" r="24" fill="#FFFDF9" />
        <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="13" font-weight="700" fill="#4A3327">${total}</text>
      </svg>
      <div class="pie-legend">${legendHtml}</div>
    `;
  }

  function renderStats(books, selectedYear, onOpenBook) {
    const readBooksAll = books.filter(b => b.status === 'read');
    const readBooksYear = readBooksAll.filter(b => getBookYear(b) === selectedYear);

    // KPI
    document.getElementById('stats-kpi-year').textContent = selectedYear;
    document.getElementById('kpi-year-count').textContent = readBooksYear.length;
    document.getElementById('kpi-total-count').textContent = readBooksAll.length;

    // Самый читаемый автор (за всё время по прочитанным, если пусто — по всем)
    const authorCounts = {};
    const genreCounts = {};
    const sourceForTop = readBooksAll.length ? readBooksAll : books;

    sourceForTop.forEach(b => {
      const a = (b.author || '').trim();
      if (a) authorCounts[a] = (authorCounts[a] || 0) + 1;
      (b.genres || []).forEach(g => {
        if (g) genreCounts[g] = (genreCounts[g] || 0) + 1;
      });
    });

    const topAuthorEntry = Object.entries(authorCounts).sort((a, b) => b[1] - a[1])[0];
    const topGenreEntry = Object.entries(genreCounts).sort((a, b) => b[1] - a[1])[0];

    document.getElementById('kpi-top-author').textContent = topAuthorEntry
      ? `${topAuthorEntry[0]} (${topAuthorEntry[1]})`
      : '—';
    document.getElementById('kpi-top-genre').textContent = topGenreEntry
      ? `${topGenreEntry[0]} (${topGenreEntry[1]})`
      : '—';

    // 1. График прочитанных по месяцам выбранного года
    const monthlyCounts = new Array(12).fill(0);
    readBooksYear.forEach(b => {
      const d = b.finishedAt || b.startedAt || b.addedAt;
      if (d) {
        const m = new Date(d).getMonth();
        if (m >= 0 && m < 12) monthlyCounts[m]++;
      }
    });
    const maxMonthly = Math.max(1, ...monthlyCounts);
    const monthlyEl = document.getElementById('chart-monthly');
    monthlyEl.innerHTML = monthlyCounts.map((val, idx) => {
      const hPct = val > 0 ? Math.max(8, Math.round((val / maxMonthly) * 100)) : 2;
      return `
        <div class="bar-col" title="${MONTHS_SHORT[idx]}: ${val}">
          <span class="bar-val">${val > 0 ? val : ''}</span>
          <div class="bar-fill" style="height:${hPct}%"></div>
          <span class="bar-lbl">${MONTHS_SHORT[idx]}</span>
        </div>
      `;
    }).join('');

    // 2. График по рейтингу (1, 2, 3, 4, 5 звезд) + Брошенные книги (клик -> список книг)
    const buckets = [
      { key: '1', label: '1★', books: books.filter(b => b.status !== 'dropped' && Number(b.rating) === 1), dropped: false },
      { key: '2', label: '2★', books: books.filter(b => b.status !== 'dropped' && Number(b.rating) === 2), dropped: false },
      { key: '3', label: '3★', books: books.filter(b => b.status !== 'dropped' && Number(b.rating) === 3), dropped: false },
      { key: '4', label: '4★', books: books.filter(b => b.status !== 'dropped' && Number(b.rating) === 4), dropped: false },
      { key: '5', label: '5★', books: books.filter(b => b.status !== 'dropped' && Number(b.rating) === 5), dropped: false },
      { key: 'dropped', label: 'Брош.', books: books.filter(b => b.status === 'dropped'), dropped: true }
    ];

    const maxBucket = Math.max(1, ...buckets.map(b => b.books.length));
    const ratingsEl = document.getElementById('chart-ratings');
    const drilldownEl = document.getElementById('rating-drilldown');
    drilldownEl.classList.add('hidden');
    drilldownEl.innerHTML = '';

    ratingsEl.innerHTML = buckets.map(bucket => {
      const cnt = bucket.books.length;
      const hPct = cnt > 0 ? Math.max(10, Math.round((cnt / maxBucket) * 100)) : 2;
      return `
        <div class="bar-col" data-bucket="${bucket.key}">
          <span class="bar-val">${cnt}</span>
          <div class="bar-fill ${bucket.dropped ? 'dropped-bar' : ''}" style="height:${hPct}%"></div>
          <span class="bar-lbl">${bucket.label}</span>
        </div>
      `;
    }).join('');

    ratingsEl.querySelectorAll('.bar-col').forEach(col => {
      col.addEventListener('click', () => {
        ratingsEl.querySelectorAll('.bar-col').forEach(c => c.classList.remove('active'));
        col.classList.add('active');
        const bucket = buckets.find(b => b.key === col.dataset.bucket);
        if (!bucket) return;

        drilldownEl.classList.remove('hidden');
        if (!bucket.books.length) {
          drilldownEl.innerHTML = `<div class="chart-hint">В категории «${bucket.label}» пока нет книг.</div>`;
          return;
        }

        drilldownEl.innerHTML = `
          <strong>${bucket.dropped ? 'Брошенные книги' : `Книги с оценкой ${bucket.label}`} (${bucket.books.length}):</strong>
          <div class="drilldown-list">
            ${bucket.books.map(b => `
              <div class="drilldown-item" data-book-id="${b.id}">
                ${b.coverUrl ? `<img src="${b.coverUrl}" alt="" />` : '<div style="width:34px;height:48px;background:#DFCBB9;border-radius:4px"></div>'}
                <div>
                  <div style="font-weight:700;font-size:13.5px">${escapeHtml(b.title)}</div>
                  <div style="font-size:12px;color:#846A5B">${escapeHtml(b.author || 'Автор не указан')}</div>
                </div>
              </div>
            `).join('')}
          </div>
        `;

        drilldownEl.querySelectorAll('.drilldown-item').forEach(item => {
          item.addEventListener('click', () => {
            onOpenBook(item.dataset.bookId);
          });
        });
      });
    });

    // 3. Pie chart: Форматы книг (бумажные, электронные, аудио)
    const activeBooks = books.filter(b => b.status !== 'wishlist');
    const formatSource = activeBooks.length ? activeBooks : books;
    renderPieSVG(document.getElementById('chart-formats'), [
      { label: 'Бумажные', value: formatSource.filter(b => b.format === 'paper').length, color: '#D68C61' },
      { label: 'Электронные', value: formatSource.filter(b => b.format === 'ebook').length, color: '#6E9178' },
      { label: 'Аудиокниги', value: formatSource.filter(b => b.format === 'audiobook').length, color: '#687FA0' }
    ]);

    // 4. Pie chart: Языки (Русский / Английский)
    renderPieSVG(document.getElementById('chart-languages'), [
      { label: 'Русский', value: formatSource.filter(b => b.language === 'ru').length, color: '#C86446' },
      { label: 'Английский', value: formatSource.filter(b => b.language === 'en').length, color: '#D4A54A' }
    ]);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return { renderStats, getBookYear };
})();
