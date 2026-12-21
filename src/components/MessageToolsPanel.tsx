import { useState } from 'react';
import { FileText, Trash2, X, Zap } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Button, Callout, Field, IconButton, Input, Select, Switch, useToast } from './ui';
import { resolveMessageTools } from '../lib/messageTools';
import { canProcessPlusQueue } from '../lib/sendQueue';
import { uid } from '../lib/format';
import type { MessageSnippet } from '../lib/types';

function SnippetTitleForm({
  kindLabel,
  onSave,
  onCancel,
}: {
  kindLabel: string;
  onSave: (title: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState('');
  const save = () => {
    const clean = title.trim();
    if (clean) onSave(clean);
  };
  return (
    <div className="mt-2 flex flex-wrap items-start gap-2">
      <Input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save();
          }
        }}
        placeholder={`نام ${kindLabel}`}
        maxLength={40}
        className="min-w-[160px] flex-1 text-[14px]"
      />
      <Button size="sm" onClick={save} disabled={!title.trim()}>
        ذخیره
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        انصراف
      </Button>
    </div>
  );
}

/** Plus text tools in compose: saved templates, quick replies and auto signature. */
export function MessageToolsPanel({
  body,
  onInsert,
}: {
  body: string;
  onInsert: (text: string) => void;
}) {
  const { settings, updateSettings } = useApp();
  const { notify } = useToast();
  const [templateId, setTemplateId] = useState('');
  const [adding, setAdding] = useState<'template' | 'quick' | null>(null);

  const canUsePlus = canProcessPlusQueue(settings, new Date());
  const { templates, quickReplies, autoSignature } = resolveMessageTools(settings);
  const signature = settings.signature ?? '';
  const template = templates.find((item) => item.id === templateId) ?? null;
  const hasBody = Boolean(body.trim());

  if (!canUsePlus) {
    return (
      <Callout tone="warning" title="ابزارهای متن پلاس" className="mb-4">
        قالب پیام، پاسخ سریع و امضای خودکار با اشتراک پلاس فعال می‌شوند. متن‌های ذخیره‌شده شما پاک نمی‌شوند و بعد از تمدید در دسترس‌اند.
      </Callout>
    );
  }

  const saveSnippet = (kind: 'template' | 'quick', title: string) => {
    const text = body.trim();
    if (!text) {
      notify('اول متن پیام را بنویسید.', 'error');
      return;
    }
    const item: MessageSnippet = { id: uid(kind === 'template' ? 'tpl' : 'qr'), title, text };
    if (kind === 'template') updateSettings({ messageTemplates: [...templates, item] });
    else updateSettings({ quickReplies: [...quickReplies, item] });
    setAdding(null);
    notify(kind === 'template' ? 'قالب پیام ذخیره شد.' : 'پاسخ سریع ذخیره شد.', 'success');
  };

  const removeTemplate = (id: string) => {
    updateSettings({ messageTemplates: templates.filter((item) => item.id !== id) });
    if (templateId === id) setTemplateId('');
    notify('قالب پیام حذف شد.', 'info');
  };

  const removeQuickReply = (id: string) => {
    updateSettings({ quickReplies: quickReplies.filter((item) => item.id !== id) });
    notify('پاسخ سریع حذف شد.', 'info');
  };

  return (
    <div className="mb-4 space-y-3 rounded-[16px] border border-line bg-warm/40 p-3">
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[16px] font-semibold text-ink">
            <FileText size={14} className="text-evergreen" /> قالب پیام
          </p>
          <button
            type="button"
            disabled={!hasBody}
            onClick={() => setAdding(adding === 'template' ? null : 'template')}
            className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-evergreen underline underline-offset-4 disabled:opacity-40"
          >
            ذخیره متن فعلی به‌عنوان قالب
          </button>
        </div>
        <div className="flex items-start gap-2">
          <Select
            value={template?.id ?? ''}
            onChange={(e) => setTemplateId(e.target.value)}
            className="min-w-0 flex-1 text-[14px]"
          >
            <option value="">{templates.length > 0 ? 'انتخاب قالب…' : 'قالبی ذخیره نشده است'}</option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={!template}
            onClick={() => template && onInsert(template.text)}
          >
            درج
          </Button>
          <IconButton
            label="حذف قالب انتخاب‌شده"
            disabled={!template}
            onClick={() => template && removeTemplate(template.id)}
            className="!w-10 border border-line-strong bg-card disabled:opacity-40"
          >
            <Trash2 size={15} />
          </IconButton>
        </div>
        {adding === 'template' && (
          <SnippetTitleForm
            kindLabel="قالب"
            onSave={(title) => saveSnippet('template', title)}
            onCancel={() => setAdding(null)}
          />
        )}
      </div>

      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[16px] font-semibold text-ink">
            <Zap size={14} className="text-evergreen" /> پاسخ سریع
          </p>
          <button
            type="button"
            disabled={!hasBody}
            onClick={() => setAdding(adding === 'quick' ? null : 'quick')}
            className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-evergreen underline underline-offset-4 disabled:opacity-40"
          >
            ذخیره متن فعلی به‌عنوان پاسخ سریع
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {quickReplies.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center overflow-hidden rounded-full border border-line-strong bg-card"
            >
              <button
                type="button"
                title={item.text}
                onClick={() => onInsert(item.text)}
                className="min-h-[44px] max-w-[190px] truncate px-3 text-[14px] font-medium text-ink hover:bg-evergreen-soft"
              >
                {item.title}
              </button>
              <button
                type="button"
                aria-label={`حذف پاسخ سریع ${item.title}`}
                onClick={() => removeQuickReply(item.id)}
                className="grid min-h-[44px] w-11 place-items-center border-r border-line-soft text-muted hover:bg-error/10 hover:text-error"
              >
                <X size={13} />
              </button>
            </span>
          ))}
          {quickReplies.length === 0 && <p className="text-[14px] text-muted">هنوز پاسخ سریعی نساخته‌اید.</p>}
        </div>
        {adding === 'quick' && (
          <SnippetTitleForm
            kindLabel="پاسخ سریع"
            onSave={(title) => saveSnippet('quick', title)}
            onCancel={() => setAdding(null)}
          />
        )}
      </div>

      <div className="border-t border-line-soft pt-1">
        <Switch
          checked={autoSignature}
          onChange={(value) => updateSettings({ autoSignature: value })}
          label="امضای خودکار"
          description={
            autoSignature
              ? signature.trim()
                ? 'به انتهای متن نهایی اضافه می‌شود.'
                : 'متن امضا خالی است؛ پایین بنویسید.'
              : 'متن بدون امضا ارسال می‌شود.'
          }
        />
        {autoSignature && (
          <Field label="متن امضا" className="!mb-0 mt-1">
            <Input
              value={signature}
              onChange={(e) => updateSettings({ signature: e.target.value })}
              placeholder="مثلاً: یارمک — مدیریت ارتباطات"
              maxLength={80}
            />
          </Field>
        )}
      </div>
    </div>
  );
}
