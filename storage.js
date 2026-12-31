// Локальное хранилище (localStorage) + облачная синхронизация через Supabase REST API (работает в РФ без VPN)
window.DiaryStorage = (() => {
  const STORAGE_KEY = 'cozy_reading_diary_v1';

  const DEFAULT_GENRES = [
    'Художественная литература',
    'Фэнтези',
    'Фантастика',
    'Детектив',
    'Триллер',
    'Романтика',
    'Классика',
    'Нон-фикшн',
    'Психология',
    'История',
    'Биография',
    'Поэзия'
  ];

  const DEFAULT_MOODS = [
    'Уютная',
    'Лёгкая',
    'Захватывающая',
    'Вдумчивая',
    'Приключенческая',
    'Смешная',
    'Трогательная',
    'Грустная',
    'Мрачная'
  ];

  const SPINE_COLORS = [
    '#C86446', '#56786A', '#E2C9A2', '#D49A48', '#8F4D42',
    '#4E6B84', '#9A7D56', '#7F8D59', '#A85F50', '#635368',
    '#B8874F', '#6B8877', '#BA5D4D', '#D2B48C'
  ];

  function uid() {
    return 'bk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function randomSpineStyle() {
    const color = SPINE_COLORS[Math.floor(Math.random() * SPINE_COLORS.length)];
    const width = 6 + Math.floor(Math.random() * 5); // 6..10px, чтобы помещалось до 50 книг на полку (150 всего)
    const heightPct = 76 + Math.floor(Math.random() * 20); // 76..95%
    return { color, width, heightPct };
  }

  function createSeedState() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const todayStr = `${y}-${m}-${d}`;

    return {
      updatedAt: new Date().toISOString(),
      genres: [...DEFAULT_GENRES],
      moods: [...DEFAULT_MOODS],
      settings: {
        einkMode: false,
        forceEvening: false,
        supabaseUrl: '',
        supabaseKey: '',
        roomCode: ''
      },
      books: [
        {
          id: 'seed_1',
          title: 'Everything was beautiful and nothing hurt',
          author: 'Ben Reeves',
          coverUrl: '',
          status: 'reading',
          format: 'paper',
          language: 'en',
          rating: 0,
          pagesTotal: 272,
          pagesRead: 112,
          audioDurationMin: 0,
          audioListenedMin: 0,
          genres: ['Художественная литература'],
          moods: ['Трогательная', 'Грустная'],
          seriesName: '',
          seriesNumber: '',
          description: 'An astonishing and deeply moving novel about finding beauty in the brevity of life, as narrated by the one who knows it best: Death.',
          characters: '',
          quotes: ['«Красота часто прячется в самых тихих мгновениях дня.»'],
          plot: '',
          review: '',
          startedAt: todayStr,
          finishedAt: '',
          addedAt: new Date().toISOString(),
          spine: { color: '#C86446', width: 9, heightPct: 88 }
        },
        {
          id: 'seed_2',
          title: 'Тайная история',
          author: 'Донна Тартт',
          coverUrl: '',
          status: 'reading',
          format: 'audiobook',
          language: 'ru',
          rating: 0,
          pagesTotal: 0,
          pagesRead: 0,
          audioDurationMin: 1260,
          audioListenedMin: 420,
          genres: ['Классика', 'Триллер'],
          moods: ['Вдумчивая', 'Мрачная'],
          seriesName: '',
          seriesNumber: '',
          description: 'Студенты элитного колледжа в Вермонте изучают древнегреческий язык и оказываются втянуты в роковую тайну.',
          characters: 'Ричард Пейпен, Генри Винтер, Банни Коркоран',
          quotes: [],
          plot: '',
          review: '',
          startedAt: todayStr,
          finishedAt: '',
          addedAt: new Date().toISOString(),
          spine: { color: '#56786A', width: 10, heightPct: 92 }
        },
        {
          id: 'seed_3',
          title: 'Пепел и корона',
          author: 'Пример серии',
          coverUrl: '',
          status: 'read',
          format: 'ebook',
          language: 'ru',
          rating: 5,
          pagesTotal: 420,
          pagesRead: 420,
          audioDurationMin: 0,
          audioListenedMin: 0,
          genres: ['Фэнтези'],
          moods: ['Захватывающая'],
          seriesName: 'Хроники Рассвета',
          seriesNumber: '1',
          description: 'Первая книга фэнтезийной серии для демонстрации полки шкафа и вкладки Серии.',
          characters: '',
          quotes: [],
          plot: '',
          review: 'Отличное начало цикла!',
          startedAt: `${y}-${m}-02`,
          finishedAt: todayStr,
          addedAt: new Date().toISOString(),
          spine: { color: '#D49A48', width: 9, heightPct: 86 }
        },
        {
          id: 'seed_4',
          title: 'Ветер среди ив',
          author: 'Кеннет Грэм',
          coverUrl: '',
          status: 'wishlist',
          format: 'paper',
          language: 'ru',
          rating: 0,
          pagesTotal: 256,
          pagesRead: 0,
          audioDurationMin: 0,
          audioListenedMin: 0,
          genres: ['Классика'],
          moods: ['Уютная'],
          seriesName: '',
          seriesNumber: '',
          description: 'Уютная история о дружбе Крота, Водяной Крысы, Барсука и мистера Тоуда.',
          characters: '',
          quotes: [],
          plot: '',
          review: '',
          startedAt: '',
          finishedAt: '',
          addedAt: new Date().toISOString(),
          spine: { color: '#7F8D59', width: 8, heightPct: 82 }
        }
      ]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createSeedState();
        saveLocal(seed);
        return seed;
      }
      const parsed = JSON.parse(raw);
      return {
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        genres: Array.isArray(parsed.genres) && parsed.genres.length ? parsed.genres : [...DEFAULT_GENRES],
        moods: Array.isArray(parsed.moods) && parsed.moods.length ? parsed.moods : [...DEFAULT_MOODS],
        settings: Object.assign({
          einkMode: false,
          forceEvening: false,
          supabaseUrl: '',
          supabaseKey: '',
          roomCode: ''
        }, parsed.settings || {}),
        books: Array.isArray(parsed.books) ? parsed.books.map(normalizeBook) : []
      };
    } catch (e) {
      const seed = createSeedState();
      saveLocal(seed);
      return seed;
    }
  }

  function normalizeBook(b) {
    return {
      id: b.id || uid(),
      title: b.title || 'Без названия',
      author: b.author || '',
      coverUrl: b.coverUrl || '',
      status: ['reading', 'read', 'wishlist', 'dropped'].includes(b.status) ? b.status : 'reading',
      format: ['paper', 'ebook', 'audiobook'].includes(b.format) ? b.format : 'paper',
      language: ['ru', 'en'].includes(b.language) ? b.language : 'ru',
      rating: Number(b.rating) || 0,
      pagesTotal: Number(b.pagesTotal) || 0,
      pagesRead: Number(b.pagesRead) || 0,
      audioDurationMin: Number(b.audioDurationMin) || 0,
      audioListenedMin: Number(b.audioListenedMin) || 0,
      genres: Array.isArray(b.genres) ? b.genres : [],
      moods: Array.isArray(b.moods) ? b.moods : [],
      seriesName: b.seriesName || '',
      seriesNumber: b.seriesNumber !== undefined && b.seriesNumber !== null ? String(b.seriesNumber) : '',
      description: b.description || '',
      characters: b.characters || '',
      quotes: Array.isArray(b.quotes) ? b.quotes : [],
      plot: b.plot || '',
      review: b.review || '',
      startedAt: b.startedAt || '',
      finishedAt: b.finishedAt || '',
      addedAt: b.addedAt || new Date().toISOString(),
      spine: b.spine && b.spine.color ? b.spine : randomSpineStyle()
    };
  }

  function saveLocal(state) {
    state.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // Облачная синхронизация через Supabase REST API (таблица reading_diaries: room_code text PK, payload jsonb, updated_at timestamptz)
  async function pushToSupabase(state) {
    const { supabaseUrl, supabaseKey, roomCode } = state.settings;
    if (!supabaseUrl || !supabaseKey || !roomCode) return { ok: false, reason: 'not_configured' };

    const cleanUrl = supabaseUrl.replace(/\/+$/, '');
    const endpoint = `${cleanUrl}/rest/v1/reading_diaries?on_conflict=room_code`;
    const body = {
      room_code: roomCode.trim(),
      payload: {
        updatedAt: state.updatedAt,
        genres: state.genres,
        moods: state.moods,
        books: state.books
      },
      updated_at: state.updatedAt
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseKey.trim(),
        'Authorization': `Bearer ${supabaseKey.trim()}`,
        'Prefer': 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Supabase ${res.status}: ${msg}`);
    }
    return { ok: true };
  }

  async function pullFromSupabase(state) {
    const { supabaseUrl, supabaseKey, roomCode } = state.settings;
    if (!supabaseUrl || !supabaseKey || !roomCode) return { ok: false, reason: 'not_configured' };

    const cleanUrl = supabaseUrl.replace(/\/+$/, '');
    const endpoint = `${cleanUrl}/rest/v1/reading_diaries?room_code=eq.${encodeURIComponent(roomCode.trim())}&select=payload,updated_at`;
    const res = await fetch(endpoint, {
      headers: {
        'apikey': supabaseKey.trim(),
        'Authorization': `Bearer ${supabaseKey.trim()}`
      }
    });

    if (!res.ok) {
      throw new Error(`Supabase ${res.status}`);
    }

    const rows = await res.json();
    if (!rows || !rows.length || !rows[0].payload) {
      return { ok: true, merged: false, remoteEmpty: true };
    }

    const remote = rows[0].payload;
    const remoteTime = new Date(remote.updatedAt || rows[0].updated_at || 0).getTime();
    const localTime = new Date(state.updatedAt || 0).getTime();

    if (remoteTime > localTime) {
      state.books = Array.isArray(remote.books) ? remote.books.map(normalizeBook) : state.books;
      if (Array.isArray(remote.genres) && remote.genres.length) state.genres = remote.genres;
      if (Array.isArray(remote.moods) && remote.moods.length) state.moods = remote.moods;
      state.updatedAt = remote.updatedAt || new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true, merged: true, direction: 'pulled' };
    }

    return { ok: true, merged: false, direction: 'local_newer' };
  }

  return {
    uid,
    randomSpineStyle,
    loadState,
    normalizeBook,
    saveLocal,
    pushToSupabase,
    pullFromSupabase
  };
})();
