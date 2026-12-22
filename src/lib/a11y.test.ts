import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

type Rgb = [number, number, number];

function parsePalette(css: string): Record<string, Rgb> {
  const palette: Record<string, Rgb> = {};
  const re = /--color-([a-z0-9-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css))) {
    palette[match[1]] = [Number(match[2]), Number(match[3]), Number(match[4])];
  }
  return palette;
}

function luminance(rgb: Rgb): number {
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function blend(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return fg.map((value, i) => Math.round(value * alpha + bg[i] * (1 - alpha))) as Rgb;
}

function sourceFiles(dir: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) result.push(...sourceFiles(full));
    else if (/\.(tsx?|css)$/.test(entry) && !entry.endsWith('.test.ts')) result.push(full);
  }
  return result;
}

const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');
const palette = parsePalette(css);
const WHITE: Rgb = [255, 255, 255];

describe('color contrast', () => {
  it('keeps body, muted and semantic text above 4.5:1 on light surfaces', () => {
    const surfaces: Record<string, Rgb> = {
      warm: palette.warm,
      card: palette.card,
      'gold-soft': palette['gold-soft'],
      'evergreen-soft': palette['evergreen-soft'],
    };
    for (const [name, bg] of Object.entries(surfaces)) {
      expect(contrast(palette.ink, bg), `ink on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.muted, bg), `muted on ${name}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const [name, bg] of Object.entries({
      warm: palette.warm,
      card: palette.card,
      'inbox-ads-soft': palette['inbox-ads-soft'],
    })) {
      expect(contrast(palette.warning, bg), `warning on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.error, bg), `error on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.success, bg), `success on ${name}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette.info, bg), `info on ${name}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(palette['gold-ink'], palette['gold-soft'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.evergreen, palette.card)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps accent text readable on its soft surface and white on solid accents', () => {
    const pairs: [string, string, string][] = [
      ['inbox-personal', 'inbox-personal-soft', 'inbox-personal'],
      ['inbox-org', 'inbox-org-soft', 'inbox-org'],
      ['inbox-ads', 'inbox-ads-soft', 'inbox-ads'],
      ['contacts', 'contacts-soft', 'contacts'],
      ['occasions', 'occasions-soft', 'occasions'],
      ['campaigns', 'campaigns-soft', 'campaigns'],
      ['reports', 'reports-soft', 'reports'],
      ['tools', 'tools-soft', 'tools'],
      ['settings', 'settings-soft', 'settings'],
    ];
    for (const [fg, bg, solid] of pairs) {
      expect(contrast(palette[fg], palette[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(WHITE, palette[solid]), `white on ${solid}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps warning badges readable on their tinted background', () => {
    const tint = blend(palette.warning, WHITE, 0.07);
    expect(contrast(palette.warning, tint)).toBeGreaterThanOrEqual(4.5);
  });

  it('does not use the low-contrast text opacities that failed before', () => {
    const files = sourceFiles(join(process.cwd(), 'src'));
    const issues: string[] = [];
    const banned: [RegExp, string][] = [
      [/placeholder:text-muted\/75/, 'placeholder muted/75'],
      [/text-ink\/65/, 'ink/65'],
      [/text-white\/75/, 'white/75'],
    ];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const [pattern, label] of banned) {
        if (pattern.test(text)) issues.push(`${file}: ${label}`);
      }
    }
    expect(issues).toEqual([]);
  });
});

describe('touch targets', () => {
  it('defines a 44px minimum target for buttons and links', () => {
    expect(css).toMatch(/--touch-target:\s*44px/);
    expect(css).toContain('button:not([tabindex=\'-1\'])');
    expect(css).toContain('a[href]');
    expect(css).toContain('min-height: var(--touch-target)');
    expect(css).toContain('min-width: var(--touch-target)');
  });

  it('keeps shared buttons and icon buttons at least 44px tall', () => {
    const ui = readFileSync(join(process.cwd(), 'src/components/ui.tsx'), 'utf8');
    expect(ui).toMatch(/sm:\s*'min-h-\[44px\]/);
    expect(ui).toMatch(/h-11 w-11/);
  });
});
