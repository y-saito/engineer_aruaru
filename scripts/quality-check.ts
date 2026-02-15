import { performance } from "perf_hooks";
import { generateAruAru } from "../src/generator";

const runs = Number(process.argv[2] ?? 50);
const countArg = Number(process.argv[3] ?? 10);
const count = Number.isFinite(countArg) ? countArg : 10;

const allItems: string[] = [];
let totalMs = 0;

for (let i = 0; i < runs; i += 1) {
  const start = performance.now();
  const { items } = generateAruAru({ count, unique: true });
  totalMs += performance.now() - start;
  allItems.push(...items);
}

const unique = new Set(allItems).size;
const dupRate = 1 - unique / allItems.length;
const avgMs = totalMs / runs;

console.log(`runs: ${runs}`);
console.log(`items per run: ${Math.max(10, count)}`);
console.log(`total items: ${allItems.length}`);
console.log(`unique items: ${unique}`);
console.log(`duplicate rate: ${(dupRate * 100).toFixed(2)}%`);
console.log(`avg time per run: ${avgMs.toFixed(2)}ms`);
