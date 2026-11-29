#!/usr/bin/env python3
"""Builds the Vynoriq Tools hub: tools/index.html plus one page per category.

Edit CATEGORIES / TOOLS below and run:  python3 build.py
Output goes to ./site (copy its contents into public_html/tools/).
"""
import html
import json, os, shutil
import functools
open = functools.partial(open, encoding="utf-8", newline=chr(10))   # UTF-8 + LF on Windows too (the default cp1252 broke the build)


def fit_title(t, limit=60):
    """Google cuts titles after about 60 characters, so only <title> is shortened (og:title stays complete)."""
    for a, b in ((" — Document Control Academy", " · Vynoriq Academy"), (" — free and open source | Vynoriq Tools", " — free | Vynoriq Tools")):
        if len(t) > limit and t.endswith(a):
            t = t[: -len(a)] + b
    return t
from vy_chrome import MAIN_CSS, SKIN, header, footer

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'site')

# Icons on a 24px grid, stroke style ("|" separates sub-paths).
ICONS = {
    'construction': 'M3 21h18|M5 21V9l7-5 7 5v12|M9 21v-6h6v6|M9 11h.01|M15 11h.01',
    'pdf': 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z|M14 3v5h5|M8.5 13h7|M8.5 16.5h5',
    'image': 'M4 5h16v14H4z|M4 16l5-5 4 4 3-3 4 4|M15.5 9h.01',
    'video': 'M3.5 6.5h12v11h-12z|M15.5 10l5-3v10l-5-3',
    'creators': 'M4 6.5h16v11H4z|M10 9.5v5l4.5-2.5z|M8 20.5h8',
    'marketing': 'M4 13V9l11-5v16L4 15z|M4 13h-.5|M8 15l1.5 5h3l-1.2-4.2|M18.5 9a3.5 3.5 0 0 1 0 6',
    'ai': 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z|M18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z',
    'urdu': 'M5 6h14|M12 6v3|M8 13c0-2.2 1.8-4 4-4s4 1.8 4 4-1.8 4-4 4|M7 20c2.5 0 5-1 5-3',
    'search': 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z|M20 20l-4.8-4.8',
    'check': 'M5 12.5l4.5 4.5L19 7.5',
    'arrow': 'M5 12h14|M13 6l6 6-6 6',
    'lock': 'M6 11h12v9H6z|M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    'gift': 'M4 10h16v10H4z|M3 7h18v3H3z|M12 7v13|M12 7c-2-3-5-3-5-1s3 1 5 1zm0 0c2-3 5-3 5-1s-3 1-5 1z',
    'code': 'M8 8l-4 4 4 4|M16 8l4 4-4 4|M13.5 5l-3 14',
    'device': 'M3.5 5h13v9h-13z|M7 18h6|M10 14v4|M18 9h3v11h-3z',
}

CATEGORIES = [
    ('construction', 'Construction & Engineering', '#4d84ff', 'Drawings, document control and site paperwork.', 'Bluebeam, Aconex, ProjectWise'),
    ('pdf', 'PDF & Documents', '#ff5a64', 'Merge, split, compress, sign and convert PDFs.', 'Adobe Acrobat, iLovePDF Premium'),
    ('image', 'Images & Design', '#ff5fa8', 'Compress, resize, cut out and convert images.', 'remove.bg, TinyPNG, Canva Pro'),
    ('video', 'Video & Audio', '#f5a524', 'Trim, compress and caption video and audio.', 'CapCut Pro, Submagic'),
    ('creators', 'Creators', '#8b5cf6', 'For YouTube, TikTok and Reels channels.', 'vidIQ, TubeBuddy'),
    ('marketing', 'Marketing & Social', '#ff7a1a', 'Plan, write and publish social posts.', 'Buffer, Hootsuite, Linktree Pro'),
    ('ai', 'AI Tools', '#22c58b', 'AI that runs on your own device where it can.', 'ChatPDF, Topaz, ElevenLabs'),
    ('urdu', 'Urdu Tools', '#14b8a6', 'Write, read and caption in Urdu.', 'InPage, paid Urdu OCR'),
]

