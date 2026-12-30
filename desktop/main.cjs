// PauseFlow Windows Native Background Desktop Application & Scheduler Daemon
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, powerMonitor, nativeImage, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const url = require('url');

// Chromium command line flags for Windows compatibility
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu-sandbox');

// Global Uncaught Exception & Promise Rejection Handlers
process.on('uncaughtException', (err) => {
  console.error('[PauseFlow UncaughtException]', err);
  try {
    dialog.showErrorBox('PauseFlow Unexpected Error', `An error occurred: ${err?.message || err}`);
  } catch (_) {}
});

process.on('unhandledRejection', (reason) => {
  console.error('[PauseFlow UnhandledRejection]', reason);
});

// Ensure explicit, consistent application identity and durable storage partition
app.name = 'PauseFlow';
try {
  app.setAppUserModelId('com.pauseflow.desktop');
  const appData = app.getPath('appData');
  const oldUserData = path.join(appData, 'EyeFlow');
  const newUserData = path.join(appData, 'PauseFlow');

  // Migrate existing data from %APPDATA%\EyeFlow if %APPDATA%\PauseFlow does not exist
  if (fs.existsSync(oldUserData) && !fs.existsSync(newUserData)) {
    try {
      fs.cpSync(oldUserData, newUserData, { recursive: true });
      console.log('[PauseFlow] Migrated user data directory from EyeFlow to PauseFlow successfully.');
    } catch (migErr) {
      console.error('[PauseFlow] Migration warning:', migErr);
    }
  }

  app.setPath('userData', newUserData);
} catch (_) {}

// Paths resolution
const userDataPath = app.getPath('userData');
const configFilePath = path.join(userDataPath, 'pauseflow_desktop_config.json');
const logFilePath = path.join(userDataPath, 'pauseflow_startup.log');

// Migrate legacy config file if old one exists in directory
try {
  const legacyConfigFile = path.join(userDataPath, 'eyeflow_desktop_config.json');
  if (fs.existsSync(legacyConfigFile) && !fs.existsSync(configFilePath)) {
    fs.copyFileSync(legacyConfigFile, configFilePath);
  }
} catch (_) {}

function logToFile(...args) {
  const line = `[${new Date().toISOString()}] ${args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ')}\n`;
  try {
    fs.appendFileSync(logFilePath, line, 'utf8');
  } catch (_) {}
  console.log(...args);
}

logToFile('[PauseFlow] Process boot starting...');
logToFile('[PauseFlow] Process argv:', process.argv);
logToFile('[PauseFlow] AppPath:', app.getAppPath());
logToFile('[PauseFlow] UserData:', userDataPath);

// Deterministic resource path resolvers for both development and packaged production
function getRendererPath() {
  const candidates = [
    path.join(app.getAppPath(), 'dist', 'index.html'),
    path.join(__dirname, '..', 'dist', 'index.html'),
    path.join(process.resourcesPath, 'app.asar', 'dist', 'index.html'),
    path.join(process.resourcesPath, 'app', 'dist', 'index.html'),
    path.join(__dirname, 'dist', 'index.html'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return candidates[0];
}

function getPreloadPath() {
  const candidates = [
    path.join(__dirname, 'preload.cjs'),
    path.join(app.getAppPath(), 'desktop', 'preload.cjs'),
    path.join(process.resourcesPath, 'app.asar', 'desktop', 'preload.cjs'),
    path.join(process.resourcesPath, 'app', 'desktop', 'preload.cjs'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return candidates[0];
}

function getAppIcon() {
  const candidates = [
    path.join(__dirname, 'icon.ico'),
    path.join(__dirname, 'appIcon.png'),
    path.join(app.getAppPath(), 'desktop', 'icon.ico'),
    path.join(app.getAppPath(), 'desktop', 'appIcon.png'),
    path.join(process.resourcesPath, 'app.asar', 'desktop', 'icon.ico'),
    path.join(process.resourcesPath, 'app.asar', 'desktop', 'appIcon.png'),
    path.join(process.resourcesPath, 'desktop', 'icon.ico'),
    path.join(process.resourcesPath, 'desktop', 'appIcon.png'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) return img;
      }
    } catch (_) {}
  }
  return undefined;
}

function getTrayIcon() {
  const candidates = [
    path.join(__dirname, 'trayIcon.png'),
    path.join(app.getAppPath(), 'desktop', 'trayIcon.png'),
    path.join(process.resourcesPath, 'app.asar', 'desktop', 'trayIcon.png'),
    path.join(process.resourcesPath, 'desktop', 'trayIcon.png'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) return img;
      }
    } catch (_) {}
  }

  // Failsafe embedded 32x32 PauseFlow RGBA icon
  const rawPng = Buffer.from(
    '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',
    'base64'
  );
  return nativeImage.createFromBuffer(rawPng);
}

