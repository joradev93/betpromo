// BetPromoAI capture bookmarklet. Dev-only.
// Runs in the page, packs the current DOM into a bundle and downloads it as JSON.
// Turn the download into a fixture with: pnpm capture import <file>
(() => {
  const bundle = {
    version: 1,
    url: location.href,
    captured_at: new Date().toISOString(),
    viewport: { width: innerWidth, height: innerHeight },
    // The DOM does not keep the doctype; add it back so page.html is a full document.
    html: '<!doctype html>\n' + document.documentElement.outerHTML,
  };
  const host = location.hostname.replace(/^www\./, '');
  const stamp = bundle.captured_at.replace(/[:.]/g, '-');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(bundle)], { type: 'application/json' }));
  link.download = 'capture-' + host + '-' + stamp + '.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
})();
