// Getting a file out of the page. M6 adds the desktop app's own dialog here.
export interface SaveResult { ok: boolean; message: string }

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

interface Host { use?: (name: string) => Promise<{ save(f: { filename: string; data: string }): Promise<void> }> }

export async function saveText(name: string, text: string, type = 'application/json'): Promise<SaveResult> {
  const host = (globalThis as { claude?: Host }).claude;
  if (host) { // shown inside claude.ai, where plain downloads are blocked
    try {
      const downloads = await host.use!('downloads');
      try { await downloads.save({ filename: name, data: text }); return { ok: true, message: `Saved ${name}.` }; }
      catch (e) { if ((e as { code?: string })?.code === 'declined') return { ok: false, message: 'Not saved.' }; }
    } catch { /* no downloads here: copy instead */ }
    return await copyText(text) ? { ok: true, message: `Copied it: paste it into a file named ${name}.` } : { ok: false, message: "This view can't save or copy files." };
  }
  return download(name, new Blob([text], { type }));
}

/** Shown inside another site that blocks downloads and printing */
export const boxedIn = (): boolean => !!(globalThis as { claude?: Host }).claude;
export const saveZip = (name: string, bytes: Uint8Array): SaveResult => boxedIn() ? { ok: false, message: "This online copy can't save files. The app's own file can." } : download(name, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));

function download(name: string, blob: Blob): SaveResult {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { ok: true, message: `Saved ${name} to your downloads.` };
}
