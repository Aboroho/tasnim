import { add, allocate, compare, divide, fromMicro, multiply, round, subtract, toMicro } from '../decimal-string';

describe('decimal-string', () => {
  it('parses decimal strings without floating point drift', () => {
    expect(toMicro('0.1')).toBe(100_000n);
    expect(toMicro('1234.567891')).toBe(1_234_567_891n);
    expect(toMicro('-2.5')).toBe(-2_500_000n);
    expect(fromMicro(1_234_567_891n)).toBe('1234.567891');
  });

  it('adds and subtracts exactly', () => {
    expect(add('0.1', '0.2')).toBe('0.3');
    expect(add('10', '0.005')).toBe('10.005');
    expect(subtract('100', '0.01')).toBe('99.99');
    expect(add()).toBe('0');
  });

  it('multiplies and divides with half-up rounding', () => {
    expect(multiply('1890.50', '3')).toBe('5671.5');
    expect(divide('10', '3', 2)).toBe('3.33');
    expect(divide('10', '4', 2)).toBe('2.5');
    expect(round('2.675', 2)).toBe('2.68');
  });

  it('allocates an amount with the residual on the last line', () => {
    const parts = allocate('100', ['1', '1', '1']);
    expect(parts.map((part) => Number(part)).reduce((a, b) => a + b, 0)).toBe(100);
    expect(parts[0]).toBe('33.333333');
    expect(parts[2]).toBe('33.333334');
  });

  it('compares safely', () => {
    expect(compare('1.000001', '1')).toBe(1);
    expect(compare('1', '1.000000')).toBe(0);
    expect(compare('-1', '0')).toBe(-1);
  });

  it('rejects division by zero', () => {
    expect(() => divide('1', '0')).toThrow('Division by zero');
  });
});
