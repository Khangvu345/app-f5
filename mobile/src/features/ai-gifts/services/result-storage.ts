import type { RecipientDetail, Relationship } from '@/features/recipients/types/recipients.types';
import {
  planPreferenceSync,
  type ExistingPreference,
} from '@/features/recipients/utils/preferenceSync';
import { normalizeTags, parseBirth } from '@/features/recipients/utils/recipientForm';
import {
  queryAll,
  queryFirst,
  runInTransaction,
  toLocalId,
  type ProfileDb,
} from '@/services/storage/local-db';
import { useAuthStore } from '@/store/auth.store';
import type { LocalProfile } from '@/types/local-storage';

import type { GiftDraft, GiftResult, ProductSuggestion } from './suggestions';

export interface ResultSession {
  profile: LocalProfile;
  expectedSession: number;
  expectedUserId: string;
}
export interface Destination {
  recipientId: string;
  occasion: string;
  occurrenceId: string | null;
}
export interface Proposal {
  field: 'name' | 'relationship' | 'birth';
  value: string;
}
export type ProfileConflict =
  Proposal | { field: 'occupations'; previous: string; values: string[] };

export function currentSession(): ResultSession {
  const state = useAuthStore.getState();
  const identity = state.getSessionIdentity();
  if (
    identity === undefined ||
    !state.profile ||
    !state.user ||
    state.user.role === 'ADMIN' ||
    state.profile.serverUserId !== state.user.id
  ) {
    throw new Error('Vui lòng đăng nhập lại.');
  }
  return { profile: state.profile, expectedSession: identity, expectedUserId: state.user.id };
}

async function write(
  session: ResultSession,
  work: (db: ProfileDb) => Promise<void>,
  live = () => true,
) {
  function check() {
    const now = currentSession();
    if (
      session.expectedSession !== now.expectedSession ||
      session.profile.dbName !== now.profile.dbName ||
      !live()
    ) {
      throw new Error('Thao tác đã hủy.');
    }
  }
  check();
  await runInTransaction(session.profile, async (db) => {
    check();
    await work(db);
    check();
  });
}

export function resultDestination(person: RecipientDetail, draft: GiftDraft): Destination {
  return {
    recipientId: person.id,
    occasion: draft.occasion.trim(),
    occurrenceId: draft.occurrenceId ?? null,
  };
}

export function birthParts(value: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!match) throw new Error('Nhập ngày sinh hợp lệ theo dd/mm/yyyy.');
  const { error } = parseBirth(match[1], match[2], match[3]);
  if (error) throw new Error(error);
  return [Number(match[1]), Number(match[2]), Number(match[3])] as const;
}

interface ProfileFields {
  name: string;
  relationship: Relationship | null;
  birth_day: number | null;
  birth_month: number | null;
  birth_year: number | null;
  occupations_json: string;
}

async function applyValue(db: ProfileDb, recipient: string, { field, value }: Proposal) {
  if (field === 'birth') {
    await db.runAsync(
      'UPDATE recipients SET birth_day=?,birth_month=?,birth_year=? WHERE local_id=? AND deleted_at IS NULL',
      ...birthParts(value),
      recipient,
    );
  } else {
    const column = field === 'relationship' ? 'relationship' : 'name';
    await db.runAsync(
      `UPDATE recipients SET ${column}=? WHERE local_id=? AND deleted_at IS NULL`,
      value,
      recipient,
    );
  }
}