# status: live | soon
TOOLS = [
    dict(slug='planmark', name='PlanMark', cat='construction', status='live', logo='planmark/logo.svg', shot='planmark/og.png',
         tagline='Drawing markup, take-off and revision compare',
         instead='Bluebeam Revu (from $260 a year per user)',
         text='Redline PDF drawings with clouds, callouts, shapes and stamps. Take off length, area and count at the sheet scale. Open the next revision and PlanMark carries your markups over and clouds every change it finds.',
         tags=['Markup', 'Take-off', 'Revision compare', 'Marked PDF + Excel log'],
         k='bluebeam alternative redline as-built shop drawing markup cloud measure area length count stamp compare pdf'),
    dict(slug='nameguard', name='NameGuard', cat='construction', status='live', logo='nameguard/logo.svg', shot='nameguard/og.png',
         tagline='File names checked before you submit',
         instead='checking names by hand before every Aconex or Unifier upload',
         text='Check a whole folder of drawing and document names against ISO 19650 or your project rule. Every wrong part is shown in red with the reason, and a corrected name is suggested.',
         tags=['ISO 19650', 'Your own rules', 'Excel export'],
         k='naming convention iso 19650 file names document control aconex unifier register'),
    dict(slug='monetization-auditor', name='Monetization Auditor', cat='creators', status='live', logo='monetization-auditor/logo.svg', shot='monetization-auditor/og.png',
         tagline='YouTube channel self-check',
         instead='paid channel audits and audit plugins',
         text='See your channel the way a monetization reviewer might: repeated titles, copy-paste descriptions, same-length videos and upload bursts, with what to fix. In English and Urdu.',
         tags=['YouTube', 'English + اردو', 'PDF report'],
         k='youtube monetization reused content channel audit creators urdu tiktok'),
    # Being built
    dict(name='Transmittal Maker', cat='construction', status='soon', instead='Aconex transmittals', text='Pick documents, get a numbered transmittal PDF and a log.'),
    dict(name='Title Block Reader', cat='construction', status='soon', instead='typing registers by hand', text='Turn a folder of drawings into a register from their title blocks.'),
    dict(name='Notice Tracker', cat='construction', status='soon', instead='contract spreadsheets', text='Notices and time-bar dates for a contract in one list.'),
    dict(name='Vynoriq CDE', cat='construction', status='soon', instead='Aconex, ProjectWise', text='An open, self-hosted document control system for projects.'),
    dict(name='PDF Studio', cat='pdf', status='soon', instead='Adobe Acrobat, iLovePDF Premium', text='Merge, split, compress, rotate, sign and number PDFs on your device.'),
    dict(name='Office to PDF', cat='pdf', status='soon', instead='paid converters', text='Word, Excel and images to PDF without uploading them.'),
    dict(name='Background Remover', cat='image', status='soon', instead='remove.bg', text='Cut out people and products in your browser.'),
    dict(name='Image Squeeze', cat='image', status='soon', instead='TinyPNG Pro', text='Compress and resize a batch of photos at once.'),
    dict(name='Passport Photo', cat='image', status='soon', instead='studio photo apps', text='Passport and visa photos at the right size for each country.'),
    dict(name='Caption Maker', cat='video', status='soon', instead='Submagic, CapCut Pro', text='Word-by-word captions for Shorts and Reels, including Urdu and Hindi.'),
    dict(name='Video Squeeze', cat='video', status='soon', instead='paid compressors', text='Trim and compress videos for WhatsApp and email.'),
    dict(name='Thumbnail Check', cat='creators', status='soon', instead='paid thumbnail testers', text='See how your thumbnail looks on phone and desktop before you post.'),
    dict(name='Social Autopilot', cat='marketing', status='soon', instead='Buffer, Hootsuite, Ocoya', text='Plan, write and post to your pages on a schedule, with your own AI.'),
    dict(name='Link Page', cat='marketing', status='soon', instead='Linktree Pro', text='A free link-in-bio page with WhatsApp and shop buttons.'),
    dict(name='Chat with PDF', cat='ai', status='soon', instead='ChatPDF', text='Ask questions about a document; answers point to the page.'),
    dict(name='Image Upscaler', cat='ai', status='soon', instead='Topaz Gigapixel', text='Make small images sharp and large.'),
    dict(name='Urdu Writer', cat='urdu', status='soon', instead='InPage', text='Type Urdu in Nastaliq and export PDF or image.'),
    dict(name='Urdu OCR', cat='urdu', status='soon', instead='paid Urdu OCR', text='Copy Urdu text out of photos and scanned pages.'),
    dict(name='Roman to Urdu', cat='urdu', status='soon', instead='manual retyping', text='Turn Roman Urdu into proper Urdu script.'),
]

