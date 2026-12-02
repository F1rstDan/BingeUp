import { createRoot } from 'react-dom/client';
import type { StartLearningResponse } from '@/messaging/messages';
import type { CorrectionResult, SubmissionResult } from '@/types';
import { getIslandShadowStyleBundle, registerIslandFontFaces } from '@/ui/island/shadow-styles';
import { LearningFeedback } from '@/ui/overlay/LearningFeedback';
import { WORD_SUMMARY_CSS } from '@/ui/overlay/word-summary-styles';
import { SPEECH_CONTROLS_CSS } from '@/ui/speech/speech-controls-styles';
import { appendContentHost, followFullscreen } from '@/content/ui-surface';

const NOTICE_ID = 'bingeup-learning-feedback-notice';

export interface LearningFeedbackNoticePort {
  show(
    result: SubmissionResult,
    options?: {
      onContinue?: () => Promise<StartLearningResponse>;
      onTooEasy?: () => Promise<CorrectionResult>;
      onTooHard?: () => Promise<CorrectionResult>;
    },
  ): void;
  close(): void;
}

/** 非模态纸片反馈；控件和颜色使用组件库及其令牌，样式仅注入 ShadowRoot。 */
export const LEARNING_FEEDBACK_CSS = `
  :host { all: initial; }
  .bingeup-learning-feedback__clip { position: absolute; width: 0; height: 0; }
  .bingeup-learning-feedback {
    position: relative; display: flex; flex-direction: column; width: 100%; min-width: 0;
    max-height: calc(100dvh - 32px); padding: 30px 24px 22px;
    background: color-mix(in srgb, var(--animal-bg-color) 90%, var(--animal-warning-color));
    color: var(--animal-text-color); font-family: var(--animal-font-family);
    clip-path: url(#bingeup-feedback-clip); pointer-events: auto;
    animation: bingeup-feedback-enter var(--animal-motion-duration-base) var(--animal-motion-ease);
  }
  .bingeup-learning-feedback__close-control {
    position: absolute; top: 23px; right: 27px; z-index: 2;
    display: grid; width: 40px; height: 40px; place-items: center; pointer-events: none;
  }
  .bingeup-learning-feedback__detail-control {
    position: absolute; top: 23px; left: 27px; z-index: 2;
    display: grid; width: 40px; height: 40px; place-items: center;
  }
  .bingeup-learning-feedback__close-control::before {
    content: ""; position: absolute; inset: 0; border: 1px solid var(--animal-border-color-light);
    border-radius: 50%; transition: opacity var(--animal-motion-duration-fast) var(--animal-motion-ease);
  }
  .bingeup-learning-feedback__close-timer {
    position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
    background: conic-gradient(
      var(--animal-error-color-active) calc(var(--feedback-countdown) * 1turn),
      transparent 0
    );
    -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px));
    mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 2px));
    transition: opacity var(--animal-motion-duration-fast) var(--animal-motion-ease);
  }
  .bingeup-learning-feedback__close-control[data-countdown-cancelled="true"]::before,
  .bingeup-learning-feedback__close-control[data-countdown-cancelled="true"]
    .bingeup-learning-feedback__close-timer {
    opacity: 0;
  }
  .bingeup-learning-feedback__close {
    position: relative; z-index: 1; width: 32px; height: 32px; min-width: 32px; padding: 0;
    border: var(--animal-border-width) solid var(--animal-border-color); border-radius: 50%;
    background: color-mix(in srgb, var(--animal-bg-color) 38%, transparent);
    color: var(--animal-text-color); box-shadow: none; pointer-events: auto;
    transition: background var(--animal-motion-duration-fast) var(--animal-motion-ease),
      border-color var(--animal-motion-duration-fast) var(--animal-motion-ease),
      color var(--animal-motion-duration-fast) var(--animal-motion-ease);
  }
  .bingeup-learning-feedback__close:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--animal-error-color) 52%, var(--animal-border-color));
    background: color-mix(in srgb, var(--animal-error-color) 15%, transparent);
    color: var(--animal-error-color-active);
  }
  .bingeup-learning-feedback__close:active:not(:disabled) {
    background: color-mix(in srgb, var(--animal-error-color) 24%, transparent);
  }
  .bingeup-learning-feedback__detail {
    width: 32px; height: 32px; min-width: 32px; padding: 0;
    border: var(--animal-border-width) solid var(--animal-border-color); border-radius: 50%;
    background: color-mix(in srgb, var(--animal-bg-color) 38%, transparent);
    color: var(--animal-text-color-secondary); box-shadow: none;
    transition: background var(--animal-motion-duration-fast) var(--animal-motion-ease),
      border-color var(--animal-motion-duration-fast) var(--animal-motion-ease),
      color var(--animal-motion-duration-fast) var(--animal-motion-ease);
  }
  .bingeup-learning-feedback__detail:hover:not(:disabled),
  .bingeup-learning-feedback__detail[aria-expanded="true"] {
    border-color: var(--animal-primary-color);
    background: color-mix(in srgb, var(--animal-primary-color) 12%, transparent);
    color: var(--animal-primary-color);
  }
  .bingeup-learning-feedback__detail:focus-visible {
    outline: 2px solid var(--animal-primary-color); outline-offset: 2px;
  }
  .bingeup-learning-feedback__sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
  }
  .bingeup-learning-feedback__status {
    display: flex; flex: none; align-items: center; justify-content: center;
    gap: var(--animal-spacing-sm); width: 100%;
    margin-bottom: var(--animal-spacing-sm);
    font-size: 18px; font-weight: 800; line-height: 1.4;
  }
  .bingeup-learning-feedback__status[data-correct="true"] {
    color: color-mix(in srgb, var(--animal-success-color-active) 90%, var(--animal-text-color));
  }
  .bingeup-learning-feedback__status[data-correct="false"] { color: var(--animal-error-color-active); }
  .bingeup-learning-feedback__status svg { flex: none; }
  .bingeup-learning-feedback__status-icon {
    display: inline-flex; flex: none; width: 38px; height: 38px;
    align-items: center; justify-content: center; border-radius: 50%; color: #fff;
  }
  .bingeup-learning-feedback__status-icon[data-correct="true"] {
    background: var(--animal-success-color-active);
  }
  .bingeup-learning-feedback__status-icon[data-correct="false"] {
    background: var(--animal-error-color-active);
  }
  .bingeup-learning-feedback__content {
    width: 100%; min-width: 0; min-height: 0; color: var(--animal-text-color);
    text-align: center; overflow-wrap: anywhere; overflow-y: auto;
  }
  .bingeup-learning-feedback__content[data-detailed="true"] { text-align: left; }
  .bingeup-learning-feedback__word {
    margin: 0; color: var(--animal-text-color); font-size: 34px; font-weight: 900;
    line-height: 1.2; letter-spacing: 0.01em; overflow-wrap: anywhere;
  }
  .bingeup-learning-feedback__meaning {
    margin: var(--animal-spacing-sm) 0 0;
    color: var(--animal-text-color); font-size: 16px; font-weight: 600; line-height: 1.6;
  }
  .bingeup-learning-feedback .bingeup-speech-controls--word { align-items: center; text-align: center; }
  .bingeup-learning-feedback .bingeup-word-speech-row {
    justify-content: center; margin-top: 2px;
  }
  .bingeup-part-of-speech {
    display: flex; justify-content: center;
    margin-top: var(--animal-spacing-xs); margin-bottom: 2px;
  }
  .bingeup-learning-feedback .bingeup-example-panel {
    margin: var(--animal-spacing-md) 0 0;
  }
  .bingeup-secondary {
    display: flex; align-items: baseline; gap: 2px var(--animal-spacing-xs);
    justify-content: center; font-size: var(--animal-font-size-sm); line-height: 1.5;
    text-align: center;
  }
  .bingeup-learning-feedback__secondary {
    flex-wrap: nowrap; justify-content: center; overflow: hidden;
    margin: var(--animal-spacing-sm) 0 0; padding: 0 2px; white-space: nowrap;
  }
  .bingeup-learning-feedback__secondary .bingeup-secondary-label {
    flex: none; margin-right: var(--animal-spacing-xs);
    color: color-mix(in srgb, var(--animal-text-color-secondary) 70%, transparent);
    font-weight: 600; white-space: nowrap;
  }
  .bingeup-learning-feedback__secondary .bingeup-secondary-item {
    flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;
  }
  .bingeup-secondary-pos { margin-right: 3px; font-weight: 700; }
  .bingeup-secondary-separator {
    margin-left: var(--animal-spacing-xs); color: var(--animal-text-color-secondary);
  }
  .bingeup-learning-feedback__submitted-answer {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
    gap: var(--animal-spacing-sm) var(--animal-spacing-md);
    margin-top: var(--animal-spacing-sm); padding-top: var(--animal-spacing-sm);
    border-top: 1px dashed var(--animal-border-color-light);
  }
  .bingeup-learning-feedback__answer-label { font-size: 14px; font-weight: 600; }
  .bingeup-learning-feedback__wrong-value {
    display: inline-flex; align-items: center; gap: var(--animal-spacing-sm);
    min-width: 0; color: var(--animal-error-color-active);
    font-size: 20px; font-weight: 700; line-height: 1.4;
  }
  .bingeup-learning-feedback__wrong-value svg { flex: none; }
  .bingeup-learning-feedback__wrong-value > span { min-width: 0; overflow-wrap: anywhere; }
  .bingeup-learning-feedback__actions {
    display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: center;
    gap: var(--animal-spacing-md); width: 100%; margin-top: var(--animal-spacing-md);
  }
  .bingeup-learning-feedback__actions[data-has-actions="true"] {
    padding-top: var(--animal-spacing-md);
    border-top: 1px dashed var(--animal-border-color-light);
  }
  .bingeup-learning-feedback__actions[data-has-actions="true"][data-after-answer="true"] {
    padding-top: 0; border-top: 0;
  }
  .bingeup-learning-feedback__rating-actions,
  .bingeup-learning-feedback__flow-actions {
    display: flex; flex-wrap: wrap; align-items: center; gap: var(--animal-spacing-sm);
  }
  .bingeup-learning-feedback__rating-actions { justify-content: flex-start; }
  .bingeup-learning-feedback__flow-actions { justify-content: center; margin-left: 0; }
  .bingeup-learning-feedback__too-easy-success {
    color: var(--animal-text-color); font-size: 13px; font-weight: 600;
  }
  .bingeup-learning-feedback__failure {
    margin: var(--animal-spacing-md) 0 0;
    color: var(--animal-text-color); font-size: 14px; line-height: 1.5;
  }
  @media (max-width: 480px) {
    .bingeup-learning-feedback { padding: 28px 20px 20px; }
    .bingeup-learning-feedback__word { font-size: 30px; }
  }
  @keyframes bingeup-feedback-enter {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .bingeup-learning-feedback { animation: none; }
  }
`;

