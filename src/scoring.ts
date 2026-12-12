import type { AuditCategory, CategoryResult, CheckResult, LetterGrade } from './types.js';

export const CATEGORY_LABELS: Record<AuditCategory, string> = {
  security: 'Security',
  seo: 'SEO',
  social: 'Social Previews',
  accessibility: 'Accessibility',
  links: 'Links & Assets',
  performance: 'Performance',
};

export const CATEGORY_WEIGHTS: Record<AuditCategory, number> = {
  security: 0.22,
  seo: 0.22,
  accessibility: 0.20,
  performance: 0.16,
  social: 0.10,
  links: 0.10,
};

/**
 * Maps a numeric 0-100 score to a letter grade.
 */
export function scoreToGrade(score: number): LetterGrade {
  if (score >= 95) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

/**
 * Computes a 0-100 score for a single category from its checks.
 * Informational checks (`info`) do not affect the score.
 */
export function scoreCategory(checks: CheckResult[]): number {
  let earned = 0;
  let totalWeight = 0;

  for (const check of checks) {
    if (check.status === 'info' || check.weight <= 0) continue;
    totalWeight += check.weight;
    if (check.status === 'pass') {
      earned += check.weight;
    } else if (check.status === 'warn') {
      earned += check.weight * 0.5;
    }
  }

  if (totalWeight === 0) return 100;
  return Math.round((earned / totalWeight) * 100);
}

/**
 * Computes the overall 0-100 score across the included categories,
 * normalized by their relative weights.
 */
export function calculateOverallScore(categories: CategoryResult[]): number {
  let weightedSum = 0;
  let totalWeight = 0;

  for (const cat of categories) {
    const weight = CATEGORY_WEIGHTS[cat.category] ?? 0;
    if (weight <= 0) continue;
    weightedSum += cat.score * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) return 100;
  return Math.round(weightedSum / totalWeight);
}
