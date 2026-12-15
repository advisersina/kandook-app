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
  InboxBucket,
  InboxMeta,
  Occasion,
  OccasionSend,
  PolicyRule,
  QuotaLedgerEntry,
  SenderRule,
  SendAttempt,
  Sim,
  SuppressionEntry,
} from '../lib/types';
import { dbDelete, dbPut, dbPutMany, loadAll, replaceAll, wipeAll } from '../lib/db';
import { isoNow, normalizePhone, smsEstimate, uid } from '../lib/format';
import { dayKey } from '../lib/jalali';
import { isWithinSendWindow, OPERATOR_RULES as RULES } from '../lib/operatorRules';
import { campaignScheduleDate, findPolicy } from '../lib/campaign';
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
  senderKey,
} from '../lib/inboxClassifier';
import {
  getDeviceSims,
  isNativeApp,
  onSmsDelivered,
  onSmsFailed,
  onSmsPartDelivered,
  onSmsPartSent,
  operatorFromCarrier,
  sendSms,
  type DeviceSim,
  type DeviceSms,
} from '../services/smsGateway';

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
}

interface SendResult {
  ok: boolean;
  error?: string;
}

interface AppContextValue extends AppState {
  ready: boolean;
  error: string | null;
  saveContact: (contact: Contact) => void;
  deleteContacts: (ids: string[]) => void;
  saveGroup: (group: ContactGroup) => void;
  deleteGroup: (id: string) => void;
  importContacts: (list: Contact[]) => void;
  inboxOf: (conversation: Conversation) => InboxMeta;
  setConversationCategory: (id: string, category: Conversation['category']) => void;
  setConversationBucket: (id: string, bucket: InboxBucket) => void;
  setConversationPriority: (id: string, priority: boolean) => void;
  archiveConversation: (id: string, archived: boolean) => void;
  deleteConversation: (id: string) => void;
  markConversationRead: (id: string) => void;
  appendMessage: (conversationId: string, message: Conversation['messages'][number]) => void;
  updateMessageStatus: (conversationId: string, messageId: string, status: Conversation['messages'][number]['status']) => void;
  startConversation: (phone: string, name: string, body: string, simId: string | null) => Conversation;
  saveCampaign: (campaign: Campaign) => void;
  removeCampaign: (id: string) => void;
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
  sendMessage: (args: { simId: string | null; phone: string; body: string }) => Promise<SendResult>;
  importIncoming: (list: DeviceSms[]) => number;
  updateSettings: (patch: Partial<AppSettings>) => void;
  log: (entry: Omit<AuditEntry, 'id' | 'at'>) => void;
  exportBackup: () => string;
  importBackup: (json: string) => Promise<void>;
  resetAll: () => Promise<void>;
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
});

