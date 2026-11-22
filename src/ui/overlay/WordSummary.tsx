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
  showDetailsToggle = true,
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
  /** 是否显示组件内的“词条详情”开关。 */
  showDetailsToggle?: boolean;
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
      {showMeaning && showDetailsToggle && hasDetails && (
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
