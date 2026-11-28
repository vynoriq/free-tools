/** Phonetic Urdu keyboard: the English key that sounds like the letter. */
export const KEYMAP: Record<string, string> = {
  a: 'ا', A: 'آ', b: 'ب', p: 'پ', t: 'ت', T: 'ٹ', C: 'ث', j: 'ج', c: 'چ', H: 'ح', K: 'خ', d: 'د', D: 'ڈ', Z: 'ذ',
  r: 'ر', R: 'ڑ', z: 'ز', X: 'ژ', s: 'س', x: 'ش', S: 'ص', F: 'ض', u: 'ط', U: 'ظ', e: 'ع', G: 'غ', f: 'ف', q: 'ق',
  k: 'ک', g: 'گ', l: 'ل', m: 'م', n: 'ن', N: 'ں', w: 'و', v: 'و', h: 'ہ', o: 'ھ', y: 'ی', Y: 'ے', E: 'ئ', W: 'ؤ',
  "'": 'ء', i: 'ِ', I: 'ٰ', '=': 'ّ', ',': '،', '.': '۔', '?': '؟', ';': '؛', '%': '٪',
  '0': '۰', '1': '۱', '2': '۲', '3': '۳', '4': '۴', '5': '۵', '6': '۶', '7': '۷', '8': '۸', '9': '۹',
};

