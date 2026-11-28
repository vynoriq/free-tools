"""Shared Vynoriq site chrome: the same header, footer and stylesheets as the main vynoriq.com (Glass Aurora).

Keep this file identical in tools-hub/ and academy/.
"""

MAIN_CSS = '''<link rel="stylesheet" href="https://vynoriq.com/ai/assets/ayra-site.css" />
<link rel="stylesheet" href="https://vynoriq.com/ai/assets/ayra-glass.css" />'''

WIN = '<svg class="ay-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5 10.5 4.5v7H3zM12 4.3 21 3v8.5h-9zM3 12.5h7.5v7L3 18.5zM12 12.5h9V21l-9-1.3z" fill="currentColor" stroke="none"></path></svg>'

NAV = [('home', 'https://vynoriq.com/', 'Home'), ('features', 'https://vynoriq.com/features', 'Features'),
       ('pricing', 'https://vynoriq.com/pricing', 'Pricing'), ('guide', 'https://vynoriq.com/guide', 'Guide'),
       ('tools', 'https://vynoriq.com/tools/', 'Tools'), ('academy', 'https://vynoriq.com/academy/', 'Academy'), ('gaming', 'https://vynoriq.com/gaming', 'Gaming'),
       ('about', 'https://vynoriq.com/about', 'About'), ('contact', 'https://vynoriq.com/contact-us', 'Contact')]


# 27 Nov: Tools (Free) + Academy dropdown — main site ke ayra_layout.php (ay_nav_dd) mein bhi bilkul yahi
DD_CSS = '/* 27 Nov: Tools (Free) + Academy dropdowns — same block on main site and /tools /academy */ .ay-nav .free{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;font-size:9.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;vertical-align:2px;color:#03160c;background:linear-gradient(90deg,#3ef08a,#1fd18f)} .ay-dd{position:relative;display:flex} .ay-dd>a .car{display:inline-block;margin-left:5px;font-size:10px;font-style:normal;opacity:.65;transition:transform .2s} .ay-dd:hover>a .car,.ay-dd:focus-within>a .car{transform:rotate(180deg)} .ay-dd-m{position:absolute;top:calc(100% + 10px);left:50%;min-width:260px;padding:6px;border-radius:16px;background:rgba(10,12,30,.97);border:1px solid rgba(255,255,255,.13);box-shadow:0 26px 60px -18px rgba(0,0,0,.95);display:flex;flex-direction:column;gap:2px;opacity:0;pointer-events:none;transform:translate(-50%,-6px);transition:opacity .18s,transform .18s;z-index:80} .ay-dd-m:before{content:"";position:absolute;left:0;right:0;top:-12px;height:12px} .ay-dd:hover .ay-dd-m,.ay-dd:focus-within .ay-dd-m{opacity:1;pointer-events:auto;transform:translate(-50%,0)} .ayra-site .ay-nav .ay-dd-m a{display:block;padding:9px 12px;border-radius:10px;white-space:nowrap;color:#eef1ff} .ay-dd-m a small{display:block;font-size:12px;font-weight:400;opacity:.62;margin-top:1px} .ayra-site .ay-nav .ay-dd-m a.dd-all{margin-top:4px;border-top:1px solid rgba(255,255,255,.08);border-radius:0 0 10px 10px;color:#3ff5ec;font-weight:600} @media (max-width:1060px){   .ay-dd{display:block;border-top:1px solid rgba(255,255,255,.06)}   .ay-dd>a .car,.ay-dd-m:before,.ay-dd-m a small{display:none}   .ay-dd-m{position:static;opacity:1;pointer-events:auto;transform:none!important;min-width:0;padding:0 0 6px 14px;background:none;border:0;box-shadow:none}   .ayra-site .ay-nav .ay-dd-m a{display:flex;align-items:center;justify-content:space-between;min-height:42px;padding:0 14px;font-size:15px;font-weight:500;color:#c9cfee;border-top:0}   .ayra-site .ay-nav .free{margin-left:auto} } @media (min-width:1061px) and (max-width:1220px){.ayra-site .ay-top .ay-in{gap:12px}.ayra-site .ay-nav a{padding:7px 9px;font-size:13.5px}.ay-nav .free{margin-left:4px;padding:1px 5px}.ay-dd>a .car{margin-left:3px}} /* 28 Nov: mobile menu kahin bhi khule — html par overflow:hidden se sticky header page ke upar chala jata tha */ html.ay-menu-open{overflow:visible!important}html.ay-menu-open body{overflow:hidden!important}'
DD_HTML = '<div class="ay-dd"><a href="{U}tools/" class="{ON_TOOLS}">Tools<span class="free">Free</span><i class="car">&#9662;</i></a><div class="ay-dd-m"><a href="{U}tools/planmark/">PlanMark<small>PDF markup &amp; take-off for drawings</small></a><a href="{U}tools/nameguard/">NameGuard<small>Drawing file name checker</small></a><a href="{U}tools/monetization-auditor/">Monetization Auditor<small>YouTube reused-content self-check</small></a><a class="dd-all" href="{U}tools/">All free tools &rarr;</a></div></div><div class="ay-dd"><a href="{U}academy/" class="{ON_ACADEMY}">Academy<i class="car">&#9662;</i></a><div class="ay-dd-m"><a href="{U}academy/">Document Control Academy<small>Free lessons for beginners</small></a><a href="{U}academy/interview-cheat-sheet/">Interview cheat sheet<small>One-page revision for Civil &amp; MEP</small></a><a href="{U}course">Ayra Course<span class="soon">Coming soon</span><small>Learn Ayra step by step</small></a></div></div>'