let activeNoticeDispose: (() => void) | null = null;

export class LearningFeedbackNotice implements LearningFeedbackNoticePort {
  private dispose: (() => void) | null = null;

  show(
    result: SubmissionResult,
    options: {
      onContinue?: () => Promise<StartLearningResponse>;
      onTooEasy?: () => Promise<CorrectionResult>;
      onTooHard?: () => Promise<CorrectionResult>;
    } = {},
  ): void {
    this.close();
    activeNoticeDispose?.();
    document.getElementById(NOTICE_ID)?.remove();

    const bundle = getIslandShadowStyleBundle();
    registerIslandFontFaces(bundle.fontFaces);

    const host = document.createElement('div');
    host.id = NOTICE_ID;
    Object.assign(host.style, {
      position: 'fixed',
      right: '16px',
      bottom: '16px',
      width: 'min(400px, calc(100vw - 32px))',
      zIndex: '2147483647',
      pointerEvents: 'none',
    });
    const shadow = host.attachShadow({ mode: 'open' });
    const mount = document.createElement('div');

    const style = document.createElement('style');
    style.id = 'bingeup-learning-feedback-style';
    style.textContent =
      bundle.css +
      '\n' +
      SPEECH_CONTROLS_CSS +
      '\n' +
      WORD_SUMMARY_CSS +
      '\n' +
      LEARNING_FEEDBACK_CSS;
    shadow.append(style, mount);
    const root = createRoot(mount);
    const stopFollowingFullscreen = followFullscreen(host);

    let disposed = false;
    const dispose = (): void => {
      if (disposed) return;
      disposed = true;
      if (activeNoticeDispose === dispose) activeNoticeDispose = null;
      if (this.dispose === dispose) this.dispose = null;
      stopFollowingFullscreen();
      root.unmount();
      host.remove();
    };
    this.dispose = dispose;
    activeNoticeDispose = dispose;

    appendContentHost(host);
    root.render(
      <LearningFeedback
        result={result}
        onContinue={options.onContinue}
        onTooEasy={options.onTooEasy}
        onTooHard={options.onTooHard}
        onClose={dispose}
      />,
    );
  }

  close(): void {
    this.dispose?.();
  }
}
