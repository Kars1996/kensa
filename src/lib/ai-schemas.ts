import type { JsonSchema } from '@/lib/ai-json';

/** One JSON Schema per answer Kensa asks a model for. The core turns it into what each provider needs. */
const text = { type: 'string' } as const;
const nullableText: JsonSchema = { type: ['string', 'null'] };
const number = { type: 'number' } as const;

const GUIDE_STEP: JsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short. Says what the step does.' },
    summary: { type: 'string', description: 'One to three plain sentences.' },
    caveat: { type: ['string', 'null'], description: 'One sentence on a risk, or null.' },
    files: {
      type: 'array',
      items: text,
      description: 'Changed files in this step, written exactly as given.'
    }
  },
  required: ['title', 'summary', 'caveat', 'files']
};

/** The guide of a merge request, and its update after a push. */
export const GUIDE_SCHEMA: JsonSchema = {
  type: 'object',
  properties: { steps: { type: 'array', items: GUIDE_STEP } },
  required: ['steps']
};

export type GuideAnswer = {
  steps: Array<{ title: string; summary: string; caveat: string | null; files: string[] }>;
};

/** One round of the AI code review: ranges to read first, or findings. One list is empty. */
export const REVIEW_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    need: {
      type: 'array',
      description: 'Ranges of code to read before answering. Empty when you give findings.',
      items: {
        type: 'object',
        properties: { path: text, start: number, end: number },
        required: ['path', 'start', 'end']
      }
    },
    findings: {
      type: 'array',
      description: 'Findings. Empty when you ask for code, or when the change looks fine.',
      items: {
        type: 'object',
        properties: {
          file: text,
          line: number,
          severity: { type: 'string', enum: ['bug', 'risk', 'nit'] },
          title: text,
          detail: text,
          evidence: text,
          suggestion: nullableText,
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] }
        },
        required: [
          'file',
          'line',
          'severity',
          'title',
          'detail',
          'evidence',
          'suggestion',
          'confidence'
        ]
      }
    }
  },
  required: ['need', 'findings']
};

export type ReviewAnswer = {
  need: Array<{ path: string; start: number; end: number }>;
  findings: Array<{
    file: string;
    line: number;
    severity: 'bug' | 'risk' | 'nit';
    title: string;
    detail: string;
    evidence: string;
    suggestion: string | null;
    confidence: 'high' | 'medium' | 'low';
  }>;
};

/** The title and the description of a pull request or merge request. */
export const PR_DRAFT_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'One line, under 72 characters.' },
    description: { type: 'string', description: 'Markdown.' }
  },
  required: ['title', 'description']
};

export type PrDraftAnswer = { title: string; description: string };
