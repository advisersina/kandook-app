import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  AuditEntry,
  Campaign,
  Contact,
  ContactGroup,
  Conversation,
  DbShape,
  Occasion,
  OccasionSend,
  PolicyRule,
  Sim,
} from '../lib/types';
import { dbDelete, dbPut, loadAll, replaceAll, wipeAll } from '../lib/db';
import { isoNow, normalizePhone, renderTemplate, uid } from '../lib/format';
import { dayKey } from '../lib/jalali';
import { isWithinSendWindow, OPERATOR_RULES as RULES } from '../lib/operatorRules';
import { buildAudience, campaignScheduleDate, findPolicy } from '../lib/campaign';
import { countSendsToday } from '../lib/dailyCounter';
import {
  getDeviceSims,
  onSmsDelivered,
  onSmsFailed,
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
  setConversationCategory: (id: string, category: Conversation['category']) => void;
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

const defaultSettings: AppSettings = {
  id: 'app',
  ownerName: '',
  timezone: 'Asia/Tehran',
  defaultSimId: null,
  signature: '',
  createdAt: isoNow(),
  lastBackupAt: null,
  smsPackageActive: false,
};

const initial: AppState = {
  contacts: [],
  groups: [],
  conversations: [],
  campaigns: [],
  sims: [],
  policies: RULES,
  occasions: [],
  sends: [],
  settings: defaultSettings,
  audit: [],
};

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
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(initial);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const campaignsRef = useRef<Campaign[]>([]);
  campaignsRef.current = state.campaigns;
  const simsRef = useRef<Sim[]>([]);
  simsRef.current = state.sims;
  const contactsRef = useRef<Contact[]>([]);
  contactsRef.current = state.contacts;
  const sendsRef = useRef<OccasionSend[]>([]);
  sendsRef.current = state.sends;
  const busyRef = useRef<Set<string>>(new Set());
  const lastSendRef = useRef<Record<string, number>>({});

  const persist = useCallback(<T extends { id: string }>(store: keyof DbShape, value: T) => {
    void dbPut(store as never, value);
  }, []);

  const writeSettings = useCallback((settings: AppSettings) => {
    void dbPut('settings', settings);
  }, []);

  const log = useCallback((entry: Omit<AuditEntry, 'id' | 'at'>) => {
    const full: AuditEntry = { ...entry, id: uid('aud'), at: isoNow() };
    setState((s) => ({ ...s, audit: [full, ...s.audit].slice(0, 200) }));
    persist('audit', full);
  }, [persist]);

  const bootstrap = useCallback(async () => {
    setError(null);
    try {
      const data = await loadAll();
      const next: AppState = {
        contacts: data.contacts ?? [],
        groups: data.groups ?? [],
        conversations: data.conversations ?? [],
        campaigns: data.campaigns ?? [],
        sims: data.sims ?? [],
        policies: RULES,
        occasions: data.occasions ?? [],
        sends: data.sends ?? [],
        settings: data.settings ?? defaultSettings,
        audit: data.audit ?? [],
      };
      if (!data.settings) void dbPut('settings', defaultSettings);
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

  /* --------------------- real campaign sending engine --------------------- */
  useEffect(() => {
    let stopped = false;

    const patchCampaign = (id: string, updater: (c: Campaign) => Campaign) => {
      setState((s) => {
        const target = s.campaigns.find((c) => c.id === id);
        if (!target) return s;
        const updated = updater(target);
        void dbPut('campaigns', updated);
        return { ...s, campaigns: s.campaigns.map((c) => (c.id === id ? updated : c)) };
      });
    };

    const tick = async () => {
      if (stopped) return;
      const now = new Date();
      if (!isWithinSendWindow(now)) return;

      // Scheduled campaigns start when their time arrives.
      const due = campaignsRef.current.filter(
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

      const running = campaignsRef.current.filter((c) => c.status === 'running');
      for (const campaign of running) {
        if (busyRef.current.has(campaign.id)) continue;
        const intervalMs = Math.max(1, campaign.schedule.intervalMin) * 60000;
        const last = lastSendRef.current[campaign.id] ?? 0;
        if (now.getTime() - last < intervalMs) continue;

        const sim = simsRef.current.find((s) => s.id === campaign.simId);
        const subId = sim?.check.subscriptionId;
        if (!sim || subId == null) {
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            status: 'paused',
            queueState: 'paused',
            updatedAt: isoNow(),
            events: [...cur.events, { id: uid('ev'), at: isoNow(), type: 'paused', message: 'سیم‌کارت انتخاب‌شده روی این دستگاه در دسترس نیست.' }],
          }));
          continue;
        }

        const audience = buildAudience(campaign, contactsRef.current).eligible;
        const index = campaign.stats.sent + campaign.stats.failed;
        if (index >= audience.length) {
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            status: 'completed',
            queueState: 'completed',
            updatedAt: isoNow(),
            events: [...cur.events, { id: uid('ev'), at: isoNow(), type: 'completed', message: 'همه پیام‌های صف ارسال شد.' }],
          }));
          continue;
        }

        const policy = findPolicy(sim);
        const usedByOthers = countSendsToday({
          simId: campaign.simId,
          day: dayKey(new Date()),
          campaigns: campaignsRef.current,
          sends: sendsRef.current,
          excludeCampaignId: campaign.id,
        });
        if (policy?.dailyLimit != null && usedByOthers + index + 1 > policy.dailyLimit) {
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            status: 'paused',
            queueState: 'paused',
            updatedAt: isoNow(),
            events: [...cur.events, { id: uid('ev'), at: isoNow(), type: 'paused', message: 'سقف روزانهٔ این سیم‌کارت پر شد؛ اجرا متوقف شد.' }],
          }));
          continue;
        }

        const entry = audience[index];
        const contact = contactsRef.current.find((c) => c.id === entry.contactId);
        const [firstName, ...rest] = (entry.name || '').split(' ');
        const text = renderTemplate(campaign.messageText, {
          firstName: firstName || 'مشتری',
          lastName: rest.join(' '),
          city: contact?.city ?? '',
          business: contact?.business ?? '',
        });

        busyRef.current.add(campaign.id);
        lastSendRef.current[campaign.id] = now.getTime();
        try {
          await sendSms(subId, entry.phone, text);
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            updatedAt: isoNow(),
            stats: { ...cur.stats, sent: cur.stats.sent + 1 },
          }));
        } catch (e) {
          const message = e instanceof Error ? e.message : 'ارسال ناموفق بود';
          patchCampaign(campaign.id, (cur) => ({
            ...cur,
            updatedAt: isoNow(),
            stats: { ...cur.stats, failed: cur.stats.failed + 1 },
            events: [
              ...cur.events,
              { id: uid('ev'), at: isoNow(), type: 'failed', message: `ارسال به ${entry.phone} ناموفق بود: ${message}` },
            ],
          }));
        } finally {
          busyRef.current.delete(campaign.id);
        }
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  /* -------------------------- delivery callbacks -------------------------- */
  useEffect(() => {
    const markDelivered = (phone: string) => {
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
              return { ...m, status: 'delivered' as const };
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

    const offDelivered = onSmsDelivered((data) => markDelivered(data.phoneNumber));
    const offFailed = onSmsFailed((data) => {
      const normalized = normalizePhone(data.phoneNumber);
      if (!normalized) return;
      setState((prev) => {
        let changed = false;
        const conversations = prev.conversations.map((conv) => {
          if (conv.phone !== normalized) return conv;
          let touched = false;
          const messages = conv.messages.map((m) => {
            if (m.direction === 'out' && m.status === 'submitted') {
              touched = true;
              return { ...m, status: 'failed' as const };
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
    });
    return () => {
      offDelivered();
      offFailed();
    };
  }, []);

  const value = useMemo<AppContextValue>(() => {
    const s = state;
    return {
      ...s,
      ready,
      error,
      log,
      saveContact: (contact) => {
        setState((prev) => {
          const exists = prev.contacts.some((c) => c.id === contact.id);
          return {
            ...prev,
            contacts: exists ? prev.contacts.map((c) => (c.id === contact.id ? contact : c)) : [contact, ...prev.contacts],
          };
        });
        persist('contacts', contact);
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
        setState((prev) => ({
          ...prev,
          groups: prev.groups.filter((g) => g.id !== id),
          contacts: prev.contacts.map((c) => (c.groupId === id ? { ...c, groupId: null } : c)),
        }));
        void dbDelete('groups', id);
      },
      importContacts: (list) => {
        setState((prev) => ({ ...prev, contacts: [...list, ...prev.contacts] }));
        list.forEach((c) => persist('contacts', c));
      },
      setConversationCategory: (id, category) => {
        setState((prev) => {
          const target = prev.conversations.find((c) => c.id === id);
          if (!target) return prev;
          const updated = { ...target, category, updatedAt: isoNow() };
          persist('conversations', updated);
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
          const updated = {
            ...target,
            messages: [...target.messages, message],
            updatedAt: message.at,
            category: target.category === 'uncategorized' && message.direction === 'out' ? ('sent' as const) : target.category,
          };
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
        const conversation: Conversation = {
          id: uid('cnv'),
          phone,
          name,
          contactId: s.contacts.find((c) => c.phone === phone)?.id ?? null,
          category: 'sent',
          archived: false,
          unread: 0,
          createdAt: isoNow(),
          updatedAt: isoNow(),
          messages: [
            {
              id: uid('msg'),
              direction: 'out',
              body,
              at: isoNow(),
              status: 'queued',
              simId,
              campaignId: null,
            },
          ],
        };
        setState((prev) => ({ ...prev, conversations: [conversation, ...prev.conversations] }));
        persist('conversations', conversation);
        return conversation;
      },
      saveCampaign: (campaign) => {
        const stamped = { ...campaign, updatedAt: isoNow() };
        setState((prev) => {
          const exists = prev.campaigns.some((c) => c.id === campaign.id);
          return {
            ...prev,
            campaigns: exists ? prev.campaigns.map((c) => (c.id === campaign.id ? stamped : c)) : [stamped, ...prev.campaigns],
          };
        });
        persist('campaigns', stamped);
      },
      removeCampaign: (id) => {
        setState((prev) => ({ ...prev, campaigns: prev.campaigns.filter((c) => c.id !== id) }));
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
          if (action === 'start') {
            updated = {
              ...campaign,
              status: 'running',
              queueState: 'running',
              startedAt: now,
              updatedAt: now,
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'started', message: 'اجرای کمپین آغاز شد.' }],
            };
          } else if (action === 'pause') {
            updated = {
              ...campaign,
              status: 'paused',
              queueState: 'paused',
              updatedAt: now,
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'paused', message: 'اجرا توسط کاربر متوقف شد.' }],
            };
          } else if (action === 'resume') {
            updated = {
              ...campaign,
              status: 'running',
              queueState: 'running',
              updatedAt: now,
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'resumed', message: 'اجرا از سر گرفته شد.' }],
            };
          } else {
            updated = {
              ...campaign,
              status: 'cancelled',
              queueState: 'failed',
              updatedAt: now,
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'cancelled', message: 'کمپین توسط کاربر لغو شد.' }],
            };
          }
          persist('campaigns', updated);
          return { ...prev, campaigns: prev.campaigns.map((c) => (c.id === id ? updated : c)) };
        });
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
          const next = devices.map((d) => deviceSimToSim(d, state.sims));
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
        const sim = state.sims.find((x) => x.id === simId) ?? null;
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
      },
      importIncoming: (list) => {
        if (list.length === 0) return 0;
        let added = 0;
        setState((prev) => {
          const conversations = [...prev.conversations];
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
            if (existingIndex === -1) {
              conversations.unshift({
                id: uid('cnv'),
                phone,
                name: phone,
                contactId: prev.contacts.find((c) => c.phone === phone)?.id ?? null,
                category: 'uncategorized',
                archived: false,
                unread: 1,
                createdAt: at,
                updatedAt: at,
                messages: [message],
              });
              added += 1;
              return;
            }
            const conv = conversations[existingIndex];
            if (conv.messages.some((m) => m.at === at && m.body === row.body)) return;
            const updated = {
              ...conv,
              messages: [...conv.messages, message].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
              unread: conv.unread + 1,
              updatedAt: at,
            };
            conversations[existingIndex] = updated;
            added += 1;
          });
          conversations.forEach((c) => void dbPut('conversations', c));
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
            app: 'KANDOOK',
            version: 2,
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
            },
          },
          null,
          2,
        ),
      importBackup: async (json) => {
        const parsed = JSON.parse(json) as { app?: string; data?: Partial<AppState> };
        if (parsed.app !== 'KANDOOK' || !parsed.data) throw new Error('ساختار فایل پشتیبان معتبر نیست.');
        const next: AppState = {
          contacts: parsed.data.contacts ?? [],
          groups: parsed.data.groups ?? [],
          conversations: parsed.data.conversations ?? [],
          campaigns: parsed.data.campaigns ?? [],
          sims: parsed.data.sims ?? [],
          policies: RULES,
          occasions: parsed.data.occasions ?? [],
          sends: parsed.data.sends ?? [],
          settings: parsed.data.settings ?? defaultSettings,
          audit: parsed.data.audit ?? [],
        };
        await replaceAll(next);
        setState(next);
      },
      resetAll: async () => {
        await wipeAll();
        const next: AppState = { ...initial, settings: { ...defaultSettings, createdAt: isoNow() } };
        await Promise.all([dbPut('settings', next.settings), ...next.sims.map((x) => dbPut('sims', x))]);
        setState(next);
      },
      deleteAllData: async () => {
        await wipeAll();
        const next: AppState = { ...initial, settings: { ...defaultSettings, createdAt: isoNow() } };
        await dbPut('settings', next.settings);
        setState(next);
      },
      reload: bootstrap,
    };
  }, [state, ready, error, log, persist, writeSettings, bootstrap]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
