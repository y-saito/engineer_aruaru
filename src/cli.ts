#!/usr/bin/env node
import { generateAruAru, estimateVariationSpace } from "./generator";

type CliOptions = {
  count?: number;
  seed?: string;
  json?: boolean;
  showSpace?: boolean;
  help?: boolean;
};

const parseArgs = (argv: string[]): CliOptions => {
  const options: CliOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--count" || arg === "-n") {
      options.count = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--seed") {
      options.seed = argv[i + 1];
      i += 1;
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--space") {
      options.showSpace = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    }
  }
  return options;
};

const showHelp = (): void => {
  const text = `\nWebエンジニアあるあるジェネレーター\n\nUsage:\n  npx ts-node src/cli.ts [--count 10] [--seed your-seed] [--json] [--space]\n\nOptions:\n  --count, -n  生成件数 (最低10件)\n  --seed       乱数シード (再現用)\n  --json       JSON形式で出力\n  --space      推定バリエーション数を表示\n  --help, -h   ヘルプ\n`;
  console.log(text);
};

const main = (): void => {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    showHelp();
    return;
  }

  if (options.showSpace) {
    const space = estimateVariationSpace();
    console.log(`推定バリエーション数: ${space.toLocaleString()}`);
  }

  const result = generateAruAru({ count: options.count, seed: options.seed, unique: true });

  if (options.json) {
    const episodes = result.scoredItems.map((item, index) => ({
      episode: index + 1,
      text: item.text,
      score: item.aruaruScore,
    }));
    console.log(JSON.stringify({ ...result, episodes }, null, 2));
    return;
  }

  result.scoredItems.forEach((item, index) => {
    console.log(`${index + 1}. ${item.text}`);
    console.log(`   あるある度: ${item.aruaruScore}`);
  });
};

main();
