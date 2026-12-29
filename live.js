'use strict';
// Live updates. While the game is open it checks whether the site's files have changed.
// Once a change is confirmed and nothing is moving, the page swaps to the new version and
// game.js puts the level back as it was. There is no version number to remember to bump.
{
  const FILES = ['index.html', 'style.css', 'engine.js', 'game.js', 'live.js'];
  const EVERY = 45000, SIG = 'bus-bay-fever-version';
  let current = null, seen = null, ready = false, checking = false;
  try { current = localStorage.getItem(SIG); } catch { /* no storage */ }
  const bootedOffline = !navigator.onLine;

  async function signature() {
    const tags = await Promise.all(FILES.map(async f => {
      const r = await fetch(f, { method: 'HEAD', cache: 'no-store' });
      const tag = r.headers.get('etag') || r.headers.get('last-modified');
      if (!r.ok || !tag) throw new Error('no version information');
      return tag.replace(/^W\//, '');
    }));
    return tags.join('|');
  }
  function remember(sig) { current = sig; try { localStorage.setItem(SIG, sig); } catch { /* no storage */ } }

  async function check() {
    if (checking || ready || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      const sig = await signature();
      if (sig === current) seen = null;
      else if (sig === seen) { remember(sig); ready = true; apply(); } // same new version twice: it has settled
      else { seen = sig; setTimeout(check, 4000); }
    } catch { /* offline or not served from a website: try again later */ }
    checking = false;
  }
  function apply() {
    if (!ready || !canReload()) return;
    keepGame();
    try { sessionStorage.setItem('updated', '1'); } catch { /* no storage */ }
    location.reload();
  }
  window.applyUpdate = apply; // game.js calls this whenever the board goes still

  (async () => {
    // Loaded online, the page is already the newest version. Loaded offline, it is the last one saved.
    if (!bootedOffline || !current) { try { remember(await signature()); } catch { /* try later */ } }
    setInterval(check, EVERY);
    document.addEventListener('visibilitychange', check);
    addEventListener('online', check);
  })();
}
