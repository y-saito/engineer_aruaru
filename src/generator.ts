import { slots, templates, Template } from "./rules";

export type GenerateOptions = {
  count?: number;
  seed?: number | string;
  unique?: boolean;
  maxAttempts?: number;
};

export type GenerateStats = {
  requested: number;
  generated: number;
  unique: number;
  attempts: number;
  uniqueRate: number;
};

export type GenerateResult = {
  items: string[];
  stats: GenerateStats;
};

type Rng = () => number;

const DEFAULT_COUNT = 10;

const createSeededRng = (seed: number | string): Rng => {
  const seedText = typeof seed === "number" ? seed.toString() : seed;
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  if (state === 0) {
    state = 0xdeadbeef;
  }
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
};

const createRng = (seed?: number | string): Rng => {
  if (seed === undefined) {
    return () => Math.random();
  }
  return createSeededRng(seed);
};

const pick = <T,>(values: T[], rng: Rng): T => {
  const index = Math.floor(rng() * values.length);
  return values[Math.min(index, values.length - 1)];
};

const pickTemplate = (rng: Rng): Template => {
  const totalWeight = templates.reduce((sum, template) => sum + (template.weight ?? 1), 0);
  let cursor = rng() * totalWeight;
  for (const template of templates) {
    cursor -= template.weight ?? 1;
    if (cursor <= 0) {
      return template;
    }
  }
  return templates[templates.length - 1];
};

const fillTemplate = (template: Template, rng: Rng): string => {
  return template.text.replace(/\{(\w+)\}/g, (_, key: string) => {
    const values = slots[key];
    if (!values || values.length === 0) {
      return `{${key}}`;
    }
    return pick(values, rng);
  });
};

const normalizeCount = (count?: number): number => {
  if (count === undefined || Number.isNaN(count)) {
    return DEFAULT_COUNT;
  }
  return Math.max(DEFAULT_COUNT, Math.floor(count));
};

export const generateAruAru = (options: GenerateOptions = {}): GenerateResult => {
  const count = normalizeCount(options.count);
  const rng = createRng(options.seed);
  const unique = options.unique ?? true;
  const maxAttempts = options.maxAttempts ?? count * 40;

  const items: string[] = [];
  const seen = new Set<string>();
  let attempts = 0;

  while (items.length < count && attempts < maxAttempts) {
    attempts += 1;
    const candidate = fillTemplate(pickTemplate(rng), rng);
    if (!unique || !seen.has(candidate)) {
      items.push(candidate);
      if (unique) {
        seen.add(candidate);
      }
    }
  }

  while (items.length < count) {
    attempts += 1;
    items.push(fillTemplate(pickTemplate(rng), rng));
  }

  const uniqueCount = new Set(items).size;
  return {
    items,
    stats: {
      requested: count,
      generated: items.length,
      unique: uniqueCount,
      attempts,
      uniqueRate: uniqueCount / items.length,
    },
  };
};

export const estimateVariationSpace = (): number => {
  return templates.reduce((total, template) => {
    const matches = template.text.match(/\{(\w+)\}/g) ?? [];
    const slotNames = matches.map((token) => token.replace(/[{}]/g, ""));
    const product = slotNames.reduce((acc, name) => acc * (slots[name]?.length ?? 1), 1);
    return total + product;
  }, 0);
};
