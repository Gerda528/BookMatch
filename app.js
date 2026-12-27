
'use strict';

const API = 'https://www.googleapis.com/books/v1/volumes';
const OPEN_LIBRARY_API = 'https://openlibrary.org/search.json';

const STORAGE_KEY = 'bookmatch-v1';
const SEARCH_CACHE_KEY = 'bookmatch-search-cache-v1';
const SEARCH_CACHE_TTL = 6 * 60 * 60 * 1000;

const DEFAULT_STATE = {
  library: {},
  preferences: {
    genre: '',
    mood: '',
    length: '',
    author: ''
  },
  goal: 12
};

let state = loadState();
let activeLibraryStatus = 'Want to Read';
let toastTimer;

const $ = id => document.getElementById(id);

function loadState() {
  try {
    return {
      ...DEFAULT_STATE,
      ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderLibrary();
  renderDashboard();
}

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function cleanText(text = '') {
  return String(text)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toast(message) {
  const element = $('toast');

  if (!element) return;

  element.textContent = message;
  element.classList.add('show');

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    element.classList.remove('show');
  }, 2300);
}

function getBook(item) {
  const volume = item.volumeInfo || {};

  return {
    id: item.id,
    title: volume.title || 'Untitled',
    authors: volume.authors || ['Unknown author'],
    description: cleanText(
      volume.description || 'No description available.'
    ),
    thumbnail: (
      volume.imageLinks?.thumbnail ||
      volume.imageLinks?.smallThumbnail ||
      ''
    ).replace('http://', 'https://'),
    rating: volume.averageRating || null,
    ratingCount: volume.ratingsCount || 0,
    pages: volume.pageCount || null,
    published: volume.publishedDate || '',
    categories: volume.categories || [],
    publisher: volume.publisher || '',
    preview: volume.previewLink ||
      `https://books.google.com/books?id=${encodeURIComponent(item.id)}`,
    language: volume.language || ''
  };
}

// Search cache

function readSearchCache(key) {
  try {
    const cache = JSON.parse(
      localStorage.getItem(SEARCH_CACHE_KEY) || '{}'
    );

    const item = cache[key];

    if (
      item &&
      Date.now() - item.time < SEARCH_CACHE_TTL
    ) {
      return item.books;
    }
  } catch (error) {
    console.warn('Could not read search cache:', error);
  }

  return null;
}

function writeSearchCache(key, books) {
  try {
    const cache = JSON.parse(
      localStorage.getItem(SEARCH_CACHE_KEY) || '{}'
    );

    cache[key] = {
      time: Date.now(),
      books: books
    };

    localStorage.setItem(
      SEARCH_CACHE_KEY,
      JSON.stringify(cache)
    );
  } catch (error) {
    console.warn('Could not save search cache:', error);
  }
}

// Convert Open Library results to BookMatch format

function mapOpenLibraryBook(item) {
  return {
    id: 'OL' + item.key,
    title: item.title || 'Untitled',
    authors: item.author_name || ['Unknown author'],
    description: 'Description not available.',
    thumbnail: item.cover_i
      ? `https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg`
      : '',
    rating: null,
    ratingCount: 0,
    pages: item.number_of_pages_median || null,
    published: item.first_publish_year
      ? String(item.first_publish_year)
      : '',
    categories: item.subject || [],
    publisher: item.publisher?.[0] || '',
    preview: `https://openlibrary.org${item.key}`,
    language: ''
  };
}

// Search using Open Library

async function fetchFromOpenLibrary(query, max) {
  const params = new URLSearchParams({
    q: query,
    limit: String(max)
  });

  const response = await fetch(
    `${OPEN_LIBRARY_API}?${params.toString()}`
  );

  if (!response.ok) {
    throw new Error(
      `Open Library returned ${response.status}`
    );
  }

  const data = await response.json();

  return (data.docs || []).map(mapOpenLibraryBook);
}

// Main search function.
// Google Books is used first.
// Open Library is used if Google Books is unavailable.

async function fetchBooks(query, max = 12) {
  const cacheKey = `${query.toLowerCase()}-${max}`;

  const cached = readSearchCache(cacheKey);

  if (cached !== null) {
    return cached;
  }

  try {
    const params = new URLSearchParams({
      q: query,
      maxResults: String(max),
      printType: 'books',
      orderBy: 'relevance'
    });

    const response = await fetch(
      `${API}?${params.toString()}`
    );

    if (!response.ok) {
      throw new Error(
        `Google Books returned ${response.status}`
      );
    }

    const data = await response.json();

    const books = (data.items || []).map(getBook);

    if (books.length > 0) {
      writeSearchCache(cacheKey, books);
      return books;
    }

    console.warn(
      'Google Books returned no results. Trying Open Library.'
    );

  } catch (error) {
    console.warn(
      'Google Books unavailable. Trying Open Library.',
      error
    );
  }

  const books = await fetchFromOpenLibrary(query, max);

  writeSearchCache(cacheKey, books);

  return books;
}

// Book covers

function coverMarkup(book) {
  if (book.thumbnail) {
    return `
      <img
        src="${escapeHTML(book.thumbnail)}"
        alt="Cover of ${escapeHTML(book.title)}"
        loading="lazy"
        onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
      >
      <span class="cover-placeholder" style="display:none">
        ${escapeHTML(book.title)}
      </span>
    `;
  }

  return `
    <span class="cover-placeholder">
      ${escapeHTML(book.title)}
    </span>
  `;
}

// Book cards

function bookCard(book) {
  const status = state.library[book.id]?.status || '';

  const rating = book.rating
    ? `<span class="rating">★ ${Number(book.rating).toFixed(1)}</span>`
    : '<span>Not rated</span>';

  return `
    <article class="book-card">
      <div class="cover-wrap" data-details="${escapeHTML(book.id)}">
        ${coverMarkup(book)}
      </div>

      <div class="book-info">
        <h4 data-details="${escapeHTML(book.id)}">
          ${escapeHTML(book.title)}
        </h4>

        <p class="book-author">
          ${escapeHTML(book.authors.join(', '))}
        </p>

        <div class="book-meta">
          ${rating}
          <span>
            ${book.pages ? `${book.pages} pages` : 'Book'}
          </span>
        </div>

        <div class="card-actions">
          <select
            aria-label="Save ${escapeHTML(book.title)} to library"
            data-save="${escapeHTML(book.id)}"
          >
            <option value="">＋ Add to library</option>

            <option value="Want to Read"
              ${status === 'Want to Read' ? 'selected' : ''}>
              Want to Read
            </option>

            <option value="Currently Reading"
              ${status === 'Currently Reading' ? 'selected' : ''}>
              Currently Reading
            </option>

            <option value="Finished"
              ${status === 'Finished' ? 'selected' : ''}>
              Finished
            </option>
          </select>

          <button
            class="details-button"
            data-details="${escapeHTML(book.id)}"
            aria-label="View details for ${escapeHTML(book.title)}"
          >
            ↗
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderBooks(target, books, empty) {
  const element = $(target);

  if (!element) return;

  element.innerHTML = books.length
    ? books.map(bookCard).join('')
    : `<div class="empty-state">${empty}</div>`;
}

// Store books so that buttons can access them

window.bookCache = {};

function cacheBooks(books) {
  books.forEach(book => {
    window.bookCache[book.id] = book;
  });
}

// Register book card events

function registerBookEvents(container) {
  const element = $(container);

  if (!element) return;

  element.querySelectorAll('[data-save]').forEach(select => {
    select.addEventListener('change', () => {
      const id = select.dataset.save;
      const book = window.bookCache[id];

      if (!select.value) {
        delete state.library[id];
        saveState();
        toast('Removed from your library.');
        return;
      }

      if (book) {
        state.library[id] = {
          ...book,
          status: select.value,
          addedAt: Date.now(),
          finishedAt:
            select.value === 'Finished' ? Date.now() : null
        };

        saveState();
        toast(`Saved to ${select.value}.`);
      }
    });
  });

  element.querySelectorAll('[data-details]').forEach(button => {
    button.addEventListener('click', () => {
      const book = window.bookCache[button.dataset.details];

      if (book) showDetails(book);
    });
  });
}

// Recommendations

async function loadRecommendations(query = 'subject:fiction') {
  const area = $('recommendations');

  if (!area) return;

  area.innerHTML = `
    <div class="loading-state">
      Finding stories for you…
    </div>
  `;

  try {
    let books = await fetchBooks(
      query,
      state.preferences.length ? 40 : 12
    );

    if (state.preferences.length) {
      books = books.filter(book => {
        if (!book.pages) return false;

        if (state.preferences.length === 'short') {
          return book.pages < 250;
        }

        if (state.preferences.length === 'medium') {
          return book.pages >= 250 && book.pages <= 400;
        }

        return book.pages > 400;
      }).slice(0, 12);
    }

    cacheBooks(books);

    renderBooks(
      'recommendations',
      books,
      'No matching books found. Try another genre or choose a different reading length.'
    );

    registerBookEvents('recommendations');

  } catch (error) {
    area.innerHTML = `
      <div class="empty-state">
        Could not load recommendations right now.
        Please try again later.
      </div>
    `;

    console.error('Recommendation error:', error);
  }
}

function buildRecommendationQuery() {
  const genre = $('genreSelect').value;
  const mood = $('moodSelect').value;
  const length = $('lengthSelect').value;
  const author = $('authorInput').value.trim();

  state.preferences = {
    genre,
    mood,
    length,
    author
  };

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(state)
  );

  const query = [];

  if (genre) {
    query.push(`subject:${genre}`);
  } else {
    query.push('subject:fiction');
  }

  if (author) {
    query.push(`inauthor:${author}`);
  }

  if (mood) {
    const terms = {
      uplifting: 'uplifting inspiring',
      'thought-provoking': 'philosophical thoughtful',
      adventurous: 'adventure journey',
      cozy: 'comfort friendship',
      dark: 'dark mystery suspense',
      emotional: 'emotional moving'
    };

    query.push(terms[mood] || mood);
  }

  return query.join(' ');
}

async function runRecommendations() {
  const query = buildRecommendationQuery();

  $('resultsTitle').textContent =
    $('genreSelect').value
      ? `${$('genreSelect').value} books for you`
      : 'Books you might love';

  $('resultsSubtitle').textContent =
    'Recommendations based on the preferences you selected.';

  await loadRecommendations(query);
}

// Search

async function runSearch(event) {
  event?.preventDefault();

  const query = $('searchInput').value.trim();

  if (!query) return;

  $('searchResults').innerHTML = `
    <div class="loading-state">
      Searching the shelves…
    </div>
  `;

  try {
    const books = await fetchBooks(query, 20);

    cacheBooks(books);

    renderBooks(
      'searchResults',
      books,
      `No results for “${escapeHTML(query)}”. Try another title or author.`
    );

    registerBookEvents('searchResults');

  } catch (error) {
    $('searchResults').innerHTML = `
      <div class="empty-state">
        Search is temporarily unavailable.
        Please try again later.
      </div>
    `;

    console.error('Search error:', error);
  }
}

// Book details

function showDetails(book) {
  if (!book) return;

  const dialogContent = $('dialogContent');

  dialogContent.innerHTML = `
    <div class="dialog-layout">
      <div>
        ${coverMarkup(book)}
      </div>

      <div>
        <p class="eyebrow">BOOK DETAILS</p>

        <h2>${escapeHTML(book.title)}</h2>

        <p class="book-author">
          by ${escapeHTML(book.authors.join(', '))}
        </p>

        <p class="book-meta">
          ${
            book.rating
              ? `★ ${Number(book.rating).toFixed(1)} (${book.ratingCount} ratings)`
              : 'Not rated'
          }

          ${book.pages ? ` · ${book.pages} pages` : ''}
        </p>

        <p class="description">
          ${escapeHTML(book.description || 'No description available.')}
        </p>

        <p class="book-meta">
          ${escapeHTML(
            [book.publisher, book.published]
              .filter(Boolean)
              .join(' · ')
          )}
        </p>

        <div class="card-actions">
          <select id="dialogStatus" aria-label="Reading status">
            <option value="">＋ Add to library</option>
            <option value="Want to Read">Want to Read</option>
            <option value="Currently Reading">Currently Reading</option>
            <option value="Finished">Finished</option>
          </select>

          <a
            class="button button-green"
            href="${escapeHTML(book.preview)}"
            target="_blank"
            rel="noopener"
          >
            View book ↗
          </a>
        </div>
      </div>
    </div>
  `;

  const select = $('dialogStatus');

  select.value = state.library[book.id]?.status || '';

  select.addEventListener('change', () => {
    if (!select.value) {
      delete state.library[book.id];
    } else {
      state.library[book.id] = {
        ...book,
        status: select.value,
        addedAt: Date.now(),
        finishedAt:
          select.value === 'Finished' ? Date.now() : null
      };
    }

    saveState();

    toast(
      select.value
        ? `Saved to ${select.value}.`
        : 'Removed from your library.'
    );
  });

  $('bookDialog').showModal();
}

// Library

function renderLibrary() {
  const entries = Object.values(state.library);

  const counts = {
    'Want to Read': 0,
    'Currently Reading': 0,
    'Finished': 0
  };

  entries.forEach(book => {
    counts[book.status] = (counts[book.status] || 0) + 1;
  });

  $('count-want').textContent = counts['Want to Read'];
  $('count-current').textContent = counts['Currently Reading'];
  $('count-finished').textContent = counts.Finished;

  const books = entries.filter(
    book => book.status === activeLibraryStatus
  );

  cacheBooks(books);

  renderBooks(
    'libraryBooks',
    books,
    `Your “${activeLibraryStatus}” shelf is empty. Save a book from Discover or Search to get started.`
  );

  registerBookEvents('libraryBooks');
}

// Dashboard

function renderDashboard() {
  const entries = Object.values(state.library);

  const finished = entries.filter(
    book => book.status === 'Finished'
  ).length;

  const current = entries.filter(
    book => book.status === 'Currently Reading'
  ).length;

  const want = entries.filter(
    book => book.status === 'Want to Read'
  ).length;

  const goal = Math.max(1, Number(state.goal) || 12);

  $('statFinished').textContent = finished;
  $('statCurrent').textContent = current;
  $('statWant').textContent = want;
  $('statTotal').textContent = entries.length;

  $('goalInput').value = goal;
  $('goalLabel').textContent = `${finished} / ${goal}`;

  $('goalProgress').style.width =
    `${Math.min(100, finished / goal * 100)}%`;
}

// Initialize website

function init() {
  Object.entries(state.preferences || {}).forEach(
    ([key, value]) => {
      const elementId = {
        genre: 'genreSelect',
        mood: 'moodSelect',
        length: 'lengthSelect',
        author: 'authorInput'
      }[key];

      if (elementId && $(elementId)) {
        $(elementId).value = value;
      }
    }
  );

  $('recommendButton').addEventListener(
    'click',
    runRecommendations
  );

  $('refreshButton').addEventListener(
    'click',
    () => loadRecommendations(buildRecommendationQuery())
  );

  $('searchForm').addEventListener(
    'submit',
    runSearch
  );

  $('closeDialog').addEventListener(
    'click',
    () => $('bookDialog').close()
  );

  $('bookDialog').addEventListener('click', event => {
    if (event.target === $('bookDialog')) {
      $('bookDialog').close();
    }
  });

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      activeLibraryStatus = tab.dataset.status;

      document.querySelectorAll('.tab').forEach(item => {
        const active = item === tab;

        item.classList.toggle('active', active);

        item.setAttribute(
          'aria-selected',
          String(active)
        );
      });

      renderLibrary();
    });
  });

  $('saveGoal').addEventListener('click', () => {
    state.goal = Math.min(
      500,
      Math.max(1, Number($('goalInput').value) || 12)
    );

    saveState();
    toast('Reading goal updated.');
  });

  $('menuButton').addEventListener('click', () => {
    document.querySelector('.main-nav').classList.toggle('open');
  });

  document.querySelectorAll('.main-nav a').forEach(link => {
    link.addEventListener('click', () => {
      document.querySelector('.main-nav').classList.remove('open');
    });
  });

  renderLibrary();
  renderDashboard();

  loadRecommendations();
}

document.addEventListener('DOMContentLoaded', init);
