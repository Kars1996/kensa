/** The most output tokens each AI feature may ask for. A cut-off JSON answer is asked again with more. */
export const AI_TOKENS = {
  guide: 8000,
  review: 8000,
  prDescription: 3000,
  summary: 1500,
  jobs: 1200,
  checks: 2000,
  test: 64
} as const;
