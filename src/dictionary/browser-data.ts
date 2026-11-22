import type { DeckRecord, WordRecord } from '@/types';
import { BuiltInWordBank } from '@/dictionary/built-in-word-bank';
import { BUILT_IN_DECKS } from '@/dictionary/built-in/decks';

export interface DictionaryBrowserWord extends WordRecord {
  deckIds: string[];
  searchText: string;
}

export interface DictionaryBrowserData {
  words: DictionaryBrowserWord[];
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

/** 加载词库页所需的词条与词库成员关系，不依赖学习进度。 */
export async function loadDictionaryBrowserData(
  bank: DictionaryBankPort = new BuiltInWordBank(),
): Promise<DictionaryBrowserData> {
  const words = await bank.listWords();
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
  };
}

/** 以空格分隔多个关键词；所有关键词都命中时才返回。 */
export function filterDictionaryWords(
  words: readonly DictionaryBrowserWord[],
  query: string,
  deckId: string,
): DictionaryBrowserWord[] {
  const terms = normalizeSearchText(query).split(/\s+/u).filter(Boolean);
  return words.filter(
    (word) =>
      (deckId === 'all' || word.deckIds.includes(deckId)) &&
      terms.every((term) => word.searchText.includes(term)),
  );
}
