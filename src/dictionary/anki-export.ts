import type { DictionaryBrowserWord, DictionaryWordProgress } from '@/dictionary/browser-data';

function cleanCell(value: string | undefined): string {
  return (value ?? '').replace(/[\t\r\n]+/g, ' ').trim();
}

/** 生成 Anki 文本导入用的 TSV；每行一个词，固定 6 列。 */
export function buildDictionaryTsv(
  words: readonly DictionaryBrowserWord[],
  progressByWordId: Record<string, DictionaryWordProgress>,
): string {
  return words
    .map((word) => {
      const progress = progressByWordId[word.id];
      const additionalMeanings =
        word.additionalPrimarySenses?.map((sense) => sense.meaningZh) ?? [];
      return [
        word.word,
        word.phonetic,
        [...word.coreMeaningZh, ...additionalMeanings].join('；'),
        word.exampleSentence,
        word.exampleTranslation,
        progress === undefined || progress.wrongCount === 0 ? '' : String(progress.wrongCount),
      ]
        .map(cleanCell)
        .join('\t');
    })
    .join('\n');
}
