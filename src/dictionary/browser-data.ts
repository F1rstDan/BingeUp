import type { CardRecord, CardStage, DeckRecord, ReviewLogRecord, WordRecord } from '@/types';
import { BuiltInWordBank } from '@/dictionary/built-in-word-bank';
import { BUILT_IN_DECKS } from '@/dictionary/built-in/decks';
import { openDatabase } from '@/storage/database';
import { CardRepository } from '@/storage/repositories/card-repository';
import { ReviewLogRepository } from '@/storage/repositories/review-log-repository';

export interface DictionaryBrowserWord extends WordRecord {
  deckIds: string[];
  searchText: string;
}

export interface DictionaryWordProgress {
  stage: CardStage;
  nextReviewAt?: number;
  due: boolean;
  wrongCount: number;
  lastWrongAt?: number;
  lastWrongAnswer?: string;
}

export type DictionaryProgressFilter = 'all' | 'learned' | 'due' | 'wrong' | 'unlearned';

export interface DictionaryBrowserData {
  words: DictionaryBrowserWord[];
  progressByWordId: Record<string, DictionaryWordProgress>;
  progressAvailable: boolean;
}

interface DictionaryBankPort {
  listWords(): Promise<WordRecord[]>;
  getDeck(deckId: string): Promise<DeckRecord | null>;
}

function normalizeSearchText(value: string): string {
  return value.normalize('NFKC').toLowerCase();
}

function buildSearchText(word: WordRecord): string {
  const terms = [
    word.word,
    word.lemma,
    ...word.coreMeaningZh,
    word.definitionEn,
    word.definitionTranslationZh,
    word.usageTipZh,
    ...(word.collocations?.flatMap((item) => [item.en, item.zh]) ?? []),
    ...(word.secondaryMeanings?.map((item) => item.meaningZh) ?? []),
    ...(word.additionalPrimarySenses?.flatMap((sense) => [
      sense.meaningZh,
      sense.definitionEn,
      sense.definitionTranslationZh,
      sense.usageTipZh,
      ...(sense.collocations?.flatMap((item) => [item.en, item.zh]) ?? []),
    ]) ?? []),
  ];
  return normalizeSearchText(terms.filter(Boolean).join('\n'));
}

interface DictionaryLearningSnapshot {
  cards: CardRecord[];
  logs: ReviewLogRecord[];
}

async function loadDictionaryLearningData(): Promise<DictionaryLearningSnapshot> {
  const db = await openDatabase();
  try {
    const [cards, logs] = await Promise.all([
      new CardRepository(db).getAll(),
      new ReviewLogRepository(db).getAll(),
    ]);
    return { cards, logs };
  } finally {
    db.close();
  }
}

function buildProgressByWordId(
  cards: readonly CardRecord[],
  logs: readonly ReviewLogRecord[],
  now: number,
): Record<string, DictionaryWordProgress> {
  const wrongByWordId = new Map<
    string,
    { count: number; lastWrongAt?: number; lastWrongAnswer?: string }
  >();
  for (const log of logs) {
    if (log.isCorrect) continue;
    const current = wrongByWordId.get(log.wordId) ?? { count: 0 };
    current.count += 1;
    if (current.lastWrongAt === undefined || log.reviewedAt >= current.lastWrongAt) {
      current.lastWrongAt = log.reviewedAt;
      current.lastWrongAnswer = log.selectedAnswer;
    }
    wrongByWordId.set(log.wordId, current);
  }

  return Object.fromEntries(
    cards.map((card) => {
      const wrong = wrongByWordId.get(card.wordId);
      return [
        card.wordId,
        {
          stage: card.stage,
          nextReviewAt: card.nextReviewAt,
          due: card.nextReviewAt !== undefined && card.nextReviewAt <= now,
          wrongCount: wrong?.count ?? 0,
          lastWrongAt: wrong?.lastWrongAt,
          lastWrongAnswer: wrong?.lastWrongAnswer,
        },
      ];
    }),
  );
}

/** 加载词库页所需的词条、词库成员关系与用户学习状态。 */
export async function loadDictionaryBrowserData(
  bank: DictionaryBankPort = new BuiltInWordBank(),
  loadLearningData: () => Promise<DictionaryLearningSnapshot> = loadDictionaryLearningData,
): Promise<DictionaryBrowserData> {
  const [words, learningResult] = await Promise.all([
    bank.listWords(),
    loadLearningData().then(
      (learning) => ({ available: true, ...learning }),
      () => ({
        available: false,
        cards: [] as CardRecord[],
        logs: [] as ReviewLogRecord[],
      }),
    ),
  ]);
  const decks = await Promise.all(BUILT_IN_DECKS.map((deck) => bank.getDeck(deck.id)));
  const deckIdsByWord = new Map<string, string[]>();
  for (const [index, deck] of decks.entries()) {
    if (!deck) continue;
    const deckId = BUILT_IN_DECKS[index]!.id;
    for (const wordId of deck.wordIds) {
      const deckIds = deckIdsByWord.get(wordId) ?? [];
      deckIds.push(deckId);
      deckIdsByWord.set(wordId, deckIds);
    }
  }

  return {
    words: words
      .map((word) => ({
        ...word,
        deckIds: deckIdsByWord.get(word.id) ?? [],
        searchText: buildSearchText(word),
      }))
      .sort(
        (left, right) =>
          left.frequencyRank - right.frequencyRank || left.word.localeCompare(right.word, 'en'),
      ),
    progressByWordId: buildProgressByWordId(learningResult.cards, learningResult.logs, Date.now()),
    progressAvailable: learningResult.available,
  };
}

function matchesProgressFilter(
  progress: DictionaryWordProgress | undefined,
  filter: DictionaryProgressFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'unlearned') return progress === undefined;
  if (progress === undefined) return false;
  if (filter === 'due') return progress.due;
  if (filter === 'wrong') return progress.wrongCount > 0;
  return true;
}

/** 以空格分隔多个关键词；所有关键词都命中时才返回。 */
export function filterDictionaryWords(
  words: readonly DictionaryBrowserWord[],
  query: string,
  deckId: string,
  progressFilter: DictionaryProgressFilter = 'all',
  progressByWordId: Readonly<Record<string, DictionaryWordProgress>> = {},
): DictionaryBrowserWord[] {
  const terms = normalizeSearchText(query).split(/\s+/u).filter(Boolean);
  return words.filter(
    (word) =>
      (deckId === 'all' || word.deckIds.includes(deckId)) &&
      terms.every((term) => word.searchText.includes(term)) &&
      matchesProgressFilter(progressByWordId[word.id], progressFilter),
  );
}
