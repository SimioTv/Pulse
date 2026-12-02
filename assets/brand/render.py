#!/usr/bin/env python3
"""
Régénère toutes les images de la marque à partir des SVG de ce dossier.
Nécessite rsvg-convert (librsvg) et Pillow. Usage : python3 assets/brand/render.py

  pulse-mark.svg / pulse-mark-dark.svg          logo (fond clair / fond sombre)
  pulse-wordmark.svg / pulse-wordmark-dark.svg  logo étendu « Pulse »
"""
import os
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RES = os.path.join(ROOT, 'android-overlay', 'app', 'src', 'main', 'res')
UI = os.path.join(ROOT, 'src', 'ui', 'assets')
NIGHT = '#141A24'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def render(svg_path, w, h=None):
    h = h or w
    with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as f:
        out = f.name
    subprocess.run(['rsvg-convert', '-w', str(w), '-h', str(h), svg_path, '-o', out], check=True)
    im = Image.open(out).convert('RGBA')
    os.unlink(out)
    return im


def mono_svg():
    """Silhouette blanche du logo (icône thématique One UI / Android 13+)."""
    s = open(os.path.join(HERE, 'pulse-mark-dark.svg')).read()
    s = re.sub(r'stroke="(url\(#\w+\)|#[0-9A-Fa-f]{6})"', 'stroke="#FFFFFF"', s)
    s = s.replace('fill="#FF4D5A"', 'fill="#FFFFFF"')
    s = re.sub(r'<path[^>]*filter="url\(#shade\)"[^>]*/>', '', s)
    # Espace transparent de part et d'autre du brin du dessus, pour garder les croisements lisibles.
    s = s.replace(
        '</defs>',
        '<mask id="gap" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">'
        '<rect width="512" height="512" fill="#fff"/>'
        '<path d="M256 314 C262 280 300 240 380 185 C415 160 440 142 456 126" fill="none" stroke="#000" '
        'stroke-width="64"/></mask></defs>',
    )
    s = s.replace('<g fill="none"', '<g mask="url(#gap)"><g fill="none"', 1)
    s = s.replace('<use href="#over" stroke="#FFFFFF"/>', '</g></g><g><use href="#over" fill="none" stroke="#FFFFFF" '
                  'stroke-width="44" stroke-linecap="round"/>')
    path = os.path.join(tempfile.gettempdir(), 'pulse-mono.svg')
    open(path, 'w').write(s)
    return path


def on_canvas(mark, size, scale, bg=None):
    """Logo centré sur un carré `size`, occupant `scale` de la largeur."""
    canvas = Image.new('RGBA', (size, size), bg or (0, 0, 0, 0))
    m = mark.resize((round(size * scale),) * 2, Image.LANCZOS)
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas


def masked(im, shape):
    mask = Image.new('L', im.size, 0)
    d = ImageDraw.Draw(mask)
    box = [0, 0, im.width - 1, im.height - 1]
    if shape == 'round':
        d.ellipse(box, fill=255)
    else:
        d.rounded_rectangle(box, radius=round(im.width * 0.22), fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def main():
    mark_svg = os.path.join(HERE, 'pulse-mark-dark.svg')
    big = render(mark_svg, 2048)
    mono = render(mono_svg(), 2048)

    for density, k in DENSITIES.items():
        d = os.path.join(RES, f'mipmap-{density}')
        os.makedirs(d, exist_ok=True)
        fg = round(108 * k)
        # Icône adaptative : zone sûre de 66 dp sur 108 → logo sur ~54 % de la largeur.
        on_canvas(big, fg, 0.54).save(os.path.join(d, 'ic_launcher_foreground.png'))
        on_canvas(mono, fg, 0.54).save(os.path.join(d, 'ic_launcher_monochrome.png'))
        legacy = round(48 * k)
        base = on_canvas(big, legacy * 4, 0.62, NIGHT)
        masked(base, 'square').resize((legacy, legacy), Image.LANCZOS).save(os.path.join(d, 'ic_launcher.png'))
        masked(base, 'round').resize((legacy, legacy), Image.LANCZOS).save(os.path.join(d, 'ic_launcher_round.png'))

    # Écran de démarrage (Android 11 et moins ; Android 12+ utilise l'icône adaptative).
    for folder in os.listdir(RES):
        p = os.path.join(RES, folder, 'splash.png')
        if folder.startswith('drawable') and os.path.exists(p):
            w, h = Image.open(p).size
            s = Image.new('RGBA', (w, h), NIGHT)
            m = big.resize((round(min(w, h) * 0.32),) * 2, Image.LANCZOS)
            s.alpha_composite(m, ((w - m.width) // 2, (h - m.height) // 2))
            s.convert('RGB').save(p)

    # Exports PNG pour la documentation.
    render(os.path.join(HERE, 'pulse-mark.svg'), 512).save(os.path.join(HERE, 'pulse-mark.png'))
    render(os.path.join(HERE, 'pulse-wordmark.svg'), 1210, 440).save(os.path.join(HERE, 'pulse-wordmark.png'))
    masked(on_canvas(big, 2048, 0.62, NIGHT), 'square').resize((512, 512), Image.LANCZOS).save(
        os.path.join(HERE, 'pulse-icon-512.png')
    )

    # Interface : copie des SVG.
    for name in ('pulse-mark', 'pulse-mark-dark', 'pulse-wordmark', 'pulse-wordmark-dark'):
        open(os.path.join(UI, f'{name}.svg'), 'w').write(open(os.path.join(HERE, f'{name}.svg')).read())
    print('Images de la marque régénérées.')


if __name__ == '__main__':
    main()
