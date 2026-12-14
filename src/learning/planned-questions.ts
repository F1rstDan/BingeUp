import type {
  MultipleChoiceQuestion,
  PrimarySense,
  QuestionExplanation,
  SenseQuestionPlan,
  SpellingQuestion,
  WordRecord,
} from '@/types';
import {
  contextPrompt,
  primaryMeaning,
  primaryPartOfSpeech,
  senseExampleFor,
} from '@/learning/content-hash';

/** 内容包无法为到期卡提供可用题组时抛出；调用方必须恢复视频并显示错误。 */
export class ContentUnavailableError extends Error {
  readonly code = 'content-unavailable';

  constructor(
    readonly wordId: string,
    message = `内容不可用：${wordId}`,
  ) {
    super(message);
    this.name = 'ContentUnavailableError';
  }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    if (i !== j) {
      const current = result[i]!;
      result[i] = result[j]!;
      result[j] = current;
    }
  }
  return result;
}

interface ResolvedSense {
  partOfSpeech: string;
  meaningZh: string;
  exampleSentence?: string;
  exampleTranslation?: string;
  surfaceFormInExample?: string;
  definitionEn?: string;
  definitionTranslationZh?: string;
  collocations?: { en: string; zh: string }[];
  usageTipZh?: string;
}

function senseAt(word: WordRecord, senseIndex: number): ResolvedSense {
  if (senseIndex === 0) {
    return {
      partOfSpeech: primaryPartOfSpeech(word, 0),
      meaningZh: primaryMeaning(word, 0),
      exampleSentence: word.exampleSentence,
      exampleTranslation: word.exampleTranslation,
      surfaceFormInExample: word.surfaceFormInExample,
      definitionEn: word.definitionEn,
      definitionTranslationZh: word.definitionTranslationZh,
      collocations: word.collocations,
      usageTipZh: word.usageTipZh,
    };
  }

  const sense = word.additionalPrimarySenses?.[senseIndex - 1];
  if (!sense) {
    throw new ContentUnavailableError(word.id, `缺少第 ${senseIndex + 1} 个主释义`);
  }
  return sense;
}

function hasCompleteExample(sense: ResolvedSense): sense is PrimarySense {
  return Boolean(sense.exampleSentence && sense.exampleTranslation && sense.surfaceFormInExample);
}

function explanationFor(word: WordRecord, senseIndex: number): QuestionExplanation {
  const sense = senseAt(word, senseIndex);
  const additionalPrimarySenses = word.additionalPrimarySenses?.filter(
    (_item, index) => index + 1 !== senseIndex,
  );
  // 首义保存在词条本身；轮到其他义项时，详情仍按词库顺序列出剩余主释义。
  if (senseIndex > 0 && additionalPrimarySenses) {
    const first = senseAt(word, 0);
    if (hasCompleteExample(first)) additionalPrimarySenses.unshift(first);
  }
  return {
    word: word.word,
    phonetic: word.phonetic,
    partOfSpeech: [sense.partOfSpeech],
    meanings: [sense.meaningZh],
    ...(additionalPrimarySenses?.length
      ? { additionalPrimarySenses: additionalPrimarySenses.map((item) => ({ ...item })) }
      : {}),
    definitionEn: sense.definitionEn,
    definitionTranslationZh: sense.definitionTranslationZh,
    collocations: sense.collocations?.map((item) => ({ ...item })),
    usageTipZh: sense.usageTipZh,
    secondaryMeanings: word.secondaryMeanings?.map((item) => ({ ...item })),
    exampleSentence: sense.exampleSentence,
    exampleTranslation: sense.exampleTranslation,
  };
}

function requireWord(id: string, wordsById: Map<string, WordRecord>): WordRecord {
  const word = wordsById.get(id);
  if (!word) throw new Error(`固定题组引用不存在的单词：${id}`);
  return word;
}

