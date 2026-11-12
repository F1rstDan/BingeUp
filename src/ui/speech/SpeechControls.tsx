import { useId, useRef, type ReactNode } from 'react';
import { Button } from 'animal-island-ui';
import { ArrowLeft01Icon, ArrowRight01Icon, VolumeHighIcon } from '@hugeicons/core-free-icons';
import { HugeIcon } from '@/ui/icons/HugeIcon';
import { useLocalSpeech, type LocalSpeechStatus } from '@/ui/speech/local-speech';

function shortSpeechStatus(status: LocalSpeechStatus): string | null {
  switch (status) {
    case 'unsupported':
    case 'unavailable':
      return '本地朗读不可用';
    case 'error':
      return '朗读失败';
    case 'waiting-voices':
      return '正在准备本地语音…';
    default:
      return null;
  }
}

/** 简短朗读状态与重试；状态只展示在当前界面内，不打断页面其他内容。 */
function SpeechStatus({ ownerId, disabled = false }: { ownerId: string; disabled?: boolean }) {
  const speech = useLocalSpeech(ownerId);
  const status = shortSpeechStatus(speech.state.status);
  if (status === null) return null;

  return (
    <p className="bingeup-speech-status" aria-live="polite">
      <span>{status}</span>
      <Button
        className="bingeup-speech-retry"
        type="text"
        size="small"
        disabled={disabled}
        onClick={speech.retry}
      >
        重试
      </Button>
    </p>
  );
}

/** 紧凑的单词朗读入口；保留有框按钮，图标固定为次要文字色。 */
export function SpeechControls({
  ownerId,
  wordText,
  phonetic,
  disabled = false,
}: {
  ownerId: string;
  wordText: string;
  phonetic?: string;
  disabled?: boolean;
}) {
  const speech = useLocalSpeech(ownerId);
  const active = speech.isSpeaking('word');

  return (
    <div
      className="bingeup-speech-controls bingeup-speech-controls--word"
      data-voice-name={speech.state.voiceName ?? undefined}
      data-preferred-voice={speech.state.preferredVoiceName}
      title={speech.state.voiceName ? `朗读音色：${speech.state.voiceName}` : undefined}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="bingeup-word-speech-row bingeup-word-pronunciation">
        <Button
          className="bingeup-speech-icon-button"
          type="default"
          size="small"
          icon={<HugeIcon icon={VolumeHighIcon} size={16} />}
          aria-pressed={active}
          aria-label={active ? '停止朗读单词' : '系统朗读单词'}
          disabled={disabled}
          onClick={() => (active ? speech.stop() : speech.speak(wordText, 'word'))}
        />
        {phonetic && <span className="bingeup-new-word-phonetic">{phonetic}</span>}
      </div>
    </div>
  );
}

/**
 * 可朗读的双语文本卡片。翻页按钮与朗读区域分开，拖选文本不触发朗读。
 */
export function ExampleSpeechPanel({
  ownerId,
  exampleText,
  kind = '例句',
  pagination,
  disabled = false,
  children,
}: {
  ownerId: string;
  exampleText: string;
  kind?: '例句' | '英文释义';
  pagination?: { meaning: string; index: number; total: number; onChange: (index: number) => void };
  disabled?: boolean;
  children: ReactNode;
}) {
  const speech = useLocalSpeech(ownerId);
  const active = speech.isSpeaking('example');
  const contentId = useId();
  const actionRef = useRef<HTMLDivElement | null>(null);

  const activate = (): void => {
    if (disabled) return;
    if (active) speech.stop();
    else speech.speak(exampleText, 'example');
  };
  const turn = (step: number): void => {
    if (!pagination || disabled) return;
    if (speech.state.ownerId === ownerId && speech.state.label === 'example') speech.stop();
    pagination.onChange((pagination.index + step + pagination.total) % pagination.total);
  };

  return (
    <div
      className={`bingeup-example-panel${active ? ' bingeup-example-panel--speaking' : ''}`}
      data-voice-name={speech.state.voiceName ?? undefined}
      data-preferred-voice={speech.state.preferredVoiceName}
    >
      {pagination && (
        <div className="bingeup-example-pager">
          <span className="bingeup-example-pager__title" aria-live="polite">
            {kind}
            {pagination.meaning && ` · ${pagination.meaning}`}
          </span>
          <div
            className="bingeup-example-pager__navigation"
            role="group"
            aria-label="阅读翻页"
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }}
          >
            <button type="button" aria-label="上一页" disabled={disabled} onClick={() => turn(-1)}>
              <HugeIcon icon={ArrowLeft01Icon} size={16} />
            </button>
            <span aria-live="polite">
              {pagination.index + 1}/{pagination.total}
            </span>
            <button type="button" aria-label="下一页" disabled={disabled} onClick={() => turn(1)}>
              <HugeIcon icon={ArrowRight01Icon} size={16} />
            </button>
          </div>
        </div>
      )}
      <div
        ref={actionRef}
        className="bingeup-example-action"
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-pressed={active}
        aria-label={`${active ? '停止' : ''}朗读${kind}`}
        aria-describedby={contentId}
        aria-disabled={disabled || undefined}
        onClick={() => {
          // 只在拖选的是本例句文字时保留选择行为，不把选择操作当成朗读点击。
          const selection = window.getSelection();
          const anchor = selection?.anchorNode ?? null;
          if (
            selection &&
            !selection.isCollapsed &&
            selection.toString().trim() &&
            anchor &&
            actionRef.current?.contains(anchor)
          ) {
            return;
          }
          activate();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          activate();
        }}
      >
        <HugeIcon className="bingeup-example-speaker" icon={VolumeHighIcon} size={18} />
        <div className="bingeup-example-content" id={contentId}>
          {children}
        </div>
      </div>
      <SpeechStatus ownerId={ownerId} disabled={disabled} />
    </div>
  );
}

