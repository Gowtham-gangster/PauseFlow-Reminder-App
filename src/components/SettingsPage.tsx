import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { androidScheduler, type AndroidSchedulerDiagnostics } from '../platform/androidScheduler';
import { detectPlatform } from '../platform/systemLifecycle';
import { authService } from '../services/authService';
import { syncService } from '../services/syncService';
import { pauseService } from '../services/pauseService';
import { Card, Button, Toggle, Badge, BrandLogo, useToast } from './ui';
import { formatUserTime } from '../utils/timeFormat';
import {
  Settings,
  Clock,
  Globe,
  Sliders,
  Pause,
  Play,
  Shield,
  Info,
  AlertTriangle,
  Activity,
  Zap,
  Smartphone,
  RefreshCw,
  User,
  Trash2,
  X,
} from 'lucide-react';

const COMMON_TIMEZONES = [
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'America/New_York', label: 'America/New York (Eastern Time, UTC-5 / UTC-4)' },
  { value: 'America/Chicago', label: 'America/Chicago (Central Time, UTC-6 / UTC-5)' },
  { value: 'America/Denver', label: 'America/Denver (Mountain Time, UTC-7 / UTC-6)' },
  { value: 'America/Los_Angeles', label: 'America/Los Angeles (Pacific Time, UTC-8 / UTC-7)' },
  { value: 'America/Anchorage', label: 'America/Anchorage (Alaska Time, UTC-9)' },
  { value: 'Pacific/Honolulu', label: 'Pacific/Honolulu (Hawaii Time, UTC-10)' },
  { value: 'America/Sao_Paulo', label: 'America/Sao Paulo (Brasilia Time, UTC-3)' },
  { value: 'Europe/London', label: 'Europe/London (GMT / BST, UTC+0 / UTC+1)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (Central European Time, UTC+1 / UTC+2)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (Central European Time, UTC+1 / UTC+2)' },
  { value: 'Europe/Helsinki', label: 'Europe/Helsinki (Eastern European Time, UTC+2 / UTC+3)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (Gulf Standard Time, UTC+4)' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (India Standard Time, UTC+5:30)' },
  { value: 'Asia/Bangkok', label: 'Asia/Bangkok (Indochina Time, UTC+7)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (Singapore Time, UTC+8)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (Japan Standard Time, UTC+9)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST, UTC+10 / UTC+11)' },
  { value: 'Pacific/Auckland', label: 'Pacific/Auckland (New Zealand Time, UTC+12 / UTC+13)' },
];

