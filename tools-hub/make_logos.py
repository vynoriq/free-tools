"""Vynoriq tool logos: one family.

Every logo is a dark glass tile with a soft tint of the tool's colour, a thin light edge,
and one simple white glyph with a single cyan-to-violet accent (the Vynoriq gradient).
Run: py -3.12 make_logos.py   (writes each tool's public/logo.svg)
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def tile(tint: str, glyph: str, user: bool = False) -> str:
    grad = '<linearGradient id="a" gradientUnits="userSpaceOnUse" x1="10" y1="10" x2="54" y2="54">' if user else '<linearGradient id="a" x1="0" y1="0" x2="1" y2="1">'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs>
<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{tint}"/><stop offset="1" stop-color="#0a0920"/></linearGradient>
<radialGradient id="s" cx=".22" cy="0" r="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
{grad}<stop offset="0" stop-color="#3ff5ec"/><stop offset="1" stop-color="#a184ff"/></linearGradient>
</defs>
<rect width="64" height="64" rx="15" fill="url(#t)"/>
<rect width="64" height="64" rx="15" fill="url(#s)"/>
<rect x=".6" y=".6" width="62.8" height="62.8" rx="14.4" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="1.2"/>
{glyph}
</svg>
'''


# PlanMark: a drawing sheet with a revision cloud and its revision delta.
PLANMARK = tile('#1d3170', '''<path d="M19 12.5h18.5l9.5 9.5v28.5a2.5 2.5 0 0 1-2.5 2.5H19a2.5 2.5 0 0 1-2.5-2.5V15a2.5 2.5 0 0 1 2.5-2.5z" fill="#fff" fill-opacity=".07" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M37.5 12.5V20a2 2 0 0 0 2 2H47" fill="none" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
<path d="M23 31a3 3 0 0 1 6 0a3 3 0 0 1 6 0a3 3 0 0 1 6 0a3.5 3.5 0 0 1 0 7a3.5 3.5 0 0 1 0 7a3 3 0 0 1-6 0a3 3 0 0 1-6 0a3 3 0 0 1-6 0a3.5 3.5 0 0 1 0-7a3.5 3.5 0 0 1 0-7z" fill="none" stroke="url(#a)" stroke-width="2.6" stroke-linejoin="round"/>
<path d="M22.5 22.5h9" stroke="#fff" stroke-opacity=".55" stroke-width="2.2" stroke-linecap="round"/>''')

# NameGuard: a file name split into its fields, the last field checked.
NAMEGUARD = tile('#0d4450', '''<rect x="9.5" y="16.5" width="13" height="10" rx="3" fill="none" stroke="#fff" stroke-width="2.2"/>
<rect x="25.5" y="16.5" width="13" height="10" rx="3" fill="none" stroke="#fff" stroke-width="2.2"/>
<rect x="41.5" y="16.5" width="13" height="10" rx="3" fill="url(#a)"/>
<circle cx="32" cy="42" r="10" fill="none" stroke="url(#a)" stroke-width="2.6"/>
<path d="M27 42.3l3.4 3.4 6.6-6.9" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>''')

# Monetization Auditor: a play button inside an audit score ring.
AUDITOR = tile('#33206e', '''<circle cx="32" cy="32" r="18" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="4"/>
<path d="M32 14a18 18 0 1 1-18 18" fill="none" stroke="url(#a)" stroke-width="4" stroke-linecap="round"/>
<path d="M28 24.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72l-11.6-7.2a1 1 0 0 0-1.5.86z" fill="#fff"/>''')

W = 'stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"'
A = 'stroke="url(#a)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"'

SUITE = {
    # PDF Studio: two pages joining into one.
    'pdf-studio': tile('#5a1d36', user=True, glyph=f'''<path d="M14 18h15l6 6v20H14z" {W} fill-opacity=".06"/><path d="M29 18v6h6" {W}/>
<path d="M29 22h15l6 6v22H29z" fill="#0a0920" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/><path d="M44 22v6h6" {W}/>
<path d="M34 38h11M40.5 33.5L45 38l-4.5 4.5" {A}/>'''),
    # Image Squeeze: a picture with arrows pressing in.
    'image-squeeze': tile('#4f1d4f', user=True, glyph=f'''<rect x="19" y="21" width="26" height="22" rx="4" {W}/><path d="M19 38l7-7 6 6 4-4 9 9" {W}/><circle cx="38" cy="28" r="2.2" fill="#fff"/>
<path d="M8 32h7M12 28.5L15.5 32 12 35.5M56 32h-7M52 28.5L48.5 32l3.5 3.5" {A}/>'''),
    # Passport Photo: head and shoulders in a photo frame.
    'passport-photo': tile('#1d3a5e', user=True, glyph=f'''<rect x="17" y="12" width="30" height="40" rx="4" {W}/><circle cx="32" cy="28" r="6.5" {A}/>
<path d="M21.5 47c1.6-6.2 5.6-9.5 10.5-9.5s8.9 3.3 10.5 9.5" {A}/><path d="M14 17v-3a2 2 0 0 1 2-2h3M50 17v-3a2 2 0 0 0-2-2h-3" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round" fill="none"/>'''),
    # Transmittal Maker: a document being sent.
    'transmittal-maker': tile('#1d3170', user=True, glyph=f'''<path d="M14 13h18l7 7v29H14z" {W} fill-opacity=".06"/><path d="M32 13v7h7" {W}/><path d="M19 27h13M19 33h10M19 39h12" stroke="#fff" stroke-opacity=".55" stroke-width="2.2" stroke-linecap="round"/>
<path d="M36 44l15-7-5 15-3-6z" {A}/>'''),
    # Notice Tracker: a calendar page with an alert mark.
    'notice-tracker': tile('#1d3170', user=True, glyph=f'''<rect x="13" y="16" width="38" height="34" rx="5" {W}/><path d="M13 25h38M22 12v7M42 12v7" {W}/>
<path d="M32 31v8" {A}/><circle cx="32" cy="44" r="1.9" fill="url(#a)"/>'''),
    # Title Block Reader: a drawing sheet with its title block picked out.
    'title-block-reader': tile('#1d3170', user=True, glyph=f'''<rect x="10" y="15" width="44" height="34" rx="3" {W}/><path d="M16 21h14v12H16z" stroke="#fff" stroke-opacity=".45" stroke-width="1.8" fill="none"/>
<rect x="34" y="34" width="16" height="11" rx="1.5" {A}/><path d="M37.5 38h9M37.5 41.5h6" stroke="url(#a)" stroke-width="1.8" stroke-linecap="round"/>'''),
    # XER Viewer: Gantt bars with a critical (accent) bar and a milestone.
    'xer-viewer': tile('#1d3170', user=True, glyph=f'''<path d="M12 14v36h40" {W}/><path d="M18 22h14M24 30h16" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>
<path d="M30 39h16" stroke="url(#a)" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M48 21l4 4-4 4-4-4z" fill="url(#a)"/>'''),
    # Link Page: two chain links.
    'link-page': tile('#5e2a12', user=True, glyph=f'''<path d="M29.5 34.5a7 7 0 0 0 10 0l7-7a7 7 0 0 0-10-10l-2 2" {W}/><path d="M34.5 29.5a7 7 0 0 0-10 0l-7 7a7 7 0 0 0 10 10l2-2" {A}/>'''),
    # Thumbnail Check: a 16:9 frame with an eye.
    'thumbnail-check': tile('#33206e', user=True, glyph=f'''<rect x="10" y="17" width="44" height="26" rx="5" {W}/><path d="M22 48h20" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>
<path d="M19 30s5-7 13-7 13 7 13 7-5 7-13 7-13-7-13-7z" {A}/><circle cx="32" cy="30" r="3" fill="url(#a)"/>'''),
    # Urdu Writer: a calligraphy nib and a flowing stroke.
    'urdu-writer': tile('#0d4450', user=True, glyph=f'''<path d="M40 12l8 8-15 15-9 2 2-9z" {W}/><path d="M36 16l8 8" {W}/>
<path d="M12 50c5 0 6-6 11-6s5 6 10 6 6-5 11-5 4 3 8 3" {A}/>'''),
    # Roman to Urdu: Latin lines turning into Urdu-style strokes.
    'roman-to-urdu': tile('#0d4450', user=True, glyph=f'''<path d="M12 20h16M12 27h11M12 34h14" {W}/><path d="M30 41c3-4 6-4 9 0s6 4 9 0" {A}/><path d="M38 50c3-3 5-3 8 0" {A}/>
<path d="M31 21h13M40.5 17.5L44 21l-3.5 3.5" {A}/>'''),
    # Background Remover: a figure lifted off a checker background.
    'background-remover': tile('#4f1d4f', user=True, glyph=f'''<path d="M12 14h8v8h-8zM28 14h8v8h-8zM44 14h8v8h-8zM20 22h8v8h-8zM36 22h8v8h-8zM12 30h8v8h-8zM44 30h8v8h-8z" fill="#fff" fill-opacity=".12"/>
<circle cx="32" cy="28" r="7" {A}/><path d="M19 52c1.8-8 7-12.5 13-12.5S43.2 44 45 52" {A}/>'''),
    # Image Upscaler: a small square growing into a large one.
    'image-upscaler': tile('#0d4a3a', user=True, glyph=f'''<rect x="12" y="32" width="14" height="14" rx="3" {W}/><rect x="12" y="14" width="38" height="38" rx="5" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-dasharray="4 4" fill="none"/>
<path d="M30 28l14-14M34 14h10v10" {A}/>'''),
    # Caption Maker: a video frame with a caption bar and a highlighted word.
    'caption-maker': tile('#5a3d12', user=True, glyph=f'''<rect x="10" y="14" width="44" height="32" rx="5" {W}/><path d="M28 24v10l8-5z" fill="#fff"/>
<path d="M16 52h10" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/><path d="M30 52h18" {A} stroke-width="3.4"/>'''),
    # Video Squeeze: a film strip with arrows pressing in.
    'video-squeeze': tile('#5a3d12', user=True, glyph=f'''<rect x="20" y="16" width="24" height="32" rx="4" {W}/><path d="M20 24h-0M44 24h0" {W}/><path d="M28 28v8l7-4z" fill="#fff"/>
<path d="M8 32h7M11.5 28.5L15 32l-3.5 3.5M56 32h-7M52.5 28.5L49 32l3.5 3.5" {A}/>'''),
    # Office to PDF: a spreadsheet page turning into a document.
    'office-to-pdf': tile('#5a1d36', user=True, glyph=f'''<rect x="10" y="14" width="22" height="28" rx="3" {W}/><path d="M10 23h22M10 32h22M21 14v28" stroke="#fff" stroke-opacity=".5" stroke-width="1.8"/>
<path d="M38 22h11l5 5v23H38z" {A}/><path d="M42 36h8M42 41h6" {A} stroke-width="2"/>'''),
    # Urdu OCR: a scan frame around Urdu-style strokes.
    'urdu-ocr': tile('#0d4450', user=True, glyph=f'''<path d="M12 21v-5a3 3 0 0 1 3-3h5M44 13h5a3 3 0 0 1 3 3v5M52 43v5a3 3 0 0 1-3 3h-5M20 51h-5a3 3 0 0 1-3-3v-5" {W}/>
<path d="M20 34c3-5 7-5 10 0s7 5 10 0 5-4 4-8" {A}/><circle cx="26" cy="41" r="1.8" fill="url(#a)"/><circle cx="36" cy="25" r="1.8" fill="url(#a)"/>'''),
    # GitHub Profile Check: a profile card with a score ring.
    'github-profile': tile('#1d3170', user=True, glyph=f'''<rect x="10" y="14" width="34" height="38" rx="5" {W}/><circle cx="27" cy="27" r="5.5" {W}/><path d="M18 44c1.5-5 5-7.5 9-7.5s7.5 2.5 9 7.5" {W}/>
<circle cx="45" cy="42" r="10.5" fill="#0a0920"/><circle cx="45" cy="42" r="9" {A}/><path d="M41 42.3l3 3 5-5.6" {A}/>'''),
}

OUT = {
    'redline/public/logo.svg': PLANMARK,
    'naming-checker/public/logo.svg': NAMEGUARD,
    'channel-check/public/logo.svg': AUDITOR,
}

OUT.update({f'suite/public/{k}/logo.svg': v for k, v in SUITE.items()})

if __name__ == '__main__':
    for rel, svg in OUT.items():
        os.makedirs(os.path.dirname(os.path.join(ROOT, rel)), exist_ok=True)
        with open(os.path.join(ROOT, rel), 'w', encoding='utf-8', newline='\n') as f:
            f.write(svg)
        print('wrote', rel)
