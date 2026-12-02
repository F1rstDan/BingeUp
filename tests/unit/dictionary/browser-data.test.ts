import { describe, expect, it } from 'vitest';
import {
  filterDictionaryWords,
  loadDictionaryBrowserData,
  type DictionaryBrowserWord,
} from '@/dictionary/browser-data';
import type { CardRecord, DeckRecord, ReviewLogRecord, WordRecord } from '@/types';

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

const CARD: CardRecord = {
  id: 'card-abandon',
  wordId: 'w-abandon',
  deckId: 'deck-cet4',
  stage: 'long-term',
  origin: 'accepted-new',
  createdAt: 1,
  updatedAt: 2,
  nextReviewAt: 1,
};

const WRONG_LOG: ReviewLogRecord = {
  id: 'log-abandon',
  cardId: 'card-abandon',
  wordId: 'w-abandon',
  questionType: 'en-to-zh',
  selectedAnswer: '放任',
  correctAnswer: '放弃',
  isCorrect: false,
  responseTimeMs: 3000,
  reviewedAt: 5,
  stageAtSubmission: 'short-term',
  source: 'natural',
  rating: 'again',
};

describe('loadDictionaryBrowserData', () => {
  it('按词频排序，并补充词库成员关系', async () => {
    const data = await loadDictionaryBrowserData(
      {
        listWords: async () => [ABANDON, ABLE],
        getDeck: async (deckId) => DECK_DATA.get(deckId) ?? null,
      },
      async () => ({ cards: [CARD], logs: [WRONG_LOG] }),
    );

    expect(data.words.map((entry) => entry.word)).toEqual(['able', 'abandon']);
    expect(data.words[1]?.deckIds).toEqual(['deck-daily-high-frequency', 'deck-cet4']);
    expect(data.progressByWordId['w-abandon']).toEqual({
      stage: 'long-term',
      nextReviewAt: 1,
      due: true,
      wrongCount: 1,
      lastWrongAt: 5,
      lastWrongAnswer: '放任',
    });
    expect(data.progressAvailable).toBe(true);
  });

  it('学习卡读取失败时仍返回词条并标记进度不可用', async () => {
    const data = await loadDictionaryBrowserData(
      {
        listWords: async () => [ABANDON, ABLE],
        getDeck: async (deckId) => DECK_DATA.get(deckId) ?? null,
      },
      async () => {
        throw new Error('数据库不可用');
      },
    );

    expect(data.words).toHaveLength(2);
    expect(data.progressByWordId).toEqual({});
    expect(data.progressAvailable).toBe(false);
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

  it('可以按学习状态过滤', () => {
    const progress = {
      'w-abandon': {
        stage: 'long-term' as const,
        nextReviewAt: 1,
        due: true,
        wrongCount: 2,
      },
    };
    expect(filterDictionaryWords(entries, '', 'all', 'due', progress)).toEqual([entries[1]]);
    expect(filterDictionaryWords(entries, '', 'all', 'learned', progress)).toEqual([entries[1]]);
    expect(filterDictionaryWords(entries, '', 'all', 'wrong', progress)).toEqual([entries[1]]);
    expect(filterDictionaryWords(entries, '', 'all', 'unlearned', progress)).toEqual([entries[0]]);
  });
});
