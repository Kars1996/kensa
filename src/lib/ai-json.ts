/** The part of JSON Schema that Kensa asks a model to follow. */
export type JsonType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

export type JsonSchema = {
  type: JsonType | JsonType[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: Array<string | number | boolean | null>;
};

const MAX_ERRORS = 6;

function kindOf(value: unknown): JsonType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'object') return 'object';
  return typeof value as JsonType;
}

function allows(types: JsonType[], kind: JsonType) {
  return types.includes(kind) || (kind === 'integer' && types.includes('number'));
}

function check(value: unknown, schema: JsonSchema, path: string, errors: string[]) {
  if (errors.length >= MAX_ERRORS) return;
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const kind = kindOf(value);
  if (!allows(types, kind)) {
    errors.push(`${path} is ${kind}, expected ${types.join(' or ')}`);
    return;
  }
  if (schema.enum && !schema.enum.includes(value as string | number | boolean | null)) {
    errors.push(`${path} is ${JSON.stringify(value)}, expected one of ${schema.enum.join(', ')}`);
    return;
  }
  if (kind === 'array' && schema.items) {
    (value as unknown[]).forEach((item, index) =>
      check(item, schema.items as JsonSchema, `${path}[${index}]`, errors)
    );
  }
  if (kind === 'object') {
    const object = value as Record<string, unknown>;
    for (const name of schema.required ?? []) {
      if (!(name in object)) errors.push(`${path}.${name} is missing`);
    }
    for (const [name, property] of Object.entries(schema.properties ?? {})) {
      if (name in object) check(object[name], property, `${path}.${name}`, errors);
    }
  }
}

/** The ways a value does not match a schema. An empty list means it matches. */
export function validateJson(value: unknown, schema: JsonSchema): string[] {
  const errors: string[] = [];
  check(value, schema, '$', errors);
  return errors;
}

/** The JSON object in a model's answer, which may have words or a code fence around it. */
export function extractJson<T>(text: string): T | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

/** The answer text as a value. A strict mode gives plain JSON. Other modes may add words around it. */
export function parseAnswer(text: string): unknown {
  try {
    return JSON.parse(text.trim()) as unknown;
  } catch {
    return extractJson<unknown>(text);
  }
}

export type JsonAsk<T> = {
  /** Names the schema for the provider and the log. */
  name: string;
  schema: JsonSchema;
  system: string;
  prompt: string;
  maxTokens: number;
  /** A rule the schema cannot say. It returns what is wrong, or null. */
  check?: (value: T) => string | null;
};

/** The model answered twice, and neither answer matched the schema. */
export class JsonAnswerError extends Error {
  readonly problem: string;

  constructor(problem: string) {
    super(problem);
    this.name = 'JsonAnswerError';
    this.problem = problem;
  }
}

/**
 * Ask for JSON, check it against the schema and ask again once, with the mistake, when it is wrong.
 * `send` makes one call with the prompt and the number of the attempt.
 */
export async function runJson<T>(
  ask: JsonAsk<T>,
  send: (prompt: string, attempt: number) => Promise<{ text: string }>
): Promise<T> {
  let problem = '';
  for (const attempt of [1, 2]) {
    const prompt =
      attempt === 1
        ? ask.prompt
        : `${ask.prompt}\n\nYour last answer did not match: ${problem}. Answer again with only the JSON object that matches the schema.`;
    const { text } = await send(prompt, attempt);
    const value = parseAnswer(text);
    const errors = value === null ? ['it was not a JSON object'] : validateJson(value, ask.schema);
    const rule = errors.length === 0 ? ask.check?.(value as T) : null;
    if (rule) errors.push(rule);
    if (errors.length === 0) return value as T;
    problem = errors.join('; ');
  }
  throw new JsonAnswerError(problem);
}
