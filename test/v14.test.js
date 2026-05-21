const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('v1.4 chat composer stays pinned at the bottom while messages scroll independently', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/styles.css'), 'utf8');

  assert.match(html, /<footer[^>]+id="composer-shell"[^>]*>/, 'composer footer should have a stable shell id');
  assert.match(html, /id="composer"/, 'composer textarea should remain available');
  assert.match(css, /body\s*\{[^}]*height:\s*100vh[^}]*overflow:\s*hidden/s, 'viewport should not page-scroll away from the composer');
  assert.match(css, /main\s*\{[^}]*height:\s*100vh[^}]*min-height:\s*0/s, 'main chat column should be a fixed viewport-height grid');
  assert.match(css, /#messages\s*\{[^}]*overflow-y:\s*auto[^}]*min-height:\s*0/s, 'message history should be the independent scroll region');
  assert.match(css, /#composer-shell\s*\{[^}]*position:\s*sticky[^}]*bottom:\s*0[^}]*z-index:\s*10/s, 'composer shell should stay pinned at the bottom');
});
