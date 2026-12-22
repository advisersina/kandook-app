import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  ArchiveEvent,
  AttemptPart,
  AuditEntry,
  Campaign,
  CampaignRecipient,
  Contact,
  ContactGroup,
  Conversation,
  DbShape,
  FollowUp,
  InboxBucket,
  InboxMeta,
  Occasion,
  OccasionSend,
  PolicyRule,
  QuotaLedgerEntry,
  SenderRule,
  SendAttempt,
  SendJob,
  SendJobAttempt,
  SendJobAttemptStatus,
  SendSchedule,
  Sim,
  SuppressionEntry,
} from '../lib/types';
import { DB_VERSION, dbDelete, dbGet, dbPut, dbPutBatch, dbPutMany, dbUpdate, loadAll, replaceAll, wipeAll, type DbBatchEntry } from '../lib/db';
import { isoNow, normalizePhone, smsEstimate, uid } from '../lib/format';
import { dayKey } from '../lib/jalali';
import { isWithinSendWindow, OPERATOR_RULES as RULES } from '../lib/operatorRules';
import { campaignScheduleDate, findPolicy } from '../lib/campaign';
import {
  applyAttemptUpdate,
  canManuallyRequeue,
  canProcessPlusQueue,
  cancelSendJob as cancelSendJobLib,
  cancelSendSchedule as cancelSendScheduleLib,
  createSendJobAttempt,
  createSendSchedule as createSendScheduleLib,
  evaluateJobEligibility,
  evaluateJobQuota,
  getMissedSendJobs,
  nextRunnableJob,
  reconcileSendJobs,
  requeueMissedSendJobs as requeueMissedSendJobsLib,
  requeueSendJob,
  type CreateSendScheduleInput,
} from '../lib/sendQueue';
import { buildFollowUp, closeOpenFollowUps, findOpenFollowUp } from '../lib/followUps';
import { autoOccasionRows, makeOccasionSendRecord } from '../lib/autoOccasions';
import { mergeMessageStatus } from '../lib/messageStatus';
import { makeWebhookEventId, type KeyWebhookEventType } from '../lib/webhookEvents';
import { emitKeyWebhookEvent } from '../services/webhookEvents';
import { buildOccasionPlan } from '../lib/occasions';
import { mergeDuplicateContacts } from '../lib/contactMerge';
import { applyOptOutUndo, planOptOut, type OptOutUndoInfo } from '../lib/optOut';
import {
  archiveTypeForDelivery,
  attemptsTodayForCampaign,
  buildRecipientPlan,
  canSubmitNow,
  deliveryStateFromParts,
  evaluateQuota,
  makeArchiveEvent,
  nextQueuedRecipient,
  newAttempt,
  queueSummary,
  reconcileInterrupted,
  recipientsForCampaign,
  renderCampaignText,
  submissionStateFromParts,
  usedPartsToday,
} from '../lib/campaignEngine';
import {
  classifyConversation,
  contactMatchesConversation,
  effectiveInbox,
  normalizeSenderAddress,
  senderKey,
  senderRuleId,
} from '../lib/inboxClassifier';
import { migrateConversations, migrateSenderRules } from '../lib/inboxMigration';
import { mergeRestoredSettings, normalizeContact, validateBackup } from '../lib/backup';
import { createWriteQueue } from '../lib/writeQueue';
import {
  DEFAULT_SIM_ID,
  DEFAULT_SIM_LABEL,
  DEFAULT_SIM_SUBSCRIPTION_ID,
  resolveSendSim,
} from '../lib/simSelection';
import {
  isSettingsSyncMessage,
  mergeSettingsPatch,
  SETTINGS_SYNC_CHANNEL,
  SETTINGS_SYNC_MESSAGE,
  SETTINGS_SYNC_STORAGE_KEY,
} from '../lib/settingsSync';
import {
  drainPendingDeviceSms,
  getDeviceSims,
  isNativeApp,
  onSmsDelivered,
  onSmsFailed,
  onSmsPartDelivered,
  onSmsPartSent,
  onSmsReceived,
  onSmsSent,
  operatorFromCarrier,
  sendSms,
  type DeviceSim,
  type DeviceSms,
  type SmsEvent,
} from '../services/smsGateway';
import { filterNewInboxMessages, mapDeviceInboxMessages } from '../lib/deviceInbox';

interface AppState {
  contacts: Contact[];
  groups: ContactGroup[];
  conversations: Conversation[];
  campaigns: Campaign[];
  sims: Sim[];
  policies: PolicyRule[];
  occasions: Occasion[];
  sends: OccasionSend[];
  settings: AppSettings;
  audit: AuditEntry[];
  campaignRecipients: CampaignRecipient[];
  sendAttempts: SendAttempt[];
  archiveEvents: ArchiveEvent[];
  suppression: SuppressionEntry[];
  senderRules: SenderRule[];
  quotaLedger: QuotaLedgerEntry[];
  sendJobs: SendJob[];
  sendJobAttempts: SendJobAttempt[];
  sendSchedules: SendSchedule[];
  followUps: FollowUp[];
}

interface SendResult {
  ok: boolean;
  error?: string;
}

interface ActionResult {
  ok: boolean;
  error?: string;
}

interface AppContextValue extends AppState {
  ready: boolean;
  error: string | null;
  saveContact: (contact: Contact) => Promise<ActionResult>;
  deleteContacts: (ids: string[]) => Promise<ActionResult>;
  saveGroup: (group: ContactGroup) => void;
  deleteGroup: (id: string) => void;
  importContacts: (list: Contact[]) => void;
  mergeContacts: (primaryId: string, duplicateIds: string[]) => ActionResult;
  inboxOf: (conversation: Conversation) => InboxMeta;
  setConversationBucket: (id: string, bucket: InboxBucket) => void;
  setConversationsBucket: (ids: string[], bucket: InboxBucket) => void;
  deleteSenderRule: (senderKey: string) => void;
  setConversationInbox: (id: string, inbox: InboxMeta) => void;
  setSenderRuleBucket: (senderKey: string, bucket: InboxBucket) => void;
  setConversationPriority: (id: string, priority: boolean) => void;
  archiveConversation: (id: string, archived: boolean) => void;
  deleteConversation: (id: string) => void;
  markConversationRead: (id: string) => void;
  appendMessage: (conversationId: string, message: Conversation['messages'][number]) => void;
  updateMessageStatus: (conversationId: string, messageId: string, status: Conversation['messages'][number]['status']) => void;
  startConversation: (phone: string, name: string, body: string, simId: string | null) => Conversation;
  saveFollowUp: (args: {
    conversationId: string;
    contactId: string | null;
    phone: string;
    name: string;
    text: string;
    dueAt: string;
  }) => { ok: boolean; followUp?: FollowUp; error?: string };
  completeFollowUp: (id: string) => ActionResult;
  deleteFollowUp: (id: string) => ActionResult;
  sendFollowUp: (id: string, simId: string | null) => Promise<ActionResult>;
  createSendSchedule: (input: CreateSendScheduleInput) => { ok: boolean; schedule?: SendSchedule; job?: SendJob; error?: string };
  cancelSendSchedule: (id: string) => ActionResult;
  confirmMissedSendJob: (id: string) => ActionResult;
  retrySendJob: (id: string) => ActionResult;
  requeueMissedSendJobs: () => ActionResult;
  cancelSendJob: (id: string) => ActionResult;
  saveCampaign: (campaign: Campaign) => Promise<ActionResult>;
  removeCampaign: (id: string) => Promise<ActionResult>;
  saveOccasion: (occasion: Occasion) => void;
  deleteOccasion: (id: string) => void;
  recordOccasionSends: (records: OccasionSend[]) => void;
  setCampaignQueue: (id: string, action: 'pause' | 'resume' | 'cancel' | 'start') => void;
  retryRecipient: (recipientId: string) => { ok: boolean; error?: string };
  resolveArchiveEvent: (id: string, resolution: ArchiveEvent['resolutionStatus']) => void;
  addSuppression: (phone: string, reason: string) => void;
  removeSuppression: (id: string) => void;
  selectSim: (id: string) => void;
  updateSim: (sim: Sim) => void;
  syncSims: () => Promise<{ ok: boolean; count: number; error?: string }>;
  sendMessage: (args: { simId: string | null; phone: string; body: string; attemptId?: string; messageId?: string }) => Promise<SendResult>;
  importIncoming: (list: DeviceSms[]) => { added: number; optOuts: OptOutUndoInfo[] };
  undoOptOut: (undo: OptOutUndoInfo) => ActionResult;
  updateSettings: (patch: Partial<AppSettings>) => void;
  log: (entry: Omit<AuditEntry, 'id' | 'at'>) => void;
  exportBackup: () => string;
  importBackup: (json: string) => Promise<void>;
  deleteAllData: () => Promise<void>;
  reload: () => Promise<void>;
}

const AppCtx = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

const makeDefaultSettings = (): AppSettings => ({
  id: 'app',
  ownerName: '',
  timezone: 'Asia/Tehran',
  defaultSimId: null,
  signature: '',
  createdAt: isoNow(),
  lastBackupAt: null,
  smsPackageActive: false,
  updateUrl: '',
  appMode: 'makdan',
  fontSize: 'normal',
  appLockEnabled: false,
  appLockPinHash: null,
  appLockSalt: null,
  plusStatus: 'inactive',
  plusExpiresAt: null,
  plusTrialUsed: false,
  autoSignature: true,
  autoOccasionEnabled: false,
});

const makeInitial = (): AppState => ({
  contacts: [],
  groups: [],
  conversations: [],
  campaigns: [],
  sims: [],
  policies: RULES,
  occasions: [],
  sends: [],
  settings: makeDefaultSettings(),
  audit: [],
  campaignRecipients: [],
  sendAttempts: [],
  archiveEvents: [],
  suppression: [],
  senderRules: [],
  quotaLedger: [],
  sendJobs: [],
  sendJobAttempts: [],
  sendSchedules: [],
  followUps: [],
});

function normalizeCampaign(c: Campaign): Campaign {
  return {
    ...c,
    campaignType: c.campaignType ?? 'professional',
    dailyCap: c.dailyCap ?? null,
    audience: {
      ...c.audience,
      rangeStart: c.audience.rangeStart ?? null,
      rangeEnd: c.audience.rangeEnd ?? null,
    },
  };
}

function normalizeSim(sim: Sim): Sim {
  return { ...sim, dailyQuotaParts: sim.dailyQuotaParts ?? null };
}

