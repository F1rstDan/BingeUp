import { describe, expect, it } from 'vitest';
import {
  filterDictionaryWords,
  loadDictionaryBrowserData,
  type DictionaryBrowserWord,
} from '@/dictionary/browser-data';
import type { DeckRecord, WordRecord } from '@/types';

function word(overrides: Partial<WordRecord> & { id: string; word: string }): WordRecord {
  return {
    lemma: overrides.word,
    partOfSpeech: ['v.'],
    coreMeaningZh: ['测试释义'],
    difficulty: 1,
    frequencyRank: 1,
    source: 'test',
    license: 'test',
    ...overrides,
  };
}

const ABANDON = word({
  id: 'w-abandon',
  word: 'abandon',
  coreMeaningZh: ['放弃'],
  frequencyRank: 20,
  additionalPrimarySenses: [
    {
      partOfSpeech: 'n.',
      meaningZh: '放任',
      exampleSentence: 'She danced with abandon.',
      exampleTranslation: '她尽情跳舞。',
      surfaceFormInExample: 'abandon',
    },
  ],
  secondaryMeanings: [{ partOfSpeech: 'v.', meaningZh: '遗弃' }],
  definitionEn: 'to leave behind',
});

const ABLE = word({
  id: 'w-able',
  word: 'able',
  coreMeaningZh: ['能够'],
  frequencyRank: 2,
  definitionEn: 'having the ability to do something',
});

function deck(id: string, wordIds: string[]): DeckRecord {
  return { id, name: id, source: 'test', license: 'test', wordIds };
}

const DECK_DATA = new Map([
  ['deck-daily-high-frequency', deck('deck-daily-high-frequency', ['w-abandon', 'w-able'])],
  ['deck-cet4', deck('deck-cet4', ['w-abandon'])],
]);

describe('loadDictionaryBrowserData', () => {
  it('按词频排序，并补充词库成员关系', async () => {
    const data = await loadDictionaryBrowserData({
      listWords: async () => [ABANDON, ABLE],
      getDeck: async (deckId) => DECK_DATA.get(deckId) ?? null,
    });

    expect(data.words.map((entry) => entry.word)).toEqual(['able', 'abandon']);
    expect(data.words[1]?.deckIds).toEqual(['deck-daily-high-frequency', 'deck-cet4']);
  });
});

describe('filterDictionaryWords', () => {
  const entries: DictionaryBrowserWord[] = [
    { ...ABLE, deckIds: ['deck-daily-high-frequency'], searchText: 'able 能够 ability' },
    {
      ...ABANDON,
      deckIds: ['deck-daily-high-frequency', 'deck-cet4'],
      searchText: 'abandon 放弃 放任 遗弃 leave behind',
    },
  ];

  it('按英文词形和中文释义过滤', () => {
    expect(filterDictionaryWords(entries, 'able', 'all')).toEqual([entries[0]]);
    expect(filterDictionaryWords(entries, '放弃', 'all')).toEqual([entries[1]]);
    expect(filterDictionaryWords(entries, '放任', 'all')).toEqual([entries[1]]);
  });

  it('所有空格分隔的关键词都必须命中', () => {
    expect(filterDictionaryWords(entries, '放弃 遗弃', 'all')).toEqual([entries[1]]);
    expect(filterDictionaryWords(entries, '放弃 able', 'all')).toEqual([]);
  });

  it('可以按词库过滤', () => {
    expect(filterDictionaryWords(entries, '', 'deck-cet4')).toEqual([entries[1]]);
  });
});
