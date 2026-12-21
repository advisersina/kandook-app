import { describe, expect, it } from 'vitest';
import { compareVersions } from './updateService';

describe('compareVersions', () => {
  it('treats a later beta as newer than an earlier beta', () => {
    expect(compareVersions('2.0.0-beta.4', '2.0.0-beta.3')).toBe(1);
    expect(compareVersions('2.0.0-beta.3', '2.0.0-beta.4')).toBe(-1);
    expect(compareVersions('2.0.0-beta.10', '2.0.0-beta.2')).toBe(1);
  });

  it('treats a stable release as newer than every beta of the same version', () => {
    expect(compareVersions('2.0.0', '2.0.0-beta.4')).toBe(1);
    expect(compareVersions('2.0.0-beta.4', '2.0.0')).toBe(-1);
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0);
  });

  it('keeps equal versions equal', () => {
    expect(compareVersions('2.0.0-beta.3', '2.0.0-beta.3')).toBe(0);
    expect(compareVersions('1.3.0', '1.3.0')).toBe(0);
    expect(compareVersions('2.0', '2.0.0')).toBe(0);
  });

  it('keeps stable version ordering unchanged', () => {
    expect(compareVersions('2.0.1', '2.0.0')).toBe(1);
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.3.0', '1.2.1')).toBe(1);
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
  });
});
