import { useEffect, useRef, useState } from "react";
import { Check, Flashlight, ScanLine, TriangleAlert } from "lucide-react";
import { Modal } from "./ui";

export type ScanResult = { ok: boolean; label: string };

type Detector = {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};

const formats = ["code_128", "ean_13", "ean_8", "upc_a", "code_39"];

export function CameraScanner({
  onCode,
  onClose,
}: {
  onCode: (code: string) => ScanResult;
  onClose: () => void;
}) {
  return (
    <Modal title="Scan with camera" onClose={onClose} className="co-scanner">
      <CameraView onCode={onCode} />
      <button
        type="button"
        className="co-button primary scan-done"
        onClick={onClose}
      >
        Done
      </button>
    </Modal>
  );
}

function CameraView({ onCode }: { onCode: (code: string) => ScanResult }) {
  const video = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [recent, setRecent] = useState<(ScanResult & { id: number })[]>([]);
  const trackRef = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    const element = video.current!;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopZxing: (() => void) | null = null;
    let lastCode = "";
    let emptySince: number | undefined;
    let sequence = 0;
    const frame = (raw?: string) => {
      if (stopped) return;
      const code = raw?.trim();
      if (!code) {
        const now = performance.now();
        emptySince ??= now;
        if (now - emptySince >= 750) lastCode = "";
        return;
      }
      emptySince = undefined;
      if (code === lastCode) return;
      lastCode = code;
      const result = onCodeRef.current(code);
      const id = ++sequence;
      setRecent((list) => [{ ...result, id }, ...list].slice(0, 5));
      try {
        navigator.vibrate?.(result.ok ? 60 : [40, 60, 40]);
      } catch {
        /* Optional feedback. */
      }
      beep(result.ok);
    };
    const stop = () => {
      stopped = true;
      window.clearTimeout(timer);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
      element.srcObject = null;
    };
    const leavePage = () => fail("Reopen the scanner to use the camera again.");
    const fail = (message: string) => {
      if (stopped) return;
      stop();
      setProblem(message);
    };
    const fallback = async () => {
      try {
        setReady(false);
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (stopped) return;
        const reader = new BrowserMultiFormatReader(undefined, {
          delayBetweenScanAttempts: 180,
          delayBetweenScanSuccess: 180,
        });
        const controls = reader.scan(
          element,
          (result) => frame(result?.getText()),
          (error) => {
            if (error)
              fail(
                "The barcode reader stopped. Reopen the scanner or enter the code in the search field.",
              );
          },
        );
        stopZxing = () => controls.stop();
        if (stopped) controls.stop();
        else setReady(true);
      } catch {
        fail(
          "The barcode reader could not start. Reopen the scanner or enter the code in the search field.",
        );
      }
    };
    const start = async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        return fail(
          "Open the shop over HTTPS or on localhost to use the camera.",
        );
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (error) {
        return fail(
          (error as Error).name === "NotAllowedError"
            ? "Allow camera access in your browser settings, then reopen the scanner."
            : "No camera could be opened on this device.",
        );
      }
      if (stopped) return stream.getTracks().forEach((track) => track.stop());
      const track = stream.getVideoTracks()[0];
      trackRef.current = track;
      track.addEventListener(
        "ended",
        () => fail("The camera disconnected. Reopen the scanner to try again."),
        { once: true },
      );
      element.srcObject = stream;
      await element.play();
      if (stopped) return;
      if ((track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch)
        setTorch(false);
      try {
        const Native = (
          window as unknown as { BarcodeDetector?: DetectorClass }
        ).BarcodeDetector;
        const supported = await Native?.getSupportedFormats?.();
        if (stopped) return;
        if (Native && supported?.includes("code_128")) {
          const detector = new Native({
            formats: formats.filter((f) => supported.includes(f)),
          });
          const scan = async () => {
            if (stopped) return;
            try {
              const found = await detector.detect(element);
              if (stopped) return;
              if (found.length <= 1) frame(found[0]?.rawValue);
              else emptySince = undefined;
              timer = window.setTimeout(scan, 180);
            } catch {
              if (!stopped) await fallback();
            }
          };
          setReady(true);
          void scan();
          return;
        }
      } catch {
        /* Some browsers advertise a detector that cannot open. */
      }
      if (!stopped) await fallback();
    };
    void start().catch(() =>
      fail(
        "The camera preview could not start. Reopen the scanner to try again.",
      ),
    );
    window.addEventListener("pagehide", leavePage);
    return () => {
      window.removeEventListener("pagehide", leavePage);
      stop();
    };
  }, []);

  const toggleTorch = async () => {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  };

  return (
    <>
      {problem ? (
        <div className="co-alert error" role="alert">
          <TriangleAlert size={17} /> {problem}
        </div>
      ) : (
        <div className="scan-stage">
          <video ref={video} playsInline muted aria-label="Camera view" />
          <span className="scan-frame" aria-hidden="true">
            <ScanLine size={36} />
          </span>
          {!ready && <p className="scan-wait">Opening the camera…</p>}
          {torch !== null && (
            <button
              type="button"
              className="co-button scan-torch"
              aria-pressed={torch}
              onClick={toggleTorch}
            >
              <Flashlight size={16} /> {torch ? "Light off" : "Light on"}
            </button>
          )}
        </div>
      )}
      {!problem && (
        <p className="co-help">
          Show one barcode at a time. To add another unit of the same item, move
          the label out of view for a second and show it again.
        </p>
      )}
      <ul className="scan-log" aria-live="polite">
        {recent.map((r) => (
          <li key={r.id} className={r.ok ? "is-ok" : "is-miss"}>
            {r.ok ? <Check size={15} /> : <TriangleAlert size={15} />} {r.label}
          </li>
        ))}
      </ul>
    </>
  );
}

// A short tone: higher when an item was added, lower when the code wasn't found.
function beep(ok: boolean) {
  try {
    const Context =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Context) return;
    const audio = new Context();
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = ok ? 1320 : 330;
    gain.gain.value = 0.08;
    tone.connect(gain).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + (ok ? 0.09 : 0.2));
    tone.onended = () => void audio.close();
  } catch {
    /* sound is optional */
  }
}