// Default initial configuration
const DEFAULT_CONFIG = {
  // No reminders until someone signs in. Remembered, so they start with Windows even offline.
  signedIn: false,
  water: {
    enabled: true,
    startTime: '08:00',
    endTime: '22:00',
    intervalMinutes: 60,
    durationMinutes: 2,
    reminderStyle: 'popup',
  },
  screen: {
    enabled: true,
    startTime: '09:00',
    endTime: '23:00',
    screenIntervalMinutes: 30,
    breakDurationMinutes: 5,
    reminderStyle: 'fullscreen',
  },
  pauseState: {
    isPaused: false,
    pauseUntil: null,
    pauseMinutes: null,
  },
  general: {
    startOnStartup: true,
    minimizeToTray: true,
  },
};

// Deep merge helper to prevent nested config loss
function deepMerge(target, source) {
  const output = { ...target };
  if (source && typeof source === 'object') {
    for (const key of Object.keys(source)) {
      if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
        output[key] = deepMerge(target[key] || {}, source[key]);
      } else if (source[key] !== undefined) {
        output[key] = source[key];
      }
    }
  }
  return output;
}

// YYYY-MM-DD in the device's own timezone (toISOString would give the UTC date,
// which differs from the phone's date for part of every day)
function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// State Manager
class ConfigStore {
  constructor() {
    this.config = this.load();
  }

  load() {
    try {
      if (fs.existsSync(configFilePath)) {
        const raw = fs.readFileSync(configFilePath, 'utf8');
        return deepMerge(DEFAULT_CONFIG, JSON.parse(raw));
      }
    } catch (err) {
      console.error('[ConfigStore] Failed to load config:', err);
    }
    return { ...DEFAULT_CONFIG };
  }

  save(newConfig) {
    this.config = deepMerge(this.config, newConfig);
    try {
      fs.writeFileSync(configFilePath, JSON.stringify(this.config, null, 2), 'utf8');
    } catch (err) {
      console.error('[ConfigStore] Failed to save config:', err);
    }
  }
}

const configStore = new ConfigStore();

// Multi-Monitor Active Display Calculation
function getActiveDisplayBounds() {
  try {
    const cursorPoint = screen.getCursorScreenPoint();
    const activeDisplay = screen.getDisplayNearestPoint(cursorPoint);
    if (activeDisplay && activeDisplay.bounds) {
      return activeDisplay.bounds;
    }
  } catch (err) {
    console.warn('[Screen] Could not get display nearest cursor:', err);
  }
  try {
    const primary = screen.getPrimaryDisplay();
    if (primary && primary.bounds) {
      return primary.bounds;
    }
  } catch (err) {
    console.warn('[Screen] Could not get primary display:', err);
  }
  return { x: 0, y: 0, width: 1920, height: 1080 };
}

// Diagnostic Startup Logging
const rendererPath = getRendererPath();
const preloadPath = getPreloadPath();

console.log('[PauseFlow] Application starting...');
console.log('[PauseFlow] Packaged:', app.isPackaged);
console.log('[PauseFlow] App path:', app.getAppPath());
console.log('[PauseFlow] Resources path:', process.resourcesPath);
console.log('[PauseFlow] __dirname:', __dirname);
console.log('[PauseFlow] Renderer:', rendererPath);
console.log('[PauseFlow] Renderer exists:', fs.existsSync(rendererPath));
console.log('[PauseFlow] Preload:', preloadPath);
console.log('[PauseFlow] Preload exists:', fs.existsSync(preloadPath));

if (process.argv.includes('--diagnostic') || process.argv.includes('-d')) {
  console.log('====================================');
  console.log('   PauseFlow Diagnostic State Log   ');
  console.log('====================================');
  console.log('Config File:', configFilePath);
  console.log('Config State:', JSON.stringify(configStore.config, null, 2));
  console.log('====================================');
}

// Helper to load bundled HTML reliably with optional query parameters
function loadAppFile(targetWindow, queryParams = {}) {
  const query = new URLSearchParams(queryParams).toString();
  const fileTarget = getRendererPath();
  const fileUrl = url.pathToFileURL(fileTarget).href + (query ? `?${query}` : '');

  targetWindow.loadURL(fileUrl).catch((err1) => {
    console.warn('[PauseFlow Loader] loadURL failed:', err1?.message);
    targetWindow.loadFile(fileTarget, { query: queryParams }).catch((err2) => {
      console.error('[PauseFlow Loader] All loader strategies failed:', err2);
      dialog.showErrorBox(
        'PauseFlow Resource Error',
        `PauseFlow could not load its application interface.\n\nPath: ${fileTarget}\nError: ${err2?.message || err2}`
      );
    });
  });
}

// ========================================================
// 1. NATIVE BACKGROUND SCHEDULER ENGINE (ZERO CPU IDLE)
// ========================================================
class NativeBackgroundScheduler {
  constructor() {
    this.waterTimer = null;
    this.screenTimer = null;
    this.firedSlots = new Set();
    this.todayCompletedWater = [];
    this.todayCompletedScreen = [];
    this.midnightTimer = null;
    this.pauseTimer = null;

    // Exact event-driven midnight rollover timer (zero continuous polling wakeups)
    this.scheduleMidnightRollover();
  }

