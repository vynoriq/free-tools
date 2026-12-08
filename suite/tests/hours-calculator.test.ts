import { describe, expect, it } from 'vitest';
import { between, parseShift, shiftMinutes, splitWeek, totals, blankWeek } from '../src/tools/hours-calculator/core';

describe('hours calculator', () => {
  it('works out a day with a break', () => {
    expect(between('09:00', '17:30', 30)).toBe(480);
    expect(shiftMinutes({ in: '22:00', out: '06:00', brk: 30 })).toBe(450); // overnight
    expect(shiftMinutes({ in: '08:07', out: '16:53', brk: 0 }, 15)).toBe(9 * 60); // 08:00 to 17:00
  });
  it('reads shifts in plain English', () => {
    expect(parseShift('8 to 5, 30 min lunch')).toEqual({ in: '08:00', out: '17:00', brk: 30 });
    expect(parseShift('7:30am - 4pm 1 hour break')).toEqual({ in: '07:30', out: '16:00', brk: 60 });
    expect(parseShift('22:00 to 6:00')).toEqual({ in: '22:00', out: '06:00', brk: 0 });
    expect(parseShift('9 to 5:30 with a 45 minute break')).toEqual({ in: '09:00', out: '17:30', brk: 45 });
    expect(parseShift('six to two')).toBeNull();
  });
  it('splits overtime by rule', () => {
    const tenADay = [600, 600, 600, 600, 600, 0, 0];
    expect(splitWeek(tenADay, 'weekly40')).toEqual({ reg: 2400, ot: 600, dt: 0 });
    expect(splitWeek(tenADay, 'daily8')).toEqual({ reg: 2400, ot: 600, dt: 0 });
    expect(splitWeek([780, 0, 0, 0, 0, 0, 0], 'california')).toEqual({ reg: 480, ot: 240, dt: 60 });
    expect(splitWeek([480, 480, 480, 480, 480, 480, 600], 'california')).toEqual({ reg: 2400, ot: 480 + 480, dt: 120 });
    expect(splitWeek(tenADay, 'none')).toEqual({ reg: 3000, ot: 0, dt: 0 });
  });
  it('pays overtime at 1.5x', () => {
    const days = blankWeek().map((d, i) => (i < 5 ? { in: '07:00', out: '17:30', brk: 30 } : d));
    expect(totals({ name: 'A', rate: 20, days }, 'weekly40').pay).toBe(40 * 20 + 10 * 30);
  });
});
