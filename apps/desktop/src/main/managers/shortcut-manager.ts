import { EventEmitter } from "events";
import { globalShortcut } from "electron";
import {
  SettingsService,
  type ShortcutsDisabledConfig,
} from "@/services/settings-service";
import { NativeBridge } from "@/services/platform/native-bridge-service";
import { getKeyNameFromPayload } from "@/utils/keycode-map";
import { isWindows } from "@/utils/platform";
import { KeyEventPayload, HelperEvent } from "@surasura/types";
import { logger } from "@/main/logger";
import {
  validateShortcutComprehensive,
  checkDuplicateWithAllShortcuts,
  type ShortcutType,
  type ValidationResult,
} from "@/utils/shortcut-validation";

const log = logger.main;

interface KeyInfo {
  key: string;
  timestamp: number;
}

interface ShortcutConfig {
  pushToTalk: string[];
  toggleRecording: string[];
  pasteLastTranscription: string[];
  selectionEdit: string[];
  cancelRecording: string[];
  selectPreset1: string[];
  selectPreset2: string[];
  selectPreset3: string[];
  selectPreset4: string[];
  selectPreset5: string[];
}

// Debounce delay for PTT release (ms)
// Prevents false releases from momentary modifier flag changes
const PTT_RELEASE_DEBOUNCE_MS = 50;

export class ShortcutManager extends EventEmitter {
  private activeKeys = new Map<string, KeyInfo>();
  private shortcuts: ShortcutConfig = {
    pushToTalk: [],
    toggleRecording: [],
    pasteLastTranscription: [],
    selectionEdit: [],
    cancelRecording: [],
    selectPreset1: [],
    selectPreset2: [],
    selectPreset3: [],
    selectPreset4: [],
    selectPreset5: [],
  };
  // Per-shortcut disabled state. A disabled shortcut keeps its binding but is
  // treated as not-pressed and is not synced to the native helper.
  private disabled: ShortcutsDisabledConfig = {
    pushToTalk: false,
    toggleRecording: false,
    pasteLastTranscription: false,
    selectionEdit: false,
    cancelRecording: false,
    selectPreset1: false,
    selectPreset2: false,
    selectPreset3: false,
    selectPreset4: false,
    selectPreset5: false,
  };
  private settingsService: SettingsService;
  private nativeBridge: NativeBridge | null = null;
  private isRecordingShortcut: boolean = false;
  private waitForAssignmentRelease = false;

  // PTT state tracking with debounce
  private previousKeys: string[] = [];
  private tapAction: "selection-edit-triggered" | "toggle-recording-triggered" | null = null;
  private lastEmittedPTTState: boolean = false;
  private pttReleaseDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(settingsService: SettingsService) {
    super();
    this.settingsService = settingsService;
  }

  async initialize(nativeBridge: NativeBridge | null) {
    this.nativeBridge = nativeBridge;
    await this.loadShortcuts();
    this.syncShortcutsToNative(); // fire-and-forget
    nativeBridge?.on("ready", () => void this.syncShortcutsToNative());
    this.setupEventListeners();
  }

  private async loadShortcuts() {
    try {
      const shortcuts = await this.settingsService.getShortcuts();
      const disabled = await this.settingsService.getShortcutsDisabled();
      // Push to Talk は廃止した。古い設定に残っていても使わない
      this.shortcuts = { ...shortcuts, pushToTalk: [] };
      this.disabled = disabled;
      log.info("Shortcuts loaded", { shortcuts, disabled });
    } catch (error) {
      log.error("Failed to load shortcuts", { error });
    }
  }

