// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — vCard reader: 2.1 / 3.0 / 4.0 format support.
 */
import { describe, it, expect } from 'vitest';
import {
  parseVCardBytes,
  parseVCardText,
  splitComponents,
  unescapeValue,
  VCardFileRejectedError,
  VCARD_MAX_LOGICAL_LINE_LENGTH,
  VCARD_MAX_PHYSICAL_LINES,
  type VCard,
} from '../../../../../../src/services/kg/workflows/vcard/vcardParser';

function prop(card: VCard, name: string) {
  return card.properties.filter((p) => p.name === name);
}

const crlf = (...lines: string[]) => lines.join('\r\n') + '\r\n';

describe('parseVCard', () => {
  it('reads every card of a multi-contact 3.0 file', () => {
    const text = crlf(
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Ada Lovelace',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Alan Turing',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Grace Hopper',
      'END:VCARD'
    );
    const { cards, unreadable } = parseVCardText(text);
    expect(cards.map((c) => prop(c, 'FN')[0]?.raw_value)).toEqual([
      'Ada Lovelace',
      'Alan Turing',
      'Grace Hopper',
    ]);
    expect(cards.map((c) => c.position)).toEqual([1, 2, 3]);
    expect(cards[0]?.version).toBe('3.0');
    expect(unreadable).toEqual([]);
  });

  it('decodes 2.1 quoted-printable with a CHARSET from the raw bytes', () => {
    const { cards } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:2.1',
        'N;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:Z=E9',
        'END:VCARD'
      )
    );
    expect(prop(cards[0]!, 'N')[0]?.raw_value).toBe('Zé');
  });

  it('decodes UTF-8 quoted-printable and joins QP soft line breaks', () => {
    const { cards } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:2.1',
        'NOTE;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Caf=C3=A9 au =',
        'lait',
        'END:VCARD'
      )
    );
    expect(prop(cards[0]!, 'NOTE')[0]?.raw_value).toBe('Café au lait');
  });

  it('keeps the card boundary after a stray trailing QP "="', () => {
    const { cards, unreadable } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:2.1',
        'FN:Max Four',
        'NOTE;ENCODING=QUOTED-PRINTABLE:trailing=',
        'END:VCARD',
        'BEGIN:VCARD',
        'VERSION:2.1',
        'FN:Ned Five',
        'END:VCARD'
      )
    );
    expect(unreadable).toEqual([]);
    expect(cards).toHaveLength(2);
  });

  it('reads a raw latin1 value carrying CHARSET=ISO-8859-1', () => {
    const head = new TextEncoder().encode(
      'BEGIN:VCARD\r\nVERSION:2.1\r\nFN;CHARSET=ISO-8859-1:Ren'
    );
    const tail = new TextEncoder().encode('\r\nEND:VCARD\r\n');
    const bytes = new Uint8Array([...head, 0xe9, ...tail]);
    const { cards } = parseVCardBytes(bytes);
    expect(prop(cards[0]!, 'FN')[0]?.raw_value).toBe('René');
  });

  it('unfolds folded lines', () => {
    const { cards } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:3.0',
        'NOTE:a long',
        '  note here',
        'END:VCARD'
      )
    );
    expect(prop(cards[0]!, 'NOTE')[0]?.raw_value).toBe('a long note here');
  });

  it('reads bare 2.1 params as TYPE and strips itemN. group prefixes', () => {
    const { cards } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:2.1',
        'TEL;CELL;PREF:+41 79 123 45 67',
        'item1.EMAIL;type=INTERNET;type=pref:a@b.ch',
        'END:VCARD'
      )
    );
    const tel = prop(cards[0]!, 'TEL')[0]!;
    expect(tel.types).toEqual(['cell', 'pref']);
    const email = prop(cards[0]!, 'EMAIL')[0]!;
    expect(email.group).toBe('item1');
    expect(email.types).toEqual(['internet', 'pref']);
  });

  it('keeps 4.0 tel: URIs and parameter lists intact', () => {
    const { cards } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:4.0',
        'TEL;VALUE=uri;TYPE="voice,cell";PREF=1:tel:+1-555-555-0100',
        'END:VCARD'
      )
    );
    const tel = prop(cards[0]!, 'TEL')[0]!;
    expect(tel.raw_value).toBe('tel:+1-555-555-0100');
    expect(tel.types).toEqual(['voice', 'cell']);
    expect(tel.params.PREF).toEqual(['1']);
  });

  it('absorbs a non-indented 2.1 base64 PHOTO block', () => {
    const { cards } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:2.1',
        'PHOTO;ENCODING=BASE64;TYPE=JPEG:/9j/4AAQSkZJRgABAQ',
        'AAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgK',
        'DBQNDAsLDBkSEw8U',
        '',
        'FN:Photo Person',
        'END:VCARD'
      )
    );
    const names = cards[0]!.properties.map((p) => p.name);
    expect(names).toEqual(['VERSION', 'PHOTO', 'FN']);
    expect(prop(cards[0]!, 'FN')[0]?.raw_value).toBe('Photo Person');
  });

  it('reports no cards for a file without BEGIN:VCARD', () => {
    expect(parseVCardText('hello\nworld\n')).toEqual({
      cards: [],
      unreadable: [],
    });
  });

  it('names a card missing END:VCARD and keeps the other cards', () => {
    const { cards, unreadable } = parseVCardText(
      crlf(
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:Broken Entry',
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:Whole Entry',
        'END:VCARD',
        'BEGIN:VCARD',
        'N:Tail;Truncated;;;'
      )
    );
    expect(cards.map((c) => prop(c, 'FN')[0]?.raw_value)).toEqual([
      'Whole Entry',
    ]);
    expect(unreadable).toEqual([
      { position: 1, name: 'Broken Entry', reason: 'missing_end' },
      { position: 3, name: 'Truncated Tail', reason: 'missing_end' },
    ]);
  });

  it('reads UTF-16 files with a BOM', () => {
    const text = crlf('BEGIN:VCARD', 'VERSION:3.0', 'FN:Zoë', 'END:VCARD');
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < text.length; i++) {
      bytes[2 + i * 2] = text.charCodeAt(i) & 0xff;
      bytes[3 + i * 2] = text.charCodeAt(i) >> 8;
    }
    const { cards } = parseVCardBytes(bytes);
    expect(prop(cards[0]!, 'FN')[0]?.raw_value).toBe('Zoë');
  });
});

