const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
toggle?.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? '✕' : '☰';
});
nav?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
  nav.classList.remove('open');
  toggle?.setAttribute('aria-expanded', 'false');
  if (toggle) toggle.textContent = '☰';
}));

// Borda do header ao rolar
const header = document.querySelector('.site-header');
const onScroll = () => header?.classList.toggle('scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Abas de recursos
const tabs = [...document.querySelectorAll('.feature-tabs [role="tab"]')];
const selectTab = tab => {
  tabs.forEach(t => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
};
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', e => {
    const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const next = tabs[(i + dir + tabs.length) % tabs.length];
    next.focus();
    selectTab(next);
  });
});

// Resposta da IA sendo "digitada" no hero
const stream = document.querySelector('[data-stream]');
if (stream && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const nodes = [];
  stream.querySelectorAll('p, li').forEach(el => { nodes.push([el, el.textContent]); el.textContent = ''; });
  stream.classList.add('streaming');
  let n = 0;
  const typeNext = () => {
    if (n >= nodes.length) return;
    const [el, text] = nodes[n];
    const block = el.closest('ul') || el;
    block.style.opacity = 1; el.style.opacity = 1;
    el.classList.add('caret');
    let c = 0;
    const tick = () => {
      c += 2;
      el.textContent = text.slice(0, c);
      if (c < text.length) setTimeout(tick, 18);
      else { el.classList.remove('caret'); n++; setTimeout(typeNext, 160); }
    };
    tick();
  };
  setTimeout(typeNext, 1100);
}
