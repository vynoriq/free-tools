import { fitSize, outName, saving } from '../src/tools/image-squeeze/core';

describe('Image Squeeze', () => {
  it('fits inside the box and never enlarges', () => {
    expect(fitSize(4000, 3000, 1600, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(fitSize(3000, 4000, 1600, 1600)).toEqual({ w: 1200, h: 1600 });
    expect(fitSize(800, 600, 1600, 1600)).toEqual({ w: 800, h: 600 });
    expect(fitSize(4000, 3000, 0, 0)).toEqual({ w: 4000, h: 3000 });
    expect(fitSize(4000, 1000, 1920, 0)).toEqual({ w: 1920, h: 480 });
  });
  it('names and savings', () => {
    expect(outName('Holiday photo.HEIC', 'image/jpeg')).toBe('Holiday photo-small.jpg');
    expect(outName('x.png', 'image/webp')).toBe('x-small.webp');
    expect(saving(1000, 250)).toBe('75% smaller');
    expect(saving(1000, 1200)).toBe('20% bigger');
  });
});
