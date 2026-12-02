import type {
  AnswerSubmission,
  AppSettings,
  CorrectionResult,
  LearningItem,
  SelfRatedLevel,
  SessionLogRecord,
  SiteMode,
  SiteSettings,
  SpellingSubmission,
  SubmissionResult,
  UserCorrection,
} from '@/types';
import type {
  CooldownStatusResponse,
  BackupWarning,
  ExportDataResponse,
  ExtensionMessage,
  ImportDataResponse,
  OnboardingStatusResponse,
  PauseResponse,
  PopupDataResponse,
  ResultWithBackupWarning,
  RemoveSiteResponse,
  RetryRecoverySnapshotResponse,
  SiteListResponse,
  SiteStateResponse,
  StorageDiagnosticsResponse,
} from '@/messaging/messages';
import type { DataOperationResult } from '@/storage/data-transfer';
import { ContentUnavailableError } from '@/learning/planned-questions';
import { PersistenceNotice } from '@/content/persistence-notice';

const backupWarningNotice = new PersistenceNotice();

/**
 * Content / Popup → Background 消息客户端。封装 chrome.runtime.sendMessage，
 * 提供类型安全的 SDK 风格接口（M1-02 / Issue #9）。
 */
export const messageClient = {
  async getCooldownStatus(): Promise<CooldownStatusResponse> {
    return send({ type: 'COOLDOWN_GET_STATUS' });
  },
  async completeQuestion(): Promise<CooldownStatusResponse> {
    return send({ type: 'COOLDOWN_COMPLETE_QUESTION' });
  },
  async skipQuestion(): Promise<CooldownStatusResponse> {
    return send({ type: 'COOLDOWN_SKIP_QUESTION' });
  },
  async getNextLearningItem(options?: {
    includedWordIds?: Set<string>;
    excludedWordIds?: Set<string>;
    allowSpelling?: boolean;
    allowEarlyShortTermReview?: boolean;
  }): Promise<LearningItem | null> {
    return send({
      type: 'LEARNING_GET_NEXT',
      options: options
        ? {
            ...options,
            includedWordIds:
              options.includedWordIds === undefined ? undefined : [...options.includedWordIds],
            excludedWordIds: [...(options.excludedWordIds ?? [])],
          }
        : undefined,
    });
  },
  async acceptNewWord(wordId: string): Promise<void> {
    await send({ type: 'LEARNING_ACCEPT_NEW_WORD', wordId });
  },
  async selfReportKnown(wordId: string): Promise<void> {
    await send({ type: 'LEARNING_SELF_REPORT_KNOWN', wordId });
  },
  async submitLearningAnswer(submission: AnswerSubmission): Promise<SubmissionResult> {
    return send({ type: 'LEARNING_SUBMIT_ANSWER', submission }, requireSubmissionResult);
  },
  async submitLearningSpelling(submission: SpellingSubmission): Promise<SubmissionResult> {
    return send({ type: 'LEARNING_SUBMIT_SPELLING', submission }, requireSubmissionResult);
  },
  async correctLearningRating(
    reviewLogId: string,
    correction: UserCorrection,
  ): Promise<CorrectionResult> {
    return send({ type: 'LEARNING_CORRECT_RATING', reviewLogId, correction });
  },
  async saveLearningSession(log: SessionLogRecord): Promise<void> {
    await send({ type: 'LEARNING_SAVE_SESSION', log });
  },
  async getSiteState(hostname: string): Promise<SiteStateResponse> {
    return send({ type: 'SITE_GET_STATE', hostname });
  },
  async markFirstQuestionHandled(hostname: string): Promise<SiteStateResponse> {
    return send({ type: 'SITE_MARK_FIRST_QUESTION_HANDLED', hostname });
  },

  // ─── Issue #9 / #21 ───────────────────────────────────────
  /**
   * 完成安装引导：同步受支持站点的启用选择，并持久化用户在引导中选择的
   * 当前词库与自评水平（Issue #21）。
   */
  async completeOnboarding(params: {
    hostnames: string[];
    deckId: string;
    selfRatedLevel: SelfRatedLevel;
  }): Promise<void> {
    await send({
      type: 'ONBOARDING_COMPLETE',
      hostnames: params.hostnames,
      deckId: params.deckId,
      selfRatedLevel: params.selfRatedLevel,
    });
  },
  async enableSite(hostname: string): Promise<SiteStateResponse> {
    return send({ type: 'SITE_ENABLE', hostname });
  },
  async getOnboardingStatus(): Promise<OnboardingStatusResponse> {
    return send({ type: 'GET_ONBOARDING_STATUS' });
  },
  async disableSite(hostname: string): Promise<SiteStateResponse> {
    return send({ type: 'SITE_DISABLE', hostname });
  },
  async setSiteEnabled(hostname: string, enabled: boolean): Promise<SiteStateResponse> {
    if (enabled) return send({ type: 'SITE_ENABLE', hostname });
    return send({ type: 'SITE_DISABLE', hostname });
  },
  async pauseTenMinutes(): Promise<PauseResponse> {
    return send({ type: 'PAUSE_TEN_MINUTES' });
  },
  async pauseToday(now: number): Promise<PauseResponse> {
    return send({ type: 'PAUSE_TODAY', now });
  },
  async resumeGlobalPause(): Promise<PauseResponse> {
    return send({ type: 'RESUME_GLOBAL_PAUSE' });
  },
  async getGlobalPauseStatus(): Promise<PauseResponse> {
    return send({ type: 'GET_GLOBAL_PAUSE_STATUS' });
  },
  async claimPlaybackRecoveryNotice(now: number): Promise<boolean> {
    return send({ type: 'PLAYBACK_RECOVERY_NOTICE_CLAIM', now });
  },
  async recordPromptDecline(hostname: string): Promise<void> {
    await send({ type: 'PROMPT_DECLINE', hostname });
  },
  async getPopupData(hostname: string): Promise<PopupDataResponse> {
    return send({ type: 'GET_POPUP_DATA', hostname });
  },

  // ─── Issue #10：设置页与本地数据管理 ─────────────────────
  async getAppSettings(): Promise<AppSettings> {
    return send({ type: 'GET_APP_SETTINGS' });
  },
  async setAppSettings(settings: AppSettings): Promise<AppSettings> {
    return send({ type: 'SET_APP_SETTINGS', settings });
  },
  async resetAppSettings(): Promise<AppSettings> {
    return send({ type: 'RESET_APP_SETTINGS' });
  },
  async listSites(): Promise<SiteListResponse> {
    return send({ type: 'LIST_SITES' });
  },
  async updateSiteTriggers(
    hostname: string,
    triggers: Pick<SiteSettings, 'pageLoadTrigger' | 'scrollTrigger'>,
  ): Promise<SiteStateResponse> {
    return send({ type: 'UPDATE_SITE_TRIGGERS', hostname, triggers });
  },
  async removeSite(hostname: string): Promise<RemoveSiteResponse> {
    return send({ type: 'REMOVE_SITE', hostname });
  },
  async exportData(): Promise<ExportDataResponse> {
    return send({ type: 'EXPORT_DATA' });
  },
  async exportRecoverySnapshot(which: 'current' | 'previous'): Promise<ExportDataResponse> {
    return send({ type: 'EXPORT_RECOVERY_SNAPSHOT', which });
  },
  async importData(payload: unknown): Promise<ImportDataResponse> {
    return send({ type: 'IMPORT_DATA', payload });
  },
  async clearLearningProgress(): Promise<DataOperationResult> {
    return send({ type: 'CLEAR_LEARNING_PROGRESS' });
  },
  async clearAllData(): Promise<DataOperationResult> {
    return send({ type: 'CLEAR_ALL_DATA' });
  },
  async rebuildDatabase(): Promise<DataOperationResult> {
    return send({ type: 'REBUILD_DATABASE' });
  },
  async getStorageDiagnostics(): Promise<StorageDiagnosticsResponse> {
    return send({ type: 'GET_STORAGE_DIAGNOSTICS' });
  },
  // ─── Issue #11：自定义网站兼容模式 ─────────────────────
  async addCustomSite(hostname: string): Promise<SiteStateResponse> {
    return send({ type: 'ADD_CUSTOM_SITE', hostname });
  },
  async updateSiteMode(hostname: string, mode: SiteMode): Promise<void> {
    await send({ type: 'UPDATE_SITE_MODE', hostname, mode });
  },
};

