import { useId, useState } from 'react';
import { Button, Tag } from 'animal-island-ui';
import { ArrowDown01Icon, ArrowUp01Icon, VolumeHighIcon } from '@hugeicons/core-free-icons';
import type { PrimarySense, SenseDetails } from '@/types';
import { HugeIcon } from '@/ui/icons/HugeIcon';
import { useLocalSpeech } from '@/ui/speech/local-speech';
import { ExampleSpeechPanel } from '@/ui/speech/SpeechControls';

export interface WordSummaryMeaning {
  partOfSpeech: string;
  meaningZh: string;
}

export interface WordSummaryData extends SenseDetails {
  word: string;
  phonetic?: string;
  partOfSpeech: string[];
  meanings: string[];
  exampleSentence?: string;
  exampleTranslation?: string;
  additionalPrimarySenses?: PrimarySense[];
  secondaryMeanings?: WordSummaryMeaning[];
}

const POS_HELP: Record<string, string> = {
  'adj.': '形容词：描述名词或代词的性质、状态。',
  'n.': '名词：表示人、事物、地点或概念。',
  'v.': '动词：表示动作或状态。',
  'adv.': '副词：修饰动词、形容词或其他副词。',
  'prep.': '介词：表示时间、地点、方向等关系。',
  'conj.': '连词：连接词、短语或句子。',
  'pron.': '代词：代替名词或名词短语。',
  'num.': '数词：表示数量或顺序。',
  'art.': '冠词：限定名词。',
  'aux.': '助动词：与主要动词构成时态、语态或语气。',
  'int.': '感叹词：表达情绪或反应。',
};

export function PosTag({ parts }: { parts: string[] }): JSX.Element {
  const label = parts.join('/');
  const explanation = parts.map((part) => POS_HELP[part] ?? `词性：${part}`).join('；');
  return (
    <span className="bingeup-pos-tooltip" title={explanation}>
      <Tag size="small" className="bingeup-pos-tag">
        {label}
      </Tag>
    </span>
  );
}

/** 可点击的“喇叭 + 音标”标签；整块触发朗读，不嵌套按钮。 */
export function PronunciationTag({
  ownerId,
  wordText,
  phonetic,
  disabled = false,
}: {
  ownerId: string;
  wordText: string;
  phonetic?: string;
  disabled?: boolean;
}): JSX.Element | null {
  const speech = useLocalSpeech(ownerId);
  const active = speech.isSpeaking('word');
  if (!phonetic) return null;

  const activate = (): void => {
    if (disabled) return;
    if (active) speech.stop();
    else speech.speak(wordText, 'word');
  };

  return (
    <button
      type="button"
      className="bingeup-pronunciation-wrap"
      data-voice-name={speech.state.voiceName ?? undefined}
      data-preferred-voice={speech.state.preferredVoiceName}
      aria-label={active ? '停止朗读单词' : '朗读单词'}
      aria-pressed={active}
      disabled={disabled}
      onClick={activate}
    >
      <Tag
        size="small"
        variant="soft"
        color="default"
        className={`bingeup-pronunciation-tag${active ? ' bingeup-pronunciation-tag--active' : ''}`}
      >
        <HugeIcon icon={VolumeHighIcon} size={15} />
        <span className="bingeup-new-word-phonetic">{phonetic}</span>
      </Tag>
    </button>
  );
}

function hasVisibleSenseDetails(details: SenseDetails): boolean {
  return Boolean(
    details.usageTipZh?.trim() ||
    details.collocations?.some(
      (collocation) => collocation.en.trim() !== '' || collocation.zh.trim() !== '',
    ),
  );
}

function DetailsList({ details }: { details: SenseDetails }): JSX.Element | null {
  const collocations =
    details.collocations?.filter(
      (collocation) => collocation.en.trim() !== '' || collocation.zh.trim() !== '',
    ) ?? [];
  const usageTipZh = details.usageTipZh?.trim();

  if (collocations.length === 0 && !usageTipZh) return null;

  return (
    <dl className="bingeup-sense-details">
      {collocations.length > 0 && (
        <div className="bingeup-sense-details__item">
          <dt>常见搭配</dt>
          <dd>
            {collocations.map((collocation, index) => (
              <span
                className="bingeup-collocation"
                key={`${collocation.en}:${collocation.zh}:${index}`}
              >
                <span lang="en">{collocation.en}</span>
                {collocation.zh && <span>{collocation.zh}</span>}
              </span>
            ))}
          </dd>
        </div>
      )}
      {usageTipZh && (
        <div className="bingeup-sense-details__item">
          <dt>用法提示</dt>
          <dd>{usageTipZh}</dd>
        </div>
      )}
    </dl>
  );
}

