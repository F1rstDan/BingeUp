import { describe, expect, it } from 'vitest';
import { buildDictionaryTsv } from '@/dictionary/anki-export';
import type { DictionaryBrowserWord } from '@/dictionary/browser-data';

function makeWord(overrides: Partial<DictionaryBrowserWord> = {}): DictionaryBrowserWord {
  return {
    id: 'w-abandon',
    word: 'abandon',
    lemma: 'abandon',
    phonetic: '/əˈbændən/',
    partOfSpeech: ['v.'],
    coreMeaningZh: ['放弃'],
    additionalPrimarySenses: [
      {
        partOfSpeech: 'v.',
        meaningZh: '遗弃',
        exampleSentence: 'They found an abandoned puppy near the road.',
        exampleTranslation: '他们在路边发现了一只被遗弃的小狗。',
        surfaceFormInExample: 'abandoned',
      },
    ],
    exampleSentence: 'They had to abandon the car.',
    exampleTranslation: '他们不得不弃车。',
    definitionEn: 'to leave something behind',
    difficulty: 1,
    frequencyRank: 1,
    source: 'test',
    license: 'test',
    deckIds: ['deck-test'],
    searchText: 'abandon',
    ...overrides,
  };
}

describe('buildDictionaryTsv', () => {
  it('按固定 6 列输出单词、音标、释义、例句、译文和错题次数', () => {
    const tsv = buildDictionaryTsv([makeWord()], {
      'w-abandon': {
        stage: 'long-term',
        due: false,
        wrongCount: 2,
      },
    });

    expect(tsv).toBe(
      'abandon\t/əˈbændən/\t放弃；遗弃\tThey had to abandon the car.\t他们不得不弃车。\t2',
    );
  });

  it('单义词仍导出原释义，未学习时保留空的第六列', () => {
    const tsv = buildDictionaryTsv([makeWord({ additionalPrimarySenses: undefined })], {});
    expect(tsv.split('\t')).toEqual([
      'abandon',
      '/əˈbændən/',
      '放弃',
      'They had to abandon the car.',
      '他们不得不弃车。',
      '',
    ]);
  });

  it('清理字段里的制表符和换行，避免导入时错列', () => {
    const tsv = buildDictionaryTsv(
      [
        makeWord({
          word: 'abandon',
          exampleSentence: 'They\thad to\nabandon the car.',
          exampleTranslation: '他们\t不得不\n弃车。',
        }),
      ],
      {},
    );

    expect(tsv.split('\t')).toHaveLength(6);
    expect(tsv).toContain('They had to abandon the car.');
    expect(tsv).toContain('他们 不得不 弃车。');
  });
});