  scheduleMidnightRollover() {
    if (this.midnightTimer) clearTimeout(this.midnightTimer);
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2); // 2 seconds past midnight
    const delay = Math.max(1000, tomorrow.getTime() - now.getTime());
    this.midnightTimer = setTimeout(() => {
      console.log('[Native Scheduler] Date rolled over at midnight. Resetting daily slots.');
      this.firedSlots.clear();
      this.todayCompletedWater = [];
      this.todayCompletedScreen = [];
      this.reschedule();
      this.scheduleMidnightRollover();
    }, delay);
  }

  // Dynamic occurrence generator derived from device clock
  generateDailyOccurrences(baseDate, startTime, endTime, intervalMinutes) {
    const [startH, startM] = (startTime || '08:00').split(':').map(Number);
    const [endH, endM] = (endTime || '22:00').split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    const interval = Math.max(5, intervalMinutes || 30);

    const occurrences = [];
    for (let m = startMinutes; m <= endMinutes; m += interval) {
      const hour = Math.floor(m / 60);
      const minute = m % 60;
      const timeString = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

      const slotDate = new Date(baseDate);
      slotDate.setHours(hour, minute, 0, 0);

      occurrences.push({
        timeString,
        timestamp: slotDate.getTime(),
      });
    }
    return occurrences;
  }

  // Dynamic next occurrence calculation strictly in the future (> currentTimestamp + 1000ms)
  findNextOccurrence(now, startTime, endTime, intervalMinutes) {
    const currentTimestamp = now.getTime();
    const [startH, startM] = (startTime || '08:00').split(':').map(Number);
    const [endH, endM] = (endTime || '22:00').split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const interval = Math.max(5, intervalMinutes || 30);
    const intervalMs = interval * 60 * 1000;

    const todayStart = new Date(now);
    todayStart.setHours(startH, startM, 0, 0);
    const todayStartTimestamp = todayStart.getTime();

    const todayEnd = new Date(now);
    todayEnd.setHours(endH, endM, 0, 0);
    const todayEndTimestamp = todayEnd.getTime();

    // 1. Before today's start -> next occurrence is today's start
    if (currentTimestamp < todayStartTimestamp) {
      return {
        timeString: startTime,
        timestamp: todayStartTimestamp,
        isTomorrow: false,
      };
    }

    // 2. Active Window
    if (currentTimestamp <= todayEndTimestamp) {
      const elapsedMs = Math.max(0, currentTimestamp - todayStartTimestamp);
      const intervalsElapsed = Math.floor(elapsedMs / intervalMs);

      for (let idx = intervalsElapsed; ; idx++) {
        const candidateTimestamp = todayStartTimestamp + idx * intervalMs;
        if (candidateTimestamp > todayEndTimestamp) break;

        // STRICT GUARANTEE: Must be strictly in the future
        if (candidateTimestamp > currentTimestamp + 1000) {
          const cDate = new Date(candidateTimestamp);
          const timeString = `${String(cDate.getHours()).padStart(2, '0')}:${String(
            cDate.getMinutes()
          ).padStart(2, '0')}`;

          return {
            timeString,
            timestamp: candidateTimestamp,
            isTomorrow: false,
          };
        }
      }
    }

    // 3. After today's end -> tomorrow start
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(startH, startM, 0, 0);

    return {
      timeString: startTime,
      timestamp: tomorrow.getTime(),
      isTomorrow: true,
    };
  }

  // Recalculates and arms background sleep timers for upcoming future occurrences
  reschedule() {
    if (this.waterTimer) clearTimeout(this.waterTimer);
    if (this.screenTimer) clearTimeout(this.screenTimer);
    if (this.pauseTimer) clearTimeout(this.pauseTimer);

    const now = new Date();
    const cfg = configStore.config;

    if (!cfg.signedIn) {
      updateTrayMenu(null, null, false);
      return;
    }

    const isPaused =
      cfg.pauseState.isPaused &&
      cfg.pauseState.pauseUntil &&
      new Date(cfg.pauseState.pauseUntil).getTime() > now.getTime();

    if (isPaused) {
      // Wake up again when the pause ends, even if the app stays in the tray
      const resumeIn = new Date(cfg.pauseState.pauseUntil).getTime() - now.getTime();
      this.pauseTimer = setTimeout(() => this.reschedule(), resumeIn + 500);
      updateTrayMenu(null, null, true);
      return;
    }

    // 1. Water Reminder Scheduling (strictly future timers only)
    let nextWater = null;
    if (cfg.water.enabled) {
      nextWater = this.findNextOccurrence(
        now,
        cfg.water.startTime,
        cfg.water.endTime,
        cfg.water.intervalMinutes
      );

      if (nextWater && !nextWater.isTomorrow) {
        const delay = nextWater.timestamp - Date.now();
        if (delay > 1000) {
          this.waterTimer = setTimeout(() => {
            this.triggerRealReminder('water', nextWater);
          }, delay);
        }
      }
    }

    // 2. Look Outside Screen Break Scheduling (strictly future timers only)
    let nextScreen = null;
    if (cfg.screen.enabled) {
      nextScreen = this.findNextOccurrence(
        now,
        cfg.screen.startTime,
        cfg.screen.endTime,
        cfg.screen.screenIntervalMinutes
      );

      if (nextScreen && !nextScreen.isTomorrow) {
        const delay = nextScreen.timestamp - Date.now();
        if (delay > 1000) {
          this.screenTimer = setTimeout(() => {
            this.triggerRealReminder('screen', nextScreen);
          }, delay);
        }
      }
    }

    // Update dynamic System Tray tooltip and menu
    updateTrayMenu(nextWater, nextScreen, isPaused);

    // Notify React UI via IPC if active (Dashboard schedule display only, never pops up mainWindow)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('status-updated', {
        nextWater,
        nextScreen,
        isPaused,
      });
    }

    console.log(
      `[Native Scheduler] Device Clock: ${now.toLocaleTimeString()} | Next Water: ${
        nextWater?.timeString || 'None'
      } | Next Screen: ${nextScreen?.timeString || 'None'}`
    );
  }

  // Fires real background reminder: Opens full-display input blocking reminder window
  // mainWindow remains untouched (minimized / in tray / in background)
  triggerRealReminder(category, occurrence) {
    // Same ID as the phone and web use, so one occurrence is one database row
    const slotId = `${category}:${localDateString(new Date(occurrence.timestamp))}:${occurrence.timeString}`;

    if (this.firedSlots.has(slotId)) return;
    this.firedSlots.add(slotId);

    const cfg = configStore.config;

    // Don't remind (or record a completion) on a day the user switched off
    const activeDays = cfg[category].activeDays;
    if (activeDays?.length && !activeDays.includes(new Date(occurrence.timestamp).getDay())) {
      setTimeout(() => this.reschedule(), 2000);
      return;
    }
    const durationSeconds =
      category === 'water'
        ? (cfg.water.durationMinutes || 2) * 60
        : (cfg.screen.breakDurationMinutes || 5) * 60;

    console.log(`[Native Scheduler] Real reminder due: ${slotId} (${durationSeconds}s)`);

    // 1. Native Windows Notification
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: category === 'water' ? '💧 WATER BREAK' : '👀 LOOK OUTSIDE',
          body:
            category === 'water'
              ? 'Time to drink some water. Stay refreshed and hydrated.'
              : 'Give your eyes a short break. Look away from the screen.',
          silent: false,
        }).show();
      }
    } catch (err) {
      console.warn('[Notification] Failed to show notification:', err);
    }

    // 2. Add to active reminders and show inside the dedicated full-display input-blocking overlay window
    addActiveReminder({
      type: category,
      category,
      occurrenceId: slotId,
      slotId,
      durationSeconds,
      durationMs: durationSeconds * 1000,
      endTimestamp: Date.now() + durationSeconds * 1000,
      scheduledAt: occurrence.timeString,
      triggeredAt: Date.now(),
      isPreview: false,
    });

    // 3. Notify mainWindow immediately that real reminder was triggered
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('reminder-triggered', {
        type: category,
        slotId,
        scheduledAt: new Date(occurrence.timestamp).toISOString(),
        triggeredAt: Date.now(),
        durationSeconds,
      });
    }

    // Schedule subsequent slot dynamically
    setTimeout(() => {
      this.reschedule();
    }, 2000);
  }

  resetToday() {
    this.firedSlots.clear();
    this.todayCompletedWater = [];
    this.todayCompletedScreen = [];
    this.reschedule();
  }
}

