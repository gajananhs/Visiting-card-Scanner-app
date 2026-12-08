// Support hosts without rewrites: /?c=<slug> forwards to the card page.
(function () {
  var s = new URLSearchParams(location.search).get('c');
  if (s && /^[0-9A-Za-z]{10,32}$/.test(s)) location.replace('/card.html?s=' + s);
})();