interface ReadingPage {
  kind: '例句' | '英文释义';
  meaning: string;
  text: string;
  translation?: string;
}

function WordReadingPanel({
  ownerId,
  pages,
  disabled,
}: {
  ownerId: string;
  pages: ReadingPage[];
  disabled: boolean;
}) {
  const [index, setIndex] = useState(0);
  const page = pages[index] ?? pages[0];
  if (!page) return null;

  return (
    <ExampleSpeechPanel
      ownerId={ownerId}
      exampleText={page.text}
      kind={page.kind}
      disabled={disabled}
      pagination={
        pages.length > 1
          ? { meaning: page.meaning, index, total: pages.length, onChange: setIndex }
          : undefined
      }
    >
      <p
        className={page.kind === '例句' ? 'bingeup-example' : 'bingeup-example bingeup-definition'}
        lang="en"
      >
        {page.text}
      </p>
      {page.translation && <p className="bingeup-example-translation">{page.translation}</p>}
    </ExampleSpeechPanel>
  );
}

/** 单词卡标准组合；各界面按需隐藏单词、含义、例句或其他义项。 */
export function WordSummary({
  ownerId,
  data,
  disabled = false,
  showWord = true,
  showMeaning = true,
  showPronunciation = true,
  showExample = true,
  showExampleInDetails = false,
  showSecondary = true,
  wordClassName = 'bingeup-word-summary__word',
  className = '',
}: {
  ownerId: string;
  data: WordSummaryData;
  disabled?: boolean;
  showWord?: boolean;
  showMeaning?: boolean;
  showPronunciation?: boolean;
  showExample?: boolean;
  /** 将当前义项例句收进“词条详情”，保持摘要默认紧凑。 */
  showExampleInDetails?: boolean;
  showSecondary?: boolean;
  wordClassName?: string;
  className?: string;
}): JSX.Element {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();
  const secondary = data.secondaryMeanings ?? [];
  const additionalPrimarySenses = data.additionalPrimarySenses?.slice(0, 2) ?? [];
  const primarySenses = [
    { ...data, partOfSpeech: data.partOfSpeech.join('/'), meaningZh: data.meanings.join('；') },
    ...additionalPrimarySenses,
  ];
  const byPartOfSpeech = new Map<string, typeof primarySenses>();
  for (const sense of primarySenses) {
    const group = byPartOfSpeech.get(sense.partOfSpeech) ?? [];
    group.push(sense);
    byPartOfSpeech.set(sense.partOfSpeech, group);
  }
  const groups = [...byPartOfSpeech];
  const pages: ReadingPage[] = [];
  for (const sense of groups.flatMap(([, senses]) => senses)) {
    if (sense.exampleSentence) {
      pages.push({
        kind: '例句',
        meaning: sense.meaningZh,
        text: sense.exampleSentence,
        translation: sense.exampleTranslation,
      });
    }
    if (sense.definitionEn) {
      pages.push({
        kind: '英文释义',
        meaning: sense.meaningZh,
        text: sense.definitionEn,
        translation: sense.definitionTranslationZh,
      });
    }
  }
  const currentHasDetails = hasVisibleSenseDetails(data);
  const additionalSensesWithDetails = additionalPrimarySenses.filter(hasVisibleSenseDetails);
  const hasExampleInDetails = !showExample && showExampleInDetails && pages.length > 0;
  const hasDetails =
    currentHasDetails || hasExampleInDetails || additionalSensesWithDetails.length > 0;

  return (
    <section className={`bingeup-word-summary ${className}`.trim()}>
      {showWord && (
        <h2 className={`bingeup-word-summary__word ${wordClassName}`.trim()} lang="en">
          {data.word}
        </h2>
      )}
      {(showMeaning || showPronunciation) && (
        <div
          className="bingeup-word-summary__meaning-row"
          role={showMeaning ? 'group' : undefined}
          aria-label={showMeaning ? '主释义' : undefined}
        >
          {showMeaning && (
            <span className="bingeup-word-summary__meaning">
              {groups.map(([partOfSpeech, senses], index) => (
                <span key={partOfSpeech}>
                  {index > 0 && '； '}
                  {partOfSpeech && (
                    <>
                      <PosTag parts={partOfSpeech.split('/')} />{' '}
                    </>
                  )}
                  {senses.map((sense) => sense.meaningZh).join('；')}
                </span>
              ))}
            </span>
          )}
          {showPronunciation && (
            <PronunciationTag
              ownerId={ownerId}
              wordText={data.word}
              phonetic={data.phonetic}
              disabled={disabled}
            />
          )}
        </div>
      )}
      {showExample && pages.length > 0 && (
        <WordReadingPanel ownerId={ownerId} pages={pages} disabled={disabled} />
      )}
      {showSecondary && secondary.length > 0 && (
        <p className="bingeup-secondary">
          <span className="bingeup-secondary-label">补充义项</span>
          {secondary.map((meaning, index) => (
            <span
              className="bingeup-secondary-item"
              key={`${meaning.partOfSpeech}:${meaning.meaningZh}`}
            >
              <span className="bingeup-secondary-pos">{meaning.partOfSpeech}</span>{' '}
              <span>{meaning.meaningZh}</span>
              {index < secondary.length - 1 && (
                <span className="bingeup-secondary-separator" aria-hidden="true">
                  ·
                </span>
              )}
            </span>
          ))}
        </p>
      )}
      {showMeaning && hasDetails && (
        <div className="bingeup-word-summary__details-toggle">
          <Button
            type="text"
            size="small"
            icon={<HugeIcon icon={detailsOpen ? ArrowUp01Icon : ArrowDown01Icon} size={15} />}
            aria-expanded={detailsOpen}
            aria-controls={detailsId}
            disabled={disabled}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            {detailsOpen ? '收起词条详情' : '词条详情'}
          </Button>
        </div>
      )}
      {showMeaning && detailsOpen && hasDetails && (
        <div className="bingeup-word-summary__details" id={detailsId}>
          {hasExampleInDetails && (
            <WordReadingPanel ownerId={ownerId} pages={pages} disabled={disabled} />
          )}
          <DetailsList details={data} />
          {additionalSensesWithDetails.map((sense, index) => (
            <div
              className="bingeup-word-summary__additional-details"
              key={`${sense.partOfSpeech}:${sense.meaningZh}:details:${index}`}
            >
              <p className="bingeup-word-summary__additional-details-title">
                <span>{sense.partOfSpeech}</span> {sense.meaningZh}
              </p>
              <DetailsList details={sense} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export const WORD_SUMMARY_CSS = `
  .bingeup-word-summary { min-width: 0; }
  .bingeup-word-summary__word {
    margin: 0; color: var(--animal-text-color); font-size: 27px; font-weight: 800;
    line-height: 1.2; letter-spacing: 0.01em; text-align: center; overflow-wrap: anywhere;
  }
  .bingeup-word-summary__meaning-row {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
    gap: 4px 6px; margin: var(--animal-spacing-xs) 0 var(--animal-spacing-md);
    font-size: 17px; font-weight: 700; line-height: 1.45; text-align: center;
    overflow-wrap: anywhere;
  }
  .bingeup-word-summary__meaning { min-width: 0; }
  .bingeup-pos-tooltip { display: inline-flex; flex: none; align-items: center; }
  .bingeup-pos-tag { line-height: 1; }
  .bingeup-definition { font-style: normal; }
  .bingeup-pronunciation-wrap {
    display: inline-flex; flex: none; align-items: center; padding: 0; border: 0;
    appearance: none; background: transparent; color: inherit; font: inherit;
    border-radius: 999px; box-shadow: none; line-height: 1; vertical-align: middle; cursor: pointer;
  }
  .bingeup-pronunciation-wrap:disabled { cursor: default; opacity: 0.6; }
  .bingeup-pronunciation-wrap svg { display: block; }
  .bingeup-pronunciation-wrap:focus-visible {
    outline: 2px solid var(--animal-primary-color); outline-offset: 2px;
  }
  .bingeup-pronunciation-tag {
    display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px;
    border: 0; box-shadow: none; background: var(--animal-bg-color-secondary);
    color: var(--animal-text-color-secondary); line-height: 1; cursor: pointer;
  }
  .bingeup-pronunciation-tag > span {
    display: inline-flex; align-items: center; gap: 4px;
    background: transparent; line-height: 1;
  }
  .bingeup-pronunciation-tag svg { color: var(--animal-text-color); }
  .bingeup-pronunciation-tag:hover,
  .bingeup-pronunciation-tag--active { color: var(--animal-primary-color); }
  .bingeup-secondary {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--animal-spacing-xs);
    margin: var(--animal-spacing-sm) 0 var(--animal-spacing-md);
    justify-content: center; font-size: var(--animal-font-size-sm); line-height: 1.6;
    text-align: center;
  }
  .bingeup-secondary-label {
    margin-right: var(--animal-spacing-xs);
    color: color-mix(in srgb, var(--animal-text-color-secondary) 70%, transparent);
    font-weight: 600; white-space: nowrap;
  }
  .bingeup-secondary-item { min-width: 0; overflow-wrap: anywhere; }
  .bingeup-secondary-pos { margin-right: 3px; font-weight: 700; }
  .bingeup-secondary-separator {
    margin-left: var(--animal-spacing-xs); color: var(--animal-text-color-secondary);
  }
  .bingeup-word-summary__details-toggle {
    display: flex; justify-content: center; margin: calc(var(--animal-spacing-xs) * -1) 0 0;
  }
  .bingeup-word-summary__details-toggle button { box-shadow: none; }
  .bingeup-word-summary__details-toggle button:focus-visible {
    outline: 2px solid var(--animal-primary-color); outline-offset: 2px;
  }
  .bingeup-word-summary__details {
    display: grid; gap: var(--animal-spacing-md); width: 100%; margin-top: var(--animal-spacing-sm);
    padding-top: var(--animal-spacing-sm); border-top: 1px dashed var(--animal-border-color-light);
    text-align: left;
  }
  .bingeup-word-summary__additional-details {
    display: grid; gap: var(--animal-spacing-xs); min-width: 0;
  }
  .bingeup-word-summary__additional-details-title {
    margin: 0; color: var(--animal-text-color-secondary); font-size: 13px;
    font-weight: 700; line-height: 1.5; overflow-wrap: anywhere;
  }
  .bingeup-sense-details { display: grid; gap: var(--animal-spacing-sm); margin: 0; }
  .bingeup-sense-details__item { display: grid; gap: 2px; min-width: 0; }
  .bingeup-sense-details dt {
    color: color-mix(in srgb, var(--animal-text-color-secondary) 82%, transparent);
    font-size: 12px; font-weight: 700; line-height: 1.4;
  }
  .bingeup-sense-details dd {
    margin: 0; color: var(--animal-text-color); font-size: 14px; line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .bingeup-collocation {
    display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 4px;
    margin: 0 var(--animal-spacing-sm) 4px 0;
  }
  .bingeup-collocation > span:last-child { color: var(--animal-text-color-secondary); }
  .bingeup-context-hint { display: grid; justify-items: center; gap: var(--animal-spacing-xs); margin: calc(var(--animal-spacing-xs) * -1) 0 var(--animal-spacing-md); }
  .bingeup-context-hint button { box-shadow: none; }
  .bingeup-context-hint button:focus-visible { outline: 2px solid var(--animal-primary-color); outline-offset: 2px; }
  .bingeup-context-hint__text {
    margin: 0; padding: var(--animal-spacing-sm) var(--animal-spacing-md);
    border: 1px dashed var(--animal-border-color-light); border-radius: var(--animal-border-radius-sm);
    background: var(--animal-bg-color-secondary); color: var(--animal-text-color);
    font-size: 14px; line-height: 1.5; text-align: center; overflow-wrap: anywhere;
  }
  .bingeup-sense-example {
    margin: calc(var(--animal-spacing-xs) * -1) 0 var(--animal-spacing-md);
    color: var(--animal-text-color-secondary); font-size: 14px; font-style: italic;
    line-height: 1.5; text-align: center; overflow-wrap: anywhere;
  }
`;
