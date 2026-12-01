import type { CardRecord, CardStage, DeckRecord, WordRecord } from '@/types';
import { BuiltInWordBank } from '@/dictionary/built-in-word-bank';
import { BUILT_IN_DECKS } from '@/dictionary/built-in/decks';
import { openDatabase } from '@/storage/database';
import { CardRepository } from '@/storage/repositories/card-repository';

export interface DictionaryBrowserWord extends WordRecord {
  deckIds: string[];
  searchText: string;
}

export interface DictionaryWordProgress {
  stage: CardStage;
  nextReviewAt?: number;
  due: boolean;
}

export type DictionaryProgressFilter = 'all' | 'learned' | 'due' | 'unlearned';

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

async function loadDictionaryCards(): Promise<CardRecord[]> {
  const db = await openDatabase();
  try {
    return await new CardRepository(db).getAll();
  } finally {
    db.close();
  }
}

function buildProgressByWordId(
  cards: readonly CardRecord[],
  now: number,
): Record<string, DictionaryWordProgress> {
  return Object.fromEntries(
    cards.map((card) => [
      card.wordId,
      {
        stage: card.stage,
        nextReviewAt: card.nextReviewAt,
        due: card.nextReviewAt !== undefined && card.nextReviewAt <= now,
      },
    ]),
  );
}

/** 加载词库页所需的词条、词库成员关系与用户学习状态。 */
export async function loadDictionaryBrowserData(
  bank: DictionaryBankPort = new BuiltInWordBank(),
  loadCards: () => Promise<CardRecord[]> = loadDictionaryCards,
): Promise<DictionaryBrowserData> {
  const [words, cardResult] = await Promise.all([
    bank.listWords(),
    loadCards().then(
      (cards) => ({ available: true, cards }),
      () => ({ available: false, cards: [] as CardRecord[] }),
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
    progressByWordId: buildProgressByWordId(cardResult.cards, Date.now()),
    progressAvailable: cardResult.available,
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
