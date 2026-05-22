import { useEffect, useRef, useState } from 'preact/hooks';

export type ShareDialogProps = {
  open: boolean;
  url: string;
  onClose: () => void;
};

export function ShareDialog({ open, url, onClose }: ShareDialogProps): preact.JSX.Element | null {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open && textareaRef.current) {
      textareaRef.current.select();
    }
    if (!open) setCopied(false);
  }, [open]);

  if (!open) return null;

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      textareaRef.current?.select();
      document.execCommand('copy');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  };

  return (
    <div class="iw-dialog__backdrop" onClick={onClose}>
      <div class="iw-dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Share this view</h2>
        <textarea
          ref={textareaRef}
          class="iw-dialog__url"
          readOnly
          rows={3}
          value={url}
          onClick={(e) => (e.currentTarget as HTMLTextAreaElement).select()}
        />
        <div class="iw-dialog__row">
          <button class="iw-btn" onClick={onClose}>
            Close
          </button>
          <button class="iw-btn iw-btn--accent" onClick={handleCopy}>
            {copied ? 'Copied' : 'Copy URL'}
          </button>
        </div>
      </div>
    </div>
  );
}