export async function rememberResult(
  session: ResultSession,
  dest: Destination,
  draft: GiftDraft,
  result: GiftResult,
  live: () => boolean,
) {
  const conflicts: ProfileConflict[] = [];
  if (!['PARTIAL', 'GENERATED'].includes(result.status) || !result.suggestions.length) {
    return conflicts;
  }
  await write(
    session,
    async (db) => {
      const old = await db.getFirstAsync<ProfileFields>(
        'SELECT name,relationship,birth_day,birth_month,birth_year,occupations_json FROM recipients WHERE local_id=? AND deleted_at IS NULL',
        dest.recipientId,
      );
      if (!old) throw new Error('Người nhận đã được xóa.');
      const saved = await db.runAsync(
        'INSERT INTO ai_result_context(request_id,recipient_id,occasion,occurrence_id,result_json) VALUES(?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING',
        toLocalId(result.requestId),
        dest.recipientId,
        dest.occasion,
        dest.occurrenceId,
        JSON.stringify(result),
      );
      if (!saved.changes) return;
      const current = JSON.parse(old.occupations_json) as string[];
      const selected = normalizeTags(draft.occupations);
      const merged = normalizeTags([...current, ...selected]);
      if (current.length === 1 && selected.length === 1 && merged.length === 2) {
        conflicts.push({ field: 'occupations', previous: old.occupations_json, values: selected });
      } else if (merged.length > current.length) {
        await db.runAsync(
          'UPDATE recipients SET occupations_json=? WHERE local_id=?',
          JSON.stringify(merged),
          dest.recipientId,
        );
      }
      const prefs = await db.getAllAsync<ExistingPreference>(
        `SELECT CAST(local_id AS TEXT) id,value,polarity,(deleted_at IS NULL AND is_active=1) isLive FROM recipient_preferences WHERE recipient_id=?`,
        dest.recipientId,
      );
      const updates = planPreferenceSync(prefs, draft.interests, draft.avoid);
      for (const id of updates.revive) {
        await db.runAsync(
          'UPDATE recipient_preferences SET deleted_at=NULL,is_active=1 WHERE local_id=?',
          id,
        );
      }
      for (const pref of updates.insert) {
        await db.runAsync(
          "INSERT INTO recipient_preferences(recipient_id,category,value,polarity) VALUES(?,'general',?,?)",
          dest.recipientId,
          pref.value,
          pref.polarity,
        );
      }
      async function merge(proposal: Proposal, conflict: boolean) {
        if (conflict) {
          conflicts.push(proposal);
          await db.runAsync(
            'INSERT OR IGNORE INTO ai_profile_proposals VALUES(?,?,?)',
            dest.recipientId,
            proposal.field,
            proposal.value,
          );
        } else await applyValue(db, dest.recipientId, proposal);
      }
      if (draft.proposedName?.trim() && draft.proposedName.trim() !== old.name) {
        await merge({ field: 'name', value: draft.proposedName.trim() }, !!old.name);
      }
      if (draft.proposedRelationship && draft.proposedRelationship !== old.relationship) {
        await merge(
          { field: 'relationship', value: draft.proposedRelationship },
          !!old.relationship,
        );
      }
      if (draft.proposedBirth?.trim()) {
        const parts = birthParts(draft.proposedBirth);
        const previous = [old.birth_day, old.birth_month, old.birth_year];
        if (parts.some((part, i) => part !== previous[i])) {
          await merge(
            { field: 'birth', value: parts.join('/') },
            parts.some((part, i) => previous[i] !== null && part !== previous[i]),
          );
        }
      }
    },
    live,
  );
  return conflicts;
}

