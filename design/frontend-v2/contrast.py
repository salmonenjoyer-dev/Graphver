def lum(hexcolor):
    h = hexcolor.lstrip('#')
    r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
    def f(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

def ratio(a, b):
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)

pairs = [
    ('dark ink-3 / well', '#7B8881', '#0A0F0D'),
    ('dark ink-3 / bench', '#7B8881', '#0E1412'),
    ('dark brass / bench', '#D3AE5C', '#0E1412'),
    ('dark gutter / well', '#5F6D66', '#0A0F0D'),
    ('dark paper-ink-3 / paper', '#8B938C', '#FAFAF4'),
    ('dark paper-ink-2 / paper', '#5C6660', '#FAFAF4'),
    ('light ink-3 / bench', '#6C7872', '#D3D6C9'),
    ('light ink-3 / well', '#6C7872', '#F7F7EF'),
    ('light brass / bench', '#8A6A1C', '#D3D6C9'),
    ('light gutter / well', '#A4ADA6', '#F7F7EF'),
    ('light paper-ink-3 / paper', '#8B938C', '#FFFFFF'),
    ('light ink-2 / bench', '#4A5551', '#D3D6C9'),
]
for name, fg, bg in pairs:
    print(f'{name:28} {ratio(fg, bg):4.2f}')

print('\ncandidates')
for c in ['#6A736C', '#66706A', '#5F6963', '#6F7871']:
    print(c, 'on paper', round(ratio(c, '#FAFAF4'), 2))
for c in ['#55605B', '#59645F', '#4F5A55']:
    print(c, 'on light bench', round(ratio(c, '#D3D6C9'), 2))
for c in ['#6A7871', '#707E77', '#75837C']:
    print(c, 'on dark well', round(ratio(c, '#0A0F0D'), 2))
for c in ['#79847D', '#828D86']:
    print(c, 'on light well', round(ratio(c, '#F7F7EF'), 2))
