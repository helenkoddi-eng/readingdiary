// Поиск книг и обложек в интернете (Open Library + iTunes + Google Books с безопасным фоллбэком)
window.DiaryAPI = (() => {
  function detectLanguage(text, langs) {
    if (Array.isArray(langs)) {
      if (langs.includes('rus') || langs.includes('ru')) return 'ru';
      if (langs.includes('eng') || langs.includes('en')) return 'en';
    }
    return /[а-яА-ЯёЁ]/.test(text || '') ? 'ru' : 'en';
  }

  async function searchBooks(query) {
    const q = (query || '').trim();
    if (!q) return [];
    const results = [];

    // 1. Open Library (стабильно работает без VPN и API-ключей)
    try {
      const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=10`;
      const res = await fetch(olUrl);
      if (res.ok) {
        const data = await res.json();
        (data.docs || []).forEach(doc => {
          const coverUrl = doc.cover_i
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
            : '';
          results.push({
            source: 'OpenLibrary',
            workKey: doc.key || '',
            title: doc.title || '',
            author: (doc.author_name || []).join(', '),
            coverUrl,
            pagesTotal: doc.number_of_pages_median || 0,
            language: detectLanguage(doc.title, doc.language),
            description: Array.isArray(doc.first_sentence) ? doc.first_sentence[0] : (doc.first_sentence || ''),
            isAudio: false
          });
        });
      }
    } catch (_) {}

    // 2. Google Books (если доступен в сети пользователя — даёт подробную аннотацию)
    try {
      const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8`;
      const res = await fetch(gbUrl);
      if (res.ok) {
        const data = await res.json();
        (data.items || []).forEach(item => {
          const info = item.volumeInfo || {};
          const img = info.imageLinks ? (info.imageLinks.thumbnail || info.imageLinks.smallThumbnail || '') : '';
          results.push({
            source: 'GoogleBooks',
            title: info.title || '',
            author: (info.authors || []).join(', '),
            coverUrl: img.replace('http://', 'https://'),
            pagesTotal: info.pageCount || 0,
            language: info.language === 'ru' ? 'ru' : detectLanguage(info.title, [info.language]),
            description: info.description || '',
            isAudio: false
          });
        });
      }
    } catch (_) {}

    // 3. Если в запросе есть слово audiobook — дополнительно ищем аудиокниги в iTunes Search API (квадратные обложки + длительность)
    if (/\baudiobook\b/i.test(q)) {
      const cleanQ = q.replace(/\baudiobook\b/gi, '').trim() || q;
      try {
        const itUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&media=audiobook&limit=8`;
        const res = await fetch(itUrl);
        if (res.ok) {
          const data = await res.json();
          (data.results || []).forEach(item => {
            const cover = (item.artworkUrl100 || '').replace('100x100bb', '600x600bb');
            results.unshift({
              source: 'iTunes Audiobook',
              title: item.collectionName || '',
              author: item.artistName || '',
              coverUrl: cover,
              pagesTotal: 0,
              language: detectLanguage(item.collectionName, []),
              description: (item.description || '').replace(/<[^>]+>/g, ''),
              isAudio: true
            });
          });
        }
      } catch (_) {}
    }

    // Убираем дубликаты по названию+автору
    const seen = new Set();
    return results.filter(r => {
      const key = `${r.title.toLowerCase()}__${r.author.toLowerCase()}`;
      if (!r.title || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 15);
  }

  // Если выбрана книга из OpenLibrary без полного описания, подтягиваем аннотацию по workKey
  async function fetchOpenLibraryDescription(workKey) {
    if (!workKey) return '';
    try {
      const res = await fetch(`https://openlibrary.org${workKey}.json`);
      if (!res.ok) return '';
      const data = await res.json();
      if (typeof data.description === 'string') return data.description;
      if (data.description && typeof data.description.value === 'string') return data.description.value;
    } catch (_) {}
    return '';
  }

  // Поиск обложек: при наличии слова "audiobook" возвращает квадратные обложки аудиокниг
  async function searchCovers(query) {
    const q = (query || '').trim();
    if (!q) return { isAudiobook: false, covers: [] };

    const isAudiobook = /\baudiobook\b/i.test(q);
    const cleanQ = q.replace(/\baudiobook\b/gi, '').trim() || q;
    const covers = [];

    if (isAudiobook) {
      // Ищем квадратные обложки аудиокниг в iTunes + LibriVox / OpenLibrary
      try {
        const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&media=audiobook&limit=15`);
        if (res.ok) {
          const data = await res.json();
          (data.results || []).forEach(item => {
            if (item.artworkUrl100) {
              covers.push({
                url: item.artworkUrl100.replace('100x100bb', '600x600bb'),
                title: item.collectionName || cleanQ,
                square: true
              });
            }
          });
        }
      } catch (_) {}

      // Подмешиваем обложки подкастов/аудиосериалов iTunes, если мало результатов
      if (covers.length < 6) {
        try {
          const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ + ' audiobook')}&media=podcast&limit=9`);
          if (res.ok) {
            const data = await res.json();
            (data.results || []).forEach(item => {
              if (item.artworkUrl600 || item.artworkUrl100) {
                covers.push({
                  url: item.artworkUrl600 || item.artworkUrl100.replace('100x100bb', '600x600bb'),
                  title: item.collectionName || cleanQ,
                  square: true
                });
              }
            });
          }
        } catch (_) {}
      }
      return { isAudiobook: true, covers: covers.slice(0, 15) };
    }

    // Обычные книжные обложки (OpenLibrary + Google Books)
    try {
      const res = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(cleanQ)}&limit=15`);
      if (res.ok) {
        const data = await res.json();
        (data.docs || []).forEach(doc => {
          if (doc.cover_i) {
            covers.push({
              url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
              title: doc.title || cleanQ,
              square: false
            });
          }
        });
      }
    } catch (_) {}

    try {
      const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(cleanQ)}&maxResults=10`);
      if (res.ok) {
        const data = await res.json();
        (data.items || []).forEach(item => {
          const links = item.volumeInfo && item.volumeInfo.imageLinks;
          const img = links && (links.thumbnail || links.smallThumbnail);
          if (img) {
            covers.push({
              url: img.replace('http://', 'https://'),
              title: item.volumeInfo.title || cleanQ,
              square: false
            });
          }
        });
      }
    } catch (_) {}

    return { isAudiobook: false, covers: covers.slice(0, 15) };
  }

  return {
    searchBooks,
    fetchOpenLibraryDescription,
    searchCovers
  };
})();