# The suite tools (suite/tools.json) are live: they replace the "soon" entries with the same name.
SUITE = json.load(open(os.path.join(os.path.dirname(HERE), 'suite', 'tools.json'), encoding='utf-8'))
_suite_names = {t['name'] for t in SUITE}
TOOLS = [t for t in TOOLS if not (t['status'] == 'soon' and t['name'] in _suite_names)]
_first_soon = next(i for i, t in enumerate(TOOLS) if t['status'] == 'soon')
TOOLS[_first_soon:_first_soon] = [dict(t, status='live', logo=f"{t['slug']}/logo.svg") for t in SUITE]

E = html.escape
CAT = {c[0]: c for c in CATEGORIES}


def icon(name, size=20, sw=1.8):
    paths = ''.join(f'<path d="{d}"/>' for d in ICONS[name].split('|'))
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{paths}</svg>'


def live_card(t, root, feature=False):
    c = CAT[t['cat']]
    tags = ''.join(f'<li>{E(x)}</li>' for x in t['tags'])
    shot = (f'<img class="shot" src="{root}{t["shot"]}" alt="" loading="lazy" width="1200" height="630" />' if t.get('shot')
            else f'<div class="shot-art"><img src="{root}{t["logo"]}?v=2" alt="" width="96" height="96" loading="lazy" /><span>{E(t["tagline"])}</span></div>')
    return f'''<a class="card live{' feature' if feature else ''}" href="{root}{t["slug"]}/" data-cat="{t["cat"]}" data-k="{E(t["name"].lower() + ' ' + t["k"])}" style="--c:{c[2]}">
  <div class="shot-wrap">{shot}</div>
  <div class="card-body">
    <div class="c-top"><img src="{root}{t["logo"]}?v=2" alt="" width="52" height="52" /><span><b>{E(t["name"])}</b><small>{E(t["tagline"])}</small></span></div>
    <p class="instead"><span>Free instead of</span> {E(t["instead"])}</p>
    <p>{E(t["text"])}</p>
    <ul class="tags">{tags}</ul>
    <span class="go">Open {E(t["name"])} {icon("arrow", 18, 2)}</span>
  </div>
</a>'''


def soon_item(t):
    c = CAT[t['cat']]
    return f'''<li class="soon-i" data-cat="{t["cat"]}" data-k="{E((t["name"] + ' ' + t["instead"] + ' ' + t["text"]).lower())}" style="--c:{c[2]}">
  <span class="soon-ico">{icon(t["cat"], 18)}</span>
  <span class="soon-t"><b>{E(t["name"])}</b><span>{E(t["text"])}</span><small>Instead of {E(t["instead"])}</small></span>
  <span class="badge">Soon</span>
</li>'''


def cat_tile(c, root):
    live = sum(1 for t in TOOLS if t['cat'] == c[0] and t['status'] == 'live')
    soon = sum(1 for t in TOOLS if t['cat'] == c[0] and t['status'] == 'soon')
    count = f'{live} live · {soon} coming' if live else f'{soon} coming soon'
    return f'''<a class="cat" href="{root}{c[0]}/" style="--c:{c[2]}" data-cat="{c[0]}">
  <span class="cat-ico">{icon(c[0], 22)}</span>
  <b>{E(c[1])}</b>
  <span class="cat-d">{E(c[3])}</span>
  <span class="cat-alt">Instead of {E(c[4])}</span>
  <span class="cat-n">{count}</span>
</a>'''


CSS = open(os.path.join(HERE, 'hub.css')).read()


