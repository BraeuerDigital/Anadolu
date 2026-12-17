// Nur für ausdrücklich aufgerufene Testlinks. Keine dauerhafte Freischaltung.
export const testing = new URLSearchParams(globalThis.location?.search).get('test') === '1';

export function initTestMode() {
  if (!testing) return;
  document.documentElement.classList.add('is-testing');
  document.title = 'Testmodus · ' + document.title;
  const robots = document.createElement('meta');
  robots.name = 'robots';
  robots.content = 'noindex, nofollow';
  document.head.append(robots);

  // Die Vorschau folgt nur internen Navigationslinks innerhalb dieses Projekts.
  const base = new URL(document.querySelector('[data-order]').dataset.root || './', document.baseURI);
  for (const link of document.querySelectorAll('a[href]')) {
    if (link.protocol === 'tel:') {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled','true');
      link.title = 'Telefon im Testmodus deaktiviert';
      continue;
    }
    const url = new URL(link.href);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) continue;
    url.searchParams.set('test', '1');
    link.href = url.href;
  }
  const exit = document.createElement('a');
  const normal = new URL(location.href);
  normal.searchParams.delete('test');
  exit.href = normal.href;
  exit.className = 'test-exit';
  exit.innerHTML = '<strong>Testmodus</strong><span>Beenden</span>';
  exit.setAttribute('aria-label','Testmodus beenden');
  exit.addEventListener('click', () => {
    try { sessionStorage.removeItem('anadolu-testbestellung'); } catch { /* privates Fenster */ }
  });
  document.querySelector('.top__status').replaceWith(exit);
  document.querySelector('#order-h').textContent = 'Testbestellung';
  document.querySelector('.order__note').textContent =
    'Dein Test ist abgeschlossen. Es wurde nichts übermittelt. Du kannst die Auswahl ändern oder den Testkorb leeren.';
  document.querySelector('.order__reset').textContent = 'Testkorb leeren';
}
