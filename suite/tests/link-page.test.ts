import { renderPage, safeUrl, whatsappUrl, type PageData } from '../src/tools/link-page/core';

const base: PageData = { name: 'Ali <Bakers>', bio: 'Fresh cakes', avatar: '', theme: 'aurora', links: [], whatsapp: { number: '', text: '' }, social: { instagram: '', tiktok: '', youtube: '', facebook: '', x: '' } };

describe('Link Page', () => {
  it('keeps only safe links', () => {
    expect(safeUrl('shop.example.com')).toBe('https://shop.example.com');
    expect(safeUrl('https://a.com/x?y=1')).toBe('https://a.com/x?y=1');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,x')).toBeNull();
    expect(safeUrl('mailto:hi@example.com')).toBe('mailto:hi@example.com');
    expect(safeUrl('hello')).toBeNull();
  });
  it('makes WhatsApp links from local numbers', () => {
    expect(whatsappUrl('0300 1234567', '')).toBe('https://wa.me/923001234567');
    expect(whatsappUrl('+971 55 123 4567', 'Hi there')).toBe('https://wa.me/971551234567?text=Hi%20there');
    expect(whatsappUrl('12', '')).toBeNull();
  });
  it('escapes text and drops bad links in the page', () => {
    const out = renderPage({ ...base, links: [{ label: 'Shop', url: 'shop.example.com' }, { label: 'Bad', url: 'javascript:alert(1)' }], social: { ...base.social, instagram: '@ali.bakers' } });
    expect(out).toContain('Ali &lt;Bakers&gt;');
    expect(out).toContain('href="https://shop.example.com"');
    expect(out).not.toContain('javascript:');
    expect(out).toContain('https://instagram.com/ali.bakers');
  });
});