def page(root, cat=None):
    """root: relative path back to /tools/ ('' on the hub, '../' on a category page)."""
    title = 'Vynoriq Tools — free alternatives to the tools you pay for'
    desc = 'Free, open-source tools that run in your browser: drawing markup and take-off, file-name checks, PDF, image, video, creator, marketing, AI and Urdu tools.'
    canon = 'https://vynoriq.com/tools/'
    if cat:
        c = CAT[cat]
        title = f'{c[1]} tools — free and open source | Vynoriq Tools'
        desc = f'{c[3]} Free alternatives to {c[4]}. Runs in your browser; nothing is uploaded.'
        canon = f'https://vynoriq.com/tools/{cat}/'
    tools = [t for t in TOOLS if not cat or t['cat'] == cat]
    live = [t for t in tools if t['status'] == 'live']
    soon = [t for t in tools if t['status'] == 'soon']
    live_html = ''.join(live_card(t, root, feature=(i == 0 and not cat)) for i, t in enumerate(live)) or '<p class="empty">The first tools for this category are being built. Tell us which one you need first.</p>'
    soon_html = ''.join(soon_item(t) for t in soon)
    chips = '' if cat else '<div class="chips" role="group" aria-label="Filter by category"><button class="chip" type="button" data-f="all" aria-pressed="true">All</button>' + ''.join(
        f'<button class="chip" type="button" data-f="{c[0]}" aria-pressed="false" style="--c:{c[2]}">{E(c[1].split(" &")[0])}</button>' for c in CATEGORIES) + '</div>'
    nlive = sum(1 for t in TOOLS if t['status'] == 'live')
    nsoon = sum(1 for t in TOOLS if t['status'] == 'soon')
    if cat:
        c = CAT[cat]
        hero = f'''<section class="hero cat-hero" style="--c:{c[2]}">
  <a class="back" href="{root}">← All tools</a>
  <div class="cat-hero-row"><span class="cat-ico big">{icon(cat, 30)}</span><div><h1>{E(c[1])}</h1><p class="lead">{E(c[3])} Free instead of {E(c[4])}.</p></div></div>
</section>'''
        cats_html = ''
    else:
        live = [t for t in TOOLS if t['status'] == 'live']
        FEATURED = ['planmark', 'pdf-studio', 'nameguard', 'urdu-writer', 'monetization-auditor']
        feat = [t for s_ in FEATURED for t in live if t.get('slug') == s_]
        rest = [t for t in live if t not in feat][:8]
        inner = ''.join(f'<span class="ob" style="--a:{i * 360 // len(feat)}deg"><span class="ob-i"><img src="{root}{t["logo"]}?v=2" alt="" width="64" height="64" /><small>{E(t["name"].split()[0])}</small></span></span>' for i, t in enumerate(feat))
        outer = ''.join(f'<span class="ob" style="--a:{22 + i * 360 // max(1, len(rest))}deg"><span class="ob-i"><img class="ob-sm" src="{root}{t["logo"]}?v=2" alt="" width="44" height="44" /></span></span>' for i, t in enumerate(rest))
        hero = f'''<section class="hero">
  <div class="hero-copy">
    <p class="kicker">Vynoriq Tools</p>
    <h1>Free alternatives to <span class="hl">the tools you pay for.</span></h1>
    <p class="lead">Professional tools for construction teams, creators and everyday work. They run in your browser, your files never leave your device, and every line of code is open source.</p>
    <ul class="promises">
      <li>{icon("gift", 18)}Free, no account</li><li>{icon("lock", 18)}Files stay on your device</li><li><a href="https://github.com/vynoriq/free-tools" target="_blank" rel="noopener" style="color:inherit;text-decoration:none">{icon("code", 18)}Open source on GitHub</a></li><li>{icon("device", 18)}Phone and PC</li>
    </ul>
  </div>
  <div class="hero-art" aria-hidden="true"><div class="orb">
    <span class="orb-ring r1"></span><span class="orb-ring r2"></span><span class="orb-glow"></span>
    <span class="orb-core"><img src="{root}vynoriq-mark.svg" alt="" width="54" height="54" /></span>
    <div class="spin s-out">{outer}</div>
    <div class="spin s-in">{inner}</div>
    <span class="pill-live orb-pill">{nlive} live · {nsoon} coming</span>
  </div></div>
</section>
<section class="stats" aria-label="At a glance">
  <div><b>{nlive}</b><span>tools live now</span></div><div><b>{nsoon}</b><span>being built</span></div><div><b>{len(CATEGORIES)}</b><span>categories</span></div><div><b>0</b><span>files uploaded</span></div>
</section>'''
        cats_html = f'''<section class="sec" aria-labelledby="cats-h"><div class="sec-h"><h2 id="cats-h">Browse by category</h2></div>
<div class="cats">{''.join(cat_tile(c, root) for c in CATEGORIES)}</div></section>'''
    live_tools = [t for t in TOOLS if t['status'] == 'live' and (not cat or t['cat'] == cat)]
    crumb = [('Vynoriq', 'https://vynoriq.com/'), ('Tools', 'https://vynoriq.com/tools/')] + ([(CAT[cat][1], canon)] if cat else [])
    ld = [{'@context': 'https://schema.org', '@type': 'CollectionPage', 'name': title, 'description': desc, 'url': canon,
           'publisher': {'@type': 'Organization', 'name': 'Vynoriq', 'url': 'https://vynoriq.com/', 'logo': 'https://vynoriq.com/ai/assets/vynoriq-logo.svg'},
           'mainEntity': {'@type': 'ItemList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'item': {
               '@type': 'SoftwareApplication', 'name': 'Vynoriq ' + t['name'], 'url': f"https://vynoriq.com/tools/{t['slug']}/",
               'description': t['text'], 'applicationCategory': 'BusinessApplication' if t['cat'] == 'construction' else 'MultimediaApplication',
               'operatingSystem': 'Web browser', 'offers': {'@type': 'Offer', 'price': 0, 'priceCurrency': 'USD'}}} for i, t in enumerate(live_tools)]}},
          {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumb)]}]
    if not cat:
        ld.append({'@context': 'https://schema.org', '@type': 'WebSite', 'name': 'Vynoriq Tools', 'url': canon})
    ld_html = ''.join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in ld)
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{E(fit_title(title))}</title>
<meta name="description" content="{E(desc)}" />
<meta name="theme-color" content="#050414" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<link rel="canonical" href="{canon}" />
<link rel="icon" href="{root}vynoriq-mark.svg" type="image/svg+xml" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Vynoriq" />
<meta property="og:title" content="{E(title)}" />
<meta property="og:description" content="{E(desc)}" />
<meta property="og:url" content="{canon}" />
<meta property="og:image" content="https://vynoriq.com/tools/planmark/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="{E(title)}" />
<meta name="twitter:description" content="{E(desc)}" />
{MAIN_CSS}
{ld_html}
<style>@font-face {{ font-family: 'Schibsted'; src: url('{root}fonts/SchibstedGrotesk.woff2') format('woff2'); font-weight: 400 900; font-display: swap; }}
@font-face {{ font-family: 'Atkinson'; src: url('{root}fonts/AtkinsonHyperlegibleNext.woff2') format('woff2'); font-weight: 200 800; font-display: swap; }}
{CSS}{SKIN}</style>
</head>
<body class="ayra-site">
{header("tools")}
<main class="wrap">
{hero}
<div class="bar">
  <label class="search"><span class="sr">Search tools</span>{icon("search", 18, 2)}<input id="q" type="search" placeholder="Search, e.g. Bluebeam, PDF, ISO 19650, YouTube, Urdu" autocomplete="off" /></label>
  {chips}