export function proposals(profile: LocalProfile, id: string) {
  return queryAll<Proposal>(
    profile,
    'SELECT field,value FROM ai_profile_proposals WHERE recipient_id=? ORDER BY field,value',
    [id],
  );
}
export function resolveProposal(
  session: ResultSession,
  id: string,
  proposal: ProfileConflict,
  accept: boolean,
) {
  return write(session, async (db) => {
    if (proposal.field === 'occupations') {
      if (accept) {
        await db.runAsync(
          'UPDATE recipients SET occupations_json=? WHERE local_id=? AND occupations_json=? AND deleted_at IS NULL',
          JSON.stringify(proposal.values),
          id,
          proposal.previous,
        );
      }
      return;
    }
    const removed = await db.runAsync(
      'DELETE FROM ai_profile_proposals WHERE recipient_id=? AND field=? AND value=?',
      id,
      proposal.field,
      proposal.value,
    );
    if (accept && removed.changes) await applyValue(db, id, proposal);
  });
}
export type OccasionChoice = Pick<Destination, 'occasion' | 'occurrenceId'>;
export function recipientOccasions(profile: LocalProfile, id: string) {
  return queryAll<OccasionChoice>(
    profile,
    `SELECT DISTINCT c.occasion, CAST(c.occurrence_id AS TEXT) occurrenceId
    FROM ai_result_context c WHERE c.recipient_id=? AND c.occurrence_id IS NULL
    UNION SELECT coalesce(nullif(trim(o.title),''),e.title) || ' ' || o.local_date, CAST(o.local_id AS TEXT)
    FROM occurrence_recipients m JOIN event_occurrences o ON o.local_id=m.occurrence_id
    JOIN events e ON e.local_id=o.event_id WHERE m.recipient_id=? AND o.deleted_at IS NULL AND e.deleted_at IS NULL
    AND o.status NOT IN ('SKIPPED','CANCELLED') ORDER BY 1,2`,
    [id, id],
  );
}
export function contextFor(profile: LocalProfile, request: string) {
  return queryFirst<Destination>(
    profile,
    `SELECT CAST(c.recipient_id AS TEXT) recipientId,c.occasion,CAST(c.occurrence_id AS TEXT) occurrenceId
    FROM ai_result_context c JOIN recipients r ON r.local_id=c.recipient_id AND r.deleted_at IS NULL WHERE c.request_id=?`,
    [request],
  );
}
export async function cachedResults(profile: LocalProfile) {
  const rows = await queryAll<{ result_json: string }>(
    profile,
    'SELECT result_json FROM ai_result_context ORDER BY rowid DESC',
  );
  return rows.map((row) => JSON.parse(row.result_json) as GiftResult);
}
export function seeCard(session: ResultSession, dest: Destination, p: ProductSuggestion) {
  return write(session, async (db) => {
    await db.runAsync(
      `INSERT OR IGNORE INTO ai_card_views SELECT local_id,?,? FROM recipients WHERE local_id=? AND deleted_at IS NULL`,
      toLocalId(p.requestId),
      toLocalId(p.productId),
      dest.recipientId,
    );
  });
}
export function clearViews(session: ResultSession) {
  return write(session, async (db) => {
    await db.runAsync('DELETE FROM ai_card_views');
  });
}
export async function productHistory(profile: LocalProfile, recipient: string) {
  const views = await queryAll<{ product_id: string }>(
    profile,
    'SELECT DISTINCT product_id FROM ai_card_views WHERE recipient_id=?',
    [recipient],
  );
  const given = await queryAll<{ canonical_key: string | null; name: string }>(
    profile,
    "SELECT canonical_key,name FROM gifts WHERE recipient_id=? AND status='GIVEN' AND deleted_at IS NULL",
    [recipient],
  );
  return {
    seen: new Set(views.map((row) => row.product_id)),
    given: new Set(given.map((row) => row.canonical_key ?? '')),
    names: new Set(
      given
        .filter((row) => !row.canonical_key?.startsWith('product:'))
        .map((row) => row.name.trim().toLowerCase()),
    ),
  };
}
export function isGiven(history: Awaited<ReturnType<typeof productHistory>>, p: ProductSuggestion) {
  return (
    history.given.has('product:' + p.productId) || history.names.has(p.title.trim().toLowerCase())
  );
}

