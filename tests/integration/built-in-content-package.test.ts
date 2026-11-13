import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DeckRecord, DictionaryContentManifest, WordQuestionPlan, WordRecord } from '@/types';
import { CONTENT_FILE_NAMES, validateContentPackage } from '@/dictionary/content-contract';
import { sha256Hex } from '@/learning/content-hash';

const DIR = join(process.cwd(), 'public/dictionaries');
const FILE_NAMES = {
  words: 'words.json',
  decks: 'decks.json',
  questions: 'questions.json',
  sourceMetadata: 'source-metadata.json',
  license: 'LICENSE.txt',
} as const;

function read(name: string): string {
  return readFileSync(join(DIR, name), 'utf8');
}

describe('正式内置内容包', () => {
  it('使用 schemaVersion 1 的五个内容文件', () => {
    const manifest = JSON.parse(read('manifest.json')) as DictionaryContentManifest & {
      registryVersion?: unknown;
      registryHash?: unknown;
    };
    const source = JSON.parse(read('source-metadata.json')) as {
      schemaVersion: number;
      contentVersion: string;
    };
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.dictionaryVersion).toBe('1');
    expect(source.schemaVersion).toBe(1);
    expect(source.contentVersion).toBe('1');
    expect(Object.keys(manifest.files).sort()).toEqual([...CONTENT_FILE_NAMES].sort());
    expect(manifest).not.toHaveProperty('registryVersion');
    expect(manifest).not.toHaveProperty('registryHash');
    expect(manifest.counts).toEqual({ effectiveWords: 6176, decks: 3, questionPlans: 6176 });
  });

  it('全部词条、三个词库和固定题组通过严格检查', async () => {
    const texts = Object.fromEntries(
      CONTENT_FILE_NAMES.map((key) => [key, read(FILE_NAMES[key])]),
    ) as Record<(typeof CONTENT_FILE_NAMES)[number], string>;
    const manifest = JSON.parse(read('manifest.json')) as DictionaryContentManifest;
    const words = JSON.parse(texts.words) as WordRecord[];
    const decks = JSON.parse(texts.decks) as DeckRecord[];
    const questions = JSON.parse(texts.questions) as WordQuestionPlan[];
    const fileHashes = Object.fromEntries(
      await Promise.all(CONTENT_FILE_NAMES.map(async (key) => [key, await sha256Hex(texts[key])])),
    ) as Record<keyof DictionaryContentManifest['files'], string>;

    for (const key of CONTENT_FILE_NAMES) {
      expect(manifest.files[key].bytes).toBe(Buffer.byteLength(texts[key]));
    }
    const validation = await validateContentPackage({
      manifest,
      words,
      decks,
      questions,
      fileHashes,
    });

    expect(validation.errors).toEqual([]);
    expect(words).toHaveLength(manifest.counts.effectiveWords);
    expect(questions).toHaveLength(words.length);
    expect(decks).toHaveLength(3);
    expect(words.every((word) => word.exampleSentence && word.exampleTranslation)).toBe(true);
    expect(
      words.every((word) => word.phonetic?.startsWith('/') && word.phonetic.endsWith('/')),
    ).toBe(true);
    expect(questions.filter((plan) => plan.contextChoice !== null).length).toBeGreaterThan(0);
    expect(questions.filter((plan) => plan.spelling !== null).length).toBeGreaterThan(0);
    expect(questions.filter((plan) => plan.zhToEn !== null).length).toBeGreaterThan(0);
  }, 30_000);

  it('正式包中多义词的义项分别出题，语境题带遮盖译文的中文提示', () => {
    const words = JSON.parse(read('words.json')) as WordRecord[];
    const questions = JSON.parse(read('questions.json')) as WordQuestionPlan[];
    expect(words.find((word) => word.id === 'w-light')?.additionalPrimarySenses).toHaveLength(2);
    expect(questions.find((plan) => plan.wordId === 'w-light')?.additionalSensePlans).toHaveLength(
      2,
    );
    const contextPlans = questions.flatMap((plan) =>
      [plan, ...(plan.additionalSensePlans ?? [])].flatMap((sense) =>
        sense.contextChoice ? [sense.contextChoice] : [],
      ),
    );
    expect(contextPlans.length).toBeGreaterThan(0);
    expect(contextPlans.every((plan) => plan.translationHint?.includes('____'))).toBe(true);
  });

  it('每个题组完整，或明确停用不适用的题型', () => {
    const words = JSON.parse(read('words.json')) as WordRecord[];
    const questions = JSON.parse(read('questions.json')) as WordQuestionPlan[];
    const wordsById = new Map(words.map((word) => [word.id, word]));
    const counts = { senses: 0, enToZh: 0, zhToEn: 0, contextChoice: 0, spelling: 0 };
    let explicitUnavailable = 0;
    for (const wordPlan of questions) {
      const word = wordsById.get(wordPlan.wordId)!;
      const senses = [word, ...(word.additionalPrimarySenses ?? [])];
      const plans = [wordPlan, ...(wordPlan.additionalSensePlans ?? [])];
      expect(plans).toHaveLength(senses.length);
      for (const plan of plans) {
        counts.senses += 1;
        for (const key of ['enToZh', 'zhToEn', 'contextChoice', 'spelling'] as const) {
          counts[key] += Number(plan[key] !== null);
          explicitUnavailable += Number(plan[key] === null);
        }
      }
    }
    expect(counts.enToZh).toBe(counts.senses);
    expect(counts.zhToEn).toBeGreaterThan(5357);
    expect(counts.contextChoice).toBeGreaterThan(105);
    expect(counts.spelling).toBeGreaterThan(110);
    expect(explicitUnavailable).toBeGreaterThan(0);
  });
});
