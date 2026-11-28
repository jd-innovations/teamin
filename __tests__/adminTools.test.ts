import { changedFields } from '@/lib/admin';
import { csvCell, toCsv } from '@/lib/csv';

describe('csvCell', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(42)).toBe('42');
  });

  it('defuses spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('builds rows with CRLF', () => {
    expect(toCsv(['a', 'b'], [[1, 'x,y']])).toBe('a,b\r\n1,"x,y"');
  });
});

describe('changedFields', () => {
  it('lists only fields whose values changed', () => {
    expect(changedFields({ before: { a: 1, b: 'x', c: null }, after: { a: 1, b: 'y', c: 'z' } }).sort()).toEqual(['b', 'c']);
  });

  it('lists every field for inserts and deletes', () => {
    expect(changedFields({ before: null, after: { a: 1, b: 2 } }).sort()).toEqual(['a', 'b']);
    expect(changedFields({ before: { a: 1 }, after: null })).toEqual(['a']);
  });
});
