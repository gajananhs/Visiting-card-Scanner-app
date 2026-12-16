// Support hosts without rewrites: /?c=<slug> forwards to the card page.
(function () {
  var s = new URLSearchParams(location.search).get('c');
  if (s && /^[0-9A-Za-z]{10,32}$/.test(s)) location.replace('/card.html?s=' + s);
})();

// An event invitation opened earlier in this browser (see invite.js) can be
// picked up again from the home page, e.g. after installing the app.
(function () {
  var saved = null;
  try {
    saved = JSON.parse(localStorage.getItem('ecs.pendingInvite.v1') || 'null');
  } catch (e) {
    saved = null;
  }
  if (!saved || !/^[0-9a-f]{64}$/.test(saved.token || '') || !(Date.now() - saved.savedAt < 31 * 24 * 60 * 60 * 1000)) return;
  var main = document.querySelector('main');
  if (!main) return;
  var link = document.createElement('a');
  link.className = 'inv-resume';
  link.href = '/invite/' + saved.token;
  link.textContent = 'You have an event invitation — continue';
  main.insertBefore(link, main.children[1] || null);
})();
