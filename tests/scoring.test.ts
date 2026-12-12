import { describe, expect, it } from 'vitest';
import { calculateOverallScore, scoreCategory, scoreToGrade } from '../src/scoring.js';
import type { CategoryResult, CheckResult } from '../src/types.js';

describe('scoreToGrade', () => {
  it('maps boundary scores accurately', () => {
    expect(scoreToGrade(100)).toBe('A+');
    expect(scoreToGrade(95)).toBe('A+');
    expect(scoreToGrade(94)).toBe('A');
    expect(scoreToGrade(90)).toBe('A');
    expect(scoreToGrade(80)).toBe('B');
    expect(scoreToGrade(70)).toBe('C');
    expect(scoreToGrade(60)).toBe('D');
    expect(scoreToGrade(59)).toBe('F');
    expect(scoreToGrade(0)).toBe('F');
  });
});

describe('scoreCategory', () => {
  it('weights pass=1, warn=0.5, fail=0 and ignores info checks', () => {
    const checks: CheckResult[] = [
      { id: '1', category: 'seo', title: 'A', status: 'pass', weight: 20, message: '' },
      { id: '2', category: 'seo', title: 'B', status: 'warn', weight: 20, message: '' },
      { id: '3', category: 'seo', title: 'C', status: 'fail', weight: 20, message: '' },
      { id: '4', category: 'seo', title: 'D', status: 'info', weight: 50, message: '' },
    ];
    // (20 + 10 + 0) / 60 = 50%
    expect(scoreCategory(checks)).toBe(50);
  });

  it('returns 100 when only info checks exist', () => {
    const checks: CheckResult[] = [
      { id: '1', category: 'seo', title: 'Info', status: 'info', weight: 0, message: '' },
    ];
    expect(scoreCategory(checks)).toBe(100);
  });
});

describe('calculateOverallScore', () => {
  it('normalizes weighted averages across partial category subsets', () => {
    const categories: CategoryResult[] = [
      { category: 'security', label: 'Security', score: 100, grade: 'A+', checks: [] },
      { category: 'seo', label: 'SEO', score: 50, grade: 'F', checks: [] },
    ];
    // security=0.22, seo=0.22 -> equal weight -> 75
    expect(calculateOverallScore(categories)).toBe(75);
  });
});