export const SettingsPage: React.FC = () => {
  const {
    currentUser,
    generalSettings,
    setGeneralSettings,
    pauseState,
    setPauseDuration,
    currentDeviceTimestamp,
    logout,
  } = useApp();

  const { showToast } = useToast();
  const isAndroid = detectPlatform() === 'android';

  const [activeSubTab, setActiveSubTab] = useState<
    'general' | 'pause' | 'privacy' | 'diagnostics' | 'about'
  >('general');

  const [androidDiag, setAndroidDiag] = useState<AndroidSchedulerDiagnostics | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>(() => formatUserTime(new Date(), generalSettings.timeFormat, generalSettings.timezone));

  // Custom Pause state
  const [customPauseMins, setCustomPauseMins] = useState<number>(45);

  // Delete Account Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const refreshDiagnostics = async () => {
    if (detectPlatform() === 'android') {
      const aDiag = await androidScheduler.getDiagnostics();
      setAndroidDiag(aDiag);
    }
  };

  useEffect(() => {
    refreshDiagnostics();
  }, [activeSubTab, currentDeviceTimestamp]);

  const handleOpenExactAlarmSettings = async () => {
    await androidScheduler.openExactAlarmSettings();
    showToast('Opening Android Alarms & Reminders settings...', 'info');
  };

  const handleOpenBatterySettings = async () => {
    await androidScheduler.openBatteryOptimizationSettings();
    showToast('Opening Android Battery Optimization settings...', 'info');
  };

  // Auto-detect device timezone
  const handleAutoDetectTimezone = () => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    setGeneralSettings({ ...generalSettings, timezone: detected });
    showToast(`Timezone updated to ${detected}`, 'success');
  };



  // Manual Cloud Sync
  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      const res = await syncService.syncUserAccount(currentUser?.id || 'guest');
      if (res.success) {
        setLastSyncTime(formatUserTime(new Date(), generalSettings.timeFormat, generalSettings.timezone));
        showToast('Settings & reminder schedules synchronized with cloud ✓', 'success');
      } else {
        showToast(`Sync notice: ${res.error || 'Check network connection'}`, 'info');
      }
    } catch {
      showToast('Sync failed. Please check network connection.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };



  // Delete Account
  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Please type DELETE in capital letters to confirm.');
      return;
    }
    if (!deletePassword) {
      setDeleteError('Please enter your account password.');
      return;
    }

    setDeleteLoading(true);
    try {
      const res = await authService.deleteAccount(deletePassword);
      if (res.error) {
        setDeleteError(res.error);
        setDeleteLoading(false);
      } else {
        setDeleteModalOpen(false);
        await logout();
      }
    } catch {
      setDeleteError('Failed to delete account. Please verify password and connection.');
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-8 select-none animate-fade-in">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Manage your personal preferences and account privacy.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Navigation Sub-Tabs: one row on phones, a side list on wider screens */}
        <div className="grid grid-flow-col auto-cols-fr gap-1 p-1 rounded-[var(--radius-lg)] bg-[var(--bg-subtle)] md:col-span-4 md:block md:self-start md:space-y-1 md:p-0 md:bg-transparent">
          {[
            { id: 'general' as const, label: 'General', short: 'General', icon: Settings },
            { id: 'pause' as const, label: 'Pause Reminders', short: 'Pause', icon: Pause },
            { id: 'privacy' as const, label: 'Privacy & Account', short: 'Account', icon: Shield },
            ...(isAndroid
              ? [{ id: 'diagnostics' as const, label: 'Android Diagnostics', short: 'Device', icon: Activity }]
              : []),
            { id: 'about' as const, label: 'About', short: 'About', icon: Info },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as any)}
                aria-label={tab.label}
                className={`w-full min-w-0 min-h-[56px] flex flex-col items-center justify-center gap-1 px-1 py-2 rounded-[var(--radius-md)] text-[11px] font-semibold transition-all cursor-pointer md:min-h-0 md:flex-row md:justify-start md:gap-3 md:px-3.5 md:py-2.5 md:text-xs ${
                  isActive
                    ? 'bg-[var(--bg-surface)] text-[var(--water-primary)] shadow-sm md:bg-[var(--bg-subtle)] md:text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Icon className="w-5 h-5 md:w-4 md:h-4" />
                <span className="md:hidden">{tab.short}</span>
                <span className="hidden md:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Area */}
        <div className="md:col-span-8 space-y-6">
          {/* ========================================================
              1. GENERAL SUBTAB (Theme, Time Format, Timezone)
              ======================================================== */}
          {activeSubTab === 'general' && (
            <Card variant="default" padding="lg" className="space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-semibold text-base text-[var(--text-primary)]">General Settings</h2>
                  <p className="text-xs text-[var(--text-secondary)]">Customized for your user account</p>
                </div>
                <Badge variant="water">User-Scoped</Badge>
              </div>

              {/* Theme Selection: System, Light, Dark */}
              <div className="space-y-3">
                <label className="text-xs font-semibold text-[var(--text-secondary)] block">
                  Theme Appearance
                </label>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { id: 'system' as const, label: 'System' },
                    { id: 'light' as const, label: 'Light' },
                    { id: 'dark' as const, label: 'Dark' },
                  ].map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setGeneralSettings({ ...generalSettings, theme: mode.id })}
                      className={`p-3.5 rounded-[var(--radius-md)] border font-semibold text-xs transition-all cursor-pointer text-center ${
                        generalSettings.theme === mode.id
                          ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] text-[var(--text-primary)] shadow-sm'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Time Format: 12-hour vs 24-hour */}
              <div className="space-y-3 pt-2">
                <label className="text-xs font-semibold text-[var(--text-secondary)] block">
                  Time Format
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { id: '12h' as const, label: '12-Hour (AM/PM)', example: '2:30 PM' },
                    { id: '24h' as const, label: '24-Hour', example: '14:30' },
                  ].map((fmt) => (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setGeneralSettings({ ...generalSettings, timeFormat: fmt.id })}
                      className={`p-3.5 rounded-[var(--radius-md)] border text-left text-xs transition-all cursor-pointer ${
                        generalSettings.timeFormat === fmt.id
                          ? 'bg-[var(--bg-subtle)] border-[var(--text-primary)] text-[var(--text-primary)] shadow-sm'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                      }`}
                    >
                      <span className="block font-bold">{fmt.label}</span>
                      <span className="text-[11px] text-[var(--text-muted)] block mt-0.5">
                        e.g. {fmt.example}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Timezone Selection */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    Timezone
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoDetectTimezone}
                    className="text-[11px] text-[var(--water-primary)] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Globe className="w-3 h-3" /> Auto-Detect Device Timezone
                  </button>
                </div>
                <select
                  value={generalSettings.timezone || 'UTC'}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, timezone: e.target.value })}
                  className="form-input text-xs"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                  {!COMMON_TIMEZONES.find((tz) => tz.value === generalSettings.timezone) && (
                    <option value={generalSettings.timezone}>{generalSettings.timezone}</option>
                  )}
                </select>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Used for calculating scheduled daily start/end occurrences.
                </p>
              </div>

              {/* Startup & Tray Options */}
              <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)]">
                <Toggle
                  label="Start on system startup"
                  description="Automatically start reminders when your computer or device starts."
                  checked={generalSettings.startOnStartup}
                  onChange={(checked) =>
                    setGeneralSettings({ ...generalSettings, startOnStartup: checked })
                  }
                />

                <Toggle
                  label="Minimize to system tray"
                  description="Closing window minimizes PauseFlow to the system tray."
                  checked={generalSettings.minimizeToTray}
                  onChange={(checked) =>
                    setGeneralSettings({ ...generalSettings, minimizeToTray: checked })
                  }
                />
              </div>
            </Card>
          )}

          {/* ========================================================
              4. PAUSE REMINDERS SUBTAB
              ======================================================== */}
          {activeSubTab === 'pause' && (() => {
            const isPaused = pauseService.isRemindersPaused(pauseState, currentDeviceTimestamp || Date.now());
            return (
            <Card variant="default" padding="lg" className="space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-semibold text-base text-[var(--text-primary)]">
                    Pause Reminders
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Temporarily silence all hydration and screen break alerts
                  </p>
                </div>
                <Badge variant={isPaused ? 'warning' : 'success'}>
                  {isPaused ? 'Paused' : 'Active'}
                </Badge>
              </div>

              {isPaused && (
                <div className="p-4 rounded-[var(--radius-lg)] bg-[var(--warning-subtle)] border border-[var(--warning-border)] text-xs text-[var(--warning-primary)] flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold">
                    <Clock className="w-4 h-4" />
                    <span>
                      Reminders paused until{' '}
                      {pauseState.pauseUntil
                        ? formatUserTime(new Date(pauseState.pauseUntil), generalSettings.timeFormat, generalSettings.timezone)
                        : 'later'}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPauseDuration(null)}
                    leftIcon={<Play className="w-3 h-3" />}
                  >
                    Resume Now
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => setPauseDuration(30)}
                  className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)] border border-[var(--border-subtle)] text-left transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[var(--warning-primary)]" />
                    <span className="font-bold text-xs text-[var(--text-primary)]">30 Minutes</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] mt-1 block">
                    Quick pause for short meetings or phone calls.
                  </span>
                </button>

                <button
                  onClick={() => setPauseDuration(60)}
                  className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)] border border-[var(--border-subtle)] text-left transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[var(--warning-primary)]" />
                    <span className="font-bold text-xs text-[var(--text-primary)]">1 Hour</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] mt-1 block">
                    Focus block for deep work sessions.
                  </span>
                </button>

                <button
                  onClick={() => setPauseDuration('tomorrow')}
                  className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-muted)] border border-[var(--border-subtle)] text-left transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[var(--screen-primary)]" />
                    <span className="font-bold text-xs text-[var(--text-primary)]">Today</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] mt-1 block">
                    Silence remainder of the day (resumes tomorrow 8:00 AM).
                  </span>
                </button>

                <div className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-[var(--water-primary)]" />
                    <span className="font-bold text-xs text-[var(--text-primary)]">Custom Duration</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={customPauseMins}
                      onChange={(e) => setCustomPauseMins(Math.max(1, parseInt(e.target.value) || 1))}
                      className="form-input text-xs py-1.5 px-2.5 flex-1"
                      placeholder="Minutes"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setPauseDuration(customPauseMins)}
                    >
                      Pause
                    </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })()}

          {/* ========================================================
              5. PRIVACY & ACCOUNT SUBTAB
              ======================================================== */}
          {activeSubTab === 'privacy' && (
            <Card variant="default" padding="lg" className="space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-semibold text-base text-[var(--text-primary)]">
                    Privacy & Account
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Account details, multi-device synchronization, and data lifecycle
                  </p>
                </div>
                <Badge variant="water">Isolated</Badge>
              </div>

              {/* 1. Account Section */}
              <div className="p-4 rounded-[var(--radius-lg)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[var(--water-subtle)] text-[var(--water-primary)] flex items-center justify-center font-bold">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">
                      {currentUser?.display_name || 'PauseFlow Member'}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {currentUser?.email || 'Local User'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1 border-t border-[var(--border-subtle)]">
                  <div>
                    <span className="text-[11px] text-[var(--text-muted)] block">User ID:</span>
                    <span className="font-mono text-[11px] text-[var(--text-primary)]">
                      {currentUser?.id || 'guest'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--text-muted)] block">Member Since:</span>
                    <span className="text-[11px] text-[var(--text-primary)]">
                      {currentUser?.created_at
                        ? new Date(currentUser.created_at).toLocaleDateString()
                        : 'Today'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. Data Synchronization */}
              <div className="p-4 rounded-[var(--radius-lg)] bg-[var(--bg-subtle)] border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-[var(--text-primary)] block">
                      Data Synchronization
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Last synced: {lastSyncTime}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleManualSync}
                    disabled={isSyncing}
                    leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />}
                  >
                    {isSyncing ? 'Syncing...' : 'Sync Now'}
                  </Button>
                </div>
              </div>

              {/* 3. Danger Zone: Delete Account */}
              <div className="p-4 rounded-[var(--radius-lg)] bg-rose-500/5 border border-rose-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-rose-500">Delete Account</h3>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Permanently purge all sync configurations, reminder logs, and user settings.
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteConfirmText('');
                      setDeletePassword('');
                      setDeleteModalOpen(true);
                    }}
                    leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                  >
                    Delete Account
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* ========================================================
              6. ANDROID DIAGNOSTICS SUBTAB (Android Only)
              ======================================================== */}
          {activeSubTab === 'diagnostics' && isAndroid && (
            <Card variant="default" padding="lg" className="space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-semibold text-base text-[var(--text-primary)]">
                    Android Diagnostics
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Exact alarms, background intents, and OS diagnostics
                  </p>
                </div>
                <Badge variant="water">Android Native</Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">SDK & Device</span>
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    {androidDiag?.manufacturer} {androidDiag?.model} (API {androidDiag?.sdkInt})
                  </span>
                </div>

                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] space-y-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">Exact Alarm Permission</span>
                  <span
                    className={`text-sm font-bold ${
                      androidDiag?.canScheduleExactAlarms
                        ? 'text-[var(--success-primary)]'
                        : 'text-[var(--warning-primary)]'
                    }`}
                  >
                    {androidDiag?.canScheduleExactAlarms ? 'GRANTED ✓' : 'ACTION REQUIRED ⚠'}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleOpenExactAlarmSettings}
                  leftIcon={<Zap className="w-3.5 h-3.5" />}
                >
                  Enable Precise Reminders
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleOpenBatterySettings}
                  leftIcon={<Smartphone className="w-3.5 h-3.5" />}
                >
                  Battery Optimization
                </Button>
              </div>
            </Card>
          )}

          {/* ========================================================
              7. ABOUT SUBTAB
              ======================================================== */}
          {activeSubTab === 'about' && (
            <Card variant="default" padding="lg" className="space-y-4 text-center py-8">
              <BrandLogo size="xl" showText={false} className="mx-auto" />
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[var(--text-primary)]">PauseFlow</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Drink. Look Away. Feel Better.
                </p>
                <p className="text-xs text-[var(--text-secondary)] pt-2 max-w-sm mx-auto leading-relaxed">
                  A calm, multi-user wellness companion designed to keep you hydrated and relaxed through intelligent timed water and screen breaks.
                </p>
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* ==========================================
          MODAL: DELETE ACCOUNT CONFIRMATION
          ========================================== */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
          <div className="relative w-full max-w-md bg-[var(--bg-secondary)] border border-rose-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 animate-scale-up">
            <button
              onClick={() => setDeleteModalOpen(false)}
              className="absolute top-4 right-4 p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--bg-tertiary)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-2">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold text-rose-500">Permanently Delete Account</h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                This action is irreversible. All of your synced break schedules, logs, and settings will be permanently erased.
              </p>
            </div>

            {deleteError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{deleteError}</span>
              </div>
            )}

            <form onSubmit={handleDeleteAccount} className="space-y-4">
              <div className="form-group">
                <label className="form-label text-xs">
                  Type <strong className="text-rose-400 font-mono">DELETE</strong> to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="form-input text-sm font-mono"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label text-xs">Account Password</label>
                <input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="••••••••"
                  className="form-input text-sm"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setDeleteModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  type="submit"
                  disabled={
                    deleteLoading ||
                    deleteConfirmText.trim().toUpperCase() !== 'DELETE' ||
                    !deletePassword
                  }
                >
                  {deleteLoading ? 'Deleting Account...' : 'Permanently Delete'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
