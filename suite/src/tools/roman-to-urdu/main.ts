import { btn, h, icon, mount, on, shell, store, toast } from '../../kit/kit';
import { romanToUrdu, wordCount } from '../urdu/translit';
import './style.css';

const META = { name: 'Roman to Urdu', tagline: 'Roman Urdu into Urdu script', slug: 'roman-to-urdu' };
let src = store.get('vy_ru_src') ?? 'Assalam o Alaikum! Aap kaise hain? Main theek hoon, shukriya.';

function render() {
  const input = h('textarea', { class: 'ru-in', placeholder: 'Type or paste Roman Urdu, e.g. "aap kaise hain"', 'aria-label': 'Roman Urdu', spellcheck: 'false' });
  input.value = src;
  const out = h('textarea', { class: 'ru-out', dir: 'rtl', lang: 'ur', 'aria-label': 'Urdu', spellcheck: 'false' });
  out.value = romanToUrdu(src);
  let edited = false;
  on(input, 'input', () => { src = input.value; store.set('vy_ru_src', src); if (!edited) out.value = romanToUrdu(src); });
  on(out, 'input', () => { edited = true; reconvert.hidden = false; });
  const reconvert = btn('Convert again (your edits will be replaced)', () => { edited = false; out.value = romanToUrdu(src); reconvert.hidden = true; }, 'sm');
  reconvert.hidden = true;
  mount(shell(META, { title: 'Roman Urdu into proper Urdu script.', lead: `Paste messages written in English letters, like "aap kaise hain", and get Urdu script you can copy anywhere. About ${wordCount()} common words come from a word list and the rest are spelled out by rules, so check names and rare words and fix them in place.` },
    h('div', { class: 'ru-grid' },
      h('section', { class: 'k-card' }, h('h2', {}, 'Roman Urdu'), input),
      h('section', { class: 'k-card' }, h('h2', {}, 'اردو'), out,
        h('div', { class: 'k-row' },
          btn([icon('copy', 17), 'Copy Urdu'], async () => { try { await navigator.clipboard.writeText(out.value); toast('Copied.'); } catch { out.select(); toast('Press Ctrl+C to copy.', 'bad'); } }, 'primary'),
          btn([icon('edit', 17), 'Open in Urdu Writer'], () => { store.set('vy_uw_in', out.value); location.href = '../urdu-writer/'; }),
          reconvert)))));
}

render();