const scheduler = new NativeBackgroundScheduler();

// ========================================================
// 2. FULL-DISPLAY INPUT-BLOCKING OVERLAY WINDOW MANAGEMENT
// ========================================================
let mainWindow = null;
let reminderWindow = null;
let tray = null;

// Single Source of Truth for Live Active Reminders
const activeRemindersMap = new Map();
const activeReminderTimersMap = new Map();

function createMainWindow(options = {}) {
  const shouldShow = options.show !== undefined ? options.show : true;

  mainWindow = new BrowserWindow({
    width: 1040,
    height: 760,
    minWidth: 700,
    minHeight: 550,
    title: 'PauseFlow',
    icon: getAppIcon(),
    show: shouldShow,
    backgroundColor: '#090d16',
    frame: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: getPreloadPath(),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      // Keep the live sync connection responsive while hidden in the tray
      backgroundThrottling: false,
    },
  });

  // Explicitly remove application menu at window level
  mainWindow.setMenu(null);
  mainWindow.setMenuBarVisibility(false);

  logToFile(`[Electron] Main window created (show=${shouldShow})`);
  loadAppFile(mainWindow, { mode: 'dashboard' });

  mainWindow.webContents.on('did-fail-load', (_e, errorCode, errorDescription) => {
    console.error('[MainWindow] Failed to load index.html:', errorCode, errorDescription);
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[MainWindow] Render process gone:', JSON.stringify(details));
  });

  // Closing main window hides to tray instead of exiting
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      logToFile('[Electron] Main window hidden to tray');
    }
  });

  mainWindow.on('closed', () => {
    logToFile('[Electron] Main window closed');
    mainWindow = null;
  });
}

