// Voctails-Seite: Navigation, Konzerttermine (Kreatief-Ticketshop über /api/voctails-events),
// Foto-Lightbox und Kontaktformular (über /api/kontakt mit Rechenaufgabe).
(function () {
  var nav = document.getElementById('nav');
  function onScroll() {
    nav.classList.toggle('is-solid', window.scrollY > 40);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // --- Konzerte ---
  var eventsEl = document.getElementById('events');
  var MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  function berlinParts(iso) {
    var parts = {};
    new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin', weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(iso)).forEach(function (p) { parts[p.type] = p.value; });
    return parts;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  var TICKETSHOP = 'https://www.kreatief-neckarsulm.de/';
  // Der Ticketshop nennt nur den Saal – für Ortsfremde die Adresse ergänzen.
  function fullLocation(name) {
    if (/kreatief/i.test(name || '')) return 'Kreatief-Kulturkeller, Marktstraße 42, Neckarsulm';
    if (/baukelter/i.test(name || '')) return 'Baukelter Weinsberg, Michael-Beheim-Saal, Seufferheldstraße 14';
    return name || '';
  }
  function shortLocation(name) {
    if (/kreatief/i.test(name)) return 'Kreatief-Kulturkeller, Neckarsulm';
    return name.split(',')[0];
  }
  function euro(n) {
    return (Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : n.toFixed(2).replace('.', ',')) + ' €';
  }
  function priceText(e) {
    var parts = [];
    function part(label, full, red) {
      if (typeof full !== 'number') return;
      parts.push(label + ' ' + euro(full) + (typeof red === 'number' && red < full ? ' (ermäßigt ' + euro(red) + ')' : ''));
    }
    part('Vorverkauf', e.pricePresale, e.pricePresaleReduced);
    part('Abendkasse', e.priceNormal, e.priceReduced);
    return parts.length ? parts.join(' · ') + ' · Preise pro Person' : '';
  }
  function valid(iso) {
    return !!iso && !isNaN(new Date(iso).getTime());
  }
  function time(iso) {
    var p = berlinParts(iso);
    return p.hour + ':' + p.minute + ' Uhr';
  }
  function setNext(text, url) {
    var next = document.getElementById('next');
    if (!next) return;
    if (!text) { next.hidden = true; return; }
    document.getElementById('next-text').textContent = text;
    if (url) { next.href = url; next.target = '_blank'; next.rel = 'noopener'; }
  }

  function showEmpty() {
    eventsEl.textContent = '';
    eventsEl.appendChild(el('li', 'events-empty', 'Gerade stehen keine Termine fest. Neue Konzerte findest du immer zuerst im Ticketshop des Kreatief – oder du bestellst den Newsletter.'));
    setNext('');
  }

  // Baut die Liste erst vollständig auf und tauscht sie dann aus – geht dabei etwas schief,
  // bleiben die fest eingetragenen Konzerte stehen. Gibt zurück, ob etwas angezeigt wurde.
  function renderEvents(items) {
    var frag = document.createDocumentFragment();
    var next = null;
    items.forEach(function (e) {
      if (!valid(e.start)) return;
      var p = berlinParts(e.start);
      var li = el('li', 'event');
      var date = el('div', 'event-date');
      date.appendChild(el('span', 'wd', p.weekday.slice(0, 2)));
      date.appendChild(el('span', 'd', p.day));
      date.appendChild(el('span', 'm', MONTHS[+p.month - 1] + ' ' + p.year));
      var info = el('div', 'event-info');
      info.appendChild(el('div', 'event-title', e.title));
      var when = p.weekday + (e.allDay ? '' : ', ' + p.hour + ':' + p.minute + ' Uhr') + (valid(e.doors) ? ' · Einlass ' + time(e.doors) : '');
      info.appendChild(el('div', 'event-meta', when));
      var loc = fullLocation(e.location);
      if (loc) info.appendChild(el('div', 'event-meta', loc));
      var price = priceText(e);
      if (price) info.appendChild(el('div', 'event-price', price));
      // „Ausverkauft“ zeigt nur der Ticketshop selbst – hier bleibt der Knopf immer aktiv.
      if (typeof e.remainingTickets === 'number' && e.remainingTickets > 0 && e.remainingTickets <= 15) {
        info.appendChild(el('span', 'event-flag', 'Nur noch wenige Karten'));
      }
      var btn = el('a', 'btn btn-yellow event-btn', 'Tickets kaufen');
      btn.href = e.url || TICKETSHOP;
      btn.target = '_blank';
      btn.rel = 'noopener';
      li.appendChild(date);
      li.appendChild(info);
      li.appendChild(btn);
      frag.appendChild(li);
      if (!next) {
        next = {
          text: p.weekday.slice(0, 2) + ', ' + ('0' + p.day).slice(-2) + '.' + ('0' + p.month).slice(-2) + '.' + p.year +
            (e.allDay ? '' : ' · ' + p.hour + ':' + p.minute + ' Uhr') + (e.location ? ' · ' + shortLocation(e.location) : ''),
          url: e.url || TICKETSHOP,
        };
      }
    });
    if (!next) return false;
    eventsEl.textContent = '';
    eventsEl.appendChild(frag);
    setNext(next.text, next.url);
    return true;
  }

  // Rückfallebene: Die fest eingetragenen Konzerte bleiben stehen, nur Vergangenes verschwindet.
  function keepStatic() {
    var cutoff = Date.now() - 2 * 60 * 60 * 1000;
    var first = null;
    eventsEl.querySelectorAll('[data-start]').forEach(function (li) {
      if (new Date(li.dataset.start).getTime() < cutoff) li.remove(); else if (!first) first = li;
    });
    if (!first) return showEmpty();
    var link = first.querySelector('a.event-btn');
    setNext(first.dataset.next, link && link.href);
  }

  // Leere oder unbrauchbare Live-Antwort → ebenfalls Rückfallebene (sie zeigt selbst „keine Termine“,
  // sobald alle fest eingetragenen Konzerte vorbei sind).
  fetch('/api/voctails-events')
    .then(function (r) { if (!r.ok) throw new Error('Status ' + r.status); return r.json(); })
    .then(function (data) {
      var ok = false;
      try { ok = !data.fallback && renderEvents(data.items || []); } catch (err) { ok = false; }
      if (!ok) keepStatic();
    })
    .catch(keepStatic);

  // --- Lightbox ---
  var lb = document.getElementById('lightbox');
  var lbImg = lb.querySelector('img');
  document.getElementById('gallery').addEventListener('click', function (ev) {
    var img = ev.target.closest('button') && ev.target.closest('button').querySelector('img');
    if (!img) return;
    lbImg.src = img.src;
    lbImg.alt = img.alt;
    lbFrom = ev.target.closest('button');
    lb.hidden = false;
    lb.querySelector('.lb-close').focus();
  });
  var lbFrom = null;
  function closeLb() {
    if (lb.hidden) return;
    lb.hidden = true;
    if (lbFrom) lbFrom.focus();
  }
  lb.addEventListener('click', closeLb);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeLb(); });

  // --- Kontaktformular ---
  var form = document.getElementById('form');
  var status = form.querySelector('.form-status');
  var captchaQ = form.querySelector('.captcha-q');

  function loadCaptcha() {
    captchaQ.textContent = '…';
    form.dataset.captchaToken = '';
    fetch('/api/captcha')
      .then(function (r) { return r.json(); })
      .then(function (d) { captchaQ.textContent = d.question; form.dataset.captchaToken = d.token; })
      .catch(function () { captchaQ.textContent = '?'; });
  }
  loadCaptcha();

  // "Jetzt melden" bei Mitsingen füllt die Nachricht vor.
  document.querySelectorAll('[data-topic]').forEach(function (a) {
    a.addEventListener('click', function () {
      var msg = form.elements.message;
      if (!msg.value.trim()) msg.value = a.dataset.topic + '\n\n';
    });
  });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = form.elements;
    status.className = 'form-status';
    if (!f.name.value.trim() || !f.email.value.trim() || !f.message.value.trim() || !f.captchaAnswer.value.trim()) {
      status.textContent = 'Bitte fülle alle Felder aus.';
      status.classList.add('is-error');
      return;
    }
    var btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    status.textContent = 'Wird gesendet …';
    fetch('/api/kontakt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: f.name.value.trim(),
        email: f.email.value.trim(),
        message: f.message.value.trim(),
        website: f.website.value,
        captchaAnswer: f.captchaAnswer.value.trim(),
        captchaToken: form.dataset.captchaToken,
        source: 'voctails',
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d.ok) {
          form.reset();
          status.textContent = 'Danke! Deine Nachricht ist angekommen – wir melden uns.';
          status.classList.add('is-ok');
        } else {
          status.textContent = d.error || 'Das hat leider nicht geklappt.';
          status.classList.add('is-error');
        }
        loadCaptcha();
      })
      .catch(function () {
        status.textContent = 'Das hat leider nicht geklappt. Bitte schreib direkt an martin.renner@gmail.com.';
        status.classList.add('is-error');
      })
      .finally(function () { btn.disabled = false; });
  });
})();