/** 专用备份重试入口；不经过学习服务，也不会重提答题。 */
export async function retryRecoverySnapshot(): Promise<void> {
  const result = await send<RetryRecoverySnapshotResponse>({
    type: 'RETRY_RECOVERY_SNAPSHOT',
  });
  if (!result.ok) throw new Error(result.error);
}

async function sendRaw(message: ExtensionMessage): Promise<unknown> {
  const response = await chrome.runtime.sendMessage(message);
  if (
    typeof response === 'object' &&
    response !== null &&
    '__bingeupError' in response &&
    typeof response.__bingeupError === 'string'
  ) {
    if (response.__bingeupErrorCode === 'content-unavailable') {
      throw new ContentUnavailableError('unknown', response.__bingeupError);
    }
    throw new Error(response.__bingeupError);
  }
  return response;
}

async function send<T>(message: ExtensionMessage, validate?: (value: unknown) => T): Promise<T> {
  const decoded = decodeBackgroundResult<T>(await sendRaw(message));
  const result = validate ? validate(decoded.result) : decoded.result;
  if (decoded.backupWarning) showBackupWarning(decoded.backupWarning);
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBackupWarning(value: unknown): value is { message: string } {
  return isRecord(value) && typeof value.message === 'string';
}

function requireSubmissionResult(value: unknown): SubmissionResult {
  if (
    !isRecord(value) ||
    typeof value.isCorrect !== 'boolean' ||
    typeof value.correctAnswer !== 'string' ||
    typeof value.cardId !== 'string' ||
    typeof value.reviewLogId !== 'string' ||
    !isRecord(value.explanation)
  ) {
    throw new Error('学习记录保存响应格式无效');
  }
  return value as unknown as SubmissionResult;
}

function decodeBackgroundResult<T>(response: unknown): {
  result: T;
  backupWarning?: BackupWarning;
} {
  if (isRecord(response) && response.__bingeupEnvelope === 'result-with-backup-warning') {
    const envelope = response as unknown as ResultWithBackupWarning<unknown>;
    if (!('result' in envelope) || !isBackupWarning(envelope.backupWarning)) {
      throw new Error('后台响应格式无效');
    }
    return { result: envelope.result as T, backupWarning: envelope.backupWarning };
  }
  return { result: response as T };
}

let backupWarningSequence = 0;

function showBackupWarning(warning: BackupWarning): void {
  const sequence = ++backupWarningSequence;
  backupWarningNotice.showBackupWarning({
    detail: warning.message || undefined,
    retry: async () => {
      await retryRecoverySnapshot();
      if (backupWarningSequence === sequence) backupWarningNotice.close();
    },
    dismiss: () => {
      if (backupWarningSequence !== sequence) return;
      backupWarningSequence += 1;
      backupWarningNotice.close();
    },
  });
}