</div>
{cats_html}
<section class="sec" aria-labelledby="live-h"><div class="sec-h"><h2 id="live-h">Ready to use</h2><span class="pill-live"><i></i>{len(live)} live</span></div>
<div class="grid" id="grid">{live_html}</div></section>
{f'<section class="sec" aria-labelledby="soon-h"><div class="sec-h"><h2 id="soon-h">Being built</h2><span class="muted">Tell us which one you want first.</span></div><ul class="soon" id="soon">{soon_html}</ul></section>' if soon else ''}
<p class="none" id="none">Nothing matches that yet. <a href="/contact-us">Tell us what you need</a> and we will look at building it.</p>
<section class="oss">
  <span class="oss-ico">{icon("code", 26)}</span>
  <div><b>Open source, so you can trust it</b><span>Read the code, run it on your own server, or help improve it. MIT licence.</span></div>
  <a class="btn" href="https://github.com/vynoriq/free-tools" target="_blank" rel="noopener">View on GitHub</a>
</section>
</main>
{footer()}
<script>{open(os.path.join(HERE, 'hub.js')).read()}</script>
</body>
</html>
'''


def main():
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    shutil.copytree(os.path.join(HERE, 'fonts'), os.path.join(OUT, 'fonts'))
    shutil.copy(os.path.join(HERE, 'vynoriq-mark.svg'), OUT)
    shutil.copy(os.path.join(HERE, 'dir.htaccess'), os.path.join(OUT, '.htaccess'))
    urls = ['https://vynoriq.com/tools/'] + [f'https://vynoriq.com/tools/{c[0]}/' for c in CATEGORIES] + [f"https://vynoriq.com/tools/{t['slug']}/" for t in TOOLS if t['status'] == 'live']
    open(os.path.join(OUT, 'sitemap.xml'), 'w').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{u}</loc><lastmod>2026-11-28</lastmod></url>\n' for u in urls) + '</urlset>\n')
    with open(os.path.join(OUT, 'index.html'), 'w') as f:
        f.write(page(''))
    for c in CATEGORIES:
        d = os.path.join(OUT, c[0])
        os.makedirs(d)
        with open(os.path.join(d, 'index.html'), 'w') as f:
            f.write(page('../', c[0]))
    print('built', 1 + len(CATEGORIES), 'pages into', OUT)


if __name__ == '__main__':
    main()
