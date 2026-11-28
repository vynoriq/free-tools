(function () {
  var q = document.getElementById('q'), none = document.getElementById('none');
  var items = Array.prototype.slice.call(document.querySelectorAll('#grid .card, #soon .soon-i'));
  var chips = Array.prototype.slice.call(document.querySelectorAll('.chip')), cat = 'all';
  var cats = document.querySelector('.cats'), catsSec = cats && cats.closest('.sec');
  function apply() {
    var t = q.value.trim().toLowerCase(), shown = 0;
    items.forEach(function (c) {
      var text = (c.textContent + ' ' + (c.getAttribute('data-k') || '')).toLowerCase();
      var ok = (cat === 'all' || c.getAttribute('data-cat') === cat) && (!t || text.indexOf(t) !== -1);
      c.hidden = !ok; if (ok) shown++;
    });
    if (catsSec) catsSec.hidden = !!t || cat !== 'all';
    none.style.display = shown ? 'none' : 'block';
  }
  q.addEventListener('input', apply);
  chips.forEach(function (b) {
    b.addEventListener('click', function () {
      cat = b.getAttribute('data-f');
      chips.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      apply();
    });
  });
  var t = document.querySelector('.menu-t'), nav = document.getElementById('nav');
  if (t && nav) t.addEventListener('click', function () { var o = nav.classList.toggle('open'); t.setAttribute('aria-expanded', String(o)); });
})();