  /**
   * Sync the configured shortcuts to the native helper for key consumption.
   * This tells the native helper which key combinations to consume
   * (prevent default behavior like cursor movement for arrow keys).
   */
  private async syncShortcutsToNative() {
    if (!this.nativeBridge) {
      log.debug("Native bridge not available, skipping shortcut sync");
      return;
    }

    try {
      // Disabled shortcuts are synced as empty so the native helper does not
      // consume their keys.
      await this.nativeBridge.setShortcuts({
        pushToTalk: this.disabled.pushToTalk ? [] : this.shortcuts.pushToTalk,
        toggleRecording: this.disabled.toggleRecording
          ? []
          : this.shortcuts.toggleRecording,
        pasteLastTranscription: this.disabled.pasteLastTranscription
          ? []
          : this.shortcuts.pasteLastTranscription,
        selectionEdit: !this.disabled.selectionEdit
          ? this.shortcuts.selectionEdit : [],
        cancelRecording: this.disabled.cancelRecording
          ? []
          : this.shortcuts.cancelRecording,
      });
      log.info("Shortcuts synced to native helper");
    } catch (error) {
      log.error("Failed to sync shortcuts to native helper", { error });
    }
  }

  async reloadShortcuts() {
    await this.loadShortcuts();
    this.syncShortcutsToNative(); // fire-and-forget
  }

  /**
   * Set a shortcut with full validation.
   * Validates, persists, updates internal state, and syncs to native.
   */
  async setShortcut(
    type: ShortcutType,
    keys: string[],
  ): Promise<ValidationResult> {
    if (type === "pushToTalk" && keys.length > 0) {
      return { valid: false, error: "Push to Talk は廃止されました。音声入力のキーを使ってください" };
    }
    // Get the other shortcut for PTT/toggle cross-validation (subset warning)
    const otherShortcut =
      type === "pushToTalk"
        ? this.shortcuts.toggleRecording
        : this.shortcuts.pushToTalk;

    // Validate the shortcut (basic validation + subset warning)
    const result = validateShortcutComprehensive({
      currentShortcut: keys,
      otherShortcut,
      shortcutType: type,
      platform: process.platform,
    });

    if (!result.valid) {
      return result;
    }

    // Check for conflicts with ALL other shortcuts
    const duplicateCheck = checkDuplicateWithAllShortcuts(
      keys,
      type,
      this.shortcuts,
    );
    if (!duplicateCheck.valid) {
      return duplicateCheck;
    }

    // Persist to settings
    const updatedShortcuts = {
      ...this.shortcuts,
      [type]: keys,
    };
    await this.settingsService.setShortcuts(updatedShortcuts);

    // Update internal state
    this.shortcuts = updatedShortcuts;
    log.info("Shortcut updated", { type, keys });

    // Sync to native helper
    await this.syncShortcutsToNative();

    return result;
  }

  /**
   * Enable or disable a shortcut. The key binding is preserved; a disabled
   * shortcut is simply treated as inactive and not synced to native.
   */
  async setShortcutDisabled(
    type: ShortcutType,
    disabled: boolean,
  ): Promise<void> {
    await this.settingsService.setShortcutDisabled(type, disabled);
    this.disabled = { ...this.disabled, [type]: disabled };
    log.info("Shortcut disabled state updated", { type, disabled });
    await this.syncShortcutsToNative();
  }

  setIsRecordingShortcut(isRecording: boolean) {
    this.tapAction = null;
    this.previousKeys = [];
    this.isRecordingShortcut = isRecording;
    this.waitForAssignmentRelease = !isRecording && this.activeKeys.size > 0;
    log.info("Shortcut recording state changed", { isRecording });
  }

  private setupEventListeners() {
    if (!this.nativeBridge) {
      log.warn("Native bridge not available, shortcuts will not work");
      return;
    }

    this.nativeBridge.on("helperEvent", (event: HelperEvent) => {
      switch (event.type) {
        case "flagsChanged":
          this.handleFlagsChanged(event.payload);
          break;
        case "keyDown":
          this.handleKeyDown(event.payload);
          break;
        case "keyUp":
          this.handleKeyUp(event.payload);
          break;
      }
    });
  }