function normalizeContact(c: Contact): Contact {
  const groupIds = [...new Set([...(c.groupId ? [c.groupId] : []), ...(c.groupIds ?? [])])];
  return {
    ...c,
    groupIds,
    tags: [...new Set((c.tags ?? []).map((t) => t.trim()).filter(Boolean))],
    favorite: Boolean(c.favorite),
    customFields: c.customFields ?? [],
  };
}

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
  const previous =
    existing.find((s) => s.check.subscriptionId === device.subscriptionId) ??
    existing.find((s) => s.slot === device.slotIndex + 1);
  const operator = operatorFromCarrier(device.carrierName);
  return {
    id: previous?.id ?? `sim_${device.subscriptionId}`,
    slot: device.slotIndex + 1,
    operator: operator === 'سایر' ? (previous?.operator ?? 'همراه اول') : operator,
    lineType: previous?.lineType ?? 'دائمی',
    label: device.displayName || device.carrierName || `سیم ${device.slotIndex + 1}`,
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
  const personalQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  const persist = useCallback(<T extends { id: string }>(store: keyof DbShape, value: T) => {
    void dbPut(store as never, value);
  }, []);

  const writeSettings = useCallback((settings: AppSettings) => {
    void dbPut('settings', settings);
  }, []);

  const log = useCallback((entry: Omit<AuditEntry, 'id' | 'at'>) => {
    const full: AuditEntry = { ...entry, id: uid('aud'), at: isoNow() };
    setState((s) => ({ ...s, audit: [full, ...s.audit].slice(0, 200) }));
    void dbPut('audit', full);
  }, []);

  const bootstrap = useCallback(async () => {
    setError(null);
    try {
      const data = await loadAll();
      const contacts = (data.contacts ?? []).map(normalizeContact);
      let groups = data.groups ?? [];
      if (!data.settings && contacts.length === 0 && groups.length === 0) {
        // First-run defaults for MAKDAN. Existing installs and deliberately emptied group lists are untouched.
        groups = [
          { id: 'grp_customers', name: 'مشتریان', description: 'مشتریان فعلی', color: '#004D40' },
          { id: 'grp_family', name: 'خانواده', description: 'اعضای خانواده', color: '#167A68' },
          { id: 'grp_friends', name: 'دوستان', description: 'دوستان', color: '#D4AF37' },
          { id: 'grp_colleagues', name: 'همکاران', description: 'همکاران کاری', color: '#1B5E8A' },
          { id: 'grp_vip', name: 'VIP', description: 'مخاطبان ویژه', color: '#8A6B2C' },
          { id: 'grp_advertising', name: 'مخاطبان تبلیغاتی', description: 'فهرست تبلیغاتی با رضایت', color: '#9A6512' },
        ];
        void dbPutMany('groups', groups);
      }
      const senderRules = data.senderRules ?? [];
      const conversations = (data.conversations ?? []).map((conv) => {
        if (conv.inbox && conv.inbox.signals.length > 0 && conv.inbox.signals[0] !== 'placeholder') return conv;
        const contact = contacts.find((c) => contactMatchesConversation(c, conv)) ?? null;
        return { ...conv, inbox: classifyConversation(conv, contact ? [contact] : [], senderRules) };
      });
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

      const next: AppState = {
        contacts,
        groups,
        conversations,
        campaigns: reconciledCampaigns,
        sims,
        policies: RULES,
        occasions: data.occasions ?? [],
        sends: data.sends ?? [],
        settings: data.settings ?? makeDefaultSettings(),
        audit: data.audit ?? [],
        campaignRecipients: recipients,
        sendAttempts: attempts,
        archiveEvents,
        suppression: data.suppression ?? [],
        senderRules,
        quotaLedger: data.quotaLedger ?? [],
      };
      if (!data.settings) void dbPut('settings', next.settings);
      // Silent, non-destructive metadata fill for upgraded v2 data.
      const convNeedsSave = (data.conversations ?? []).filter(
        (c, i) => JSON.stringify(c) !== JSON.stringify(next.conversations[i]),
      );
      if (convNeedsSave.length > 0) void dbPutMany('conversations', next.conversations);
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
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            status: 'completed',
            queueState: 'completed',
            updatedAt: isoNow(),
            stats: {
              total: summary.total,
              eligible: summary.eligible,
              sent: summary.sent,
              delivered: summary.delivered,
              failed: summary.failed,
            },
            events: [...cur.events, { id: uid('ev'), at: isoNow(), type: 'completed', message: 'همه مخاطبان صف تعیین تکلیف شدند.' }],
          }));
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
  }, []);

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

    // Legacy personal-message events (no attempt id).
    const markConversationStatus = (phone: string, status: 'delivered' | 'failed') => {
      const normalized = normalizePhone(phone);
      if (!normalized) return;
      setState((prev) => {
        let changed = false;
        const conversations = prev.conversations.map((conv) => {
          if (conv.phone !== normalized) return conv;
          let touched = false;
          const messages = conv.messages.map((m) => {
            if (m.direction === 'out' && m.status === 'submitted') {
              touched = true;
              return { ...m, status };
            }
            return m;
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

    const offLegacyDelivered = onSmsDelivered((data) => {
      if (!data.attemptId) markConversationStatus(data.phoneNumber, 'delivered');
    });
    const offLegacyFailed = onSmsFailed((data) => {
      if (!data.attemptId) markConversationStatus(data.phoneNumber, 'failed');
    });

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
      saveContact: (rawContact) => {
        const contact = normalizeContact(rawContact);
        setState((prev) => {
          const exists = prev.contacts.some((c) => c.id === contact.id);
          return {
            ...prev,
            contacts: exists ? prev.contacts.map((c) => (c.id === contact.id ? contact : c)) : [contact, ...prev.contacts],
          };
        });
        persist('contacts', contact);
        syncContactSuppression(contact);
      },
      deleteContacts: (ids) => {
        setState((prev) => ({ ...prev, contacts: prev.contacts.filter((c) => !ids.includes(c.id)) }));
        ids.forEach((id) => void dbDelete('contacts', id));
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
      setConversationCategory: (id, category) => {
        // Legacy action kept for old backups/pages. New UI uses the three-bucket inbox.
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const updated = { ...target, category, updatedAt: isoNow() };
          persist('conversations', updated);
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === id ? updated : c)) };
        });
      },
      setConversationBucket: (id, bucket) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const key = senderKey(target.phone);
          const ruleId = `rule:${key.replace(/[^a-zA-Z0-9]/g, '_')}`;
          const rule: SenderRule = { id: ruleId, senderKey: key, bucket, createdAt: isoNow() };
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
        setState((prev) => ({ ...prev, conversations: prev.conversations.filter((c) => c.id !== id) }));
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
          return { ...prev, conversations: prev.conversations.map((c) => (c.id === conversationId ? updated : c)) };
        });
      },
      updateMessageStatus: (conversationId, messageId, status) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === conversationId);
          if (!target) return prev;
          const updated = {
            ...target,
            messages: target.messages.map((m) => (m.id === messageId ? { ...m, status } : m)),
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
      saveCampaign: (rawCampaign) => {
        const campaign = normalizeCampaign(rawCampaign);
        const stamped = { ...campaign, updatedAt: isoNow() };
        setState((prev) => {
          const exists = prev.campaigns.some((c) => c.id === stamped.id);
          return {
            ...prev,
            campaigns: exists ? prev.campaigns.map((c) => (c.id === stamped.id ? stamped : c)) : [stamped, ...prev.campaigns],
          };
        });
        persist('campaigns', stamped);
      },
      removeCampaign: (id) => {
        setState((prev) => ({
          ...prev,
          campaigns: prev.campaigns.filter((c) => c.id !== id),
          campaignRecipients: prev.campaignRecipients.filter((r) => r.campaignId !== id),
        }));
        void dbDelete('campaigns', id);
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
              queueState: 'failed',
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
          const settings = { ...prev.settings, defaultSimId: id };
          writeSettings(settings);
          return { ...prev, sims: nextSims, settings };
        });
      },
      updateSim: (sim) => {
        setState((prev) => ({ ...prev, sims: prev.sims.map((x) => (x.id === sim.id ? sim : x)) }));
        persist('sims', sim);
      },
      syncSims: async () => {
        try {
          const devices = await getDeviceSims();
          if (devices.length === 0) {
            return { ok: false, count: 0, error: 'سیم‌کارتی پیدا نشد یا دسترسی داده نشد.' };
          }
          const next = devices.map((d) => deviceSimToSim(d, stateRef.current.sims));
          const anySelected = next.some((x) => x.selected);
          const normalized = next.map((x) => ({ ...x, selected: anySelected ? x.selected : x.id === next[0].id }));
          setState((prev) => ({
            ...prev,
            sims: normalized,
            settings: {
              ...prev.settings,
              defaultSimId: normalized.find((x) => x.selected)?.id ?? prev.settings.defaultSimId,
            },
          }));
          normalized.forEach((x) => void dbPut('sims', x));
          return { ok: true, count: normalized.length };
        } catch (e) {
          return { ok: false, count: 0, error: e instanceof Error ? e.message : 'خواندن سیم‌کارت‌ها ناموفق بود.' };
        }
      },
      sendMessage: async ({ simId, phone, body }) => {
        // Personal sends are serialized in call order, separately from campaign scheduling.
        const run = async (): Promise<SendResult> => {
          const current = stateRef.current;
          const sim = current.sims.find((x) => x.id === simId) ?? null;
          const subId = sim?.check.subscriptionId;
          if (!sim || subId == null) {
            return { ok: false, error: 'سیم‌کارت انتخاب‌شده شناسایی نشده است. از صفحه سیم‌کارت‌ها دستگاه را به‌روز کنید.' };
          }
          try {
            await sendSms(subId, phone, body);
            return { ok: true };
          } catch (e) {
            return { ok: false, error: e instanceof Error ? e.message : 'ارسال پیامک ناموفق بود.' };
          }
        };
        const result = personalQueueRef.current.then(run, run);
        personalQueueRef.current = result.catch(() => undefined);
        return result;
      },
      importIncoming: (list) => {
        if (list.length === 0) return 0;
        let added = 0;
        setState((prev) => {
          const conversations = [...prev.conversations];
          const rules = prev.senderRules;
          list.forEach((row) => {
            const phone = normalizePhone(row.phoneNumber);
            if (!phone || !row.body) return;
            const at = new Date(row.date || Date.now()).toISOString();
            const existingIndex = conversations.findIndex((c) => c.phone === phone);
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
                name: contact ? `${contact.firstName} ${contact.lastName}`.trim() : phone,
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
              added += 1;
              return;
            }
            const conv = conversations[existingIndex];
            if (conv.messages.some((m) => m.at === at && m.body === row.body)) return;
            const draft: Conversation = {
              ...conv,
              messages: [...conv.messages, message].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
              unread: conv.unread + 1,
              updatedAt: at,
            };
            conversations[existingIndex] = {
              ...draft,
              inbox: classifyConversation(draft, contact ? [contact] : [], rules),
            };
            added += 1;
          });
          if (added > 0) void dbPutMany('conversations', conversations);
          return { ...prev, conversations };
        });
        return added;
      },
      updateSettings: (patch) => {
        setState((prev) => {
          const settings = { ...prev.settings, ...patch };
          writeSettings(settings);
          return { ...prev, settings };
        });
      },
      exportBackup: () =>
        JSON.stringify(
          {
            app: 'MAKDAN',
            version: 3,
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
            },
          },
          null,
          2,
        ),
      importBackup: async (json) => {
        const parsed = JSON.parse(json) as { app?: string; data?: Partial<AppState> };
        if ((parsed.app !== 'KANDOOK' && parsed.app !== 'MAKDAN') || !parsed.data) {
          throw new Error('ساختار فایل پشتیبان معتبر نیست.');
        }
        const data = parsed.data;
        const contacts = (data.contacts ?? []).map(normalizeContact);
        const senderRules = data.senderRules ?? [];
        const conversations = (data.conversations ?? []).map((conv) => ({
          ...conv,
          inbox: conv.inbox && conv.inbox.signals?.length > 0 ? conv.inbox : classifyConversation(conv, contacts, senderRules),
        }));
        const next: AppState = {
          contacts,
          groups: data.groups ?? [],
          conversations,
          campaigns: (data.campaigns ?? []).map(normalizeCampaign),
          sims: (data.sims ?? []).map(normalizeSim),
          policies: RULES,
          occasions: data.occasions ?? [],
          sends: data.sends ?? [],
          settings: data.settings ?? makeDefaultSettings(),
          audit: data.audit ?? [],
          campaignRecipients: data.campaignRecipients ?? [],
          sendAttempts: data.sendAttempts ?? [],
          archiveEvents: data.archiveEvents ?? [],
          suppression: data.suppression ?? [],
          senderRules,
          quotaLedger: data.quotaLedger ?? [],
        };
        await replaceAll(next);
        setState(next);
      },
      resetAll: async () => {
        await wipeAll();
        const next = makeInitial();
        await dbPut('settings', next.settings);
        setState(next);
      },
      deleteAllData: async () => {
        await wipeAll();
        const next = makeInitial();
        await dbPut('settings', next.settings);
        setState(next);
      },
      reload: bootstrap,
    };
  }, [state, ready, error, log, persist, writeSettings, bootstrap]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
