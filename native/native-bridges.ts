/**
 * The kitchen's web code buzzes with navigator.vibrate and shares with
 * navigator.share. iOS web views support neither well, so inside the app they
 * are answered by the native Haptics and Share sheets instead. The screens
 * themselves don't change.
 */
import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Keyboard, KeyboardResize } from '@capacitor/keyboard';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function installNativeBridges() {
  // Celebrations and swipe ticks: a light tap for small moments, a firmer one for big ones.
  navigator.vibrate = ((pattern: VibratePattern | Iterable<number>) => {
    const steps = typeof pattern === 'number' ? [pattern] : [...pattern].filter((_, index) => index % 2 === 0);
    if (!steps.some(Boolean)) return true;
    const style = steps.length > 1 || Math.max(...steps) >= 30 ? ImpactStyle.Medium : ImpactStyle.Light;
    void Haptics.impact({ style });
    return true;
  }) as Navigator['vibrate'];

  navigator.canShare = () => true;
  navigator.share = async (data: ShareData = {}) => {
    const files: string[] = [];
    for (const file of data.files ?? []) {
      const written = await Filesystem.writeFile({
        path: `share-${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`,
        data: await blobToBase64(file),
        directory: Directory.Cache,
      });
      files.push(written.uri);
    }
    try {
      await Share.share({ title: data.title, text: data.text, url: data.url, files: files.length ? files : undefined, dialogTitle: data.title });
    } catch (error) {
      // Closing the sheet is not an error worth showing; match the web's AbortError.
      throw new DOMException(error instanceof Error ? error.message : 'Share cancelled', 'AbortError');
    } finally {
      for (const uri of files) void Filesystem.deleteFile({ path: uri }).catch(() => {});
    }
  };

  void StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  void Keyboard.setResizeMode({ mode: KeyboardResize.Native }).catch(() => {});
  installKeyboardInset();

  // Coming back to the app: let the kitchen refresh its shared data.
  void App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) window.dispatchEvent(new Event('focus'));
  });
}

/**
 * Keep what someone is typing in above the keyboard. Native resize should
 * shrink the web view, but on some iOS versions the keyboard still covers its
 * bottom. Whatever part of the screen the keyboard still covers goes into
 * --keyboard-inset (sheets and full-screen steps end above it), and the field
 * being typed in is scrolled into view once the keyboard is up.
 */
function installKeyboardInset() {
  const root = document.documentElement;
  let keyboardUp = false;
  const reveal = () => {
    const field = document.activeElement;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
    field.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  void Keyboard.addListener('keyboardWillShow', ({ keyboardHeight }) => {
    // With native resize working, the view already ends at the keyboard.
    const covered = keyboardHeight - (window.screen.height - window.innerHeight);
    root.style.setProperty('--keyboard-inset', `${Math.max(0, Math.round(covered))}px`);
  });
  void Keyboard.addListener('keyboardDidShow', () => {
    keyboardUp = true;
    requestAnimationFrame(reveal);
  });
  void Keyboard.addListener('keyboardWillHide', () => {
    keyboardUp = false;
    root.style.setProperty('--keyboard-inset', '0px');
  });
  // Moving to the next field while the keyboard stays up.
  document.addEventListener('focusin', () => {
    if (keyboardUp) window.setTimeout(reveal, 60);
  });
}

export function hideSplash() {
  void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
}