  private handleFlagsChanged(payload: KeyEventPayload) {
    // Track Fn key state
    if (payload.fnKeyPressed !== undefined) {
      if (payload.fnKeyPressed) {
        this.addActiveKey("Fn");
      } else {
        this.removeActiveKey("Fn");
      }
    }

    // Track modifier keys with platform-aware names
    const modifiers = [
      { flag: payload.metaKey, name: isWindows() ? "Win" : "Cmd" },
      { flag: payload.ctrlKey, name: "Ctrl" },
      { flag: payload.altKey, name: "Alt" },
      { flag: payload.shiftKey, name: "Shift" },
    ];

    modifiers.forEach(({ flag, name }) => {
      if (flag !== undefined) {
        if (flag) {
          this.addActiveKey(name);
        } else {
          this.removeActiveKey(name);
        }
      }
    });

    this.checkShortcuts();
  }

  private handleKeyDown(payload: KeyEventPayload) {
    const keyName = getKeyNameFromPayload(payload);
    if (keyName) {
      this.addActiveKey(keyName);
      this.checkShortcuts();
    }
  }

  private handleKeyUp(payload: KeyEventPayload) {
    const keyName = getKeyNameFromPayload(payload);
    if (keyName) {
      this.removeActiveKey(keyName);
      this.checkShortcuts();
    }
  }

  private addActiveKey(key: string) {
    this.activeKeys.set(key, { key, timestamp: Date.now() });
    this.emitActiveKeysChanged();
  }

  private removeActiveKey(key: string) {
    this.activeKeys.delete(key);
    this.emitActiveKeysChanged();
  }

  private emitActiveKeysChanged() {
    this.emit("activeKeysChanged", this.getActiveKeys());
  }

  getActiveKeys(): string[] {
    return Array.from(this.activeKeys.keys());
  }

  // Commit on release so Fn can be tapped alone or used as part of Cmd+Fn.
  private checkRecordingTap() {
    const previous = this.previousKeys;
    const keys = this.getActiveKeys();
    const added = keys.some(key => !previous.includes(key));
    const released = previous.some(key => !this.activeKeys.has(key));
    this.previousKeys = keys;
    if (!added && !released) return; // key repeat

    const action = this.tapAction;
    this.tapAction = null;
    if (released && !added && action) this.emit(action);
    if (!added || released) return;

    const edit = this.shortcuts.selectionEdit;
    if (!this.disabled.selectionEdit && edit.length === keys.length && edit.every(key => this.activeKeys.has(key))) {
      this.tapAction = "selection-edit-triggered";
    } else if (this.isToggleRecordingShortcutPressed()) {
      this.tapAction = "toggle-recording-triggered";
    }
  }

  private checkShortcuts() {
    // Skip shortcut detection when recording shortcuts
    if (this.isRecordingShortcut) {
      return;
    }

    if (this.waitForAssignmentRelease) {
      this.waitForAssignmentRelease = this.activeKeys.size > 0;
      return;
    }

    this.checkRecordingTap();

    // Check PTT shortcut with debounced release
    const isPTTPressed = this.isPTTShortcutPressed();

    if (isPTTPressed !== this.lastEmittedPTTState) {
      if (this.pttReleaseDebounceTimer) {
        clearTimeout(this.pttReleaseDebounceTimer);
        this.pttReleaseDebounceTimer = null;
      }

      if (isPTTPressed) {
        // Press: emit immediately
        this.lastEmittedPTTState = true;
        this.emit("ptt-state-changed", true);
      } else {
        // Release: debounce to avoid false releases from momentary flag changes
        this.pttReleaseDebounceTimer = setTimeout(() => {
          this.pttReleaseDebounceTimer = null;
          // Re-check if still released
          if (!this.isPTTShortcutPressed()) {
            this.lastEmittedPTTState = false;
            this.emit("ptt-state-changed", false);
          }
        }, PTT_RELEASE_DEBOUNCE_MS);
      }
    }

    // Check paste last transcription shortcut
    if (this.isPasteLastTranscriptionShortcutPressed()) {
      this.emit("paste-last-transcription-triggered");
    }

    // Check cancel recording shortcut
    if (this.isCancelRecordingShortcutPressed()) {
      this.emit("cancel-recording-triggered");
    }

    // Check preset selection shortcuts (Cmd/Ctrl + 1-5)
    const presetIndex = this.getPresetShortcutIndex();
    if (presetIndex !== null) {
      this.emit("select-preset-triggered", presetIndex);
    }
  }

