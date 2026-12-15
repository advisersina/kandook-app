import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { useApp } from './store/AppStore';
import { Skeleton } from './components/ui';
import HomePage from './pages/HomePage';
import InboxPage from './pages/InboxPage';
import OutboxPage from './pages/OutboxPage';
import ConversationPage from './pages/ConversationPage';
import ComposePage from './pages/ComposePage';
import ContactsPage from './pages/ContactsPage';
import ContactEditorPage from './pages/ContactEditorPage';
import ImportContactsPage from './pages/ImportContactsPage';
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
import NotFoundPage from './pages/NotFoundPage';

function LoadingShell() {
  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <p className="pt-2 text-center text-xs text-muted">در حال آماده‌سازی داده محلی مکدان…</p>
    </div>
  );
}

export default function App() {
  const { ready, error } = useApp();
  if (!ready) return <LoadingShell />;
  if (error) {
    return (
      <div className="mx-auto max-w-md p-6">
        <div className="card p-5 text-center">
          <p className="text-[15px] font-semibold">دسترسی به حافظه محلی ممکن نشد</p>
          <p className="mt-2 text-[13px] leading-7 text-muted">{error}</p>
          <p className="mt-2 text-[12px] leading-6 text-muted">
            این نسخه از IndexedDB مرورگر استفاده می‌کند. حالت ناشناس یا محدودیت ذخیره‌سازی را بررسی کنید.
          </p>
        </div>
      </div>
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
        <Route path="archive" element={<ArchivePage />} />
        <Route path="contacts" element={<ContactsPage />} />
        <Route path="contacts/import" element={<ImportContactsPage />} />
        <Route path="contacts/new" element={<ContactEditorPage />} />
        <Route path="contacts/:id" element={<ContactEditorPage />} />
        <Route path="campaigns" element={<CampaignsPage />} />
        <Route path="campaigns/new" element={<CampaignWizardPage />} />
        <Route path="campaigns/:id/edit" element={<CampaignWizardPage />} />
        <Route path="campaigns/:id" element={<CampaignDetailPage />} />
        <Route path="occasions" element={<OccasionsPage />} />
        <Route path="sims" element={<SimManagerPage />} />
        <Route path="compliance" element={<CompliancePage />} />
        <Route path="reports" element={<ReportsPage />} />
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