// Desktop reminder presentation completion function (Presentation-only: does NOT author database completion)
function completeActiveReminderItem(type, slotId, isPreview) {
  // The app window answers our "expired" message with a skip call for the same slot.
  // Ignoring finished slots stops that from looping forever and swallowing later reminders.
  if (!activeRemindersMap.has(slotId)) return;

  console.log(`[Reminder] DESKTOP_DISMISSED: ${type} (${slotId}) [desktop_triggered != completed]`);

  // Clear native timer for this slot
  if (activeReminderTimersMap.has(slotId)) {
    clearTimeout(activeReminderTimersMap.get(slotId));
    activeReminderTimersMap.delete(slotId);
  }

  if (!isPreview) {
    scheduler.reschedule();

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('native-reminder-expired', {
        type,
        slotId,
        dismissedAt: new Date().toISOString(),
      });
    }
  }

  activeRemindersMap.delete(slotId);
  console.log(`[Reminder] ACTIVE_REMINDERS remaining: ${activeRemindersMap.size}`);

  // If no more reminders remain active, close and destroy the overlay window IMMEDIATELY
  if (activeRemindersMap.size === 0) {
    console.log('[Reminder] OVERLAY_CLOSE — releasing input block');
    if (reminderWindow && !reminderWindow.isDestroyed()) {
      reminderWindow.destroy();
      reminderWindow = null;
    }
    console.log('[Reminder] INPUT_BLOCK_RELEASED — desktop interaction restored');
  } else {
    // Other reminder is still counting down; update remaining reminders in the overlay
    console.log('[Reminder] keeping overlay because other reminder is still active');
    if (reminderWindow && !reminderWindow.isDestroyed()) {
      reminderWindow.webContents.send('active-reminders-updated', Array.from(activeRemindersMap.values()));
    }
  }
}

// Authoritative lifecycle expiration/skip function
function expireActiveReminderItem(type, slotId, isPreview) {
  if (!activeRemindersMap.has(slotId)) return;

  console.log(`[Reminder] EXPIRE/SKIP: ${type} (${slotId})`);

  // Clear native timer for this slot
  if (activeReminderTimersMap.has(slotId)) {
    clearTimeout(activeReminderTimersMap.get(slotId));
    activeReminderTimersMap.delete(slotId);
  }

  if (!isPreview) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('native-reminder-expired', {
        type,
        slotId,
        expiredAt: new Date().toISOString(),
      });
    }
    scheduler.reschedule();
  }

  activeRemindersMap.delete(slotId);
  console.log(`[Reminder] ACTIVE_REMINDERS remaining: ${activeRemindersMap.size}`);

  if (activeRemindersMap.size === 0) {
    console.log('[Reminder] OVERLAY_CLOSE — releasing input block');
    if (reminderWindow && !reminderWindow.isDestroyed()) {
      reminderWindow.destroy();
      reminderWindow = null;
    }
    console.log('[Reminder] INPUT_BLOCK_RELEASED — desktop interaction restored');
  } else {
    if (reminderWindow && !reminderWindow.isDestroyed()) {
      reminderWindow.webContents.send('active-reminders-updated', Array.from(activeRemindersMap.values()));
    }
  }
}