describe('undeclared charset', () => {
  it('reads a Windows-1252 value with no CHARSET instead of U+FFFD', () => {
    const head = new TextEncoder().encode(
      'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Fran'
    );
    const tail = new TextEncoder().encode('\r\nEND:VCARD\r\n');
    // 0xe7 (ç) and 0x80 (€) in Windows-1252 — not valid UTF-8.
    const bytes = new Uint8Array([
      ...head,
      0xe7,
      ...new TextEncoder().encode('ois '),
      0x80,
      ...tail,
    ]);
    const { cards } = parseVCardBytes(bytes);
    expect(prop(cards[0]!, 'FN')[0]?.raw_value).toBe('François €');
  });

  it('still reads valid UTF-8 with no CHARSET as UTF-8', () => {
    const { cards } = parseVCardText(
      crlf('BEGIN:VCARD', 'VERSION:3.0', 'FN:Zoë Ñúñez', 'END:VCARD')
    );
    expect(prop(cards[0]!, 'FN')[0]?.raw_value).toBe('Zoë Ñúñez');
  });
});

describe('size caps', () => {
  it('rejects a file with more physical lines than the cap', () => {
    const text =
      'BEGIN:VCARD\r\n' +
      'X:y\r\n'.repeat(VCARD_MAX_PHYSICAL_LINES) +
      'END:VCARD\r\n';
    expect(() => parseVCardText(text)).toThrow(VCardFileRejectedError);
  });

  it('rejects a logical line longer than the cap, folded or not', () => {
    const long = 'a'.repeat(VCARD_MAX_LOGICAL_LINE_LENGTH + 1);
    expect(() =>
      parseVCardText(crlf('BEGIN:VCARD', `NOTE:${long}`, 'END:VCARD'))
    ).toThrow(VCardFileRejectedError);

    const chunk = ' ' + 'b'.repeat(1023);
    const folds = Math.ceil(VCARD_MAX_LOGICAL_LINE_LENGTH / 1023) + 1;
    const folded = ['BEGIN:VCARD', 'NOTE:x', ...Array(folds).fill(chunk)];
    expect(() => parseVCardText(crlf(...folded, 'END:VCARD'))).toThrow(
      'longer than'
    );
  });

  it('joins many continuation lines in linear time', () => {
    const qp = Array.from({ length: 100_000 }, () => 'abc=').join('\r\n');
    const folds = Array.from({ length: 100_000 }, () => ' def').join('\r\n');
    const text = crlf(
      'BEGIN:VCARD',
      'VERSION:2.1',
      `NOTE;ENCODING=QUOTED-PRINTABLE:${qp}`,
      'end',
      `X-LONG:start`,
      folds,
      'END:VCARD'
    );
    const started = performance.now();
    const { cards } = parseVCardText(text);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(prop(cards[0]!, 'NOTE')[0]?.raw_value).toBe(
      'abc'.repeat(100_000) + 'end'
    );
    expect(prop(cards[0]!, 'X-LONG')[0]?.raw_value.length).toBe(
      'start'.length + 3 * 100_000
    );
  });

  it('scans a long folded head with no colon in linear time', () => {
    // 100k folded lines, none carrying the value colon: the head scan must
    // look at each new part once, and stop after the head cap.
    const folds = Array.from({ length: 100_000 }, () => ' ;X-PARAM=abc').join(
      '\r\n'
    );
    const text = crlf('BEGIN:VCARD', 'X-HEAD', folds, 'FN:Kept', 'END:VCARD');
    const started = performance.now();
    const { cards } = parseVCardText(text);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(prop(cards[0]!, 'FN')[0]?.raw_value).toBe('Kept');
  });

  it('still reads QP when the head colon arrives on a later fold', () => {
    const text = crlf(
      'BEGIN:VCARD',
      'VERSION:2.1',
      'NOTE;ENCODING=QUOTED-PRINTABLE',
      ' ;CHARSET=UTF-8:a=',
      'b',
      'END:VCARD'
    );
    expect(prop(parseVCardText(text).cards[0]!, 'NOTE')[0]?.raw_value).toBe(
      'ab'
    );
  });
});

describe('escapes', () => {
  it('splits structured values on unescaped semicolons only', () => {
    expect(splitComponents('Doe\\;Smith;Jane;;Dr.;')).toEqual([
      'Doe;Smith',
      'Jane',
      '',
      'Dr.',
      '',
    ]);
  });

  it('unescapes commas, semicolons, backslashes and newlines', () => {
    expect(unescapeValue('a\\, b\\; c\\\\d\\nline')).toBe('a, b; c\\d\nline');
  });
});
