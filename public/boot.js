// Eigene Datei statt im HTML, weil die Sicherheitsregeln der Seite eingebetteten Code verbieten.
(function () {
  // In fremde Seiten eingebettet könnte jemand Klicks unterschieben. Dann gar nicht erst starten.
  if (window.top !== window.self) { document.documentElement.innerHTML = ''; return; }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
  var intro = document.getElementById('intro'), begin = performance.now(), done = false;
  for (var n = 0; n < 16; n++) {
    var flake = document.createElement('i'), size = 3 + (n * 7) % 6;
    flake.style.cssText = 'left:' + ((n * 61) % 100) + '%;width:' + size + 'px;height:' + size + 'px;opacity:' + (0.5 + (n % 5) / 10) + ';animation-duration:' + (5 + (n * 3) % 6) + 's;animation-delay:-' + ((n * 17) % 9) + 's';
    intro.appendChild(flake);
  }
  function hide() {
    if (done) return;
    done = true;
    var least = matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 2350;
    setTimeout(function () {
      intro.className = 'weg';
      document.documentElement.setAttribute('data-intro', 'weg');
      setTimeout(function () { intro.remove(); }, 700);
    }, Math.max(0, least - (performance.now() - begin)));
  }
  window.addEventListener('alpnivo:bereit', hide);
  setTimeout(hide, 9000); // falls etwas hängt, trotzdem die App zeigen
})();