/** Common Roman Urdu words → Urdu. Variants share one entry. */
const WORDS: Record<string, string> = {};
const add = (urdu: string, ...roman: string[]) => { for (const r of roman) WORDS[r] = urdu; };
add('آپ', 'aap', 'ap', 'app'); add('کیسے', 'kaise', 'kese', 'kaisay', 'kesy'); add('کیسی', 'kaisi', 'kesi'); add('ہیں', 'hain', 'hen', 'hein', 'hai(n)');
add('ہے', 'hai', 'he', 'hay', 'hy'); add('ہوں', 'hoon', 'hun', 'hu', 'hoo'); add('میں', 'main', 'mein', 'me', 'mai', 'mn'); add('کیا', 'kya', 'kia', 'kiya');
add('نہیں', 'nahi', 'nahin', 'nai', 'nhi', 'nahee'); add('میرا', 'mera', 'mra'); add('میری', 'meri'); add('میرے', 'mere'); add('تیرا', 'tera'); add('تمہارا', 'tumhara');
add('کا', 'ka'); add('کی', 'ki', 'kee'); add('کے', 'ke', 'kay'); add('کو', 'ko'); add('سے', 'se', 'say', 'sy'); add('اور', 'aur', 'or', 'aor'); add('یا', 'ya');
add('جو', 'jo'); add('وہ', 'wo', 'woh', 'voh'); add('یہ', 'ye', 'yeh', 'yah'); add('کر', 'kar', 'kr'); add('کرو', 'karo', 'kro'); add('کریں', 'karen', 'krain', 'karain');
add('رہا', 'raha', 'rha'); add('رہی', 'rahi', 'rhi'); add('رہے', 'rahe', 'rhe'); add('تھا', 'tha'); add('تھی', 'thi'); add('تھے', 'the', 'thay');
add('گیا', 'gaya', 'gya'); add('گئی', 'gayi', 'gai', 'gyi'); add('اچھا', 'acha', 'achha', 'accha'); add('اچھی', 'achi', 'achhi'); add('شکریہ', 'shukriya', 'shukria');
add('سلام', 'salam', 'salaam'); add('السلام', 'assalam', 'assalaam', 'asalam'); add('علیکم', 'alaikum', 'alykum', 'aleikum'); add('وعلیکم', 'walaikum', 'wa-alaikum');
add('بھائی', 'bhai', 'bhaai'); add('بہن', 'behan', 'bahan'); add('دوست', 'dost'); add('پیار', 'pyar', 'piyar', 'pyaar'); add('دل', 'dil'); add('زندگی', 'zindagi', 'zindgi');
add('پاکستان', 'pakistan'); add('اللہ', 'allah'); add('ان شاء اللہ', 'inshallah', 'insha-allah', 'inshaallah'); add('ماشاء اللہ', 'mashallah', 'mashaallah'); add('الحمدللہ', 'alhamdulillah');
add('کل', 'kal'); add('آج', 'aaj', 'aj'); add('ابھی', 'abhi'); add('کب', 'kab'); add('کہاں', 'kahan', 'kahaan'); add('کیوں', 'kyun', 'kyon', 'kiun'); add('کون', 'kaun', 'kon');
add('کتنا', 'kitna'); add('کتنے', 'kitne'); add('بہت', 'bohat', 'bahut', 'bht', 'bohot'); add('ہم', 'hum', 'ham'); add('تم', 'tum'); add('ان کا', 'unka'); add('اس کا', 'uska', 'iska');
add('اپنا', 'apna'); add('اپنی', 'apni'); add('سب', 'sab'); add('کچھ', 'kuch', 'kuchh'); add('کوئی', 'koi'); add('لوگ', 'log'); add('وقت', 'waqt', 'waqat'); add('کام', 'kaam', 'kam');
add('گھر', 'ghar'); add('پانی', 'pani', 'paani'); add('کھانا', 'khana'); add('دن', 'din'); add('رات', 'raat', 'rat'); add('صبح', 'subah', 'subha'); add('شام', 'shaam', 'sham');
add('سال', 'saal', 'sal'); add('مہینہ', 'mahina', 'maheena'); add('ہاں', 'haan', 'han', 'haa'); add('ٹھیک', 'theek', 'thik', 'thek'); add('صحیح', 'sahi', 'sahee'); add('غلط', 'galat', 'ghalat');
add('چلو', 'chalo'); add('جاؤ', 'jao'); add('آؤ', 'aao', 'ao'); add('دیکھو', 'dekho'); add('سنو', 'suno'); add('بولو', 'bolo'); add('لکھو', 'likho'); add('پڑھو', 'parho', 'parhο');
add('مجھے', 'mujhe', 'mjhe', 'mujhy'); add('تمہیں', 'tumhe', 'tumhain', 'tumhen'); add('انہیں', 'unhe', 'unhain'); add('اسے', 'use', 'usay'); add('ہمیں', 'hamein', 'humein', 'hame');
add('بھی', 'bhi', 'bi'); add('تو', 'to', 'tou'); add('ہی', 'hi'); add('پر', 'par', 'pe', 'per'); add('لیے', 'liye', 'liay', 'lye'); add('ساتھ', 'saath', 'sath');
add('خوش', 'khush'); add('خوشی', 'khushi'); add('دعا', 'dua'); add('معاف', 'maaf', 'muaf'); add('مدد', 'madad'); add('خدا', 'khuda'); add('حافظ', 'hafiz'); add('جی', 'ji', 'jee');
add('امی', 'ammi', 'ami'); add('ابو', 'abbu', 'abu'); add('بچے', 'bachay', 'bache'); add('بات', 'baat', 'bat'); add('باتیں', 'baatein', 'batain'); add('سچ', 'sach'); add('جھوٹ', 'jhoot', 'jhoot');
add('یار', 'yaar', 'yar'); add('اردو', 'urdu'); add('کتاب', 'kitab', 'kitaab'); add('سکول', 'school', 'skool'); add('پیسے', 'paise', 'paisay', 'pese'); add('روپے', 'rupay', 'rupees', 'rupe');
add('چاہیے', 'chahiye', 'chahye', 'chahiay'); add('سکتا', 'sakta'); add('سکتی', 'sakti'); add('سکتے', 'sakte'); add('ہو', 'ho'); add('ہوا', 'hua', 'huwa'); add('ہوئی', 'hui', 'hoi');
add('دو', 'do'); add('لو', 'lo'); add('دیا', 'diya', 'dia'); add('لیا', 'liya', 'lia'); add('کیا ہے', 'kiyahai');

