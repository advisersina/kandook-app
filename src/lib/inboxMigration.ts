import type { Contact, Conversation, SenderRule } from './types';
import {
  classifyConversation,
  contactMatchesConversation,
  isBrandSenderId,
  legacySenderKey,
  normalizeSenderAddress,
  senderKey,
  senderRuleId,
} from './inboxClassifier';

const CURRENT_KEY_PREFIXES = ['m:', 's:num:', 's:brand:', 's:raw:'];

function isCurrentSenderKey(key: string): boolean {
  return CURRENT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function conversationSenderName(conversation: Conversation | undefined): string | null {
  if (!conversation) return null;
  if (conversation.senderDisplayName?.trim()) return conversation.senderDisplayName.trim();
  return isBrandSenderId(conversation.phone) ? conversation.phone.trim() : null;
}

export interface SenderRuleMigration {
  rules: SenderRule[];
  removedIds: string[];
  changed: boolean;
}

/**
 * Moves legacy sender keys (like s:100060 or s:MyBrand) to the collision-free
 * format. Old key collisions are resolved from conversations when possible.
 * Existing user choices (bucket) are kept.
 */
export function migrateSenderRules(conversations: Conversation[], rules: SenderRule[]): SenderRuleMigration {
  const byKey = new Map<string, SenderRule>();

  const targetsFor = (rule: SenderRule): { key: string; name: string | null }[] => {
    if (isCurrentSenderKey(rule.senderKey)) {
      const conversation = conversations.find((c) => senderKey(c.phone) === rule.senderKey);
      return [
        {
          key: rule.senderKey,
          name: rule.senderName?.trim() || conversationSenderName(conversation),
        },
      ];
    }

    const matching = conversations.filter((c) => legacySenderKey(c.phone) === rule.senderKey);
    if (matching.length > 0) {
      const targets = new Map<string, string | null>();
      for (const conversation of matching) {
        const key = senderKey(conversation.phone);
        const name = conversationSenderName(conversation);
        if (!targets.has(key) || (!targets.get(key) && name)) targets.set(key, name);
      }
      return [...targets.entries()].map(([key, name]) => ({
        key,
        name: rule.senderName?.trim() || name,
      }));
    }

    const suffix = rule.senderKey.startsWith('s:') ? rule.senderKey.slice(2) : rule.senderKey;
    return [{ key: senderKey(suffix), name: rule.senderName?.trim() || null }];
  };

  for (const rule of rules) {
    for (const target of targetsFor(rule)) {
      if (byKey.has(target.key)) continue;
      byKey.set(target.key, {
        ...rule,
        id: senderRuleId(target.key),
        senderKey: target.key,
        senderName: target.name,
      });
    }
  }

  const nextRules = [...byKey.values()];
  const nextIds = new Set(nextRules.map((rule) => rule.id));
  const removedIds = [...new Set(rules.map((rule) => rule.id))].filter((id) => !nextIds.has(id));
  return {
    rules: nextRules,
    removedIds,
    changed: JSON.stringify(nextRules) !== JSON.stringify(rules),
  };
}

/**
 * Recomputes inbox metadata for stored conversations with the current rules.
 * Manual buckets and manual priority flags stay intact because
 * classifyConversation reads them from the previous inbox metadata.
 */
export function migrateConversations(
  conversations: Conversation[],
  contacts: Contact[],
  rules: SenderRule[],
): { conversations: Conversation[]; changedIds: string[] } {
  const changedIds: string[] = [];
  const migrated = conversations.map((conversation) => {
    const sender = normalizeSenderAddress(conversation.phone);
    const phone = sender?.phone ?? conversation.phone;
    const senderDisplayName =
      conversation.senderDisplayName?.trim() ||
      sender?.displayName ||
      (isBrandSenderId(phone) ? phone.trim() : null);
    const base: Conversation = { ...conversation, phone, senderDisplayName };
    const contact = contacts.find((c) => contactMatchesConversation(c, base)) ?? null;
    const next: Conversation = {
      ...base,
      inbox: classifyConversation(base, contact ? [contact] : [], rules),
    };
    if (JSON.stringify(next) !== JSON.stringify(conversation)) changedIds.push(conversation.id);
    return next;
  });
  return { conversations: migrated, changedIds };
}
