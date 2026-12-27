'use strict';
const API='https://www.googleapis.com/books/v1/volumes';
const STORAGE_KEY='bookmatch-v1';
const DEFAULT_STATE={library:{},preferences:{genre:'',mood:'',length:'',author:''},goal:12};
let state=loadState();let activeLibraryStatus='Want to Read';let toastTimer;
const $=id=>document.getElementById(id);
function loadState(){try{return {...DEFAULT_STATE,...JSON.parse(localStorage.getItem(STORAGE_KEY)||'{}')};}catch{return structuredClone(DEFAULT_STATE);}}
function saveState(){localStorage.setItem(STORAGE_KEY,JSON.stringify(state));renderLibrary();renderDashboard();}
function escapeHTML(value=''){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function cleanText(s=''){return String(s).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();}
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2300);}
function getBook(item){const v=item.volumeInfo||{};return {id:item.id,title:v.title||'Untitled',authors:v.authors||['Unknown author'],description:cleanText(v.description||'No description available.'),thumbnail:(v.imageLinks?.thumbnail||v.imageLinks?.smallThumbnail||'').replace('http://','https://'),rating:v.averageRating||null,ratingCount:v.ratingsCount||0,pages:v.pageCount||null,published:v.publishedDate||'',categories:v.categories||[],publisher:v.publisher||'',preview:v.previewLink||`https://books.google.com/books?id=${encodeURIComponent(item.id)}`,language:v.language||''};}
const SEARCH_CACHE_KEY='bookmatch-search-cache-v1';
const SEARCH_CACHE_TTL=6*60*60*1000;
let lastApiRequestAt=0;
const inFlightSearches=new Map();
function readSearchCache(key){
  try{const cache=JSON.parse(localStorage.getItem(SEARCH_CACHE_KEY)||'{}');const entry=cache[key];if(entry&&Date.now()-entry.savedAt<SEARCH_CACHE_TTL)return entry.books;}catch{}
  return null;
}
function writeSearchCache(key,books){
  try{const cache=JSON.parse(localStorage.getItem(SEARCH_CACHE_KEY)||'{}');cache[key]={savedAt:Date.now(),books};const entries=Object.entries(cache).sort((a,b)=>b[1].savedAt-a[1].savedAt).slice(0,40);localStorage.setItem(SEARCH_CACHE_KEY,JSON.stringify(Object.fromEntries(entries)));}catch{}
}
function mapOpenLibraryBook(item){
  const id=String(item.key||'').replace('/works/','ol:');
  const cover=item.cover_i?`https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg`:'';
  const authors=item.author_name?.length?item.author_name:['Unknown author'];
  const description=Array.isArray(item.first_sentence)?item.first_sentence.join(' '):(item.first_sentence||'No description available.');
  return {id:id||`ol:${encodeURIComponent(item.title||'book')}`,title:item.title||'Untitled',authors,description:cleanText(description),thumbnail:cover,rating:item.ratings_average||null,ratingCount:0,pages:item.number_of_pages_median||null,published:item.first_publish_year?String(item.first_publish_year):'',categories:item.subject?.slice(0,5)||[],publisher:'',preview:item.key?`https://openlibrary.org${item.key}`:'https://openlibrary.org/',language:''};
}
async function fetchFromOpenLibrary(query,max){
  const plainQuery=query.replace(/\b(?:subject|inauthor):/g,'').trim()||'fiction';
  const params=new URLSearchParams({q:plainQuery,limit:String(Math.min(max,20)),fields:'key,title,author_name,first_sentence,cover_i,ratings_average,number_of_pages_median,first_publish_year,subject'});
  const response=await fetch(`https://openlibrary.org/search.json?${params}`);
  if(!response.ok)throw new Error(`Backup book service returned ${response.status}`);
  const data=await response.json();return (data.docs||[]).map(mapOpenLibraryBook);
}
async function fetchBooks(query, max = 12) {
  const cacheKey = `${query.toLowerCase()}::${max}`;

  // Reuse previously fetched results
  const cached = readSearchCache(cacheKey);
  if (cached) return cached;

  if (inFlightSearches.has(cacheKey)) {
    return inFlightSearches.get(cacheKey);
  }

  const request = (async () => {
    let googleError;

    // Try Google Books first
    try {
      const url = `${API}?q=${encodeURIComponent(query)}&maxResults=${max}&printType=books&orderBy=relevance`;

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`Google Books returned ${response.status}`);
      }

      const data = await response.json();
      const books = (data.items || []).map(getBook);

      writeSearchCache(cacheKey, books);
      return books;

    } catch (error) {
      googleError = error;
      console.warn('Google Books unavailable. Trying Open Library.', error);
    }

    // Use Open Library as backup
    try {
      const books = await fetchFromOpenLibrary(query, max);

      if (books.length > 0) {
        writeSearchCache(cacheKey, books);
        return books;
      }

      throw new Error('No books found in backup catalogue.');

    } catch (backupError) {
      throw new Error(
        `${googleError.message}. ${backupError.message}`
      );
    }
  })();

  inFlightSearches.set(cacheKey, request);

  try {
    return await request;
  } finally {
    inFlightSearches.delete(cacheKey);
  }
}
function coverMarkup(book){return book.thumbnail?`<img src="${escapeHTML(book.thumbnail)}" alt="Cover of ${escapeHTML(book.title)}" loading="lazy" onerror="this.parentElement.innerHTML='<span class=\'cover-placeholder\'>${escapeHTML(book.title)}</span>'">`:`<span class="cover-placeholder">${escapeHTML(book.title)}</span>`;}
function bookCard(book){const status=state.library[book.id]?.status||'';const rating=book.rating?`<span class="rating">★ ${Number(book.rating).toFixed(1)}</span>`:'<span>Not rated</span>';return `<article class="book-card"><div class="cover-wrap" data-details="${escapeHTML(book.id)}">${coverMarkup(book)}</div><div class="book-info"><h4 data-details="${escapeHTML(book.id)}">${escapeHTML(book.title)}</h4><p class="book-author">${escapeHTML(book.authors.join(', '))}</p><div class="book-meta">${rating}<span>${book.pages?`${book.pages} pages`:'Book'}</span></div><div class="card-actions"><select aria-label="Save ${escapeHTML(book.title)} to library" data-save="${escapeHTML(book.id)}"><option value="">＋ Add to library</option><option value="Want to Read" ${status==='Want to Read'?'selected':''}>Want to Read</option><option value="Currently Reading" ${status==='Currently Reading'?'selected':''}>Currently Reading</option><option value="Finished" ${status==='Finished'?'selected':''}>Finished</option></select><button class="details-button" data-details="${escapeHTML(book.id)}" aria-label="View details for ${escapeHTML(book.title)}">↗</button></div></div></article>`;}
function renderBooks(target,books,empty){$(target).innerHTML=books.length?books.map(bookCard).join(''):`<div class="empty-state">${empty}</div>`;}
function registerBookEvents(container){$(container).querySelectorAll('[data-save]').forEach(select=>select.addEventListener('change',()=>{const id=select.dataset.save;const book=window.bookCache?.[id];if(!select.value){delete state.library[id];saveState();toast('Removed from your library.');return;}if(book){state.library[id]={...book,status:select.value,addedAt:Date.now(),finishedAt:select.value==='Finished'?Date.now():null};saveState();toast(`Saved to ${select.value}.`);}}));$(container).querySelectorAll('[data-details]').forEach(el=>el.addEventListener('click',()=>showDetails(window.bookCache?.[el.dataset.details])));}
window.bookCache={};function cacheBooks(books){books.forEach(b=>window.bookCache[b.id]=b);}
async function loadRecommendations(query='subject:fiction'){const area=$('recommendations');area.innerHTML='<div class="loading-state">Finding stories for you…</div>';try{let books=await fetchBooks(query,state.preferences.length?40:12);if(state.preferences.length){books=books.filter(book=>{if(!book.pages)return false;if(state.preferences.length==='short')return book.pages<250;if(state.preferences.length==='medium')return book.pages>=250&&book.pages<=400;return book.pages>400;}).slice(0,12);}cacheBooks(books);renderBooks('recommendations',books,'No matching books found. Try another genre or choose a different reading length.');registerBookEvents('recommendations');}catch(error){area.innerHTML='<div class="empty-state">Could not reach Google Books right now. Check your internet connection and try again.</div>';console.error(error);}}
function buildRecommendationQuery(){const genre=$('genreSelect').value,mood=$('moodSelect').value,length=$('lengthSelect').value,author=$('authorInput').value.trim();state.preferences={genre,mood,length,author};localStorage.setItem(STORAGE_KEY,JSON.stringify(state));let q=[];if(genre)q.push(`subject:${genre}`);else q.push('subject:fiction');if(author)q.push(`inauthor:${author}`);if(mood){const terms={uplifting:'uplifting inspiring', 'thought-provoking':'philosophical thoughtful','adventurous':'adventure journey','cozy':'comfort friendship',dark:'dark mystery suspense',emotional:'emotional moving'};q.push(terms[mood]);}return q.join(' ');}
async function runRecommendations(){const query=buildRecommendationQuery();$('resultsTitle').textContent=$('genreSelect').value?`${$('genreSelect').value} books for you`:'Books you might love';$('resultsSubtitle').textContent='Recommendations based on the preferences you selected.';await loadRecommendations(query);}
async function runSearch(event){event?.preventDefault();const query=$('searchInput').value.trim();if(!query)return;$('searchResults').innerHTML='<div class="loading-state">Searching the shelves…</div>';try{const books=await fetchBooks(query,20);cacheBooks(books);renderBooks('searchResults',books,`No results for “${escapeHTML(query)}”. Try another title or author.`);registerBookEvents('searchResults');}catch(error){$('searchResults').innerHTML='<div class="empty-state">We could not reach either book catalogue. Please wait a moment and try again.</div>';console.error(error);}}
function showDetails(book){if(!book)return;const d=$('dialogContent');d.innerHTML=`<div class="dialog-layout"><div>${coverMarkup(book)}</div><div><p class="eyebrow">BOOK DETAILS</p><h2>${escapeHTML(book.title)}</h2><p class="book-author">by ${escapeHTML(book.authors.join(', '))}</p><p class="book-meta">${book.rating?`★ ${Number(book.rating).toFixed(1)} (${book.ratingCount} ratings)`:'Not rated'} ${book.pages?` · ${book.pages} pages`:''}</p><p class="description">${escapeHTML(book.description||'No description available.')}</p><p class="book-meta">${escapeHTML([book.publisher,book.published].filter(Boolean).join(' · '))}</p><div class="card-actions"><select id="dialogStatus" aria-label="Reading status"><option value="">＋ Add to library</option><option>Want to Read</option><option>Currently Reading</option><option>Finished</option></select><a class="button button-green" href="${escapeHTML(book.preview)}" target="_blank" rel="noopener">View on Google Books ↗</a></div></div></div>`;const select=$('dialogStatus');select.value=state.library[book.id]?.status||'';select.addEventListener('change',()=>{if(!select.value)delete state.library[book.id];else state.library[book.id]={...book,status:select.value,addedAt:Date.now(),finishedAt:select.value==='Finished'?Date.now():null};saveState();toast(select.value?`Saved to ${select.value}.`:'Removed from your library.');});$('bookDialog').showModal();}
function renderLibrary(){const entries=Object.values(state.library);const counts={'Want to Read':0,'Currently Reading':0,'Finished':0};entries.forEach(b=>counts[b.status]=(counts[b.status]||0)+1);$('count-want').textContent=counts['Want to Read'];$('count-current').textContent=counts['Currently Reading'];$('count-finished').textContent=counts.Finished;const books=entries.filter(b=>b.status===activeLibraryStatus);cacheBooks(books);renderBooks('libraryBooks',books,`Your “${activeLibraryStatus}” shelf is empty. Save a book from Discover or Search to get started.`);registerBookEvents('libraryBooks');}
function renderDashboard(){const entries=Object.values(state.library);const finished=entries.filter(b=>b.status==='Finished').length,current=entries.filter(b=>b.status==='Currently Reading').length,want=entries.filter(b=>b.status==='Want to Read').length,goal=Math.max(1,Number(state.goal)||12);$('statFinished').textContent=finished;$('statCurrent').textContent=current;$('statWant').textContent=want;$('statTotal').textContent=entries.length;$('goalInput').value=goal;$('goalLabel').textContent=`${finished} / ${goal}`;$('goalProgress').style.width=`${Math.min(100,finished/goal*100)}%`;}
function init(){Object.entries(state.preferences||{}).forEach(([key,value])=>{const el=({genre:'genreSelect',mood:'moodSelect',length:'lengthSelect',author:'authorInput'})[key];if(el&&$(el))$(el).value=value;});$('recommendButton').addEventListener('click',runRecommendations);$('refreshButton').addEventListener('click',()=>loadRecommendations(buildRecommendationQuery()));$('searchForm').addEventListener('submit',runSearch);$('closeDialog').addEventListener('click',()=>$('bookDialog').close());$('bookDialog').addEventListener('click',e=>{if(e.target===$('bookDialog'))$('bookDialog').close();});document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{activeLibraryStatus=tab.dataset.status;document.querySelectorAll('.tab').forEach(t=>{const active=t===tab;t.classList.toggle('active',active);t.setAttribute('aria-selected',String(active));});renderLibrary();}));$('saveGoal').addEventListener('click',()=>{state.goal=Math.min(500,Math.max(1,Number($('goalInput').value)||12));saveState();toast('Reading goal updated.');});$('menuButton').addEventListener('click',()=>document.querySelector('.main-nav').classList.toggle('open'));document.querySelectorAll('.main-nav a').forEach(a=>a.addEventListener('click',()=>document.querySelector('.main-nav').classList.remove('open')));renderLibrary();renderDashboard();loadRecommendations();}
document.addEventListener('DOMContentLoaded',init);
