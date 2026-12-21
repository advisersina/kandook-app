import { useEffect, useState } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AppLockScreen } from './components/AppLockScreen';
import { useApp } from './store/AppStore';
import { Skeleton } from './components/ui';
import { businessToolsEnabled } from './lib/plan';
import HomePage from './pages/HomePage';
import InboxPage from './pages/InboxPage';
import OutboxPage from './pages/OutboxPage';
import ConversationPage from './pages/ConversationPage';
import ComposePage from './pages/ComposePage';
import SendQueuePage from './pages/SendQueuePage';
import ContactsPage from './pages/ContactsPage';
import ContactEditorPage from './pages/ContactEditorPage';
import ImportContactsPage from './pages/ImportContactsPage';
import BulkImportContactsPage from './pages/BulkImportContactsPage';
import CampaignsPage from './pages/CampaignsPage';
import CampaignWizardPage from './pages/CampaignWizardPage';
import CampaignDetailPage from './pages/CampaignDetailPage';
import GuidePage from './pages/GuidePage';
import OccasionsPage from './pages/OccasionsPage';
import ReportsPage from './pages/ReportsPage';
import CostsPage from './pages/CostsPage';
import SimManagerPage from './pages/SimManagerPage';
import CompliancePage from './pages/CompliancePage';
import SettingsPage from './pages/SettingsPage';
import PrivacyPage from './pages/PrivacyPage';
import ArchivePage from './pages/ArchivePage';
import FollowUpsPage from './pages/FollowUpsPage';
import MyReportPage from './pages/MyReportPage';
import NotFoundPage from './pages/NotFoundPage';

function BusinessOnly() {
  const { settings } = useApp();
  if (!businessToolsEnabled(settings, new Date())) return <Navigate to="/" replace />;
  return <Outlet />;
}

function LoadingShell() {
  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <p className="pt-2 text-center text-xs text-muted">در حال آماده‌سازی داده محلی یارمک…</p>
    </div>
  );
}

export default function App() {
  const { ready, error, settings, updateSettings } = useApp();
  const [unlocked, setUnlocked] = useState(false);
  const lockEnabled = Boolean(settings.appLockEnabled && settings.appLockPinHash && settings.appLockSalt);

  useEffect(() => {
    const size = settings.fontSize ?? 'normal';
    if (size === 'normal') delete document.documentElement.dataset.fontSize;
    else document.documentElement.dataset.fontSize = size;
  }, [settings.fontSize]);

  useEffect(() => {
    if (ready && !lockEnabled) setUnlocked(true);
  }, [ready, lockEnabled]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && lockEnabled) setUnlocked(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [lockEnabled]);

  if (!ready) return <LoadingShell />;
  if (error) {
    return (
      <div className="mx-auto max-w-md p-6">
        <div className="card p-5 text-center">
          <p className="text-[16px] font-semibold">دسترسی به حافظه محلی ممکن نشد</p>
          <p className="mt-2 text-[16px] leading-7 text-muted">{error}</p>
          <p className="mt-2 text-[16px] leading-6 text-muted">
            این نسخه از IndexedDB مرورگر استفاده می‌کند. حالت ناشناس یا محدودیت ذخیره‌سازی را بررسی کنید.
          </p>
        </div>
      </div>
    );
  }

  if (lockEnabled && !unlocked) {
    return (
      <AppLockScreen
        salt={settings.appLockSalt ?? ''}
        expectedHash={settings.appLockPinHash ?? ''}
        onUnlocked={() => setUnlocked(true)}
        onUpgrade={({ salt, hash }) => updateSettings({ appLockSalt: salt, appLockPinHash: hash })}
      />
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="inbox/new" element={<ComposePage />} />
        <Route path="inbox/:id" element={<ConversationPage />} />
        <Route path="outbox" element={<OutboxPage />} />
        <Route path="queue" element={<SendQueuePage />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="contacts/import" element={<ImportContactsPage />} />
        <Route path="contacts/new" element={<ContactEditorPage />} />
        <Route path="contacts/:id" element={<ContactEditorPage />} />
        <Route element={<BusinessOnly />}>
          <Route path="contacts/bulk-import" element={<BulkImportContactsPage />} />
          <Route path="archive" element={<ArchivePage />} />
          <Route path="campaigns" element={<CampaignsPage />} />
          <Route path="campaigns/new" element={<CampaignWizardPage />} />
          <Route path="campaigns/:id/edit" element={<CampaignWizardPage />} />
          <Route path="campaigns/:id" element={<CampaignDetailPage />} />
          <Route path="reports" element={<ReportsPage />} />
        </Route>
        <Route path="occasions" element={<OccasionsPage />} />
        <Route path="followups" element={<FollowUpsPage />} />
        <Route path="my-report" element={<MyReportPage />} />
        <Route path="sims" element={<SimManagerPage />} />
        <Route path="compliance" element={<CompliancePage />} />
        <Route path="costs" element={<CostsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="guide" element={<GuidePage />} />
        <Route path="home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
