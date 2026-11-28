import { KEYMAP, romanToUrdu, spellWord } from '../src/tools/urdu/translit';

describe('Urdu', () => {
  it('maps phonetic keys', () => {
    expect(KEYMAP.a).toBe('ا');
    expect(KEYMAP.T).toBe('ٹ');
    expect(KEYMAP.N).toBe('ں');
    expect(KEYMAP['?']).toBe('؟');
  });
  it('converts common sentences from the word list', () => {
    expect(romanToUrdu('aap kaise hain?')).toBe('آپ کیسے ہیں؟');
    expect(romanToUrdu('Main theek hoon, shukriya.')).toBe('میں ٹھیک ہوں، شکریہ۔');
    expect(romanToUrdu('Assalam o Alaikum')).toBe('السلام او علیکم');
  });
  it('spells unknown words with letter rules', () => {
    expect(spellWord('kitab')).toBe('کتاب');
    expect(spellWord('salam')).toBe('سلام');
    expect(spellWord('kal')).toBe('کل');
    expect(spellWord('dard')).toBe('درد');
    expect(spellWord('makaan')).toBe('مکان');
    expect(spellWord('zameen')).toBe('زمین');
    expect(spellWord('nahin')).toBe('نہیں');
    expect(spellWord('sheesha')).toBe('شیشا');
  });
});