function buildChoice(
  type: 'en-to-zh' | 'zh-to-en',
  target: WordRecord,
  plan: SenseQuestionPlan,
  wordsById: Map<string, WordRecord>,
  cardId: string,
  random: () => number,
  senseIndex: number,
): MultipleChoiceQuestion {
  const set = type === 'en-to-zh' ? plan.enToZh : plan.zhToEn;
  if (!set) throw new ContentUnavailableError(target.id, `缺少 ${type} 题组`);
  const distractors = set.distractors.map((id) => requireWord(id, wordsById));
  const meaning = primaryMeaning(target, senseIndex);
  const correctAnswer = type === 'en-to-zh' ? meaning : target.word;
  const options = shuffle(
    [
      correctAnswer,
      ...(type === 'en-to-zh'
        ? distractors.map((word) => primaryMeaning(word))
        : distractors.map((word) => word.word)),
    ],
    random,
  );
  const senseExample = type === 'en-to-zh' ? senseExampleFor(target, senseIndex) : undefined;
  return {
    id: crypto.randomUUID(),
    type,
    cardId,
    wordId: target.id,
    prompt: type === 'en-to-zh' ? target.word : meaning,
    ...(senseExample === undefined ? {} : { senseExample }),
    options,
    correctIndex: options.indexOf(correctAnswer),
    explanation: explanationFor(target, senseIndex),
  };
}

export function generatePlannedEnToZh(
  target: WordRecord,
  plan: SenseQuestionPlan,
  wordsById: Map<string, WordRecord>,
  cardId: string,
  random: () => number = Math.random,
  senseIndex = 0,
): MultipleChoiceQuestion {
  return buildChoice('en-to-zh', target, plan, wordsById, cardId, random, senseIndex);
}

export function generatePlannedZhToEn(
  target: WordRecord,
  plan: SenseQuestionPlan,
  wordsById: Map<string, WordRecord>,
  cardId: string,
  random: () => number = Math.random,
  senseIndex = 0,
): MultipleChoiceQuestion {
  return buildChoice('zh-to-en', target, plan, wordsById, cardId, random, senseIndex);
}

export function generatePlannedContextChoice(
  target: WordRecord,
  plan: SenseQuestionPlan,
  wordsById: Map<string, WordRecord>,
  cardId: string,
  random: () => number = Math.random,
  senseIndex = 0,
): MultipleChoiceQuestion {
  const contextPlan = plan.contextChoice;
  if (!contextPlan) throw new ContentUnavailableError(target.id, '缺少语境题组');
  const prompt = contextPrompt(target, senseIndex);
  if (!prompt || !prompt.includes('____')) {
    throw new ContentUnavailableError(target.id, '语境题原文不可用');
  }
  const correctAnswer = senseAt(target, senseIndex).surfaceFormInExample;
  if (!correctAnswer) throw new ContentUnavailableError(target.id, '语境题缺少目标表层词形');
  for (const distractor of contextPlan.distractors) {
    requireWord(distractor.wordId, wordsById);
  }
  const options = shuffle(
    [correctAnswer, ...contextPlan.distractors.map((item) => item.surfaceForm)],
    random,
  );
  return {
    id: crypto.randomUUID(),
    type: 'context-choice',
    cardId,
    wordId: target.id,
    prompt,
    ...(contextPlan.translationHint === undefined
      ? {}
      : { contextTranslationHint: contextPlan.translationHint }),
    options,
    correctIndex: options.indexOf(correctAnswer),
    explanation: explanationFor(target, senseIndex),
  };
}

export function generatePlannedSpelling(
  target: WordRecord,
  plan: SenseQuestionPlan,
  cardId: string,
  senseIndex = 0,
): SpellingQuestion {
  if (!plan.spelling) throw new ContentUnavailableError(target.id, '缺少拼写计划');
  const length = [...target.word].length;
  const prefix = target.word.slice(0, plan.spelling.prefixLength);
  return {
    id: crypto.randomUUID(),
    type: 'spelling',
    cardId,
    wordId: target.id,
    prompt: primaryMeaning(target, senseIndex),
    correctAnswer: target.word,
    hint: {
      partOfSpeech: primaryPartOfSpeech(target, senseIndex),
      exampleSentence: contextPrompt(target, senseIndex),
      prefix,
      letterCount: length,
    },
    explanation: explanationFor(target, senseIndex),
  };
}
