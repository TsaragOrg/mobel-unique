import { ADMIN_COPY } from "../admin-copy";
import AdminSettingsPage from "../AdminSettingsPage";

export const metadata = {
  title: ADMIN_COPY.catalog.metadataTitles.settings,
};

export default function SettingsPage() {
  return <AdminSettingsPage />;
}