// Adds an active reminder (Water, Look Outside, or both) and manages ONE dedicated full-display input-blocking overlay
function addActiveReminder(item) {
  // Prevent duplicate occurrence
  if (activeRemindersMap.has(item.occurrenceId) || activeRemindersMap.has(item.slotId)) {
    console.log(`[Reminder] ${item.slotId} is already active.`);
    return;
  }

  activeRemindersMap.set(item.slotId, item);
  console.log(`[Reminder] START ${item.type} | END_TIMESTAMP: ${new Date(item.endTimestamp).toLocaleTimeString()}`);
  console.log(`[Reminder] ACTIVE_REMINDERS count: ${activeRemindersMap.size}`);

  // Schedule native countdown dismissal timer in the main process
  const remainingMs = Math.max(0, item.endTimestamp - Date.now());
  const nativeTimer = setTimeout(() => {
    completeActiveReminderItem(item.type, item.slotId, item.isPreview);
  }, remainingMs);
  activeReminderTimersMap.set(item.slotId, nativeTimer);

  const displayBounds = getActiveDisplayBounds();

  // If overlay window does NOT exist or is destroyed, create full-display input-blocking window
  if (!reminderWindow || reminderWindow.isDestroyed()) {
    reminderWindow = new BrowserWindow({
      x: displayBounds.x,
      y: displayBounds.y,
      width: displayBounds.width,
      height: displayBounds.height,
      icon: getAppIcon(),
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      closable: false,
      alwaysOnTop: true,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      skipTaskbar: false, // Normal Windows Alt+Tab support
      focusable: true,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: getPreloadPath(),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
      },
    });

    reminderWindow.setMenu(null);
    reminderWindow.setMenuBarVisibility(false);
    reminderWindow.setIgnoreMouseEvents(false); // Capture mouse input everywhere across the display

    loadAppFile(reminderWindow, { mode: 'reminder' });

    reminderWindow.once('ready-to-show', () => {
      if (reminderWindow && !reminderWindow.isDestroyed()) {
        reminderWindow.show();
        // Windows shrinks a new window to leave the taskbar free; sizing it again covers it
        reminderWindow.setBounds(displayBounds);
        reminderWindow.focus();
        try {
          reminderWindow.setAlwaysOnTop(true, 'screen-saver');
        } catch (_) {
          reminderWindow.setAlwaysOnTop(true);
        }
      }
    });

    reminderWindow.webContents.once('did-finish-load', () => {
      if (reminderWindow && !reminderWindow.isDestroyed()) {
        reminderWindow.webContents.send('active-reminders-updated', Array.from(activeRemindersMap.values()));
      }
    });

    // Refuse the taskbar's close button and Alt+F4. The countdown ends it with destroy(),
    // which skips this event.
    reminderWindow.on('close', (e) => {
      if (!app.isQuitting) e.preventDefault();
    });

    reminderWindow.on('closed', () => {
      logToFile('[Electron] Reminder overlay window closed');
      reminderWindow = null;
    });
  } else {
    // Window is ALREADY open (e.g. Look Outside is added while Water is counting down)
    reminderWindow.setBounds(displayBounds);
    if (!reminderWindow.isVisible()) {
      reminderWindow.show();
    }
    reminderWindow.focus();
    try {
      reminderWindow.setAlwaysOnTop(true, 'screen-saver');
    } catch (_) {
      reminderWindow.setAlwaysOnTop(true);
    }
    reminderWindow.webContents.send('active-reminders-updated', Array.from(activeRemindersMap.values()));
  }
}

// ========================================================
// 3. SYSTEM TRAY IMPLEMENTATION
// ========================================================
function createSystemTray() {
  try {
    const trayIcon = getTrayIcon();
    tray = new Tray(trayIcon);
    tray.setToolTip('PauseFlow — Digital Wellness Background Daemon');

    tray.on('double-click', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      } else {
        createMainWindow();
      }
    });

    updateTrayMenu(null, null, false);
    console.log('[PauseFlow] Tray initialized');
  } catch (err) {
    console.warn('[SystemTray] Tray initialization warning:', err);
  }
}