const DIGRAPH: [string, string][] = [
  ['kh', 'خ'], ['gh', 'غ'], ['sh', 'ش'], ['ch', 'چ'], ['zh', 'ژ'], ['th', 'تھ'], ['ph', 'پھ'], ['bh', 'بھ'], ['dh', 'دھ'], ['jh', 'جھ'], ['rh', 'ڑھ'],
];
const CONS: Record<string, string> = { b: 'ب', p: 'پ', t: 'ت', j: 'ج', d: 'د', r: 'ر', z: 'ز', s: 'س', f: 'ف', q: 'ق', k: 'ک', g: 'گ', l: 'ل', m: 'م', n: 'ن', w: 'و', v: 'و', h: 'ہ', y: 'ی', c: 'ک', x: 'کس' };

/** Letter-by-letter spelling of one Roman Urdu word (used when the word is not in the list). */
export function spellWord(word: string): string {
  const w = word.toLowerCase();
  let out = '';
  let i = 0;
  const atEnd = (k: number) => k >= w.length;
  while (i < w.length) {
    const first = i === 0;
    const rest = w.slice(i);
    // vowels
    if (/^[aeiou]/.test(rest)) {
      const pairs: [RegExp, string, string, string][] = [
        // pattern, at start, in middle, at end
        [/^aa/, 'آ', 'ا', 'ا'], [/^ai/, 'اے', 'ی', 'ے'], [/^au/, 'او', 'و', 'و'], [/^ee/, 'ای', 'ی', 'ی'], [/^ii/, 'ای', 'ی', 'ی'],
        [/^oo/, 'او', 'و', 'و'], [/^ou/, 'او', 'و', 'و'], [/^a/, 'ا', '', 'ا'], [/^e/, 'ا', 'ی', 'ے'], [/^i/, 'ا', '', 'ی'], [/^o/, 'او', 'و', 'و'], [/^u/, 'ا', '', 'و'],
      ];
      const p = pairs.find(([re]) => re.test(rest))!;
      const len = (rest.match(p[0])![0]).length;
      // final "n" after a long vowel is nasal (main, hain, hoon)
      const seq = rest.slice(0, len);
      // final "n" after these vowels is nasal (main, hain, hoon, nahin, kyun); after "aa" or "ee" it is a full noon (makaan, zameen)
      const nasal = w[i + len] === 'n' && atEnd(i + len + 1) && !first && ['ai', 'oo', 'ou', 'o', 'i', 'u'].includes(seq);
      // a short "a" in the last syllable is usually long in Roman Urdu (kitab, salam), if the word has another vowel before it
      const lastSyl = seq === 'a' && !first && /^[^aeiou]$/.test(w.slice(i + 1)) && w.slice(i + 1) !== 'h' && /[aeiou]/.test(w.slice(0, i));
      out += first ? p[1] : atEnd(i + len) || nasal ? p[3] : lastSyl ? 'ا' : p[2];
      i += len;
      if (nasal) { out += 'ں'; i += 1; }
      continue;
    }
    const dg = DIGRAPH.find(([r]) => rest.startsWith(r));
    if (dg) { out += dg[1]; i += 2; continue; }
    const ch = w[i]!;
    if (ch === w[i + 1] && CONS[ch]) { out += CONS[ch]!; i += 2; continue; } // doubled consonant: write once
    if (ch === 'h' && atEnd(i + 1) && out) { out += 'ہ'; i++; continue; }
    out += CONS[ch] ?? ch;
    i++;
  }
  return out;
}

const PUNCT: Record<string, string> = { ',': '،', '?': '؟', ';': '؛', '.': '۔' };

/** Roman Urdu text → Urdu script. Words from the list first, then letter rules. */
export function romanToUrdu(text: string): string {
  return text.replace(/[A-Za-z']+|[,?;.]/g, (tok) => {
    if (PUNCT[tok]) return PUNCT[tok]!;
    const low = tok.toLowerCase().replace(/'/g, '');
    return WORDS[low] ?? spellWord(low);
  });
}

export const wordCount = () => Object.keys(WORDS).length;