export function confirmedHidden(profile: LocalProfile, requestId: string) {
  return queryAll<{ suggestion_id: string }>(
    profile,
    'SELECT suggestion_id FROM ai_hidden_suggestions WHERE request_id=?',
    [requestId],
  );
}
export function rememberFeedback(session: ResultSession, p: ProductSuggestion) {
  return write(session, async (db) => {
    await db.runAsync(
      'INSERT OR IGNORE INTO ai_hidden_suggestions(suggestion_id,request_id) VALUES(?,?)',
      toLocalId(p.suggestionId),
      toLocalId(p.requestId),
    );
  });
}
export async function favourites(profile: LocalProfile) {
  return (
    await queryAll<{ product_json: string }>(
      profile,
      'SELECT product_json FROM ai_favourites ORDER BY rowid DESC',
    )
  ).map((row) => JSON.parse(row.product_json) as ProductSuggestion);
}
export function setFavourite(session: ResultSession, product: ProductSuggestion, enabled: boolean) {
  return write(session, async (db) => {
    if (enabled) {
      await db.runAsync(
        'INSERT OR REPLACE INTO ai_favourites VALUES(?,?)',
        toLocalId(product.productId),
        JSON.stringify(product),
      );
    } else await db.runAsync('DELETE FROM ai_favourites WHERE product_id=?', product.productId);
  });
}
export function savedGift(profile: LocalProfile, dest: Destination, product: ProductSuggestion) {
  return queryFirst<{ status: string }>(
    profile,
    'SELECT status FROM gifts WHERE recipient_id=? AND ai_occasion=? AND occurrence_id IS ? AND suggestion_server_id=? AND deleted_at IS NULL',
    [dest.recipientId, dest.occasion, dest.occurrenceId, product.suggestionId],
  );
}
export async function savedDestination(profile: LocalProfile, suggestionId: string) {
  const rows = await queryAll<Destination>(
    profile,
    `SELECT CAST(g.recipient_id AS TEXT) recipientId, g.ai_occasion occasion,
       CAST(g.occurrence_id AS TEXT) occurrenceId
     FROM gifts g JOIN recipients r ON r.local_id=g.recipient_id
     WHERE g.suggestion_server_id=? AND g.ai_occasion IS NOT NULL
       AND g.deleted_at IS NULL AND r.deleted_at IS NULL LIMIT 2`,
    [suggestionId],
  );
  return rows.length === 1 ? rows[0] : null;
}
export function saveIdea(session: ResultSession, dest: Destination, p: ProductSuggestion) {
  return write(session, async (db) => {
    if (!dest.occasion.trim()) throw new Error('Chọn dịp tặng.');
    const valid = await db.getFirstAsync(
      `SELECT 1 FROM recipients r WHERE local_id=? AND deleted_at IS NULL AND
      (? IS NULL OR EXISTS(SELECT 1 FROM occurrence_recipients m JOIN event_occurrences o ON o.local_id=m.occurrence_id WHERE m.recipient_id=r.local_id AND o.local_id=? AND o.deleted_at IS NULL))`,
      dest.recipientId,
      dest.occurrenceId,
      dest.occurrenceId,
    );
    if (!valid) throw new Error('Người nhận hoặc dịp đã thay đổi. Vui lòng chọn lại.');
    await db.runAsync(
      `INSERT INTO gifts(recipient_id,occurrence_id,ai_occasion,suggestion_server_id,canonical_key,name,category,source,status,estimated_amount_x100,product_url,image_url,note,ai_product_json)
      VALUES(?,?,?,?,?,?,?,'AI','IDEA',CAST(? AS INTEGER)*100,?,?,?,?) ON CONFLICT DO NOTHING`,
      dest.recipientId,
      dest.occurrenceId,
      dest.occasion,
      toLocalId(p.suggestionId),
      'product:' + toLocalId(p.productId),
      p.title,
      p.category?.slice(0, 80) ?? null,
      p.priceVnd,
      p.purchaseUrl ?? null,
      p.imageUrl ?? null,
      [dest.occasion, p.storeAddress, p.reason].filter(Boolean).join('\n'),
      JSON.stringify(p),
    );
  });
}
export function unsaveIdea(session: ResultSession, dest: Destination, p: ProductSuggestion) {
  return write(session, async (db) => {
    const updated = await db.runAsync(
      `UPDATE gifts SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE recipient_id=? AND occurrence_id IS ? AND ai_occasion=? AND suggestion_server_id=?
      AND status='IDEA' AND deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM expenses e WHERE e.gift_id=gifts.local_id AND e.deleted_at IS NULL)`,
      dest.recipientId,
      dest.occurrenceId,
      dest.occasion,
      p.suggestionId,
    );
    if (!updated.changes) {
      throw new Error('Không thể bỏ lưu quà đã đổi trạng thái hoặc có khoản chi.');
    }
  });
}