function updateTrayMenu(nextWater, nextScreen, isPaused) {
  if (!tray) return;

  const waterStr = nextWater ? nextWater.timeString : 'Disabled / None';
  const screenStr = nextScreen ? nextScreen.timeString : 'Disabled / None';

  tray.setToolTip(
    isPaused
      ? 'PauseFlow — Reminders Paused'
      : `PauseFlow\n💧 Water: ${waterStr}\n👀 Look Outside: ${screenStr}`
  );

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open PauseFlow',
      click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        } else {
          createMainWindow();
        }
      },
    },
    { type: 'separator' },
    {
      label: `💧 Next Water: ${waterStr}`,
      enabled: false,
    },
    {
      label: `👀 Next Screen Break: ${screenStr}`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: isPaused ? '▶ Resume Reminders' : '⏸ Pause for 1 Hour',
      click: () => {
        if (isPaused) {
          configStore.config.pauseState = { isPaused: false, pauseUntil: null, pauseMinutes: null };
        } else {
          const pauseUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
          configStore.config.pauseState = { isPaused: true, pauseUntil, pauseMinutes: 60 };
        }
        configStore.save(configStore.config);
        scheduler.reschedule();
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
          mainWindow.webContents.send('onNativePauseStateChange', configStore.config.pauseState);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Exit PauseFlow',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

// ========================================================
// 4. NATIVE IPC COMMUNICATION BRIDGE
// ========================================================
function setupIpcHandlers() {
  ipcMain.handle('getSchedulerStatus', () => {
    const now = new Date();
    const cfg = configStore.config;
    const nextWater = cfg.water.enabled
      ? scheduler.findNextOccurrence(now, cfg.water.startTime, cfg.water.endTime, cfg.water.intervalMinutes)
      : null;
    const nextScreen = cfg.screen.enabled
      ? scheduler.findNextOccurrence(now, cfg.screen.startTime, cfg.screen.endTime, cfg.screen.screenIntervalMinutes)
      : null;

    return {
      config: cfg,
      nextWater,
      nextScreen,
      deviceTimestamp: Date.now(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  });

  // The app window reports sign-in and sign-out
  ipcMain.handle('setSignedIn', (_e, signedIn) => {
    configStore.config.signedIn = Boolean(signedIn);
    configStore.save(configStore.config);
    if (!signedIn) {
      for (const timer of activeReminderTimersMap.values()) clearTimeout(timer);
      activeReminderTimersMap.clear();
      activeRemindersMap.clear();
      if (reminderWindow && !reminderWindow.isDestroyed()) {
        reminderWindow.destroy();
        reminderWindow = null;
      }
    }
    scheduler.reschedule();
    return { success: true };
  });

  ipcMain.handle('getActiveReminders', () => {
    return Array.from(activeRemindersMap.values());
  });

  ipcMain.handle('getReminderData', () => {
    return Array.from(activeRemindersMap.values())[0] || null;
  });

  ipcMain.handle('completeReminderItem', (_e, type, slotId, isPreview) => {
    completeActiveReminderItem(type, slotId, Boolean(isPreview));
    return { success: true };
  });

  ipcMain.handle('completeReminder', (_e, category, slotId) => {
    completeActiveReminderItem(category, slotId, false);
    return { success: true };
  });

  ipcMain.handle('skipReminderItem', (_e, type, slotId, isPreview) => {
    expireActiveReminderItem(type, slotId, Boolean(isPreview));
    return { success: true };
  });

  ipcMain.handle('skipReminder', (_e, category, slotId) => {
    expireActiveReminderItem(category, slotId, false);
    return { success: true };
  });

  ipcMain.handle('closeReminderWindow', () => {
    for (const timer of activeReminderTimersMap.values()) {
      clearTimeout(timer);
    }
    activeReminderTimersMap.clear();
    activeRemindersMap.clear();
    if (reminderWindow && !reminderWindow.isDestroyed()) {
      reminderWindow.destroy();
      reminderWindow = null;
    }
    return { success: true };
  });

  ipcMain.handle('updateWaterConfig', (_e, newWaterConfig) => {
    configStore.config.water = { ...configStore.config.water, ...newWaterConfig };
    configStore.save(configStore.config);
    scheduler.reschedule();
    return { success: true };
  });

  ipcMain.handle('updateScreenConfig', (_e, newScreenConfig) => {
    configStore.config.screen = { ...configStore.config.screen, ...newScreenConfig };
    configStore.save(configStore.config);
    scheduler.reschedule();
    return { success: true };
  });

  ipcMain.handle('pauseReminders', (_e, minutes) => {
    if (minutes === null) {
      configStore.config.pauseState = { isPaused: false, pauseUntil: null, pauseMinutes: null };
    } else {
      const until = new Date(Date.now() + minutes * 60 * 1000).toISOString();
      configStore.config.pauseState = { isPaused: true, pauseUntil: until, pauseMinutes: minutes };
    }
    configStore.save(configStore.config);
    scheduler.reschedule();
    return { success: true };
  });

  ipcMain.handle('resumeReminders', () => {
    configStore.config.pauseState = { isPaused: false, pauseUntil: null, pauseMinutes: null };
    configStore.save(configStore.config);
    scheduler.reschedule();
    return { success: true };
  });

  // Preview opens dedicated reminder overlay in preview mode (zero history/scheduler modification)
  ipcMain.handle('startPreview', (_e, category, durationSec) => {
    const duration = durationSec || 10;
    const slotId = `preview:${category}:${Date.now()}`;
    addActiveReminder({
      type: category,
      category,
      occurrenceId: slotId,
      slotId,
      durationSeconds: duration,
      durationMs: duration * 1000,
      endTimestamp: Date.now() + duration * 1000,
      scheduledAt: new Date().toLocaleTimeString(),
      triggeredAt: Date.now(),
      isPreview: true,
    });
    return { success: true };
  });

  ipcMain.handle('resetTodayData', () => {
    scheduler.resetToday();
    return { success: true };
  });

  ipcMain.handle('setStartWithWindows', (_e, enable) => {
    app.setLoginItemSettings({
      openAtLogin: enable,
      openAsHidden: true,
      args: ['--hidden'],
    });
    configStore.config.general.startOnStartup = enable;
    configStore.save(configStore.config);
    return { success: true };
  });

  ipcMain.handle('getStartWithWindows', () => {
    const settings = app.getLoginItemSettings();
    return settings.openAtLogin;
  });

  ipcMain.handle('minimizeToTray', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    return { success: true };
  });

  ipcMain.handle('showMainWindow', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      createMainWindow({ show: true });
    }
    return { success: true };
  });

  // V2 User-Scoped Schedule Synchronization Handlers
  let currentActiveUserId = null;
  const userDaemonTimers = new Map();

  ipcMain.handle('syncUserSchedule', (_e, userId, notifications) => {
    // 1. If switching user, cancel all previous user timers
    if (currentActiveUserId && currentActiveUserId !== userId) {
      for (const [key, timer] of userDaemonTimers.entries()) {
        clearTimeout(timer);
        userDaemonTimers.delete(key);
      }
    }
    currentActiveUserId = userId;

    // 2. Clear existing timers for this user
    for (const [key, timer] of userDaemonTimers.entries()) {
      if (key.startsWith(`${userId}:`)) {
        clearTimeout(timer);
        userDaemonTimers.delete(key);
      }
    }

    // 3. Queue future notifications
    if (Array.isArray(notifications)) {
      const now = Date.now();
      for (const notif of notifications) {
        if (notif.scheduledTimestamp > now + 1000) {
          const delay = notif.scheduledTimestamp - now;
          const key = `${userId}:${notif.id}`;
          const timer = setTimeout(() => {
            userDaemonTimers.delete(key);
            // Verify current active user is still matching
            if (currentActiveUserId !== userId) return;

            // Display non-intrusive native Windows Notification
            if (Notification.isSupported()) {
              const nativeNotif = new Notification({
                title: notif.title || (notif.category === 'water' ? '💧 Time for water' : '👁 Look outside'),
                body: notif.body || (notif.category === 'water' ? 'Take a short water break.' : 'Rest your eyes from the screen.'),
                icon: getTrayIcon(),
                silent: false,
              });

              nativeNotif.on('click', () => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                  if (mainWindow.isMinimized()) mainWindow.restore();
                  mainWindow.show();
                  mainWindow.focus();
                  mainWindow.webContents.send('notification-tap', {
                    category: notif.category,
                    slotId: notif.id,
                    userId,
                  });
                }
              });

              nativeNotif.show();
            }
          }, delay);

          userDaemonTimers.set(key, timer);
        }
      }
    }

    return { success: true, queuedCount: userDaemonTimers.size };
  });

  ipcMain.handle('cancelUserSchedule', (_e, userId) => {
    for (const [key, timer] of userDaemonTimers.entries()) {
      if (!userId || key.startsWith(`${userId}:`)) {
        clearTimeout(timer);
        userDaemonTimers.delete(key);
      }
    }
    if (currentActiveUserId === userId) {
      currentActiveUserId = null;
    }
    return { success: true };
  });

  ipcMain.handle('cancelAllReminders', () => {
    for (const timer of userDaemonTimers.values()) {
      clearTimeout(timer);
    }
    userDaemonTimers.clear();
    currentActiveUserId = null;
    return { success: true };
  });
}

