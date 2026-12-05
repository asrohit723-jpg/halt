# Draws Halt's logo (a white suitcase on deep maroon with two straps and wheels) into every icon file the app uses.
#   python3 scripts/make-icons.py
# The shapes are the same as src/components/HaltLogo.tsx, in a 1024 x 1024 design square.
# Drawn at 4x and scaled down, so edges stay smooth. Needs Pillow.
from PIL import Image, ImageDraw

MAROON = (0x5E, 0x12, 0x24, 255)
WHITE = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)
SS = 4  # supersampling


def mark_mask(px, scale):
    """White (255) where the suitcase is, for a px-wide square. scale shrinks it about the centre."""
    w = px * SS
    m = Image.new('L', (w, w), 0)
    d = ImageDraw.Draw(m)

    def p(v):
        return ((v - 512) * scale + 512) * w / 1024

    def box(x0, y0, x1, y1):
        return [p(x0), p(y0), p(x1), p(y1)]

    def r(v):
        return v * scale * w / 1024

    # Handle: a 48-unit outline around (402, 214)-(622, 364), corner radius 56.
    d.rounded_rectangle(box(378, 190, 646, 388), radius=r(80), fill=255)
    d.rounded_rectangle(box(426, 238, 598, 340), radius=r(32), fill=0)
    # Body, then the two straps cut through it.
    d.rounded_rectangle(box(252, 310, 772, 750), radius=r(96), fill=255)
    d.rectangle(box(398, 310, 458, 760), fill=0)
    d.rectangle(box(566, 310, 626, 760), fill=0)
    # Wheels.
    for cx in (352, 672):
        d.ellipse(box(cx - 34, 766, cx + 34, 834), fill=255)
    return m


def render(path, px, scale, bg, fg, corner=0):
    w = px * SS
    img = Image.new('RGBA', (w, w), bg)
    img.paste(Image.new('RGBA', (w, w), fg), (0, 0), mark_mask(px, scale))
    if corner:
        rounded = Image.new('L', (w, w), 0)
        ImageDraw.Draw(rounded).rounded_rectangle([0, 0, w - 1, w - 1], radius=corner * w, fill=255)
        img.putalpha(Image.composite(img.getchannel('A'), rounded, rounded))
    img.resize((px, px), Image.LANCZOS).save(path)
    print('wrote', path)


def render_gradient(path, px, scale, top, bottom, fg):
    """iOS icon: a diagonal maroon gradient (brighter top-left) so it doesn't look dimmed next to glossy icons."""
    w = px * SS
    small = Image.new('RGBA', (2, 2))
    small.putdata([top, tuple((a + b) // 2 for a, b in zip(top, bottom)), tuple((a + b) // 2 for a, b in zip(top, bottom)), bottom])
    img = small.resize((w, w), Image.BILINEAR)
    img.paste(Image.new('RGBA', (w, w), fg), (0, 0), mark_mask(px, scale))
    img.resize((px, px), Image.LANCZOS).convert('RGB').save(path)
    print('wrote', path)


A = 'assets/images/'
render_gradient(A + 'icon.png', 1024, 1.08, (0xC0, 0x2A, 0x55, 255), (0x6A, 0x12, 0x2B, 255), WHITE)  # iOS rounds the corners itself
# Android adaptive icon: the launcher crops the foreground to a circle or squircle, so the mark
# sits inside the 66 dp safe zone of the 108 dp canvas.
render(A + 'android-icon-foreground.png', 512, 0.72, CLEAR, WHITE)
render(A + 'android-icon-monochrome.png', 432, 0.72, CLEAR, WHITE)
# Same gradient as the iPhone icon, without the mark (the foreground layer draws it).
render_gradient(A + 'android-icon-background.png', 512, 0.0, (0xC0, 0x2A, 0x55, 255), (0x6A, 0x12, 0x2B, 255), (0x6A, 0x12, 0x2B, 255))
# Splash: white mark on the maroon splash background, filling most of the image.
render(A + 'splash-icon.png', 512, 1.42, CLEAR, WHITE)
render(A + 'favicon.png', 48, 1.0, MAROON, WHITE, corner=0.22)