/** 两个 ShadowRoot 共用的朗读控件样式；颜色全部来自 --animal-* 令牌。 */
export const SPEECH_CONTROLS_CSS = `
  .bingeup-speech-controls { min-width: 0; margin: 0; }
  .bingeup-speech-controls--word {
    display: flex; flex-direction: column; align-items: flex-start;
    gap: var(--animal-spacing-xs); text-align: left;
  }
  .bingeup-word-speech-row {
    display: flex; flex-wrap: wrap; align-items: center;
    gap: var(--animal-spacing-xs) var(--animal-spacing-sm); min-width: 0;
  }
  .bingeup-speech-icon-button {
    flex: none; width: 32px; min-width: 32px; height: 32px; padding: 0;
    color: var(--animal-text-color-secondary);
  }
  .bingeup-speech-icon-button svg { color: var(--animal-text-color-secondary); }
  .bingeup-speech-icon-button svg path {
    fill: currentColor; stroke: currentColor;
  }
  .bingeup-word-pronunciation {
    display: inline-flex; flex-wrap: wrap; align-items: baseline;
    gap: var(--animal-spacing-xs); min-width: 0;
  }
  .bingeup-new-word-phonetic {
    min-width: 0; max-width: 100%; color: var(--animal-text-color-secondary);
    font-size: var(--animal-font-size-sm); line-height: 1.4; overflow-wrap: anywhere;
  }
  .bingeup-example-panel {
    margin-bottom: var(--animal-spacing-sm); overflow: hidden;
    border-radius: var(--animal-border-radius-lg); background: var(--animal-bg-color-secondary);
    text-align: left;
  }
  .bingeup-example-action {
    display: flex; align-items: flex-start; gap: 6px; min-width: 0;
    padding: 9px 11px; border-radius: var(--animal-border-radius-lg);
    cursor: pointer; outline: none; user-select: text;
    transition: background var(--animal-motion-duration-fast) var(--animal-motion-ease);
  }
  .bingeup-example-pager {
    display: flex; justify-content: space-between; align-items: center; gap: 6px;
    padding: 3px 8px 0 11px; color: var(--animal-text-color-secondary);
    font-size: var(--animal-font-size-sm); line-height: 1.35;
  }
  .bingeup-example-pager__title { min-width: 0; overflow-wrap: anywhere; }
  .bingeup-example-pager__navigation {
    display: inline-flex; flex: none; align-items: center; gap: 3px; font-variant-numeric: tabular-nums;
  }
  .bingeup-example-pager__navigation button {
    display: grid; place-items: center; width: 28px; height: 28px; padding: 0;
    border: 0; border-radius: var(--animal-border-radius-sm); background: transparent;
    color: inherit; cursor: pointer;
  }
  .bingeup-example-pager__navigation button:disabled { cursor: default; opacity: 0.6; }
  .bingeup-example-pager__navigation button:not(:disabled):hover {
    background: color-mix(in srgb, var(--animal-bg-color-secondary) 84%, var(--animal-primary-color));
  }
  .bingeup-example-pager__navigation button:focus-visible {
    outline: 2px solid var(--animal-primary-color); outline-offset: -2px;
  }
  .bingeup-example-action:hover {
    background: color-mix(in srgb, var(--animal-bg-color-secondary) 88%, var(--animal-primary-color));
  }
  .bingeup-example-action:focus-visible {
    outline: 2px solid var(--animal-primary-color); outline-offset: -2px;
  }
  .bingeup-example-action[aria-disabled="true"] { cursor: default; }
  .bingeup-example-speaker {
    flex: none; width: 18px; height: 18px; margin-top: 2px;
    display: block; color: var(--animal-text-color); opacity: 0.82;
  }
  .bingeup-example-speaker path { fill: currentColor; stroke: currentColor; }
  .bingeup-example-content { flex: 1 1 auto; min-width: 0; user-select: text; }
  .bingeup-example {
    margin: 0; font-size: var(--animal-font-size-base);
    font-style: italic; line-height: 1.5; overflow-wrap: anywhere;
  }
  .bingeup-example-translation {
    margin: 2px 0 0; color: var(--animal-text-color-secondary);
    font-size: var(--animal-font-size-sm); line-height: 1.5; overflow-wrap: anywhere;
  }
  .bingeup-speech-status {
    display: flex; flex-wrap: wrap; align-items: center; gap: 2px 4px;
    margin: 0; padding: 0 11px 8px;
    color: var(--animal-text-color-secondary); font-size: 12px; line-height: 1.4;
    text-align: left; overflow-wrap: anywhere;
  }
  .bingeup-speech-retry {
    height: 24px; min-width: 0; padding: 0 5px;
    color: var(--animal-text-color-secondary); font-size: 12px;
  }
  @media (prefers-reduced-motion: reduce) {
    .bingeup-example-action { transition: none; }
  }
`;
