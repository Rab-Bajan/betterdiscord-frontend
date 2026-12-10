// W0 contract between App.tsx and the Settings page (owned by W6). Change only via the lead.
import type { CurrentUser } from '../../shared/types';
import type { ProfileUpdate } from '../auth/types';
import type { CallApi } from '../call/hooks/useCall';

export interface SettingsPageProps {
  currentUser: CurrentUser | null;
  onSaveProfile: (update: ProfileUpdate) => void;
  profileError: string | null;
  /** Opens the existing profile editor modal (avatar upload etc.). */
  onEditProfile: () => void;
  callApi: CallApi;
  onOpenSpeedTest: () => void;
  /** Present only for admins. */
  onOpenAdmin?: () => void;
  onLogout: () => void;
  onClose: () => void;
}
