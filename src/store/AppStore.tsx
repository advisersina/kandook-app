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
import {
  demoAudit,
  demoCampaigns,
  demoContacts,
  demoConversations,
  demoGroups,
  demoOccasionSends,
  demoOccasions,
  demoPolicies,
  demoSettings,
  demoSms,
} from '../lib/seed';
import { isoNow, uid } from '../lib/format';
import { dayKey } from '../lib/jalali';
import { isWithinSendWindow, OPERATOR_RULES } from '../lib/operatorRules';
import { campaignScheduleDate, findPolicy } from '../lib/campaign';
import { countSendsToday } from '../lib/dailyCounter';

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
  updateSettings: (patch: Partial<AppSettings>) => void;
  log: (entry: Omit<AuditEntry, 'id' | 'at'>) => void;
  exportBackup: () => string;
  importBackup: (json: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
  deleteAllData: () => Promise<void>;
  reload: () => Promise<void>;
}

const AppCtx = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

const initial: AppState = {
  contacts: [],
  groups: [],
  conversations: [],
  campaigns: [],
  sims: [],
  policies: [],
  occasions: [],
  sends: [],
  settings: demoSettings,
  audit: [],
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(initial);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const campaignsRef = useRef<Campaign[]>([]);
  campaignsRef.current = state.campaigns;
  const simsRef = useRef<Sim[]>([]);
  simsRef.current = state.sims;
  const sendsRef = useRef<OccasionSend[]>([]);
  sendsRef.current = state.sends;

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
      const isEmpty = (data.contacts ?? []).length === 0 && (data.campaigns ?? []).length === 0 && !data.settings;
      if (isEmpty) {
        const seedState: AppState = {
          contacts: demoContacts,
          groups: demoGroups,
          conversations: demoConversations,
          campaigns: demoCampaigns,
          sims: demoSms,
          policies: demoPolicies,
          occasions: demoOccasions,
          sends: demoOccasionSends,
          settings: demoSettings,
          audit: demoAudit,
        };
        await replaceAll(seedState);
        setState(seedState);
      } else {
        setState({
          contacts: data.contacts ?? [],
          groups: data.groups ?? [],
          conversations: data.conversations ?? [],
          campaigns: data.campaigns ?? [],
          sims: data.sims ?? demoSms,
          policies: OPERATOR_RULES,
          occasions: data.occasions ?? [],
          sends: data.sends ?? [],
          settings: data.settings ?? demoSettings,
          audit: data.audit ?? [],
        });
      }
      setReady(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'بارگذاری داده محلی ناموفق بود');
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  /* --------------------- simulated campaign queue engine --------------------- */
  useEffect(() => {
    const timer = setInterval(() => {
      // Privacy policy: no sending outside 08:00–20:00.
      const now = new Date();
      if (!isWithinSendWindow(now)) return;
      // Scheduler: start approved campaigns whose scheduled time has arrived.
      const dueScheduled = campaignsRef.current.filter(
        (c) => c.status === 'scheduled' && c.approvedAt && campaignScheduleDate(c).getTime() <= now.getTime(),
      );
      if (dueScheduled.length > 0) {
        const dueIds = new Set(dueScheduled.map((c) => c.id));
        setState((s) => {
          const nextCampaigns = s.campaigns.map((c) => {
            if (!dueIds.has(c.id)) return c;
            const updated: Campaign = {
              ...c,
              status: 'running',
              queueState: 'running',
              startedAt: isoNow(),
              updatedAt: isoNow(),
              events: [...c.events, { id: uid('ev'), at: isoNow(), type: 'started', message: 'اجرای شبیه‌سازی‌شده به‌صورت خودکار آغاز شد.' }],
            };
            void dbPut('campaigns', updated);
            return updated;
          });
          return { ...s, campaigns: nextCampaigns };
        });
      }
      const running = campaignsRef.current.filter((c) => c.status === 'running');
      if (running.length === 0) return;
      const updates: Campaign[] = [];
      const today = dayKey(new Date());
      running.forEach((campaign) => {
        const total = campaign.stats.eligible;
        if (total === 0 || campaign.stats.sent + campaign.stats.failed >= total) {
          const done: Campaign = {
            ...campaign,
            status: 'completed',
            queueState: 'completed',
            updatedAt: isoNow(),
            events: [
              ...campaign.events,
              { id: uid('ev'), at: isoNow(), type: 'completed', message: 'همه پیام‌های صف تعیین تکلیف شدند.' },
            ],
          };
          updates.push(done);
          return;
        }
        // Shared daily cap across all campaigns and occasions on this SIM.
        const sim = simsRef.current.find((x) => x.id === campaign.simId) ?? null;
        const policy = sim ? findPolicy(sim) : null;
        const cap = policy?.dailyLimit ?? null;
        const usedByOthers = countSendsToday({
          simId: campaign.simId,
          day: today,
          campaigns: campaignsRef.current,
          sends: sendsRef.current,
          excludeCampaignId: campaign.id,
        });
        const submitted = campaign.stats.sent + campaign.stats.failed;
        if (cap !== null && usedByOthers + submitted + 1 > cap) {
          const paused: Campaign = {
            ...campaign,
            status: 'paused',
            queueState: 'paused',
            updatedAt: isoNow(),
            events: [
              ...campaign.events,
              { id: uid('ev'), at: isoNow(), type: 'paused', message: 'سقف روزانهٔ مشترک این سیم‌کارت پر شد؛ اجرا متوقف شد.' },
            ],
          };
          updates.push(paused);
          return;
        }
        const failedNow = Math.random() < 0.12;
        const nextSent = campaign.stats.sent + (failedNow ? 0 : 1);
        const nextFailed = campaign.stats.failed + (failedNow ? 1 : 0);
        const deliveredNow = !failedNow && Math.random() < 0.9;
        updates.push({
          ...campaign,
          updatedAt: isoNow(),
          stats: {
            ...campaign.stats,
            sent: nextSent,
            failed: nextFailed,
            delivered: campaign.stats.delivered + (deliveredNow ? 1 : 0),
          },
        });
      });
      setState((s) => {
        const map = new Map(updates.map((u) => [u.id, u]));
        const nextCampaigns = s.campaigns.map((c) => map.get(c.id) ?? c);
        updates.forEach((u) => {
          void dbPut('campaigns', u);
          if (u.status === 'completed') {
            const entry: AuditEntry = {
              id: uid('aud'),
              at: isoNow(),
              area: 'campaign',
              action: 'پایان اجرای شبیه‌سازی',
              detail: `کمپین «${u.title}» به پایان رسید.`,
            };
            void dbPut('audit', entry);
          }
        });
        return { ...s, campaigns: nextCampaigns };
      });
    }, 1600);
    return () => clearInterval(timer);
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
              events: [...campaign.events, { id: uid('ev'), at: now, type: 'started', message: 'اجرای شبیه‌سازی‌شده آغاز شد.' }],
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
            version: 1,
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
          sims: parsed.data.sims ?? demoSms,
          policies: OPERATOR_RULES,
          occasions: parsed.data.occasions ?? [],
          sends: parsed.data.sends ?? [],
          settings: parsed.data.settings ?? demoSettings,
          audit: parsed.data.audit ?? [],
        };
        await replaceAll(next);
        setState(next);
      },
      resetDemoData: async () => {
        const next: AppState = {
          contacts: demoContacts,
          groups: demoGroups,
          conversations: demoConversations,
          campaigns: demoCampaigns,
          sims: demoSms,
          policies: demoPolicies,
          occasions: demoOccasions,
          sends: demoOccasionSends,
          settings: demoSettings,
          audit: demoAudit,
        };
        await replaceAll(next);
        setState(next);
      },
      deleteAllData: async () => {
        await wipeAll();
        setState({
          contacts: [],
          groups: [],
          conversations: [],
          campaigns: [],
          sims: demoSms,
          policies: demoPolicies,
          occasions: [],
          sends: [],
          settings: { ...demoSettings, ownerName: '', createdAt: isoNow() },
          audit: [],
        });
        await Promise.all([dbPut('settings', { ...demoSettings, ownerName: '' }), ...demoSms.map((x) => dbPut('sims', x))]);
      },
      reload: bootstrap,
    };
  }, [state, ready, error, log, persist, writeSettings, bootstrap]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useCampaignAudience() {
  return null;
}