function deviceSimToSim(device: DeviceSim, existing: Sim[]): Sim {
  if (device.subscriptionId === DEFAULT_SIM_SUBSCRIPTION_ID || device.id === DEFAULT_SIM_ID) {
    const previous = existing.find((s) => s.id === DEFAULT_SIM_ID);
    return {
      id: DEFAULT_SIM_ID,
      slot: 0,
      operator: previous?.operator ?? 'همراه اول',
      lineType: previous?.lineType ?? 'دائمی',
      label: DEFAULT_SIM_LABEL,
      connection: 'active',
      selected: previous?.selected ?? false,
      lastStatus: 'سیم‌کارت پیش‌فرض گوشی',
      lastStatusAt: isoNow(),
      campaignId: previous?.campaignId ?? null,
      check: {
        level: 'device',
        detectedAt: isoNow(),
        deviceId: null,
        subscriptionId: DEFAULT_SIM_SUBSCRIPTION_ID,
      },
      simulated: false,
      dailyQuotaParts: previous?.dailyQuotaParts ?? null,
    };
  }
  const previous =
    existing.find((s) => s.check.subscriptionId === device.subscriptionId) ??
    existing.find((s) => s.slot === device.slotIndex + 1);
  const operator = operatorFromCarrier(device.carrierName);
  return {
    id: previous?.id ?? device.id ?? `sim_${device.subscriptionId}`,
    slot: device.slotIndex + 1,
    operator: operator === 'سایر' ? (previous?.operator ?? 'همراه اول') : operator,
    lineType: previous?.lineType ?? 'دائمی',
    label: device.label || device.displayName || device.carrierName || `سیم ${device.slotIndex + 1}`,
    connection: 'active',
    selected: previous?.selected ?? false,
    lastStatus: 'شناسایی شد از دستگاه',
    lastStatusAt: isoNow(),
    campaignId: previous?.campaignId ?? null,
    check: {
      level: 'device',
      detectedAt: isoNow(),
      deviceId: null,
      subscriptionId: device.subscriptionId,
    },
    simulated: false,
    dailyQuotaParts: previous?.dailyQuotaParts ?? null,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(makeInitial);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef<Set<string>>(new Set());
  const busyJobRef = useRef<Set<string>>(new Set());
  const quotaSkipRef = useRef<Map<string, string>>(new Map());
  const followUpBusyRef = useRef<Set<string>>(new Set());
  const autoOccasionBusyRef = useRef(false);
  const personalQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const tabIdRef = useRef(uid('tab'));
  const writeQueueRef = useRef(createWriteQueue());
  const settingsChannelRef = useRef<BroadcastChannel | null>(null);

  const enqueueWrite = useCallback(<T,>(task: () => Promise<T> | T): Promise<T> => {
    return writeQueueRef.current.enqueue(task);
  }, []);

  // Non-sensitive writes run through the same queue, but their errors never stop the app.
  const persist = useCallback(
    <T extends { id: string }>(store: keyof DbShape, value: T) => {
      void enqueueWrite(() => dbPut(store as never, value)).catch(() => undefined);
    },
    [enqueueWrite],
  );

  const notifySettingsChanged = useCallback(() => {
    const message = { type: SETTINGS_SYNC_MESSAGE, source: tabIdRef.current, at: Date.now() };
    try {
      if (settingsChannelRef.current) {
        settingsChannelRef.current.postMessage(message);
        return;
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(SETTINGS_SYNC_STORAGE_KEY, JSON.stringify(message));
      }
    } catch {
      // Syncing settings between windows is best-effort and must not break saving.
    }
  }, []);

  const writeSettingsPatch = useCallback(
    (patch: Partial<AppSettings>) => {
      return enqueueWrite(async () => {
        await dbUpdate<AppSettings>('settings', 'app', (stored) =>
          mergeSettingsPatch(stored ?? makeDefaultSettings(), patch),
        );
        // Keep only this window's fields on top of whatever state is current here.
        setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
        notifySettingsChanged();
      });
    },
    [enqueueWrite, notifySettingsChanged],
  );

  const log = useCallback((entry: Omit<AuditEntry, 'id' | 'at'>) => {
    const full: AuditEntry = { ...entry, id: uid('aud'), at: isoNow() };
    setState((s) => ({ ...s, audit: [full, ...s.audit].slice(0, 200) }));
    void dbPut('audit', full);
  }, []);

  const sendPersonalSms = useCallback(
    async (args: { simId: string | null; phone: string; body: string; attemptId?: string; messageId?: string }): Promise<SendResult> => {
      const run = async (): Promise<SendResult> => {
        const current = stateRef.current;
        const resolved = resolveSendSim({
          sims: current.sims,
          requestedSimId: args.simId,
          defaultSimId: current.settings.defaultSimId,
        });
        try {
          await sendSms(resolved.subscriptionId, args.phone, args.body, {
            attemptId: args.attemptId,
            messageId: args.messageId,
          });
          return { ok: true };
        } catch (e) {
          return { ok: false, error: e instanceof Error ? e.message : 'ارسال پیامک ناموفق بود.' };
        }
      };
      const result = personalQueueRef.current.then(run, run);
      personalQueueRef.current = result.catch(() => undefined);
      return result;
    },
    [],
  );

  const notifyWebhook = useCallback((type: KeyWebhookEventType, sourceId: string, data: Record<string, unknown>) => {
    const at = isoNow();
    emitKeyWebhookEvent({ id: makeWebhookEventId(type, sourceId, at), type, createdAt: at, data });
  }, []);

  const applyJobAttemptUpdate = useCallback(
    (
      attemptId: string,
      incoming: SendJobAttemptStatus,
      extra?: { errorCode?: string | null; errorMessage?: string | null; segments?: number; finishOnSubmit?: boolean },
    ) => {
      const at = isoNow();
      setState((prev) => {
        const res = applyAttemptUpdate(prev.sendJobs, prev.sendJobAttempts, {
          attemptId,
          incoming,
          at,
          errorCode: extra?.errorCode,
          errorMessage: extra?.errorMessage,
          segments: extra?.segments,
          finishOnSubmit: extra?.finishOnSubmit,
        });
        if (!res.changedJob && !res.changedAttempt) return prev;
        if (res.changedJob) {
          persist('sendJobs', res.changedJob);
          const type =
            res.changedJob.status === 'delivered'
              ? 'send-job.delivered'
              : res.changedJob.status === 'failed'
                ? 'send-job.failed'
                : res.changedJob.status === 'unknown'
                  ? 'send-job.unknown'
                  : null;
          if (type) {
            notifyWebhook(type, res.changedJob.id, {
              jobId: res.changedJob.id,
              status: res.changedJob.status,
              kind: res.changedJob.kind,
              error: res.changedJob.lastError,
            });
          }
        }
        if (res.changedAttempt) persist('sendJobAttempts', res.changedAttempt);
        return { ...prev, sendJobs: res.jobs, sendJobAttempts: res.attempts };
      });
    },
    [persist, notifyWebhook],
  );

  const bootstrap = useCallback(async () => {
    setError(null);
    try {
      const data = await loadAll();
      const contacts = (data.contacts ?? []).map(normalizeContact);
      let groups = data.groups ?? [];
      if (!data.settings && contacts.length === 0 && groups.length === 0) {
        // First-run defaults for Yarmak. Existing installs and deliberately emptied group lists are untouched.
        groups = [
          { id: 'grp_customers', name: 'مشتریان', description: 'مشتریان فعلی', color: '#004D40' },
          { id: 'grp_family', name: 'خانواده', description: 'اعضای خانواده', color: '#167A68' },
          { id: 'grp_friends', name: 'دوستان', description: 'دوستان', color: '#6B7A8F' },
          { id: 'grp_colleagues', name: 'همکاران', description: 'همکاران کاری', color: '#1B5E8A' },
          { id: 'grp_vip', name: 'VIP', description: 'مخاطبان ویژه', color: '#6D5A9C' },
          { id: 'grp_advertising', name: 'مخاطبان تبلیغاتی', description: 'فهرست تبلیغاتی با رضایت', color: '#9A6512' },
        ];
        void dbPutMany('groups', groups);
      }
      const rawConversations = data.conversations ?? [];
      const ruleMigration = migrateSenderRules(rawConversations, data.senderRules ?? []);
      const senderRules = ruleMigration.rules;
      const conversationMigration = migrateConversations(rawConversations, contacts, senderRules);
      const conversations = conversationMigration.conversations;
      if (ruleMigration.changed && senderRules.length > 0) void dbPutMany('senderRules', senderRules);
      ruleMigration.removedIds.forEach((id) => void dbDelete('senderRules', id));
      const campaigns = (data.campaigns ?? []).map(normalizeCampaign);
      const sims = (data.sims ?? []).map(normalizeSim);
      let recipients = data.campaignRecipients ?? [];
      let attempts = data.sendAttempts ?? [];
      let archiveEvents = data.archiveEvents ?? [];
      let reconciledCampaigns = campaigns;

      const reconciled = reconcileInterrupted(recipients, attempts, campaigns);
      if (reconciled.recipients.length > 0) {
        const changedIds = new Map(reconciled.recipients.map((r) => [r.id, r]));
        recipients = recipients.map((r) => changedIds.get(r.id) ?? r);
        const changedAttempts = new Map(reconciled.attempts.map((a) => [a.id, a]));
        attempts = attempts.map((a) => changedAttempts.get(a.id) ?? a);
        const changedCampaigns = new Map(reconciled.campaigns.map((c) => [c.id, c]));
        reconciledCampaigns = campaigns.map((c) => changedCampaigns.get(c.id) ?? c);
        archiveEvents = [...reconciled.archiveEvents, ...archiveEvents];
        await Promise.all([
          dbPutMany('campaignRecipients', reconciled.recipients),
          dbPutMany('sendAttempts', reconciled.attempts),
          dbPutMany('campaigns', reconciled.campaigns),
          dbPutMany('archiveEvents', reconciled.archiveEvents),
        ]);
      }

      const settings: AppSettings = { ...makeDefaultSettings(), ...(data.settings ?? {}) };
      const now = new Date();
      const reconciledJobs = reconcileSendJobs({
        jobs: data.sendJobs ?? [],
        attempts: data.sendJobAttempts ?? [],
        schedules: data.sendSchedules ?? [],
        now,
        canProcess: canProcessPlusQueue(settings, now),
      });
      if (reconciledJobs.changedJobs.length > 0) void dbPutMany('sendJobs', reconciledJobs.changedJobs);
      if (reconciledJobs.changedAttempts.length > 0) {
        void dbPutMany('sendJobAttempts', reconciledJobs.changedAttempts);
      }

      const next: AppState = {
        contacts,
        groups,
        conversations,
        campaigns: reconciledCampaigns,
        sims,
        policies: RULES,
        occasions: data.occasions ?? [],
        sends: data.sends ?? [],
        settings,
        audit: data.audit ?? [],
        campaignRecipients: recipients,
        sendAttempts: attempts,
        archiveEvents,
        suppression: data.suppression ?? [],
        senderRules,
        quotaLedger: data.quotaLedger ?? [],
        sendJobs: reconciledJobs.jobs,
        sendJobAttempts: reconciledJobs.attempts,
        sendSchedules: data.sendSchedules ?? [],
        followUps: data.followUps ?? [],
      };
      if (!data.settings) void dbPut('settings', next.settings);
      // Silent, non-destructive metadata fill for upgraded and migrated data.
      if (conversationMigration.changedIds.length > 0) void dbPutMany('conversations', conversations);
      setState(next);
      setReady(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بارگذاری داده محلی ناموفق بود');
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  /* --------------------- settings sync between open windows --------------------- */
  useEffect(() => {
    const source = tabIdRef.current;
    const reloadSettings = async () => {
      try {
        const fresh = await dbGet<AppSettings>('settings', 'app');
        if (fresh) setState((prev) => ({ ...prev, settings: fresh }));
      } catch {
        // Ignore temporary local database errors while syncing.
      }
    };
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(SETTINGS_SYNC_CHANNEL);
      settingsChannelRef.current = channel;
      channel.onmessage = (event: MessageEvent) => {
        if (isSettingsSyncMessage(event.data) && event.data.source !== source) void reloadSettings();
      };
      return () => {
        channel.close();
        if (settingsChannelRef.current === channel) settingsChannelRef.current = null;
      };
    }
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SETTINGS_SYNC_STORAGE_KEY || !event.newValue) return;
      try {
        const data = JSON.parse(event.newValue) as unknown;
        if (isSettingsSyncMessage(data) && data.source !== source) void reloadSettings();
      } catch {
        // Ignore malformed sync payloads.
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* --------------------- persistent campaign engine --------------------- */
  useEffect(() => {
    let stopped = false;

    const tick = async () => {
      if (stopped) return;
      const snap = stateRef.current;
      const now = new Date();

      const patchCampaign = (id: string, updater: (c: Campaign) => Campaign) => {
        setState((prev) => {
          const target = prev.campaigns.find((c) => c.id === id);
          if (!target) return prev;
          const updated = updater(target);
          void dbPut('campaigns', updated);
          return { ...prev, campaigns: prev.campaigns.map((c) => (c.id === id ? updated : c)) };
        });
      };

      const runningSnapshot = snap.campaigns.filter((c) => c.status === 'running');
      if (runningSnapshot.length === 0) return;

      // Real SMS sending is native-only. Do not burn through recipients in a browser preview.
      if (!isNativeApp()) {
        for (const campaign of runningSnapshot) {
          if (busyRef.current.has(campaign.id)) continue;
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            status: 'paused',
            queueState: 'paused',
            updatedAt: isoNow(),
            events: [
              ...cur.events,
              {
                id: uid('ev'),
                at: isoNow(),
                type: 'paused',
                message: 'ارسال واقعی فقط در برنامه اندروید ممکن است؛ کمپین در مرورگر متوقف شد.',
              },
            ],
          }));
          setState((prev) => {
            const pausedRecipients = prev.campaignRecipients.filter(
              (r) => r.campaignId === campaign.id && r.queueState === 'QUEUED',
            ).map((r) => ({ ...r, queueState: 'PAUSED' as const, updatedAt: isoNow() }));
            if (pausedRecipients.length > 0) void dbPutMany('campaignRecipients', pausedRecipients);
            const ids = new Set(pausedRecipients.map((r) => r.id));
            return {
              ...prev,
              campaignRecipients: prev.campaignRecipients.map((r) => ids.has(r.id) ? { ...r, queueState: 'PAUSED' } : r),
            };
          });
        }
        return;
      }

      if (!isWithinSendWindow(now)) return;

      // Start scheduled campaigns when their time arrives.
      const due = snap.campaigns.filter(
        (c) => c.status === 'scheduled' && c.approvedAt && campaignScheduleDate(c).getTime() <= now.getTime(),
      );
      due.forEach((c) => {
        patchCampaign(c.id, (cur) => ({
          ...cur,
          status: 'running',
          queueState: 'running',
          startedAt: isoNow(),
          updatedAt: isoNow(),
          events: [...cur.events, { id: uid('ev'), at: isoNow(), type: 'started', message: 'اجرای کمپین آغاز شد.' }],
        }));
      });

      let recipients = snap.campaignRecipients;
      let attempts = snap.sendAttempts;
      let ledger = snap.quotaLedger;
      let archiveEvents = snap.archiveEvents;

      const patchRecipient = (id: string, updater: (r: CampaignRecipient) => CampaignRecipient) => {
        const local = recipients.find((r) => r.id === id);
        if (local) {
          const updatedLocal = updater(local);
          recipients = recipients.map((r) => (r.id === id ? updatedLocal : r));
        }
        setState((prev) => {
          const target = prev.campaignRecipients.find((r) => r.id === id);
          if (!target) return prev;
          const updated = updater(target);
          void dbPut('campaignRecipients', updated);
          return {
            ...prev,
            campaignRecipients: prev.campaignRecipients.map((r) => (r.id === id ? updated : r)),
          };
        });
      };

      const patchRecipientsMany = (ids: string[], updater: (r: CampaignRecipient) => CampaignRecipient) => {
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        let changed: CampaignRecipient[] = [];
        setState((prev) => {
          changed = prev.campaignRecipients.filter((r) => idSet.has(r.id)).map(updater);
          void dbPutMany('campaignRecipients', changed);
          const map = new Map(changed.map((r) => [r.id, r]));
          return { ...prev, campaignRecipients: prev.campaignRecipients.map((r) => map.get(r.id) ?? r) };
        });
        recipients = recipients.map((r) => (idSet.has(r.id) ? updater(r) : r));
      };

      const appendAttempt = (attempt: SendAttempt) => {
        attempts = [...attempts, attempt];
        setState((prev) => ({ ...prev, sendAttempts: [...prev.sendAttempts, attempt] }));
        void dbPut('sendAttempts', attempt);
      };

      const patchAttempt = (id: string, updater: (a: SendAttempt) => SendAttempt) => {
        const local = attempts.find((a) => a.id === id);
        if (local) attempts = attempts.map((a) => (a.id === id ? updater(local) : a));
        setState((prev) => {
          const target = prev.sendAttempts.find((a) => a.id === id);
          if (!target) return prev;
          const updated = updater(target);
          void dbPut('sendAttempts', updated);
          return { ...prev, sendAttempts: prev.sendAttempts.map((a) => (a.id === id ? updated : a)) };
        });
      };

      const appendArchive = (event: ArchiveEvent) => {
        archiveEvents = [event, ...archiveEvents];
        setState((prev) => ({ ...prev, archiveEvents: [event, ...prev.archiveEvents] }));
        void dbPut('archiveEvents', event);
      };

      const appendLedger = (entry: QuotaLedgerEntry) => {
        ledger = [...ledger, entry];
        setState((prev) => ({ ...prev, quotaLedger: [...prev.quotaLedger, entry] }));
        void dbPut('quotaLedger', entry);
      };

      const pauseCampaign = (campaign: Campaign, message: string, pauseQueue: boolean) => {
        patchCampaign(campaign.id, (cur) => ({
          ...cur,
          status: 'paused',
          queueState: 'paused',
          updatedAt: isoNow(),
          events: [...cur.events, { id: uid('ev'), at: isoNow(), type: 'paused', message }],
        }));
        if (pauseQueue) {
          const ids = recipients
            .filter((r) => r.campaignId === campaign.id && r.queueState === 'QUEUED')
            .map((r) => r.id);
          patchRecipientsMany(ids, (r) => ({ ...r, queueState: 'PAUSED', updatedAt: isoNow() }));
        }
      };

      for (const campaign of runningSnapshot) {
        if (busyRef.current.has(campaign.id)) continue;

        const sim = snap.sims.find((s) => s.id === campaign.simId);
        const subId = sim?.check.subscriptionId;
        if (!sim || subId == null) {
          pauseCampaign(campaign, 'سیم‌کارت انتخاب‌شده روی این دستگاه در دسترس نیست؛ اجرا متوقف شد.', true);
          continue;
        }

        // Materialize the durable queue once per campaign.
        let campaignRecipients = recipientsForCampaign(recipients, campaign.id);
        if (campaignRecipients.length === 0) {
          const plan = buildRecipientPlan(campaign, snap.contacts, snap.suppression, recipients);
          if (plan.length === 0) {
            pauseCampaign(campaign, 'مخاطب واجد شرایطی برای صف ارسال وجود ندارد.', false);
            continue;
          }
          recipients = [...recipients, ...plan];
          setState((prev) => ({ ...prev, campaignRecipients: [...prev.campaignRecipients, ...plan] }));
          void dbPutMany('campaignRecipients', plan);
          campaignRecipients = plan;
        }

        const summary = queueSummary(recipients, campaign.id);
        if (summary.queued === 0 && summary.dispatching === 0 && summary.paused === 0) {
          const finishedAt = isoNow();
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            status: 'completed',
            queueState: 'completed',
            updatedAt: finishedAt,
            stats: {
              total: summary.total,
              eligible: summary.eligible,
              sent: summary.sent,
              delivered: summary.delivered,
              failed: summary.failed,
            },
            events: [...cur.events, { id: uid('ev'), at: finishedAt, type: 'completed', message: 'همه مخاطبان صف تعیین تکلیف شدند.' }],
          }));
          notifyWebhook('campaign.completed', campaign.id, {
            campaignId: campaign.id,
            status: 'completed',
            total: summary.total,
            sent: summary.sent,
            delivered: summary.delivered,
            failed: summary.failed,
          });
          continue;
        }
        if (summary.queued === 0) continue;

        // Interval is measured from the last persisted attempt, so restart does not reset it.
        const campaignAttempts = attempts.filter((a) => a.campaignId === campaign.id);
        const lastStarted = campaignAttempts.reduce(
          (max, a) => Math.max(max, new Date(a.startedAt).getTime()),
          0,
        );
        const intervalMs = Math.max(1, campaign.schedule.intervalMin) * 60000;
        if (lastStarted > 0 && now.getTime() - lastStarted < intervalMs) continue;

        const today = dayKey(now);
        if (campaign.dailyCap != null && campaign.dailyCap > 0) {
          if (attemptsTodayForCampaign(attempts, campaign.id, today) >= campaign.dailyCap) {
            pauseCampaign(campaign, 'سقف ارسال روزانه تعیین‌شده برای این کمپین پر شد؛ فردا می‌توانید ادامه دهید.', true);
            continue;
          }
        }

        const next = nextQueuedRecipient(recipients, campaign.id);
        if (!next || !next.phoneNormalized) continue;

        const text = renderCampaignText(campaign, next, snap.contacts);
        const estimate = smsEstimate(text);
        const used = usedPartsToday(ledger, sim.id, today);
        const quota = evaluateQuota({
          sim,
          policy: findPolicy(sim),
          usedParts: used,
          nextSegments: Math.max(1, estimate.segments),
          queuedRecipients: summary.queued,
        });
        if (!quota.allowed) {
          pauseCampaign(campaign, quota.detail, true);
          continue;
        }

        const policy = findPolicy(sim);
        if (policy?.dailyLimit != null) {
          if (attemptsTodayForCampaign(attempts, campaign.id, today) >= policy.dailyLimit) {
            pauseCampaign(campaign, 'سقف روزانه قاعده اپراتور برای امروز پر شد؛ اجرا متوقف شد.', true);
            continue;
          }
        }

        const eligibilityNow = canSubmitNow({
          campaign,
          recipient: next,
          contacts: snap.contacts,
          suppressions: snap.suppression,
          now,
        });
        if (!eligibilityNow.ok) {
          if (eligibilityNow.reason === 'outside_window') continue;
          const eligibility =
            eligibilityNow.reason.includes('رضایت')
              ? ('CONSENT_REQUIRED' as const)
              : eligibilityNow.reason.includes('عدم ارسال') || eligibilityNow.reason.includes('لغو عضویت')
                ? ('SUPPRESSED' as const)
                : next.eligibility;
          patchRecipient(next.id, (r) => ({
            ...r,
            eligibility,
            eligibilityReason: eligibilityNow.reason,
            queueState: 'CANCELLED',
            updatedAt: isoNow(),
            finishedAt: isoNow(),
          }));
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            events: [
              ...cur.events,
              {
                id: uid('ev'),
                at: isoNow(),
                type: 'failed',
                message: `ارسال به شماره ردیف ${next.rowNumber ?? '—'} انجام نشد: ${eligibilityNow.reason}`,
              },
            ],
          }));
          continue;
        }

        busyRef.current.add(campaign.id);
        const attempt = newAttempt({
          recipient: next,
          campaign,
          sim,
          text,
          attemptNumber: next.attemptCount + 1,
        });
        appendAttempt(attempt);
        patchRecipient(next.id, (r) => ({
          ...r,
          queueState: 'DISPATCHING',
          currentAttemptId: attempt.id,
          attemptCount: attempt.attemptNumber,
          simId: sim.id,
          carrier: attempt.carrier,
          updatedAt: isoNow(),
        }));

        try {
          await sendSms(subId, next.phoneNormalized, text, {
            attemptId: attempt.id,
            recipientId: next.id,
            campaignId: campaign.id,
          });
          const finishedAt = isoNow();
          patchAttempt(attempt.id, (a) => ({
            ...a,
            submissionState: 'SENT',
            deliveryState: 'PENDING',
            finishedAt,
          }));
          patchRecipient(next.id, (r) => ({
            ...r,
            queueState: 'FINISHED',
            submissionState: 'SENT',
            deliveryState: 'PENDING',
            lastError: null,
            updatedAt: finishedAt,
            finishedAt,
          }));
          appendLedger({
            id: uid('qld'),
            simId: sim.id,
            campaignId: campaign.id,
            recipientId: next.id,
            attemptId: attempt.id,
            day: dayKey(new Date()),
            parts: Math.max(1, estimate.segments),
            at: finishedAt,
          });
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            updatedAt: finishedAt,
            stats: { ...cur.stats, sent: cur.stats.sent + 1 },
          }));
        } catch (e) {
          const message = e instanceof Error ? e.message : 'ارسال ناموفق بود';
          const finishedAt = isoNow();
          const errorCode = /permission/i.test(message)
            ? 'PERMISSION_DENIED'
            : /subscription_requires_android_12/i.test(message)
              ? 'SUBSCRIPTION_REQUIRES_ANDROID_12'
              : 'SEND_FAILED';
          patchAttempt(attempt.id, (a) => ({
            ...a,
            submissionState: 'SEND_FAILED',
            deliveryState: 'NOT_REQUESTED',
            errorCode,
            errorMessage: message,
            finishedAt,
          }));
          patchRecipient(next.id, (r) => ({
            ...r,
            queueState: 'FINISHED',
            submissionState: 'SEND_FAILED',
            deliveryState: 'NOT_REQUESTED',
            lastError: message,
            updatedAt: finishedAt,
            finishedAt,
          }));
          appendArchive(
            makeArchiveEvent({
              type: 'SEND_FAILED',
              campaignId: campaign.id,
              recipient: next,
              attemptId: attempt.id,
              simId: sim.id,
              carrier: attempt.carrier,
              reason: message,
              errorCode,
              now: finishedAt,
            }),
          );
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            updatedAt: finishedAt,
            stats: { ...cur.stats, failed: cur.stats.failed + 1 },
            events: [
              ...cur.events,
              {
                id: uid('ev'),
                at: finishedAt,
                type: 'failed',
                message: `ارسال به شماره ردیف ${next.rowNumber ?? '—'} ناموفق بود: ${message}`,
              },
            ],
          }));
          if (errorCode === 'PERMISSION_DENIED' || errorCode === 'SUBSCRIPTION_REQUIRES_ANDROID_12') {
            pauseCampaign(
              campaign,
              errorCode === 'PERMISSION_DENIED'
                ? 'دسترسی ارسال پیامک داده نشده است؛ کمپین متوقف شد.'
                : 'ارسال از سیم‌کارت غیرپیش‌فرض در این نسخه اندروید ممکن نیست؛ کمپین متوقف شد.',
              true,
            );
          }
        } finally {
          busyRef.current.delete(campaign.id);
        }
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 2500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [notifyWebhook]);

  /* --------------------- plus send queue engine --------------------- */
  useEffect(() => {
    let stopped = false;

    const putJob = (job: SendJob) => {
      setState((prev) => ({
        ...prev,
        sendJobs: prev.sendJobs.some((j) => j.id === job.id)
          ? prev.sendJobs.map((j) => (j.id === job.id ? job : j))
          : [job, ...prev.sendJobs],
      }));
      persist('sendJobs', job);
    };
    const putAttempt = (attempt: SendJobAttempt) => {
      setState((prev) => ({
        ...prev,
        sendJobAttempts: prev.sendJobAttempts.some((a) => a.id === attempt.id)
          ? prev.sendJobAttempts.map((a) => (a.id === attempt.id ? attempt : a))
          : [attempt, ...prev.sendJobAttempts],
      }));
      persist('sendJobAttempts', attempt);
    };

    const tick = async () => {
      if (stopped) return;
      const snap = stateRef.current;
      const now = new Date();
      const at = now.toISOString();
      const canProcess = canProcessPlusQueue(snap.settings, now);

      const rec = reconcileSendJobs({
        jobs: snap.sendJobs,
        attempts: snap.sendJobAttempts,
        schedules: snap.sendSchedules,
        now,
        canProcess,
      });
      rec.changedJobs.forEach(putJob);
      rec.changedAttempts.forEach(putAttempt);
      if (!canProcess) return;

      const today = dayKey(now);
      const runnable = rec.jobs.filter(
        (job) => job.status === 'queued' && !job.currentAttemptId && quotaSkipRef.current.get(job.id) !== today,
      );
      const job = nextRunnableJob(runnable);
      if (!job || busyJobRef.current.has(job.id)) return;

      const sim =
        snap.sims.find((s) => s.id === job.simId) ??
        snap.sims.find((s) => s.selected) ??
        snap.sims[0] ??
        null;
      const eligibility = evaluateJobEligibility({
        phone: job.phone,
        contactId: job.contactId,
        contacts: snap.contacts,
        suppressions: snap.suppression,
        requireConsent: job.kind === 'scheduled' || job.kind === 'recurring',
      });
      if (!eligibility.ok) {
        putJob({
          ...job,
          status: 'blocked',
          lastError: eligibility.reason,
          requiresConfirmation: false,
          updatedAt: at,
          finishedAt: job.finishedAt ?? at,
        });
        return;
      }

      const parts = Math.max(1, smsEstimate(job.text).segments || 1);
      const usedParts = snap.quotaLedger
        .filter((entry) => entry.simId === sim?.id && entry.day === today)
        .reduce((sum, entry) => sum + Math.max(1, entry.parts), 0);
      const quota = evaluateJobQuota({ sim, usedParts, segments: parts });
      if (!quota.ok) {
        if (!sim || sim.check.subscriptionId == null) {
          putJob({
            ...job,
            status: 'blocked',
            lastError: quota.reason,
            requiresConfirmation: false,
            updatedAt: at,
            finishedAt: job.finishedAt ?? at,
          });
        } else {
          quotaSkipRef.current.set(job.id, today);
        }
        return;
      }

      busyJobRef.current.add(job.id);
      const attempt = createSendJobAttempt({ job, attemptNumber: job.attemptCount + 1, sim, now });
      putAttempt(attempt);
      putJob({
        ...job,
        simId: job.simId ?? sim?.id ?? null,
        currentAttemptId: attempt.id,
        attemptCount: attempt.attemptNumber,
        updatedAt: at,
      });
      try {
        const result = await sendSms(sim!.check.subscriptionId!, job.phone, job.text, {
          attemptId: attempt.id,
          messageId: job.id,
        });
        applyJobAttemptUpdate(attempt.id, 'submitted', {
          segments: result.partCount,
          finishOnSubmit: true,
        });
        const entry: QuotaLedgerEntry = {
          id: uid('qld'),
          simId: sim!.id,
          campaignId: null,
          recipientId: null,
          attemptId: attempt.id,
          day: dayKey(new Date()),
          parts: Math.max(1, result.partCount),
          at: isoNow(),
        };
        setState((prev) => ({ ...prev, quotaLedger: [entry, ...prev.quotaLedger] }));
        persist('quotaLedger', entry);
      } catch (e) {
        const message = e instanceof Error ? e.message : 'ارسال ناموفق بود';
        applyJobAttemptUpdate(attempt.id, 'failed', {
          errorCode: /permission/i.test(message) ? 'PERMISSION_DENIED' : 'SEND_FAILED',
          errorMessage: message,
        });
      } finally {
        busyJobRef.current.delete(job.id);
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 5000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [applyJobAttemptUpdate, persist]);

  /* ---------------- native callbacks for queue attempts ---------------- */
  useEffect(() => {
    const offSent = onSmsSent((data) => {
      if (data.attemptId) applyJobAttemptUpdate(data.attemptId, 'submitted', { finishOnSubmit: true });
    });
    const offFailed = onSmsFailed((data) => {
      if (!data.attemptId) return;
      applyJobAttemptUpdate(data.attemptId, 'failed', {
        errorCode: data.error ?? 'SEND_FAILED',
        errorMessage: data.error ?? 'ارسال ناموفق بود.',
      });
    });
    const offDelivered = onSmsPartDelivered((data) => {
      if (!data.attemptId) return;
      if (data.error) {
        applyJobAttemptUpdate(data.attemptId, 'failed', { errorMessage: data.error });
      } else {
        applyJobAttemptUpdate(data.attemptId, 'delivered');
      }
    });
    return () => {
      offSent();
      offFailed();
      offDelivered();
    };
  }, [applyJobAttemptUpdate]);

  /* ---------------- automatic occasions (explicit opt-in) ---------------- */
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (stopped || autoOccasionBusyRef.current) return;
      const snap = stateRef.current;
      const now = new Date();
      if (!snap.settings.autoOccasionEnabled) return;
      if (!canProcessPlusQueue(snap.settings, now)) return;
      if (!isWithinSendWindow(now)) return;
      const sim = snap.sims.find((s) => s.selected) ?? snap.sims[0] ?? null;
      if (!sim || sim.check.subscriptionId == null) return;
      const policy = findPolicy(sim);
      const plan = buildOccasionPlan({
        occasions: snap.occasions,
        contacts: snap.contacts,
        sends: snap.sends,
        campaigns: snap.campaigns,
        sim,
        policy,
        days: 1,
        now,
        autoOnly: true,
      });
      const rows = autoOccasionRows(plan, snap.sends, now);
      if (rows.length === 0) return;
      autoOccasionBusyRef.current = true;
      try {
        for (const row of rows) {
          if (stopped) break;
          const current = stateRef.current;
          if (!current.settings.autoOccasionEnabled || !canProcessPlusQueue(current.settings, new Date())) break;
          const occasion = current.occasions.find((o) => o.id === row.occasionId) ?? null;
          const eligibility = evaluateJobEligibility({
            phone: row.phone,
            contactId: occasion?.contactId ?? null,
            contacts: current.contacts,
            suppressions: current.suppression,
            requireConsent: true,
          });
          let status: OccasionSend['status'] = 'blocked';
          if (eligibility.ok) {
            const result = await sendPersonalSms({
              simId: sim.id,
              phone: row.phone,
              body: row.messageText,
              messageId: `occasion:${row.key}`,
            });
            if (result.ok) status = 'sent';
          }
          const record = makeOccasionSendRecord(row, sim.id, status, isoNow());
          setState((prev) => ({ ...prev, sends: [record, ...prev.sends].slice(0, 500) }));
          persist('sends', record);
        }
      } finally {
        autoOccasionBusyRef.current = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 60_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [persist, sendPersonalSms, state.settings.autoOccasionEnabled]);

  /* ---------------- multipart sent/delivery callbacks ---------------- */
  useEffect(() => {
    const finalizeParts = (attempt: SendAttempt): { attempt: SendAttempt; submission: SendAttempt['submissionState']; allResolved: boolean } => {
      const allResolved = attempt.parts.every((p) => p.sentState !== 'PENDING');
      const submission = allResolved ? submissionStateFromParts(attempt.parts) : attempt.submissionState;
      return {
        attempt: { ...attempt, submissionState: submission, finishedAt: allResolved ? isoNow() : attempt.finishedAt },
        submission,
        allResolved,
      };
    };

    const offSent = onSmsPartSent((data) => {
      if (!data.attemptId) return;
      const now = isoNow();
      setState((prev) => {
        const attempt = prev.sendAttempts.find((a) => a.id === data.attemptId);
        if (!attempt) return prev;
        const partIndex = Math.max(0, Math.min(attempt.parts.length - 1, data.partIndex ?? 0));
        const ok = !data.error;
        const parts: AttemptPart[] = attempt.parts.map((p) =>
          p.partIndex === partIndex
            ? { ...p, sentState: ok ? 'SENT' : 'SEND_FAILED', errorCode: ok ? null : data.error ?? 'SENT_FAILED' }
            : p,
        );
        const finalized = finalizeParts({ ...attempt, parts });
        const recipient = prev.campaignRecipients.find((r) => r.id === attempt.recipientId);
        const campaign = prev.campaigns.find((c) => c.id === attempt.campaignId);
        let archiveEvent: ArchiveEvent | null = null;
        let campaigns = prev.campaigns;
        let recipients = prev.campaignRecipients;

        if (recipient && finalized.allResolved) {
          const failed = finalized.submission === 'SEND_FAILED';
          if (failed && recipient.submissionState !== 'SEND_FAILED') {
            archiveEvent = makeArchiveEvent({
              type: 'SEND_FAILED',
              campaignId: attempt.campaignId,
              recipient,
              attemptId: attempt.id,
              simId: attempt.simId,
              carrier: attempt.carrier,
              reason: attempt.parts.map((p) => p.errorCode).filter(Boolean).join('، ') || data.error || 'نتیجه ارسال یک یا چند بخش ناموفق بود.',
              errorCode: 'SENT_BROADCAST_FAILED',
              now,
            });
            if (campaign) {
              const updatedCampaign: Campaign = {
                ...campaign,
                updatedAt: now,
                stats: {
                  ...campaign.stats,
                  sent: Math.max(0, campaign.stats.sent - 1),
                  failed: campaign.stats.failed + 1,
                },
                events: [
                  ...campaign.events,
                  {
                    id: uid('ev'),
                    at: now,
                    type: 'failed',
                    message: `نتیجه ارسال به شماره ردیف ${recipient.rowNumber ?? '—'} ناموفق بود و در بایگانی ثبت شد.`,
                  },
                ],
              };
              campaigns = campaigns.map((c) => (c.id === campaign.id ? updatedCampaign : c));
              void dbPut('campaigns', updatedCampaign);
            }
          }
          recipients = recipients.map((r) =>
            r.id === recipient.id
              ? {
                  ...r,
                  submissionState: finalized.submission,
                  lastError: failed ? 'نتیجه ارسال ناموفق بود.' : r.lastError,
                  updatedAt: now,
                }
              : r,
          );
          void dbPut('campaignRecipients', recipients.find((r) => r.id === recipient.id));
        }
        const updatedAttempt = finalized.attempt;
        void dbPut('sendAttempts', updatedAttempt);
        if (archiveEvent) void dbPut('archiveEvents', archiveEvent);
        return {
          ...prev,
          sendAttempts: prev.sendAttempts.map((a) => (a.id === attempt.id ? updatedAttempt : a)),
          campaignRecipients: recipients,
          campaigns,
          archiveEvents: archiveEvent ? [archiveEvent, ...prev.archiveEvents] : prev.archiveEvents,
        };
      });
    });

    const offDelivered = onSmsPartDelivered((data) => {
      if (!data.attemptId) return;
      const now = isoNow();
      setState((prev) => {
        const attempt = prev.sendAttempts.find((a) => a.id === data.attemptId);
        if (!attempt) return prev;
        const partIndex = Math.max(0, Math.min(attempt.parts.length - 1, data.partIndex ?? 0));
        const ok = !data.error;
        const parts: AttemptPart[] = attempt.parts.map((p) =>
          p.partIndex === partIndex
            ? { ...p, deliveryState: ok ? 'DELIVERED' : 'UNDELIVERABLE' }
            : p,
        );
        const allResolved = parts.every((p) => p.deliveryState !== 'PENDING');
        const deliveryState = allResolved ? deliveryStateFromParts(parts) : attempt.deliveryState;
        const updatedAttempt: SendAttempt = {
          ...attempt,
          parts,
          deliveryState: allResolved ? deliveryState : attempt.deliveryState,
          finishedAt: allResolved ? now : attempt.finishedAt,
        };

        const recipient = prev.campaignRecipients.find((r) => r.id === attempt.recipientId);
        const campaign = prev.campaigns.find((c) => c.id === attempt.campaignId);
        let archiveEvent: ArchiveEvent | null = null;
        let campaigns = prev.campaigns;
        let recipients = prev.campaignRecipients;

        if (recipient && allResolved) {
          const changed = recipient.deliveryState !== deliveryState;
          const updatedRecipient: CampaignRecipient = {
            ...recipient,
            deliveryState,
            updatedAt: now,
          };
          recipients = recipients.map((r) => (r.id === recipient.id ? updatedRecipient : r));
          void dbPut('campaignRecipients', updatedRecipient);

          const archiveType = archiveTypeForDelivery(deliveryState);
          if (changed && archiveType) {
            archiveEvent = makeArchiveEvent({
              type: archiveType,
              campaignId: attempt.campaignId,
              recipient: updatedRecipient,
              attemptId: attempt.id,
              simId: attempt.simId,
              carrier: attempt.carrier,
              reason:
                deliveryState === 'PARTIAL_DELIVERY'
                  ? 'برخی بخش‌های پیامک تحویل شد و برخی تحویل نشد.'
                  : deliveryState === 'DELIVERY_UNKNOWN'
                    ? 'وضعیت تحویل نامشخص است؛ ارسال دوباره خودکار انجام نمی‌شود.'
                    : 'اپراتور تحویل پیامک را تأیید نکرد.',
              errorCode: ok ? 'PARTIAL_OR_UNKNOWN' : 'DELIVERY_FAILED',
              now,
            });
            void dbPut('archiveEvents', archiveEvent);
          }
          if (campaign && changed) {
            const deliveredInc = deliveryState === 'DELIVERED' && recipient.deliveryState !== 'DELIVERED' ? 1 : 0;
            const updatedCampaign: Campaign = {
              ...campaign,
              updatedAt: now,
              stats: { ...campaign.stats, delivered: campaign.stats.delivered + deliveredInc },
            };
            campaigns = campaigns.map((c) => (c.id === campaign.id ? updatedCampaign : c));
            void dbPut('campaigns', updatedCampaign);
          }
        }
        void dbPut('sendAttempts', updatedAttempt);
        return {
          ...prev,
          sendAttempts: prev.sendAttempts.map((a) => (a.id === attempt.id ? updatedAttempt : a)),
          campaignRecipients: recipients,
          campaigns,
          archiveEvents: archiveEvent ? [archiveEvent, ...prev.archiveEvents] : prev.archiveEvents,
        };
      });
    });

    // Personal messages: match the message id first, then fall back to the phone
    // for legacy sends that have no attempt/message id.
    const markConversationMessage = (data: SmsEvent, status: 'submitted' | 'delivered' | 'failed') => {
      const ids = new Set([data.attemptId, data.messageId].filter((v): v is string => Boolean(v)));
      const normalized = normalizePhone(data.phoneNumber);
      if (ids.size === 0 && !normalized) return;
      setState((prev) => {
        let changed = false;
        const conversations = prev.conversations.map((conv) => {
          if (ids.size === 0 && conv.phone !== normalized) return conv;
          let touched = false;
          const messages = conv.messages.map((m) => {
            if (m.direction !== 'out') return m;
            const target = ids.size > 0 ? ids.has(m.id) : m.status === 'submitted';
            if (!target) return m;
            const nextStatus = mergeMessageStatus(m.status, status);
            if (nextStatus === m.status) return m;
            touched = true;
            return { ...m, status: nextStatus };
          });
          if (!touched) return conv;
          changed = true;
          const updated = { ...conv, messages };
          void dbPut('conversations', updated);
          return updated;
        });
        return changed ? { ...prev, conversations } : prev;
      });
    };

    const offLegacyDelivered = onSmsDelivered((data) => markConversationMessage(data, 'delivered'));
    const offLegacyFailed = onSmsFailed((data) => markConversationMessage(data, 'failed'));

    return () => {
      offSent();
      offDelivered();
      offLegacyDelivered();
      offLegacyFailed();
    };
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const s = state;

    const inboxOf = (conversation: Conversation) => effectiveInbox(conversation, s.contacts, s.senderRules);

    const classifyFor = (conversation: Conversation, rules: SenderRule[] = s.senderRules, overrides?: { manualBucket?: InboxBucket | null; priorityManual?: boolean | null }) => {
      const contact = s.contacts.find((c) => contactMatchesConversation(c, conversation)) ?? null;
      return classifyConversation(conversation, contact ? [contact] : [], rules, overrides);
    };

    const syncContactSuppression = (contact: Contact) => {
      const phone = normalizePhone(contact.phone);
      if (!phone) return;
      const existing = s.suppression.find((e) => e.phoneNormalized === phone && e.source === 'contact');
      if (contact.unsubscribed && !existing) {
        const entry: SuppressionEntry = {
          id: uid('sup'),
          phoneNormalized: phone,
          reason: 'مخاطب لغو عضویت کرده است',
          source: 'contact',
          sourceCampaignId: null,
          createdAt: isoNow(),
        };
        setState((prev) => ({ ...prev, suppression: [entry, ...prev.suppression] }));
        persist('suppression', entry);
      } else if (!contact.unsubscribed && existing) {
        setState((prev) => ({ ...prev, suppression: prev.suppression.filter((e) => e.id !== existing.id) }));
        void dbDelete('suppression', existing.id);
      }
    };

    return {
      ...s,
      ready,
      error,
      log,
      inboxOf,
      saveContact: async (rawContact) => {
        const contact = normalizeContact(rawContact);
        const before = stateRef.current.contacts.find((c) => c.id === contact.id) ?? null;
        setState((prev) => {
          const exists = prev.contacts.some((c) => c.id === contact.id);
          return {
            ...prev,
            contacts: exists ? prev.contacts.map((c) => (c.id === contact.id ? contact : c)) : [contact, ...prev.contacts],
          };
        });
        try {
          await enqueueWrite(() => dbPut('contacts', contact));
        } catch (e) {
          setState((prev) => ({
            ...prev,
            contacts: before
              ? prev.contacts.map((c) => (c.id === contact.id ? before : c))
              : prev.contacts.filter((c) => c.id !== contact.id),
          }));
          return {
            ok: false,
            error: `ذخیره مخاطب ناموفق بود. ${e instanceof Error && e.message ? e.message : 'لطفاً دوباره تلاش کنید.'}`,
          };
        }
        syncContactSuppression(contact);
        return { ok: true };
      },
      deleteContacts: async (ids) => {
        const unique = [...new Set(ids)];
        if (unique.length === 0) return { ok: true };
        const before = stateRef.current.contacts.filter((c) => unique.includes(c.id));
        setState((prev) => ({ ...prev, contacts: prev.contacts.filter((c) => !unique.includes(c.id)) }));
        try {
          await enqueueWrite(() =>
            dbPutBatch(unique.map((id) => ({ store: 'contacts' as const, deleteId: id }))),
          );
        } catch (e) {
          setState((prev) => ({ ...prev, contacts: [...before, ...prev.contacts] }));
          return {
            ok: false,
            error: `حذف مخاطبان ناموفق بود. ${e instanceof Error && e.message ? e.message : 'لطفاً دوباره تلاش کنید.'}`,
          };
        }
        return { ok: true };
      },
      saveGroup: (group) => {
        setState((prev) => ({
          ...prev,
          groups: prev.groups.some((g) => g.id === group.id)
            ? prev.groups.map((g) => (g.id === group.id ? group : g))
            : [...prev.groups, group],
        }));
        persist('groups', group);
      },
      deleteGroup: (id) => {
        setState((prev) => {
          const changedContacts = prev.contacts
            .filter((c) => c.groupId === id || c.groupIds?.includes(id))
            .map((c) => ({
              ...c,
              groupId: c.groupId === id ? (c.groupIds?.find((g) => g !== id) ?? null) : c.groupId,
              groupIds: (c.groupIds ?? []).filter((g) => g !== id),
            }));
          void dbPutMany('contacts', changedContacts);
          return {
            ...prev,
            groups: prev.groups.filter((g) => g.id !== id),
            contacts: prev.contacts.map((c) => {
              const found = changedContacts.find((x) => x.id === c.id);
              return found ?? c;
            }),
          };
        });
        void dbDelete('groups', id);
      },
      importContacts: (list) => {
        const normalized = list.map(normalizeContact);
        setState((prev) => ({ ...prev, contacts: [...normalized, ...prev.contacts] }));
        void dbPutMany('contacts', normalized);
      },
      mergeContacts: (primaryId, duplicateIds) => {
        const current = stateRef.current;
        const primary = current.contacts.find((c) => c.id === primaryId);
        const ids = [...new Set(duplicateIds)].filter((id) => id !== primaryId);
        const duplicates = current.contacts.filter((c) => ids.includes(c.id));
        if (!primary || duplicates.length === 0) {
          return { ok: false, error: 'مخاطب برای ادغام پیدا نشد.' };
        }
        const phoneOf = (c: Contact) => normalizePhone(c.phone) ?? c.phone;
        if (duplicates.some((c) => phoneOf(c) !== phoneOf(primary))) {
          return { ok: false, error: 'فقط مخاطبان با شماره یکسان قابل ادغام‌اند.' };
        }
        const result = mergeDuplicateContacts({
          primary,
          duplicates,
          conversations: current.conversations,
          campaigns: current.campaigns,
          occasions: current.occasions,
          campaignRecipients: current.campaignRecipients,
          archiveEvents: current.archiveEvents,
          sendSchedules: current.sendSchedules,
          sendJobs: current.sendJobs,
          followUps: current.followUps,
        });
        setState((prev) => ({
          ...prev,
          contacts: prev.contacts
            .filter((c) => !result.removedIds.includes(c.id))
            .map((c) => (c.id === primaryId ? result.merged : c)),
          conversations: result.conversations,
          campaigns: result.campaigns,
          occasions: result.occasions,
          campaignRecipients: result.campaignRecipients,
          archiveEvents: result.archiveEvents,
          sendSchedules: result.sendSchedules,
          sendJobs: result.sendJobs,
          followUps: result.followUps,
        }));
        const entries: DbBatchEntry[] = [
          { store: 'contacts', value: result.merged },
          ...result.removedIds.map((id) => ({ store: 'contacts' as const, deleteId: id })),
        ];
        const addChanged = (
          store: 'conversations' | 'campaigns' | 'occasions' | 'campaignRecipients' | 'archiveEvents' | 'sendSchedules' | 'sendJobs' | 'followUps',
          before: unknown[],
          after: unknown[],
        ) => {
          after.forEach((row, index) => {
            if (row !== before[index]) entries.push({ store, value: row });
          });
        };
        addChanged('conversations', current.conversations, result.conversations);
        addChanged('campaigns', current.campaigns, result.campaigns);
        addChanged('occasions', current.occasions, result.occasions);
        addChanged('campaignRecipients', current.campaignRecipients, result.campaignRecipients);
        addChanged('archiveEvents', current.archiveEvents, result.archiveEvents);
        addChanged('sendSchedules', current.sendSchedules, result.sendSchedules);
        addChanged('sendJobs', current.sendJobs, result.sendJobs);
        addChanged('followUps', current.followUps, result.followUps);
        void dbPutBatch(entries);
        syncContactSuppression(result.merged);
        log({
          area: 'contacts',
          action: 'ادغام مخاطب تکراری',
          detail: `${duplicates.length} پرونده در «${result.merged.firstName} ${result.merged.lastName}» ادغام شد.`,
        });
        return { ok: true };
      },
      setConversationBucket: (id, bucket) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const key = senderKey(target.phone);
          const ruleId = senderRuleId(key);
          const rule: SenderRule = {
            id: ruleId,
            senderKey: key,
            senderName: target.senderDisplayName ?? target.phone,
            bucket,
            createdAt: isoNow(),
          };
          const rules = [...prev.senderRules.filter((r) => r.id !== ruleId), rule];
          const contact = prev.contacts.find((c) => contactMatchesConversation(c, target)) ?? null;
          const inbox = classifyConversation(target, contact ? [contact] : [], rules, {
            manualBucket: bucket,
            priorityManual: target.inbox?.priorityManual ?? null,
          });
          const updated: Conversation = { ...target, inbox, updatedAt: isoNow() };
          void dbPut('senderRules', rule);
          void dbPut('conversations', updated);
          return {
            ...prev,
            senderRules: rules,
            conversations: prev.conversations.map((c) => (c.id === id ? updated : c)),
          };
        });
      },
      setConversationsBucket: (ids, bucket) => {
        setState((prev) => {
          const idSet = new Set(ids);
          const selected = prev.conversations.filter((c) => idSet.has(c.id));
          const keys = new Set(selected.map((c) => senderKey(c.phone)));
          if (keys.size === 0) return prev;
          const rules = [...prev.senderRules];
          for (const key of keys) {
            const ruleId = senderRuleId(key);
            const example = selected.find((c) => senderKey(c.phone) === key);
            const rule: SenderRule = {
              id: ruleId,
              senderKey: key,
              senderName: example?.senderDisplayName ?? example?.phone ?? key,
              bucket,
              createdAt: isoNow(),
            };
            const index = rules.findIndex((r) => r.senderKey === key);
            if (index >= 0) rules[index] = rule;
            else rules.push(rule);
            void dbPut('senderRules', rule);
          }
          const conversations = prev.conversations.map((c) => {
            if (!keys.has(senderKey(c.phone))) return c;
            const contact = prev.contacts.find((contactItem) => contactMatchesConversation(contactItem, c)) ?? null;
            const inbox = classifyConversation(c, contact ? [contact] : [], rules, {
              manualBucket: bucket,
              priorityManual: c.inbox?.priorityManual ?? null,
            });
            const updated = { ...c, inbox, updatedAt: isoNow() };
            void dbPut('conversations', updated);
            return updated;
          });
          return { ...prev, senderRules: rules, conversations };
        });
      },
      deleteSenderRule: (key) => {
        setState((prev) => {
          const rule = prev.senderRules.find((r) => r.senderKey === key);
          if (rule) void dbDelete('senderRules', rule.id);
          const rules = prev.senderRules.filter((r) => r.senderKey !== key);
          const conversations = prev.conversations.map((c) => {
            if (senderKey(c.phone) !== key) return c;
            const contact = prev.contacts.find((contactItem) => contactMatchesConversation(contactItem, c)) ?? null;
            const inbox = classifyConversation(c, contact ? [contact] : [], rules, {
              manualBucket: null,
              priorityManual: c.inbox?.priorityManual ?? null,
            });
            const updated = { ...c, inbox, updatedAt: isoNow() };
            void dbPut('conversations', updated);
            return updated;
          });
          return { ...prev, senderRules: rules, conversations };
        });
      },
      setSenderRuleBucket: (key, bucket) => {
        setState((prev) => {
          const rules = [...prev.senderRules];
          const existing = rules.find((r) => r.senderKey === key);
          const example = prev.conversations.find((c) => senderKey(c.phone) === key);
          const rule: SenderRule = {
            id: senderRuleId(key),
            senderKey: key,
            senderName: existing?.senderName ?? example?.senderDisplayName ?? example?.phone ?? key,
            bucket,
            createdAt: existing?.createdAt ?? isoNow(),
          };
          const index = rules.findIndex((r) => r.senderKey === key);
          if (index >= 0) rules[index] = rule;
          else rules.push(rule);
          void dbPut('senderRules', rule);
          const conversations = prev.conversations.map((c) => {
            if (senderKey(c.phone) !== key) return c;
            const contact = prev.contacts.find((contactItem) => contactMatchesConversation(contactItem, c)) ?? null;
            const inbox = classifyConversation(c, contact ? [contact] : [], rules, {
              manualBucket: bucket,
              priorityManual: c.inbox?.priorityManual ?? null,
            });
            const updated = { ...c, inbox, updatedAt: isoNow() };
            void dbPut('conversations', updated);
            return updated;
          });
          return { ...prev, senderRules: rules, conversations };
        });
      },
      setConversationInbox: (id, inbox) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const updated: Conversation = { ...target, inbox };
          void dbPut('conversations', updated);
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === id ? updated : c)) };
        });
      },
      setConversationPriority: (id, priority) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const current = target.inbox ?? inboxOf(target);
          const contact = prev.contacts.find((c) => contactMatchesConversation(c, target)) ?? null;
          const inbox: InboxMeta = classifyConversation(target, contact ? [contact] : [], prev.senderRules, {
            manualBucket: current.manual ? current.bucket : null,
            priorityManual: priority,
          });
          const updated: Conversation = { ...target, inbox, updatedAt: isoNow() };
          void dbPut('conversations', updated);
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === id ? updated : c)) };
        });
      },
      archiveConversation: (id, archived) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const updated = { ...target, archived };
          persist('conversations', updated);
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === id ? updated : c)) };
        });
      },
      deleteConversation: (id) => {
        setState((prev) => {
          const removed = prev.followUps.filter((f) => f.conversationId === id);
          removed.forEach((f) => void dbDelete('followUps', f.id));
          return {
            ...prev,
            conversations: prev.conversations.filter((c) => c.id !== id),
            followUps: prev.followUps.filter((f) => f.conversationId !== id),
          };
        });
        void dbDelete('conversations', id);
      },
      markConversationRead: (id) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target || target.unread === 0) return prev;
          const updated = { ...target, unread: 0 };
          persist('conversations', updated);
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === id ? updated : c)) };
        });
      },
      appendMessage: (conversationId, message) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === conversationId);
          if (!target) return prev;
          const draft: Conversation = {
            ...target,
            messages: [...target.messages, message],
            updatedAt: message.at,
            category: target.category === 'uncategorized' && message.direction === 'out' ? ('sent' as const) : target.category,
          };
          const updated = { ...draft, inbox: classifyFor(draft, prev.senderRules) };
          persist('conversations', updated);
          let followUps = prev.followUps;
          if (message.direction === 'in') {
            const closed = closeOpenFollowUps(prev.followUps, conversationId, message.at);
            followUps = closed.followUps;
            closed.changed.forEach((f) => persist('followUps', f));
          }
          return {
            ...prev,
            conversations: prev.conversations.map((c) => (c.id === conversationId ? updated : c)),
            followUps,
          };
        });
      },
      updateMessageStatus: (conversationId, messageId, status) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === conversationId);
          if (!target) return prev;
          const updated = {
            ...target,
            messages: target.messages.map((m) => (m.id === messageId ? { ...m, status: mergeMessageStatus(m.status, status) } : m)),
          };
          persist('conversations', updated);
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === conversationId ? updated : c)) };
        });
      },
      startConversation: (phone, name, body, simId) => {
        const contact = s.contacts.find((c) => contactMatchesConversation(c, { phone } as Conversation));
        const now = isoNow();
        const base: Conversation = {
          id: uid('cnv'),
          phone,
          name,
          contactId: contact?.id ?? null,
          category: 'sent',
          archived: false,
          unread: 0,
          createdAt: now,
          updatedAt: now,
          messages: [
            {
              id: uid('msg'),
              direction: 'out',
              body,
              at: now,
              status: 'queued',
              simId,
              campaignId: null,
            },
          ],
        };
        const conversation: Conversation = { ...base, inbox: classifyFor(base) };
        setState((prev) => ({ ...prev, conversations: [conversation, ...prev.conversations] }));
        persist('conversations', conversation);
        return conversation;
      },
      saveCampaign: async (rawCampaign) => {
        const campaign = normalizeCampaign(rawCampaign);
        const stamped = { ...campaign, updatedAt: isoNow() };
        const before = stateRef.current.campaigns.find((c) => c.id === stamped.id) ?? null;
        setState((prev) => {
          const exists = prev.campaigns.some((c) => c.id === stamped.id);
          return {
            ...prev,
            campaigns: exists ? prev.campaigns.map((c) => (c.id === stamped.id ? stamped : c)) : [stamped, ...prev.campaigns],
          };
        });
        try {
          await enqueueWrite(() => dbPut('campaigns', stamped));
        } catch (e) {
          setState((prev) => ({
            ...prev,
            campaigns: before
              ? prev.campaigns.map((c) => (c.id === stamped.id ? before : c))
              : prev.campaigns.filter((c) => c.id !== stamped.id),
          }));
          return {
            ok: false,
            error: `ثبت کمپین ناموفق بود. ${e instanceof Error && e.message ? e.message : 'لطفاً دوباره تلاش کنید.'}`,
          };
        }
        return { ok: true };
      },
      removeCampaign: async (id) => {
        const current = stateRef.current;
        const target = current.campaigns.find((c) => c.id === id);
        // Only drafts can be removed. Approved campaigns keep their history.
        if (!target || target.status !== 'draft') return { ok: false, error: 'فقط پیش‌نویس کمپین قابل حذف است.' };
        const recipients = current.campaignRecipients.filter((r) => r.campaignId === id);
        const attempts = current.sendAttempts.filter((a) => a.campaignId === id);
        const events = current.archiveEvents.filter((e) => e.campaignId === id);
        const previous = {
          campaigns: current.campaigns,
          campaignRecipients: current.campaignRecipients,
          sendAttempts: current.sendAttempts,
          archiveEvents: current.archiveEvents,
        };
        setState((prev) => ({
          ...prev,
          campaigns: prev.campaigns.filter((c) => c.id !== id),
          campaignRecipients: prev.campaignRecipients.filter((r) => r.campaignId !== id),
          sendAttempts: prev.sendAttempts.filter((a) => a.campaignId !== id),
          archiveEvents: prev.archiveEvents.filter((e) => e.campaignId !== id),
        }));
        try {
          // Remove every linked row in one transaction so nothing reappears after reload.
          await enqueueWrite(() =>
            dbPutBatch([
              { store: 'campaigns', deleteId: id },
              ...recipients.map((r) => ({ store: 'campaignRecipients' as const, deleteId: r.id })),
              ...attempts.map((a) => ({ store: 'sendAttempts' as const, deleteId: a.id })),
              ...events.map((e) => ({ store: 'archiveEvents' as const, deleteId: e.id })),
            ]),
          );
        } catch (e) {
          setState((prev) => ({ ...prev, ...previous }));
          return {
            ok: false,
            error: `حذف کمپین ناموفق بود. ${e instanceof Error && e.message ? e.message : 'لطفاً دوباره تلاش کنید.'}`,
          };
        }
        return { ok: true };
      },
      saveOccasion: (occasion) => {
        setState((prev) => ({
          ...prev,
          occasions: prev.occasions.some((o) => o.id === occasion.id)
            ? prev.occasions.map((o) => (o.id === occasion.id ? occasion : o))
            : [occasion, ...prev.occasions],
        }));
        persist('occasions', occasion);
      },
      deleteOccasion: (id) => {
        setState((prev) => ({ ...prev, occasions: prev.occasions.filter((o) => o.id !== id) }));
        void dbDelete('occasions', id);
      },
      recordOccasionSends: (records) => {
        if (records.length === 0) return;
        setState((prev) => ({ ...prev, sends: [...records, ...prev.sends].slice(0, 500) }));
        records.forEach((r) => persist('sends', r));
      },
      saveFollowUp: (args) => {
        const current = stateRef.current;
        if (!canProcessPlusQueue(current.settings)) {
          return { ok: false, error: 'اشتراک پلاس فعال نیست؛ یادآوری جدید ثبت نمی‌شود.' };
        }
        if (!args.text.trim()) return { ok: false, error: 'متن پیگیری را بنویسید.' };
        const due = new Date(args.dueAt);
        if (Number.isNaN(due.getTime())) return { ok: false, error: 'زمان یادآوری معتبر نیست.' };
        const existing = findOpenFollowUp(current.followUps, args.conversationId);
        const followUp = buildFollowUp({
          existing,
          conversationId: args.conversationId,
          contactId: args.contactId,
          phone: args.phone,
          name: args.name,
          text: args.text,
          dueAt: due.toISOString(),
        });
        setState((prev) => ({
          ...prev,
          followUps: prev.followUps.some((f) => f.id === followUp.id)
            ? prev.followUps.map((f) => (f.id === followUp.id ? followUp : f))
            : [followUp, ...prev.followUps],
        }));
        persist('followUps', followUp);
        return { ok: true, followUp };
      },
      completeFollowUp: (id) => {
        const target = stateRef.current.followUps.find((f) => f.id === id);
        if (!target) return { ok: false, error: 'پیگیری پیدا نشد.' };
        if (target.status === 'done') return { ok: true };
        const at = isoNow();
        const updated: FollowUp = {
          ...target,
          status: 'done',
          completedAt: at,
          updatedAt: at,
        };
        setState((prev) => ({ ...prev, followUps: prev.followUps.map((f) => (f.id === id ? updated : f)) }));
        persist('followUps', updated);
        return { ok: true };
      },
      deleteFollowUp: (id) => {
        const exists = stateRef.current.followUps.some((f) => f.id === id);
        if (!exists) return { ok: false, error: 'پیگیری پیدا نشد.' };
        setState((prev) => ({ ...prev, followUps: prev.followUps.filter((f) => f.id !== id) }));
        void dbDelete('followUps', id);
        return { ok: true };
      },
      sendFollowUp: async (id, simId) => {
        const current = stateRef.current;
        if (!canProcessPlusQueue(current.settings)) {
          return { ok: false, error: 'اشتراک پلاس فعال نیست؛ ارسال پیگیری متوقف است.' };
        }
        const target = current.followUps.find((f) => f.id === id && f.status === 'open');
        if (!target) return { ok: false, error: 'پیگیری باز پیدا نشد.' };
        if (followUpBusyRef.current.has(id)) return { ok: false, error: 'این پیگیری در حال ارسال است.' };
        followUpBusyRef.current.add(id);
        const msgId = uid('msg');
        try {
          const result = await sendPersonalSms({
            simId,
            phone: target.phone,
            body: target.text,
            attemptId: msgId,
            messageId: msgId,
          });
          if (!result.ok) return result;
          const at = isoNow();
          setState((prev) => {
            const row = prev.followUps.find((f) => f.id === id);
            if (!row) return prev;
            const completed: FollowUp = {
              ...row,
              status: 'done',
              lastSentAt: at,
              completedAt: at,
              updatedAt: at,
            };
            persist('followUps', completed);
            let conversations = prev.conversations;
            const conv = prev.conversations.find((c) => c.id === row.conversationId);
            if (conv) {
              const updatedConv: Conversation = {
                ...conv,
                messages: [
                  ...conv.messages,
                  {
                    id: msgId,
                    attemptId: msgId,
                    direction: 'out',
                    body: row.text,
                    at,
                    status: 'submitted',
                    simId,
                    campaignId: null,
                  },
                ],
                updatedAt: at,
              };
              persist('conversations', updatedConv);
              conversations = prev.conversations.map((c) => (c.id === conv.id ? updatedConv : c));
            }
            return {
              ...prev,
              followUps: prev.followUps.map((f) => (f.id === id ? completed : f)),
              conversations,
            };
          });
          return { ok: true };
        } finally {
          followUpBusyRef.current.delete(id);
        }
      },
      createSendSchedule: (input) => {
        const current = stateRef.current;
        if (!canProcessPlusQueue(current.settings)) {
          return { ok: false, error: 'اشتراک پلاس فعال نیست؛ زمان‌بندی جدید ثبت نمی‌شود.' };
        }
        const created = createSendScheduleLib(input);
        if (!created) return { ok: false, error: 'اطلاعات زمان‌بندی کامل یا معتبر نیست.' };
        const { schedule, job } = created;
        if (job.status === 'missed') {
          return { ok: false, error: 'زمان انتخاب‌شده گذشته است؛ یک زمان آینده انتخاب کنید.' };
        }
        if (current.sendJobs.some((j) => j.id === job.id)) {
          return { ok: false, error: 'این نوبت قبلاً ثبت شده است.' };
        }
        const eligibility = evaluateJobEligibility({
          phone: job.phone,
          contactId: job.contactId,
          contacts: current.contacts,
          suppressions: current.suppression,
          requireConsent: true,
        });
        if (!eligibility.ok) return { ok: false, error: eligibility.reason };
        setState((prev) => ({
          ...prev,
          sendSchedules: [schedule, ...prev.sendSchedules],
          sendJobs: [job, ...prev.sendJobs],
        }));
        persist('sendSchedules', schedule);
        persist('sendJobs', job);
        return { ok: true, schedule, job };
      },
      cancelSendSchedule: (id) => {
        const current = stateRef.current;
        const schedule = current.sendSchedules.find((s) => s.id === id);
        if (!schedule) return { ok: false, error: 'زمان‌بندی پیدا نشد.' };
        const now = new Date();
        const updated = cancelSendScheduleLib(schedule, now);
        const cancelledJobs = current.sendJobs
          .filter((j) => j.sourceId === id && ['pending', 'queued', 'missed'].includes(j.status))
          .map((j) => cancelSendJobLib(j, now))
          .filter((j): j is SendJob => j !== null);
        const cancelledMap = new Map(cancelledJobs.map((j) => [j.id, j]));
        setState((prev) => ({
          ...prev,
          sendSchedules: prev.sendSchedules.map((s) => (s.id === id ? updated : s)),
          sendJobs: prev.sendJobs.map((j) => cancelledMap.get(j.id) ?? j),
        }));
        persist('sendSchedules', updated);
        cancelledJobs.forEach((j) => persist('sendJobs', j));
        return { ok: true };
      },
      confirmMissedSendJob: (id) => {
        const current = stateRef.current;
        if (!canProcessPlusQueue(current.settings)) {
          return { ok: false, error: 'اشتراک پلاس فعال نیست؛ نوبت ازدست‌رفته در صف قرار نمی‌گیرد.' };
        }
        const job = current.sendJobs.find((j) => j.id === id);
        if (!job || job.status !== 'missed') {
          return { ok: false, error: 'فقط نوبت ازدست‌رفته قابل تأیید و قرار گرفتن در صف است.' };
        }
        const updated = requeueSendJob(job, new Date());
        quotaSkipRef.current.delete(job.id);
        setState((prev) => ({ ...prev, sendJobs: prev.sendJobs.map((j) => (j.id === id ? updated : j)) }));
        persist('sendJobs', updated);
        return { ok: true };
      },
      retrySendJob: (id) => {
        const current = stateRef.current;
        if (!canProcessPlusQueue(current.settings)) {
          return { ok: false, error: 'اشتراک پلاس فعال نیست؛ تلاش دوباره در صف قرار نمی‌گیرد.' };
        }
        const job = current.sendJobs.find((j) => j.id === id);
        if (!job || !canManuallyRequeue(job)) {
          return { ok: false, error: 'این نوبت قابل تلاش دوباره نیست.' };
        }
        const updated = requeueSendJob(job, new Date());
        quotaSkipRef.current.delete(job.id);
        setState((prev) => ({ ...prev, sendJobs: prev.sendJobs.map((j) => (j.id === id ? updated : j)) }));
        persist('sendJobs', updated);
        return { ok: true };
      },
      requeueMissedSendJobs: () => {
        const current = stateRef.current;
        if (!canProcessPlusQueue(current.settings)) {
          return { ok: false, error: 'اشتراک پلاس فعال نیست؛ نوبت‌های عقب‌افتاده در صف قرار نمی‌گیرند.' };
        }
        const missed = getMissedSendJobs(current.sendJobs);
        if (missed.length === 0) return { ok: false, error: 'نوبت عقب‌افتاده‌ای وجود ندارد.' };
        const result = requeueMissedSendJobsLib(current.sendJobs, new Date());
        result.requeued.forEach((job) => {
          quotaSkipRef.current.delete(job.id);
          persist('sendJobs', job);
        });
        setState((prev) => ({ ...prev, sendJobs: result.jobs }));
        return { ok: true };
      },
      cancelSendJob: (id) => {
        const current = stateRef.current;
        const job = current.sendJobs.find((j) => j.id === id);
        if (!job) return { ok: false, error: 'نوبت پیدا نشد.' };
        const updated = cancelSendJobLib(job, new Date());
        if (!updated) return { ok: false, error: 'این نوبت دیگر قابل لغو نیست.' };
        setState((prev) => ({ ...prev, sendJobs: prev.sendJobs.map((j) => (j.id === id ? updated : j)) }));
        persist('sendJobs', updated);
        return { ok: true };
      },
      setCampaignQueue: (id, action) => {
        setState((prev) => {
          const campaign = prev.campaigns.find((c) => c.id === id);
          if (!campaign) return prev;
          const now = isoNow();
          let updated: Campaign = campaign;
          let recipients = prev.campaignRecipients;
          if (action === 'start' || action === 'resume') {
            updated = {
              ...campaign,
              status: 'running',
              queueState: 'running',
              startedAt: campaign.startedAt ?? now,
              updatedAt: now,
              events: [
                ...campaign.events,
                {
                  id: uid('ev'),
                  at: now,
                  type: action === 'start' ? 'started' : 'resumed',
                  message: action === 'start' ? 'اجرای کمپین آغاز شد.' : 'اجرا از سر گرفته شد.',
                },
              ],
            };
            const changed = recipients
              .filter((r) => r.campaignId === id && r.queueState === 'PAUSED')
              .map((r) => ({ ...r, queueState: 'QUEUED' as const, updatedAt: now }));
            if (changed.length > 0) {
              void dbPutMany('campaignRecipients', changed);
              const map = new Map(changed.map((r) => [r.id, r]));
              recipients = recipients.map((r) => map.get(r.id) ?? r);
            }
          } else if (action === 'pause') {
            updated = {
              ...campaign,
              status: 'paused',
              queueState: 'paused',
              updatedAt: now,
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'paused', message: 'اجرا توسط کاربر متوقف شد.' }],
            };
            const changed = recipients
              .filter((r) => r.campaignId === id && r.queueState === 'QUEUED')
              .map((r) => ({ ...r, queueState: 'PAUSED' as const, updatedAt: now }));
            if (changed.length > 0) {
              void dbPutMany('campaignRecipients', changed);
              const map = new Map(changed.map((r) => [r.id, r]));
              recipients = recipients.map((r) => map.get(r.id) ?? r);
            }
          } else {
            updated = {
              ...campaign,
              status: 'cancelled',
              queueState: 'cancelled',
              updatedAt: now,
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'cancelled', message: 'کمپین توسط کاربر لغو شد.' }],
            };
            const changed = recipients
              .filter(
                (r) =>
                  r.campaignId === id &&
                  ['QUEUED', 'PAUSED', 'RETRY_WAIT'].includes(r.queueState),
              )
              .map((r) => ({ ...r, queueState: 'CANCELLED' as const, updatedAt: now, finishedAt: now }));
            if (changed.length > 0) {
              void dbPutMany('campaignRecipients', changed);
              const map = new Map(changed.map((r) => [r.id, r]));
              recipients = recipients.map((r) => map.get(r.id) ?? r);
            }
          }
          persist('campaigns', updated);
          return {
            ...prev,
            campaigns: prev.campaigns.map((c) => (c.id === id ? updated : c)),
            campaignRecipients: recipients,
          };
        });
        if (action === 'cancel' && stateRef.current.campaigns.some((c) => c.id === id)) {
          notifyWebhook('campaign.cancelled', id, { campaignId: id, status: 'cancelled' });
        }
      },
      retryRecipient: (recipientIdToRetry) => {
        const recipient = s.campaignRecipients.find((r) => r.id === recipientIdToRetry);
        if (!recipient) return { ok: false, error: 'مخاطب پیدا نشد.' };
        if (recipient.submissionState === 'SUBMISSION_UNKNOWN' || recipient.deliveryState === 'DELIVERY_UNKNOWN') {
          return { ok: false, error: 'نتیجه این ارسال نامشخص است. ارسال دوباره باید پس از بررسی و تأیید صریح شما انجام شود.' };
        }
        if (recipient.submissionState !== 'SEND_FAILED') {
          return { ok: false, error: 'فقط ارسال‌های ناموفق قطعی قابل تلاش دوباره هستند.' };
        }
        const campaign = s.campaigns.find((c) => c.id === recipient.campaignId);
        if (!campaign) return { ok: false, error: 'کمپین پیدا نشد.' };
        const suppression = s.suppression.some((x) => x.phoneNormalized === recipient.phoneNormalized);
        const contact = s.contacts.find((c) => c.id === recipient.contactId || normalizePhone(c.phone) === recipient.phoneNormalized);
        if (suppression || contact?.unsubscribed) return { ok: false, error: 'مخاطب در فهرست عدم ارسال است.' };
        if (campaign.audience.requireConsent && contact && contact.consent !== 'granted') {
          return { ok: false, error: 'رضایت تبلیغاتی معتبر نیست.' };
        }
        const now = isoNow();
        const updatedRecipient: CampaignRecipient = {
          ...recipient,
          queueState: 'QUEUED',
          submissionState: 'NOT_SUBMITTED',
          deliveryState: 'NOT_REQUESTED',
          currentAttemptId: null,
          lastError: null,
          finishedAt: null,
          updatedAt: now,
        };
        const updatedCampaign: Campaign = {
          ...campaign,
          status: 'running',
          queueState: 'running',
          startedAt: campaign.startedAt ?? now,
          updatedAt: now,
          stats: { ...campaign.stats, failed: Math.max(0, campaign.stats.failed - 1) },
          events: [
            ...campaign.events,
            { id: uid('ev'), at: now, type: 'resumed', message: `تلاش دوباره دستی برای شماره ردیف ${recipient.rowNumber ?? '—'} ثبت شد.` },
          ],
        };
        const archiveUpdates = s.archiveEvents
          .filter((e) => e.recipientId === recipient.id && e.resolutionStatus === 'OPEN' && e.type === 'SEND_FAILED')
          .map((e) => ({
            ...e,
            resolutionStatus: 'RETRIED' as const,
            retryHistory: [...e.retryHistory, { at: now, attemptId: 'pending', note: 'تلاش دوباره دستی توسط کاربر' }],
          }));
        setState((prev) => ({
          ...prev,
          campaignRecipients: prev.campaignRecipients.map((r) => (r.id === recipient.id ? updatedRecipient : r)),
          campaigns: prev.campaigns.map((c) => (c.id === campaign.id ? updatedCampaign : c)),
          archiveEvents: prev.archiveEvents.map((e) => archiveUpdates.find((u) => u.id === e.id) ?? e),
        }));
        persist('campaignRecipients', updatedRecipient);
        persist('campaigns', updatedCampaign);
        if (archiveUpdates.length > 0) void dbPutMany('archiveEvents', archiveUpdates);
        return { ok: true };
      },
      resolveArchiveEvent: (id, resolution) => {
        setState((prev) => {
          const target = prev.archiveEvents.find((e) => e.id === id);
          if (!target) return prev;
          const updated = { ...target, resolutionStatus: resolution };
          persist('archiveEvents', updated);
          return { ...prev, archiveEvents: prev.archiveEvents.map((e) => (e.id === id ? updated : e)) };
        });
      },
      addSuppression: (phone, reason) => {
        const normalized = normalizePhone(phone);
        if (!normalized || s.suppression.some((e) => e.phoneNormalized === normalized)) return;
        const entry: SuppressionEntry = {
          id: uid('sup'),
          phoneNormalized: normalized,
          reason: reason.trim() || 'افزودن دستی به فهرست عدم ارسال',
          source: 'manual',
          sourceCampaignId: null,
          createdAt: isoNow(),
        };
        setState((prev) => ({ ...prev, suppression: [entry, ...prev.suppression] }));
        persist('suppression', entry);
      },
      removeSuppression: (id) => {
        setState((prev) => ({ ...prev, suppression: prev.suppression.filter((e) => e.id !== id) }));
        void dbDelete('suppression', id);
      },
      selectSim: (id) => {
        setState((prev) => {
          const nextSims = prev.sims.map((sim) => {
            const updated = { ...sim, selected: sim.id === id };
            persist('sims', updated);
            return updated;
          });
          return { ...prev, settings: { ...prev.settings, defaultSimId: id }, sims: nextSims };
        });
        void writeSettingsPatch({ defaultSimId: id }).catch(() => undefined);
      },
      updateSim: (sim) => {
        setState((prev) => ({ ...prev, sims: prev.sims.map((x) => (x.id === sim.id ? sim : x)) }));
        persist('sims', sim);
      },
      syncSims: async () => {
        try {
          const devices = await getDeviceSims();
          const next = devices.map((d) => deviceSimToSim(d, stateRef.current.sims));
          const preferredId =
            next.find((x) => x.id === stateRef.current.settings.defaultSimId)?.id ??
            next.find((x) => x.selected)?.id ??
            next[0]?.id;
          const normalized = next.map((x) => ({ ...x, selected: x.id === preferredId }));
          setState((prev) => ({
            ...prev,
            sims: normalized,
            settings: {
              ...prev.settings,
              defaultSimId: preferredId ?? prev.settings.defaultSimId,
            },
          }));
          normalized.forEach((x) => void dbPut('sims', x));
          if (preferredId && preferredId !== stateRef.current.settings.defaultSimId) {
            void writeSettingsPatch({ defaultSimId: preferredId }).catch(() => undefined);
          }
          return { ok: true, count: normalized.length };
        } catch (e) {
          return { ok: false, count: 0, error: e instanceof Error ? e.message : 'خواندن سیم‌کارت‌ها ناموفق بود.' };
        }
      },
      sendMessage: async ({ simId, phone, body, attemptId, messageId }) =>
        sendPersonalSms({ simId, phone, body, attemptId, messageId }),
      importIncoming: (list) => {
        if (list.length === 0) return { added: 0, optOuts: [] };
        const current = stateRef.current;
        let contactsAfter = current.contacts;
        let suppressionAfter = current.suppression;
        const changedContacts: Contact[] = [];
        const addedSuppressions: SuppressionEntry[] = [];
        const optOuts: OptOutUndoInfo[] = [];
        list.forEach((row) => {
          const sender = normalizeSenderAddress(row.phoneNumber);
          if (!sender || !row.body) return;
          const plan = planOptOut({
            sender: sender.phone,
            text: row.body,
            contacts: contactsAfter,
            suppression: suppressionAfter,
            now: new Date(row.date || Date.now()),
          });
          if (!plan || !plan.changed) return;
          if (plan.changedContact) {
            const changed = plan.changedContact;
            contactsAfter = contactsAfter.map((c) => (c.id === changed.id ? changed : c));
            changedContacts.push(changed);
          }
          if (plan.addedSuppression) {
            suppressionAfter = [plan.addedSuppression, ...suppressionAfter];
            addedSuppressions.push(plan.addedSuppression);
          }
          optOuts.push(plan.undo);
        });
        let added = 0;
        setState((prev) => {
          const conversations = [...prev.conversations];
          const rules = prev.senderRules;
          const touchedConversationIds = new Set<string>();
          list.forEach((row) => {
            const sender = normalizeSenderAddress(row.phoneNumber);
            if (!sender || !row.body) return;
            const phone = sender.phone;
            const senderDisplayName = sender.displayName;
            const key = senderKey(phone);
            const at = new Date(row.date || Date.now()).toISOString();
            const existingIndex = conversations.findIndex((c) => senderKey(c.phone) === key);
            const message = {
              id: uid('msg'),
              direction: 'in' as const,
              body: row.body,
              at,
              status: 'received' as const,
              simId: null,
              campaignId: null,
            };
            const contact = prev.contacts.find((c) => contactMatchesConversation(c, { phone } as Conversation)) ?? null;
            if (existingIndex === -1) {
              const base: Conversation = {
                id: uid('cnv'),
                phone,
                name: contact ? `${contact.firstName} ${contact.lastName}`.trim() : senderDisplayName ?? phone,
                senderDisplayName,
                contactId: contact?.id ?? null,
                category: 'uncategorized',
                archived: false,
                unread: 1,
                createdAt: at,
                updatedAt: at,
                messages: [message],
              };
              const conversation: Conversation = {
                ...base,
                inbox: classifyConversation(base, contact ? [contact] : [], rules),
              };
              conversations.unshift(conversation);
              touchedConversationIds.add(conversation.id);
              added += 1;
              return;
            }
            const conv = conversations[existingIndex];
            if (conv.messages.some((m) => m.at === at && m.body === row.body)) return;
            const draft: Conversation = {
              ...conv,
              senderDisplayName: conv.senderDisplayName ?? senderDisplayName,
              messages: [...conv.messages, message].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
              unread: conv.unread + 1,
              updatedAt: at,
            };
            conversations[existingIndex] = {
              ...draft,
              inbox: classifyConversation(draft, contact ? [contact] : [], rules),
            };
            touchedConversationIds.add(conv.id);
            added += 1;
          });
          let followUps = prev.followUps;
          const changedFollowUps: FollowUp[] = [];
          const arrivedAt = isoNow();
          touchedConversationIds.forEach((conversationId) => {
            const closed = closeOpenFollowUps(followUps, conversationId, arrivedAt);
            followUps = closed.followUps;
            changedFollowUps.push(...closed.changed);
          });
          changedFollowUps.forEach((f) => void dbPut('followUps', f));
          if (added > 0) void dbPutMany('conversations', conversations);
          return { ...prev, conversations, followUps, contacts: contactsAfter, suppression: suppressionAfter };
        });
        changedContacts.forEach((contact) => persist('contacts', contact));
        addedSuppressions.forEach((entry) => persist('suppression', entry));
        return { added, optOuts };
      },
      undoOptOut: (undo) => {
        const current = stateRef.current;
        const result = applyOptOutUndo({
          contacts: current.contacts,
          suppression: current.suppression,
          undo,
        });
        if (!result.changedContact && !result.removedSuppressionId) {
          return { ok: false, error: 'این لغو عضویت دیگر قابل بازگرداندن نیست.' };
        }
        setState((prev) => ({ ...prev, contacts: result.contacts, suppression: result.suppression }));
        if (result.changedContact) persist('contacts', result.changedContact);
        if (result.removedSuppressionId) {
          const removedId = result.removedSuppressionId;
          void enqueueWrite(() => dbDelete('suppression', removedId)).catch(() => undefined);
        }
        log({
          area: 'contacts',
          action: 'بازگرداندن لغو عضویت',
          detail: `لغو عضویت شماره ${undo.phone} بازگردانده شد.`,
        });
        return { ok: true };
      },
      updateSettings: (patch) => {
        setState((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
        void writeSettingsPatch(patch).catch(() => undefined);
      },
      exportBackup: () =>
        JSON.stringify(
          {
            app: 'YARMAK',
            version: DB_VERSION,
            exportedAt: isoNow(),
            data: {
              contacts: s.contacts,
              groups: s.groups,
              conversations: s.conversations,
              campaigns: s.campaigns,
              sims: s.sims,
              policies: s.policies,
              occasions: s.occasions,
              sends: s.sends,
              settings: s.settings,
              audit: s.audit,
              campaignRecipients: s.campaignRecipients,
              sendAttempts: s.sendAttempts,
              archiveEvents: s.archiveEvents,
              suppression: s.suppression,
              senderRules: s.senderRules,
              quotaLedger: s.quotaLedger,
              sendJobs: s.sendJobs,
              sendJobAttempts: s.sendJobAttempts,
              sendSchedules: s.sendSchedules,
              followUps: s.followUps,
            },
          },
          null,
          2,
        ),
      importBackup: async (json) => {
        // Validate the whole file first so a bad backup never touches the current data.
        const backup = validateBackup(json);
        const data = backup.data as Partial<DbShape>;
        const contacts = (data.contacts ?? []).map((contact) => normalizeContact(contact));
        const rawConversations = data.conversations ?? [];
        const senderRules = migrateSenderRules(rawConversations, data.senderRules ?? []).rules;
        const conversations = migrateConversations(rawConversations, contacts, senderRules).conversations;
        // A backup file cannot remove or replace the lock that is set on this device.
        const settings: AppSettings = mergeRestoredSettings(makeDefaultSettings(), backup.settings, {
          appLockEnabled: s.settings.appLockEnabled,
          appLockPinHash: s.settings.appLockPinHash,
          appLockSalt: s.settings.appLockSalt,
        });
        const now = new Date();
        const reconciledJobs = reconcileSendJobs({
          jobs: data.sendJobs ?? [],
          attempts: data.sendJobAttempts ?? [],
          schedules: data.sendSchedules ?? [],
          now,
          canProcess: canProcessPlusQueue(settings, now),
        });
        const restoredAt = isoNow();
        // Subscription ids and slots belong to the old device. Force a fresh device sync after restore.
        const restoredSims: Sim[] = (data.sims ?? []).map((rawSim) => {
          const sim = normalizeSim(rawSim);
          return {
            ...sim,
            connection: 'inactive',
            lastStatus: 'نیازمند شناسایی مجدد پس از بازیابی',
            lastStatusAt: restoredAt,
            check: { level: 'declared', detectedAt: null, deviceId: null, subscriptionId: null },
          };
        });
        const next: AppState = {
          contacts,
          groups: data.groups ?? [],
          conversations,
          campaigns: (data.campaigns ?? []).map(normalizeCampaign),
          sims: restoredSims,
          policies: RULES,
          occasions: data.occasions ?? [],
          sends: data.sends ?? [],
          settings,
          audit: data.audit ?? [],
          campaignRecipients: data.campaignRecipients ?? [],
          sendAttempts: data.sendAttempts ?? [],
          archiveEvents: data.archiveEvents ?? [],
          suppression: data.suppression ?? [],
          senderRules,
          quotaLedger: data.quotaLedger ?? [],
          sendJobs: reconciledJobs.jobs,
          sendJobAttempts: reconciledJobs.attempts,
          sendSchedules: data.sendSchedules ?? [],
          followUps: data.followUps ?? [],
        };
        await enqueueWrite(() => replaceAll(next));
        setState(next);
        notifySettingsChanged();
      },
      deleteAllData: async () => {
        const next = makeInitial();
        await enqueueWrite(async () => {
          await wipeAll();
          await dbPut('settings', next.settings);
        });
        setState(next);
        notifySettingsChanged();
      },
      reload: bootstrap,
    };
  }, [state, ready, error, log, persist, writeSettingsPatch, enqueueWrite, notifySettingsChanged, bootstrap, sendPersonalSms]);

  // Live incoming SMS: drain the native shared queue and feed the existing import path.
  const importIncomingRef = useRef(value.importIncoming);
  importIncomingRef.current = value.importIncoming;
  const inboxDrainRef = useRef(false);
  useEffect(() => {
    if (!ready || !isNativeApp()) return;
    let cancelled = false;
    const drain = async () => {
      if (inboxDrainRef.current) return;
      inboxDrainRef.current = true;
      try {
        const raw = await drainPendingDeviceSms();
        if (cancelled || raw.length === 0) return;
        const fresh = filterNewInboxMessages(
          mapDeviceInboxMessages(raw),
          stateRef.current.conversations,
        );
        if (fresh.length === 0) return;
        const result = importIncomingRef.current(fresh);
        window.dispatchEvent(new CustomEvent('kandook:inbox-updated', { detail: result }));
      } catch {
        // Draining is best-effort; the next open or inbox sync retries.
      } finally {
        inboxDrainRef.current = false;
      }
    };
    void drain();
    const off = onSmsReceived(() => {
      void drain();
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [ready]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