  /**
   * Check if a preset selection shortcut is pressed
   * Returns the preset index (0-4) if pressed, null otherwise
   */
  private getPresetShortcutIndex(): number | null {
    const presetShortcuts = [
      this.shortcuts.selectPreset1,
      this.shortcuts.selectPreset2,
      this.shortcuts.selectPreset3,
      this.shortcuts.selectPreset4,
      this.shortcuts.selectPreset5,
    ];

    const activeKeysList = this.getActiveKeys();

    const presetDisabled = [
      this.disabled.selectPreset1,
      this.disabled.selectPreset2,
      this.disabled.selectPreset3,
      this.disabled.selectPreset4,
      this.disabled.selectPreset5,
    ];

    for (let i = 0; i < presetShortcuts.length; i++) {
      const shortcutKeys = presetShortcuts[i];
      if (!shortcutKeys || shortcutKeys.length === 0 || presetDisabled[i]) {
        continue;
      }

      // Exact match - only these keys pressed, no extra keys
      if (
        shortcutKeys.length === activeKeysList.length &&
        shortcutKeys.every((key) => activeKeysList.includes(key))
      ) {
        return i;
      }
    }

    return null;
  }

  private isPTTShortcutPressed(): boolean {
    if (this.disabled.pushToTalk) {
      return false;
    }
    const pttKeys = this.shortcuts.pushToTalk;
    if (!pttKeys || pttKeys.length === 0) {
      return false;
    }

    const activeKeysList = this.getActiveKeys();

    // PTT: subset match - all PTT keys must be pressed (can have extra keys)
    return pttKeys.every((key) => activeKeysList.includes(key));
  }

  private isToggleRecordingShortcutPressed(): boolean {
    if (this.disabled.toggleRecording) {
      return false;
    }
    const toggleKeys = this.shortcuts.toggleRecording;
    if (!toggleKeys || toggleKeys.length === 0) {
      return false;
    }

    const activeKeysList = this.getActiveKeys();

    // Toggle: exact match - only these keys pressed, no extra keys
    return (
      toggleKeys.length === activeKeysList.length &&
      toggleKeys.every((key) => activeKeysList.includes(key))
    );
  }

  private isPasteLastTranscriptionShortcutPressed(): boolean {
    if (this.disabled.pasteLastTranscription) {
      return false;
    }
    const pasteKeys = this.shortcuts.pasteLastTranscription;
    if (!pasteKeys || pasteKeys.length === 0) {
      return false;
    }

    const activeKeysList = this.getActiveKeys();

    // Paste: exact match - only these keys pressed, no extra keys
    return (
      pasteKeys.length === activeKeysList.length &&
      pasteKeys.every((key) => activeKeysList.includes(key))
    );
  }

  private isCancelRecordingShortcutPressed(): boolean {
    if (this.disabled.cancelRecording) {
      return false;
    }
    const cancelKeys = this.shortcuts.cancelRecording;
    if (!cancelKeys || cancelKeys.length === 0) {
      return false;
    }

    const activeKeysList = this.getActiveKeys();

    // Cancel: exact match - only these keys pressed, no extra keys
    return (
      cancelKeys.length === activeKeysList.length &&
      cancelKeys.every((key) => activeKeysList.includes(key))
    );
  }

  // Register/unregister global shortcuts (for non-Swift platforms)
  registerGlobalShortcuts() {
    // This can be implemented for Windows/Linux using Electron's globalShortcut
    // For now, we rely on Swift bridge for macOS
  }

  unregisterAllShortcuts() {
    globalShortcut.unregisterAll();
  }

  cleanup() {
    this.unregisterAllShortcuts();
    this.removeAllListeners();
    this.activeKeys.clear();
    if (this.pttReleaseDebounceTimer) {
      clearTimeout(this.pttReleaseDebounceTimer);
      this.pttReleaseDebounceTimer = null;
    }
  }
}
