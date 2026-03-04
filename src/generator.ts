import { slots, templates, Template } from "./rules";
import { openstackHistoricalPosts } from "./openstackCorpus";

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
  scoredItems: ScoredEpisode[];
  stats: GenerateStats;
};

export type ScoredEpisode = {
  text: string;
  aruaruScore: number;
};

type Rng = () => number;

const DEFAULT_COUNT = 10;
const TOKEN_REGEX = /[A-Za-z0-9]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu;
const NOISE_TOKEN_REGEX = /^[0-9]+$/;
const ROUND_SCALE = 100;
const SCORE_BASELINE = 15;
const SCORE_SPAN = 72;
const SCORE_GAMMA = 0.68;
const SCORE_TIEBREAKER_MAX = 4;
const SCORE_MAX_CAP = 92;

type CorpusSignature = {
  tokenSet: Set<string>;
  weightedTokenTotal: number;
};

const normalizeText = (text: string): string => {
  return text.normalize("NFKC").toLowerCase();
};

const tokenize = (text: string): string[] => {
  const normalized = normalizeText(text);
  const tokens = normalized.match(TOKEN_REGEX) ?? [];
  return tokens.filter((token) => token.length >= 2 && !NOISE_TOKEN_REGEX.test(token));
};

const setIntersectionSize = <T,>(a: Set<T>, b: Set<T>): number => {
  let hit = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const value of small) {
    if (large.has(value)) {
      hit += 1;
    }
  }
  return hit;
};

const buildTokenWeightMap = (corpusTokens: string[][]): Map<string, number> => {
  const docFreq = new Map<string, number>();
  for (const postTokens of corpusTokens) {
    const uniqueTokens = new Set(postTokens);
    for (const token of uniqueTokens) {
      docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    }
  }

  const docCount = corpusTokens.length;
  const weights = new Map<string, number>();
  for (const [token, df] of docFreq.entries()) {
    const idf = Math.log((docCount + 1) / (df + 1)) + 1;
    weights.set(token, idf);
  }
  return weights;
};

const CORPUS_TOKEN_ROWS = openstackHistoricalPosts.map((text) => tokenize(text));
const CORPUS_TOKEN_WEIGHTS = buildTokenWeightMap(CORPUS_TOKEN_ROWS);
const CORPUS_SIGNATURES: CorpusSignature[] = CORPUS_TOKEN_ROWS.map((tokens) => {
  const tokenSet = new Set(tokens);
  let weightedTokenTotal = 0;
  for (const token of tokenSet) {
    weightedTokenTotal += CORPUS_TOKEN_WEIGHTS.get(token) ?? 1;
  }
  return { tokenSet, weightedTokenTotal };
});
const CORPUS_VOCAB = new Set(CORPUS_TOKEN_WEIGHTS.keys());

const hashText = (text: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const round2 = (value: number): number => {
  return Math.round(value * ROUND_SCALE) / ROUND_SCALE;
};

export const scoreAruAruEpisode = (episode: string, seed?: number | string): number => {
  const tokens = tokenize(episode);
  const tokenSet = new Set(tokens);
  if (tokenSet.size === 0) {
    return 0;
  }

  let weightedTokenTotal = 0;
  let weightedCorpusOverlap = 0;
  for (const token of tokenSet) {
    const weight = CORPUS_TOKEN_WEIGHTS.get(token) ?? 1;
    weightedTokenTotal += weight;
    if (CORPUS_VOCAB.has(token)) {
      weightedCorpusOverlap += weight;
    }
  }

  const weightedOverlapRate =
    weightedTokenTotal === 0 ? 0 : weightedCorpusOverlap / weightedTokenTotal;

  let maxJaccard = 0;
  let bestWeightedRate = 0;
  for (const signature of CORPUS_SIGNATURES) {
    const intersection = setIntersectionSize(tokenSet, signature.tokenSet);
    const union = tokenSet.size + signature.tokenSet.size - intersection;
    const jaccard = union === 0 ? 0 : intersection / union;
    if (jaccard > maxJaccard) {
      maxJaccard = jaccard;
    }

    let weightedIntersection = 0;
    for (const token of tokenSet) {
      if (signature.tokenSet.has(token)) {
        weightedIntersection += CORPUS_TOKEN_WEIGHTS.get(token) ?? 1;
      }
    }
    const weightedRate =
      signature.weightedTokenTotal === 0 ? 0 : weightedIntersection / signature.weightedTokenTotal;
    if (weightedRate > bestWeightedRate) {
      bestWeightedRate = weightedRate;
    }
  }

  const seedText = seed === undefined ? "default-seed" : String(seed);
  const similarityCore =
    maxJaccard * 0.2 + bestWeightedRate * 0.35 + weightedOverlapRate * 0.45;
  const normalizedCore = Math.pow(Math.max(0, Math.min(1, similarityCore)), SCORE_GAMMA);
  const tieBreaker =
    ((hashText(`${seedText}::${normalizeText(episode)}`) % 21) / 20) * SCORE_TIEBREAKER_MAX;
  const rawScore = SCORE_BASELINE + normalizedCore * SCORE_SPAN + tieBreaker;

  return Math.max(0, Math.min(SCORE_MAX_CAP, round2(rawScore)));
};

const scoreEpisodes = (items: string[], seed?: number | string): ScoredEpisode[] => {
  return items.map((text) => ({
    text,
    aruaruScore: scoreAruAruEpisode(text, seed),
  }));
};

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
  const scoredItems = scoreEpisodes(items, options.seed);
  return {
    items,
    scoredItems,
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
