import { useMemo, useState } from 'react';
import { Banknote, Calculator, Receipt } from 'lucide-react';
import { useApp } from '../store/AppStore';
import {
  Badge,
  Button,
  Callout,
  Card,
  Field,
  Input,
  PageHeader,
  Select,
  Switch,
} from '../components/ui';
import { digitsFa } from '../lib/format';
import { smsEstimate } from '../lib/format';
import { TARIFFS, findTariff, messageCost, PERSIAN_PAGE_CHARS, ENGLISH_PAGE_CHARS } from '../lib/tariffs';
import type { LineType, Operator } from '../lib/types';

const OPERATORS: Operator[] = ['همراه اول', 'ایرانسل'];
const LINE_TYPES: LineType[] = ['دائمی', 'اعتباری'];

export default function CostsPage() {
  const { settings, updateSettings } = useApp();
  const packageActive = Boolean(settings.smsPackageActive);

  const [operator, setOperator] = useState<Operator>('همراه اول');
  const [lineType, setLineType] = useState<LineType>('دائمی');
  const [text, setText] = useState('');

  const tariff = findTariff(operator, lineType);
  const estimate = smsEstimate(text);
  const cost = messageCost(tariff, estimate.encoding, estimate.segments, packageActive);

  const togglePackage = (v: boolean) => updateSettings({ smsPackageActive: v });

  const rows = useMemo(() => TARIFFS, []);

  return (
    <div className="animate-fade">
      <PageHeader
        title="تعرفه و هزینه پیامک"
        subtitle="تعرفه‌های اعلامی اپراتور، بدون مالیات"
        actions={<Badge tone="forest">بدون مالیات</Badge>}
      />

      <Callout tone="info" icon={<Receipt size={16} />} title="نکته">
        تعرفه‌ها بر اساس اعلام اپراتور ثبت شده‌اند و مالیات ندارند. وقتی بستهٔ پیامکی فعال باشد، هزینهٔ هر پیامک صفر
        می‌شود. «یک صفحه» = {digitsFa(PERSIAN_PAGE_CHARS)} نویسهٔ فارسی یا {digitsFa(ENGLISH_PAGE_CHARS)} نویسهٔ انگلیسی.
      </Callout>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center gap-2">
            <Banknote size={16} className="text-evergreen" />
            <p className="text-[13px] font-semibold">بستهٔ پیامکی</p>
          </div>
          <p className="mt-1 text-[11px] leading-6 text-muted">
            اگر بستهٔ پیامکی فعال است، همهٔ هزینه‌ها صفر نمایش داده می‌شوند.
          </p>
          <div className="mt-3">
            <Switch
              checked={packageActive}
              onChange={togglePackage}
              label="بستهٔ پیامکی فعال است"
              description="با فعال کردن این گزینه، تعرفهٔ هر پیامک صفر می‌شود."
            />
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <Calculator size={16} className="text-evergreen" />
            <p className="text-[13px] font-semibold">محاسبهٔ هزینهٔ یک پیام</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Field label="اپراتور">
              <Select value={operator} onChange={(e) => setOperator(e.target.value as Operator)}>
                {OPERATORS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="نوع خط">
              <Select value={lineType} onChange={(e) => setLineType(e.target.value as LineType)}>
                {LINE_TYPES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="متن پیام" className="mt-2">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="متن پیامک را بنویسید…" />
          </Field>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <MiniStat label="نویسه" value={digitsFa(estimate.chars)} />
            <MiniStat label="صفحه" value={digitsFa(estimate.segments)} />
            <MiniStat label="هزینه (تومان)" value={digitsFa(cost)} />
          </div>
          {packageActive && (
            <p className="mt-2 text-[10.5px] text-success">بستهٔ پیامکی فعال است: هزینهٔ صفر.</p>
          )}
        </Card>
      </div>

      <Card className="mt-4 p-4">
        <p className="mb-3 text-[13px] font-semibold">تعرفهٔ هر صفحه (تومان، بدون مالیات)</p>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-[#EDE9DC] text-muted">
                <th className="py-2 text-right font-medium">اپراتور</th>
                <th className="py-2 text-right font-medium">نوع خط</th>
                <th className="py-2 text-right font-medium">فارسی (هر صفحه)</th>
                <th className="py-2 text-right font-medium">انگلیسی (هر صفحه)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={`${t.operator}-${t.lineType}`} className="border-b border-[#F2EFE4] last:border-0">
                  <td className="py-2">{t.operator}</td>
                  <td className="py-2">{t.lineType}</td>
                  <td className="py-2 ltr">
                    {packageActive ? '۰' : t.persian.toLocaleString('fa-IR')}
                  </td>
                  <td className="py-2 ltr">
                    {packageActive ? '۰' : t.english.toLocaleString('fa-IR')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {packageActive && (
          <p className="mt-2 text-[10.5px] text-success">بستهٔ پیامکی فعال است: همهٔ تعرفه‌ها صفر.</p>
        )}
      </Card>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[11px] border border-[#EDE9DC] bg-warm/60 px-2.5 py-2 text-center">
      <p className="ltr text-[15px] font-semibold text-forest">{value}</p>
      <p className="mt-0.5 text-[10px] text-muted">{label}</p>
    </div>
  );
}