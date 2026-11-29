"""Write <slug>/index.html for every tool in tools.json (title, SEO, JSON-LD, a no-JS fallback).
Run: py -3.12 make_pages.py"""
import html
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
TOOLS = json.load(open(os.path.join(HERE, 'tools.json'), encoding='utf-8'))
E = html.escape


def page(t):
    url = f"https://vynoriq.com/tools/{t['slug']}/"
    desc = t.get('meta', t['text'])   # short Google description when the long text is over ~160 chars
    ld = [
        {'@context': 'https://schema.org', '@type': 'SoftwareApplication', 'name': 'Vynoriq ' + t['name'], 'url': url, 'description': desc,
         'applicationCategory': 'BusinessApplication' if t['cat'] == 'construction' else 'MultimediaApplication',
         'operatingSystem': 'Web browser (Windows, macOS, Android, iOS)', 'isAccessibleForFree': True,
         'offers': {'@type': 'Offer', 'price': 0, 'priceCurrency': 'USD'},
         'publisher': {'@type': 'Organization', 'name': 'Vynoriq', 'url': 'https://vynoriq.com/', 'logo': 'https://vynoriq.com/ai/assets/vynoriq-logo.svg'}},
        {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Vynoriq', 'item': 'https://vynoriq.com/'},
            {'@type': 'ListItem', 'position': 2, 'name': 'Tools', 'item': 'https://vynoriq.com/tools/'},
            {'@type': 'ListItem', 'position': 3, 'name': t['name'], 'item': url}]},
    ]
    lds = ''.join(f'<script type="application/ld+json">{json.dumps(x, ensure_ascii=False)}</script>' for x in ld)
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{E(t['title'])} | Vynoriq</title>
  <meta name="description" content="{E(desc)}" />
  <meta name="theme-color" content="#06070b" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="{url}" />
  <link rel="icon" href="./logo.svg?v=1" type="image/svg+xml" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Vynoriq" />
  <meta property="og:title" content="Vynoriq {E(t['name'])} — {E(t['tagline'])}" />
  <meta property="og:description" content="{E(desc)}" />
  <meta property="og:url" content="{url}" />
  <meta property="og:image" content="https://vynoriq.com/tools/{t['slug']}/og.png" />
  <meta name="twitter:card" content="summary_large_image" />
  {lds}
  <link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin /><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&amp;family=Inter:wght@400;500;600;700&amp;display=swap" />
</head>
<body>
  <div id="app"><main style="max-width:760px;margin:12vh auto;padding:0 20px;font-family:system-ui,sans-serif;color:#d6dcf5"><h1 style="font-size:28px;color:#fff">{E(t['title'])}</h1><p>{E(desc)}</p><p><a href="../" style="color:#3ff5ec">All free Vynoriq tools</a></p><noscript><p>Please turn on JavaScript to use this tool.</p></noscript></main></div>
  <script type="module" src="/src/tools/{t['slug']}/main.ts"></script>
</body>
</html>
'''


if __name__ == '__main__':
    for t in TOOLS:
        d = os.path.join(HERE, t['slug'])
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'index.html'), 'w', encoding='utf-8', newline='\n') as f:
            f.write(page(t))
    print('wrote', len(TOOLS), 'pages')
