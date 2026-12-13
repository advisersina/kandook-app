import { Download, RefreshCw } from 'lucide-react';
import { Button, Modal } from './ui';
import type { RemoteVersion } from '../services/updateService';

export function UpdateModal({
  open,
  info,
  forceUpdate,
  onClose,
}: {
  open: boolean;
  info: RemoteVersion | null;
  forceUpdate?: boolean;
  onClose: () => void;
}) {
  if (!info) return null;
  const download = () => {
    window.open(info.apkUrl, '_blank');
  };
  return (
    <Modal
      open={open}
      onClose={forceUpdate ? () => {} : onClose}
      title="نسخه جدید موجود است"
      footer={
        <div className="flex gap-2">
          {!forceUpdate && (
            <Button variant="outline" onClick={onClose} className="flex-1">
              بعداً
            </Button>
          )}
          <Button variant="primary" icon={<Download size={14} />} onClick={download} className="flex-1">
            دانلود و نصب نسخه جدید
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-[12.5px] text-muted">
          <RefreshCw size={14} className="text-evergreen" />
          <span>نسخه {info.latestVersion}</span>
        </div>
        {info.releaseNotes && (
          <div className="rounded-[11px] border border-[#EDE9DC] bg-warm/40 p-3 text-[12px] leading-6 whitespace-pre-wrap">
            {info.releaseNotes}
          </div>
        )}
        <p className="text-[11px] leading-5 text-muted">
          پس از دانلود، فایل APK را باز کنید و نصب را تأیید کنید. در صورت نیاز، نصب از منابع ناشناخته را در تنظیمات اندروید فعال کنید.
        </p>
      </div>
    </Modal>
  );
}