// ========================================================
// 5. APPLICATION INITIALIZATION & POWER MONITOR
// ========================================================
// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
logToFile('[PauseFlow] Single instance lock acquired:', gotTheLock);

if (!gotTheLock) {
  logToFile('[PauseFlow] Another instance is already running. Quitting duplicate.');
  app.quit();
} else {
  app.on('second-instance', () => {
    logToFile('[PauseFlow] Second instance detected. Restoring/focusing main window.');
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else {
      createMainWindow({ show: true });
    }
  });

  app.whenReady().then(() => {
    // 1. Explicitly remove the default Electron File/Edit/View/Window menu globally
    Menu.setApplicationMenu(null);

    logToFile('[PauseFlow] Application initialized');
    logToFile('[PauseFlow] Electron application menu disabled (Menu.setApplicationMenu(null))');
    logToFile('[PauseFlow] Clearing transient reminder state');
    logToFile('[PauseFlow] Recalculating schedule from Date.now()');

    const isStartupLaunch =
      process.argv.includes('--hidden') ||
      process.argv.includes('--background') ||
      process.argv.includes('--minimized') ||
      Boolean(app.getLoginItemSettings && app.getLoginItemSettings().wasOpenedAsHidden);

    logToFile(`[PauseFlow] Startup launch check: isStartupLaunch=${isStartupLaunch}`);

    createMainWindow({ show: !isStartupLaunch });
    createSystemTray();
    setupIpcHandlers();

    // Ensure Windows Startup Registry entry (HKCU\Software\Microsoft\Windows\CurrentVersion\Run) is registered
    if (app.isPackaged || process.execPath.endsWith('PauseFlow.exe')) {
      try {
        const startOnStartup = configStore.config.general?.startOnStartup !== false;
        app.setLoginItemSettings({
          openAtLogin: startOnStartup,
          openAsHidden: true,
          args: ['--hidden'],
        });
        logToFile(`[PauseFlow] Synchronized Windows startup registry setting: openAtLogin=${startOnStartup}`);
      } catch (err) {
        logToFile('[PauseFlow] Failed to synchronize login item settings:', err);
      }
    }

    scheduler.reschedule();
    logToFile('[PauseFlow] Scheduler initialized');
    logToFile('[PauseFlow] Ready');

    // Sleep/Wake listener
    powerMonitor.on('resume', () => {
      console.log('[Native Scheduler] System resumed from sleep. Rescheduling on device clock.');
      scheduler.reschedule();
    });

    powerMonitor.on('unlock-screen', () => {
      scheduler.reschedule();
    });
  });

  app.on('before-quit', () => {
    logToFile('[PauseFlow] App preparing to quit (before-quit)');
    app.isQuitting = true;
  });

  app.on('will-quit', () => {
    logToFile('[PauseFlow] App will quit. Cleaning up system tray and timers.');
    if (tray) {
      try {
        tray.destroy();
        tray = null;
      } catch (_) {}
    }
  });

  app.on('window-all-closed', () => {
    // Keep background daemon alive in system tray on Windows unless quitting
    if (!app.isQuitting) {
      logToFile('[PauseFlow] All windows closed. Background daemon remaining in system tray.');
    }
  });
}
