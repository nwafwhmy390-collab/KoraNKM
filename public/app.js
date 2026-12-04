document.getElementById('year').textContent = new Date().getFullYear();
const today = new Intl.DateTimeFormat('ar', { weekday: 'long', month: 'long', day: 'numeric' });
document.getElementById('today').textContent = today.format(new Date());
document.getElementById('newsletterForm').addEventListener('submit', (event) => {
  event.preventDefault();
  alert('خدمة النشرة البريدية ستتوفر قريباً.');
});
fetch('/api/articles').then((r) => r.ok ? r.json() : []).then((articles) => {
  if (!articles.length) return;
  const grid = document.getElementById('newsGrid');
  const existing = grid.innerHTML;
  const cards = articles.map((article, index) => `<article class="news-card ${index === 0 ? 'feature-news' : ''}"><div class="news-art ${index % 2 ? 'art-ball' : 'art-stadium'}"><span>${index % 2 ? '🏆' : '⚽'}</span><small>${escapeHtml(article.category || 'أخبار الكرة')}</small></div><div class="news-copy"><span class="category">${escapeHtml(article.category || 'أخبار الكرة')}</span><h3>${escapeHtml(article.title)}</h3><p>${escapeHtml(article.summary || '')}</p><div class="article-meta"><span>${escapeHtml(article.author || 'KoraNKM')}</span><span>${new Date(article.createdAt).toLocaleDateString('ar')}</span></div></div></article>`).join('');
  grid.innerHTML = cards + existing;
}).catch(() => {});
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