def header(current):
    def one(k, h, t):
        if k == 'tools':
            return '<style>' + DD_CSS + '</style>' + DD_HTML.replace('{U}', 'https://vynoriq.com/').replace('{ON_TOOLS}', 'on' if current == 'tools' else '').replace('{ON_ACADEMY}', 'on' if current == 'academy' else '')
        if k == 'academy':
            return ''
        return f'<a href="{h}" class="{"on" if k == current else ""}"{" aria-current=\"page\"" if k == current else ""}>{t}</a>'
    links = ''.join(one(k, h, t) for k, h, t in NAV)
    return f'''<header class="ay-top"><div class="ay-in">
  <a class="ay-brand" href="https://vynoriq.com/"><img class="vy-logo" src="https://vynoriq.com/ai/assets/vynoriq-logo.svg" alt="Vynoriq logo" width="40" height="40" /><span>Vynoriq</span></a>
  <nav class="ay-nav" id="ayNav" aria-label="Site">{links}<a class="ay-nav-m" href="https://vynoriq.com/account">Sign in</a></nav>
  <div class="ay-act">
    <a class="ay-link" href="https://vynoriq.com/account">Sign in</a><a class="ay-btn" href="https://vynoriq.com/download">{WIN} Download</a>
    <button class="ay-burger" type="button" aria-label="Menu" aria-expanded="false" onclick="var n=document.getElementById('ayNav'),o=n.classList.toggle('open');this.setAttribute('aria-expanded',o);this.textContent=o?'\\u2715':'\\u2630';document.documentElement.classList.toggle('ay-menu-open',o)">&#9776;</button>
  </div>
</div></header>'''


def footer(extra_col=None):
    cols = [
        ('Ayra', [('Overview', 'https://vynoriq.com/'), ('Features', 'https://vynoriq.com/features'), ('Pricing', 'https://vynoriq.com/pricing'), ('Download', 'https://vynoriq.com/download'), ('Setup guide', 'https://vynoriq.com/guide')]),
        ('Free tools', [('All tools', 'https://vynoriq.com/tools/'), ('PlanMark', 'https://vynoriq.com/tools/planmark/'), ('NameGuard', 'https://vynoriq.com/tools/nameguard/'), ('Monetization Auditor', 'https://vynoriq.com/tools/monetization-auditor/'), ('Construction tools', 'https://vynoriq.com/tools/construction/')]),
        ('Academy', [('Document Control Academy', 'https://vynoriq.com/academy/'), ('Interview cheat sheet', 'https://vynoriq.com/academy/interview-cheat-sheet/'), ('Civil basics', 'https://vynoriq.com/academy/civil-how-a-building-is-built/'), ('Glossary', 'https://vynoriq.com/academy/glossary/'), ('Ask Asad', 'https://vynoriq.com/academy/ask/')]),
        ('Company', [('About', 'https://vynoriq.com/about'), ('Contact', 'https://vynoriq.com/contact-us'), ('Privacy', 'https://vynoriq.com/privacy'), ('Terms', 'https://vynoriq.com/terms'), ('Refunds', 'https://vynoriq.com/refund')]),
    ]
    if extra_col:
        cols[2] = extra_col
    col_html = ''.join(f'<div class="ay-foot-col"><h4>{h}</h4>' + ''.join(f'<a href="{u}">{t}</a>' for t, u in links) + '</div>' for h, links in cols)
    return f'''<footer class="ay-foot vy-foot"><div class="ay-in">
  <div class="ay-foot-top vy-foot-top">
    <div class="ay-foot-brand">
      <a class="ay-brand" href="https://vynoriq.com/"><img class="vy-logo" src="https://vynoriq.com/ai/assets/vynoriq-logo.svg" alt="Vynoriq logo" width="40" height="40" /><span>Vynoriq</span></a>
      <p>Ayra, the Urdu and English AI companion for Windows, plus free tools and lessons for construction teams and creators.</p>
      <a class="ay-btn" href="https://vynoriq.com/download">{WIN} Download Ayra</a>
    </div>
    {col_html}
  </div>
  <div class="vy-foot-bottom"><span>&copy; 2026 Vynoriq. Made in Pakistan.</span><span>Free tools run in your browser. Your files never leave your device.</span></div>
</div></footer>'''


