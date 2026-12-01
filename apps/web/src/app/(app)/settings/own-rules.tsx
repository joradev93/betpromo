'use client';

import { verticalLabel } from '@betpromo/alert/format';
import type { Vertical } from '@betpromo/domain';
import { Plus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { DestructiveConfirm } from '@/components/honesty/destructive-confirm.tsx';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { POLICY_LINK, webLink } from '@/components/compliance/citation.tsx';
import { cn } from '@/lib/cn.ts';
import type { FieldOption, OwnRuleView, RuleForm } from '@/own-rules/kinds.ts';
import { KIND_LABEL, SEVERITY_LABEL } from '@/own-rules/kinds.ts';
import { deleteOwnRuleAction } from './actions.ts';
import {
  ADD_RULE,
  ALL_PRODUCTS,
  DELETE,
  DELETE_RULE_CONFIRM,
  DELETE_RULE_DESCRIPTION,
  DELETE_UNREADABLE_DESCRIPTION,
  EDIT,
  NO_POLICY_DOCUMENT,
  RULE_COLUMNS,
  RULE_ID,
  RULE_KIND,
  RULES_EMPTY_TEXT,
  RULES_EMPTY_TITLE,
  RULES_SUB,
  RULES_TITLE,
  UNREADABLE_RULE,
  UNREADABLE_RULE_HINT,
  deleteRuleTitle,
  noLongerOffered,
} from './copy.ts';
import { RuleDialog } from './rule-form.tsx';

export interface ProductOption {
  readonly value: Vertical;
  readonly label: string;
}

const th = 'h-10 px-4 text-left text-xs font-medium uppercase tracking-wider text-tertiary';
const td = 'px-4 py-3 align-top';

/**
 * A rule's products by name. A product taken out of the operator's mix after the rule was saved
 * stays on the rule and is named as no longer offered, never dropped from view.
 */
export function productsText(form: RuleForm, products: readonly ProductOption[]): string {
  if (form.products === 'all') return ALL_PRODUCTS;
  return form.products
    .map((v) => products.find((p) => p.value === v)?.label ?? noLongerOffered(verticalLabel(v)))
    .join(', ');
}

/**
 * The citation column: the policy document, linked when there is a link. A rule written in no
 * document says so (owner decision 2026-12-01); a link given without a name is still offered.
 */
function PolicyCell({ form }: { readonly form: RuleForm }) {
  const document = form.document.trim();
  const link = webLink(form.url.trim());
  const linkClass = 'break-words text-accent-text underline';
  if (document !== '') {
    return link === undefined ? (
      <span className="break-words text-secondary">{document}</span>
    ) : (
      <a href={link} target="_blank" rel="noreferrer" className={linkClass}>
        {document}
      </a>
    );
  }
  return (
    <span className="grid gap-0.5">
      <span className="text-tertiary">{NO_POLICY_DOCUMENT}</span>
      {link === undefined ? null : (
        <a href={link} target="_blank" rel="noreferrer" className={linkClass}>
          {POLICY_LINK}
        </a>
      )}
    </span>
  );
}

type Editing = { readonly mode: 'add' } | { readonly mode: 'edit'; readonly rule: OwnRuleView };
/** A rule to delete: one the table shows, or one that could not be read (by id only). */
type Deleting = OwnRuleView | { readonly id: string; readonly unreadable: true };

/**
 * "Your compliance rules" on /settings: the operator's own rules in a table, with add, edit and
 * delete. Plain words only: the kind's name, never a template, a field key or a pattern. Every
 * change re-checks the operator's own promotions on the server.
 */
export function OwnRules({
  rules,
  unreadable = [],
  fieldOptions,
  products,
}: {
  readonly rules: readonly OwnRuleView[];
  /** Ids of stored rules that could not be read: shown with Delete only, never hidden. */
  readonly unreadable?: readonly string[];
  readonly fieldOptions: readonly FieldOption[];
  readonly products: readonly ProductOption[];
}) {
  const [editing, setEditing] = useState<Editing | undefined>(undefined);
  const [deleting, setDeleting] = useState<Deleting | undefined>(undefined);
  const [message, setMessage] = useState<{ text: string; error: boolean } | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  const remove = (rule: Deleting): void => {
    startTransition(async () => {
      const result = await deleteOwnRuleAction(rule.id);
      setDeleting(undefined);
      if (!result.ok) setMessage({ text: result.message, error: true });
      else
        setMessage(result.notice === undefined ? undefined : { text: result.notice, error: false });
    });
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-6">
        <div className="grid gap-1">
          <h2 id="settings-rules" className="text-base font-bold">
            {RULES_TITLE}
          </h2>
          <p className="text-small text-tertiary">{RULES_SUB}</p>
        </div>
        <Button
          type="button"
          size="sm"
          data-testid="add-rule"
          onClick={() => {
            setMessage(undefined);
            setEditing({ mode: 'add' });
          }}
        >
          <Plus aria-hidden="true" />
          {ADD_RULE}
        </Button>
      </div>
      {message === undefined ? null : (
        <p
          role={message.error ? 'alert' : 'status'}
          className={cn('text-xs', message.error ? 'text-danger' : 'text-secondary')}
        >
          {message.text}
        </p>
      )}
      {rules.length === 0 && unreadable.length === 0 ? (
        <div className="grid justify-items-center gap-1 py-6 text-center" data-testid="rules-empty">
          <p className="text-sm font-medium text-secondary">{RULES_EMPTY_TITLE}</p>
          <p className="max-w-xl text-sm text-tertiary">{RULES_EMPTY_TEXT}</p>
        </div>
      ) : (
        <table className="w-full table-fixed border-collapse text-sm" data-testid="own-rules">
          <colgroup>
            <col className="w-[34%]" />
            <col className="w-[18%]" />
            <col className="w-[14%]" />
            <col className="w-[12%]" />
            <col />
            <col className="w-36" />
          </colgroup>
          <thead>
            <tr className="border-b border-subtle">
              {RULE_COLUMNS.map((h) => (
                <th key={h} scope="col" className={th}>
                  {h}
                </th>
              ))}
              <th scope="col" className={th}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => (
              <tr
                key={rule.id}
                data-rule-id={rule.id}
                className="border-b border-subtle last:border-b-0 hover:bg-elevated"
              >
                <td className={td}>
                  <p className="font-medium text-primary">{rule.form.text}</p>
                  <p className="font-mono text-xs text-tertiary">{rule.id}</p>
                </td>
                <td className={cn(td, 'text-secondary')}>{KIND_LABEL[rule.kind]}</td>
                <td className={cn(td, 'text-secondary')}>{productsText(rule.form, products)}</td>
                <td className={td}>
                  <Badge variant={rule.form.severity === 'hard' ? 'danger' : 'warning'}>
                    {SEVERITY_LABEL[rule.form.severity]}
                  </Badge>
                </td>
                <td className={td}>
                  <PolicyCell form={rule.form} />
                </td>
                <td className={cn(td, 'text-right')}>
                  <span className="inline-flex gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={`${EDIT} ${rule.id}`}
                      onClick={() => {
                        setMessage(undefined);
                        setEditing({ mode: 'edit', rule });
                      }}
                    >
                      {EDIT}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      aria-label={`${DELETE} ${rule.id}`}
                      onClick={() => {
                        setMessage(undefined);
                        setDeleting(rule);
                      }}
                    >
                      {DELETE}
                    </Button>
                  </span>
                </td>
              </tr>
            ))}
            {unreadable.map((id) => (
              <tr
                key={id}
                data-rule-id={id}
                data-unreadable
                className="border-b border-subtle last:border-b-0"
              >
                <td className={td} colSpan={5}>
                  <p className="font-medium text-danger">{UNREADABLE_RULE}</p>
                  <p className="text-xs text-tertiary">
                    <span className="font-mono">{id}</span> · {UNREADABLE_RULE_HINT}
                  </p>
                </td>
                <td className={cn(td, 'text-right')}>
                  <Button
                    type="button"
                    size="xs"
                    variant="destructive"
                    aria-label={`${DELETE} ${id}`}
                    onClick={() => {
                      setMessage(undefined);
                      setDeleting({ id, unreadable: true });
                    }}
                  >
                    {DELETE}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing === undefined ? null : (
        <RuleDialog
          key={editing.mode === 'edit' ? editing.rule.id : 'add'}
          id={editing.mode === 'edit' ? editing.rule.id : undefined}
          initial={editing.mode === 'edit' ? editing.rule.form : undefined}
          fieldOptions={fieldOptions}
          products={products}
          onClose={(notice?: string) => {
            setEditing(undefined);
            setMessage(notice === undefined ? undefined : { text: notice, error: false });
          }}
        />
      )}
      <DestructiveConfirm
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open && !pending) setDeleting(undefined);
        }}
        title={deleting === undefined ? '' : deleteRuleTitle(deleting.id)}
        description={
          deleting === undefined
            ? ''
            : 'form' in deleting
              ? `“${deleting.form.text}” ${DELETE_RULE_DESCRIPTION}`
              : `${UNREADABLE_RULE} ${DELETE_UNREADABLE_DESCRIPTION}`
        }
        counts={
          deleting === undefined
            ? []
            : 'form' in deleting
              ? [
                  { label: RULE_ID, value: deleting.id },
                  { label: RULE_KIND, value: KIND_LABEL[deleting.kind] },
                ]
              : [{ label: RULE_ID, value: deleting.id }]
        }
        confirmLabel={DELETE_RULE_CONFIRM}
        onConfirm={() => {
          if (deleting !== undefined && !pending) remove(deleting);
        }}
      />
    </div>
  );
}