# Shared skin: maps the Glass Aurora tokens onto the tool and academy components.
SKIN = '''
body.ayra-site { --bg:#050414; --bg-1:rgba(255,255,255,.05); --bg-2:#0d0b24; --ink:#fff; --ink-2:#d6dcf5; --muted:#b9c1e2; --faint:#8790b8;
  --accent:#3ff5ec; --accent-2:#7ff8f2; --violet:#a184ff; --gold:#3ff5ec; --gold-2:#9ffaf5; --line:rgba(255,255,255,.12); --line-2:rgba(255,255,255,.22);
  --display:'Bricolage Grotesque', Sora, Inter, sans-serif; --body: Inter, 'Work Sans', 'Segoe UI', system-ui, sans-serif;
  --glass: linear-gradient(140deg, rgba(255,255,255,.115), rgba(255,255,255,.035) 55%, rgba(255,255,255,.06));
  --glass-line: rgba(255,255,255,.16); --glass-hi: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(255,255,255,.04);
  --glass-shadow: 0 24px 60px -18px rgba(0,0,0,.55); font-family: var(--body); color: var(--ink); }
.ayra-site main, .ayra-site .vy-main { position: relative; z-index: 1; }
.ayra-site h1, .ayra-site h2, .ayra-site h3 { font-family: var(--display); letter-spacing: -.03em; }
.ayra-site h1 .hl, .ayra-site .hl { background: linear-gradient(90deg, #3ff5ec, #a184ff); -webkit-background-clip: text; background-clip: text; color: transparent; }
.ayra-site .btn { border-radius: 999px; }
.ayra-site .btn.primary, .ayra-site .btn.cta { background: #fff; border-color: #fff; color: #0a0820; box-shadow: 0 12px 30px -12px rgba(255,255,255,.45); }
.ayra-site .btn.primary:hover { background: #eef1ff; }
.ayra-site .btn:not(.primary):not(.wa) { background: rgba(255,255,255,.07); border-color: rgba(255,255,255,.18); color: #fff; backdrop-filter: blur(22px) saturate(170%); -webkit-backdrop-filter: blur(22px) saturate(170%); box-shadow: var(--glass-hi); }
.vy-foot { margin-top: 70px; }
.vy-foot-top { display: grid; grid-template-columns: 1.5fr repeat(4, 1fr); gap: 28px; align-items: start; }
.vy-foot .ay-foot-brand p { color: var(--muted); max-width: 36ch; }
.vy-foot .ay-foot-col { display: grid; gap: 8px; align-content: start; }
.vy-foot .ay-foot-col h4 { margin: 0 0 4px; }
.vy-foot .ay-foot-col a { color: var(--muted); text-decoration: none; }
.vy-foot .ay-foot-col a:hover { color: #fff; }
.vy-foot-bottom { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; margin-top: 28px; padding: 18px 0 26px; border-top: 1px solid var(--line); color: var(--faint); font-size: .86rem; }
@media (max-width: 900px) { .vy-foot-top { grid-template-columns: 1fr 1fr; } .vy-foot .ay-foot-brand { grid-column: 1 / -1; } }
/* 28 Nov: use more of big desktop screens; header and content stay lined up */
@media (min-width: 1440px) { .ayra-site header.ay-top { max-width: 1320px; } .ayra-site .wrap { max-width: 1340px; } }
@media (min-width: 1800px) { .ayra-site header.ay-top { max-width: 1440px; } .ayra-site .wrap { max-width: 1460px; } body.ayra-site { font-size: 17px; } }
@media (max-width: 600px) { .vy-foot-top { gap: 22px 16px; } .vy-foot-bottom { flex-direction: column; } }
'''
