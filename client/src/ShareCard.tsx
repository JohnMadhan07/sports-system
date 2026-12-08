import { useState } from "react";
import { BRAND } from "./brand.ts";
import type { PlayerRating } from "./api.ts";
import { btnPrimary, btnSecondary, ErrorText } from "./ui.tsx";

const W = 1080;
const H = 1920;
const VOLT = "#FFE500";
const BG = "#0B0B0A";
const INK = "#F5F4EC";
const MUTED = "#A9A79A";
const LINE = "#2B2B26";
const KIND = { doubles: "RANKED DOUBLES", mixed: "RANKED MIXED DOUBLES" } as const;

/** Draws the Instagram-story card (1080×1920) and returns it as a PNG blob. */
export async function renderShareCard(opts: { name: string; rating: PlayerRating; url: string }): Promise<Blob> {
  await Promise.all(
    ["400 200px 'Dela Gothic One'", "500 40px 'DM Mono'", "600 40px 'DM Sans'"].map((f) => document.fonts.load(f).catch(() => null)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const { rating: r } = opts;

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Glow behind the grade.
  const glow = ctx.createRadialGradient(W / 2, 820, 40, W / 2, 820, 620);
  glow.addColorStop(0, "rgba(255,229,0,0.28)");
  glow.addColorStop(1, "rgba(255,229,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 200, W, 1300);

  // Outline marquee rows.
  ctx.save();
  ctx.translate(W / 2, 330);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.font = "400 120px 'Dela Gothic One', 'Arial Black', sans-serif";
  ctx.textAlign = "center";
  ctx.strokeStyle = "#3A3A33";
  ctx.lineWidth = 2;
  ctx.strokeText("SMASH · RALLY · DROP · SMASH", 0, 0);
  ctx.fillStyle = VOLT;
  ctx.fillText("RANK UP · RANK UP · RANK UP", 0, 130);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = VOLT;
  ctx.font = "400 56px 'Dela Gothic One', 'Arial Black', sans-serif";
  ctx.fillText(BRAND.toUpperCase(), 80, 140);

  ctx.textAlign = "center";
  ctx.fillStyle = MUTED;
  ctx.font = "500 40px 'DM Mono', monospace";
  ctx.fillText(KIND[r.kind] + (r.provisional ? " · PROVISIONAL" : ""), W / 2, 560);

  ctx.fillStyle = VOLT;
  ctx.shadowColor = "rgba(255,229,0,0.7)";
  ctx.shadowBlur = 60;
  ctx.font = "400 520px 'Dela Gothic One', 'Arial Black', sans-serif";
  ctx.fillText(r.grade, W / 2, 1060);
  ctx.shadowBlur = 0;

  ctx.fillStyle = INK;
  ctx.font = "500 150px 'DM Mono', monospace";
  ctx.fillText(String(r.rating), W / 2, 1250);

  if (r.lastChange) {
    ctx.fillStyle = r.lastChange > 0 ? VOLT : MUTED;
    ctx.font = "500 52px 'DM Mono', monospace";
    ctx.fillText(`${r.lastChange > 0 ? "▲ +" : "▼ −"}${Math.abs(r.lastChange)} last event`, W / 2, 1340);
  }

  // Name, shrunk to fit.
  ctx.fillStyle = INK;
  let size = 96;
  do {
    ctx.font = `400 ${size}px 'Dela Gothic One', 'Arial Black', sans-serif`;
    size -= 4;
  } while (ctx.measureText(opts.name).width > W - 160 && size > 40);
  ctx.fillText(opts.name, W / 2, 1520);

  ctx.fillStyle = LINE;
  ctx.fillRect(80, 1640, W - 160, 2);
  ctx.fillStyle = MUTED;
  ctx.font = "500 36px 'DM Mono', monospace";
  ctx.fillText("CHENNAI · VERIFIED RESULTS", W / 2, 1720);
  // The full profile link goes in the share text; the card shows the site.
  ctx.fillStyle = INK;
  ctx.font = "500 40px 'DM Mono', monospace";
  ctx.fillText(new URL(opts.url).host, W / 2, 1790, W - 160);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("render failed"))), "image/png"));
}

/** Buttons to share (where the browser can share files) or download the card, plus a preview. */
export function ShareCardButton({ name, playerId, ratings }: { name: string; playerId: string; ratings: PlayerRating[] }) {
  const rated = ratings.filter((r) => r.eventsPlayed > 0);
  const options = rated.length ? rated : ratings;
  const [kind, setKind] = useState(options[0]?.kind);
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);
  const [error, setError] = useState("");
  if (!options.length) return null;
  const rating = options.find((r) => r.kind === kind) ?? options[0]!;
  const url = `${location.origin}/p/${playerId}`;

  const make = async () => {
    setError("");
    try {
      const blob = await renderShareCard({ name, rating, url });
      const file = new File([blob], `${name.replace(/\s+/g, "-").toLowerCase()}-${rating.kind}-card.png`, { type: "image/png" });
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ url: URL.createObjectURL(blob), file });
    } catch {
      setError("Couldn't make the card on this device.");
    }
  };

  const share = async () => {
    if (!preview) return;
    const data = { files: [preview.file], title: `${name} · ${rating.grade} ${rating.rating}`, text: url };
    if (navigator.canShare?.(data)) {
      await navigator.share(data).catch(() => {});
    } else {
      const a = document.createElement("a");
      a.href = preview.url;
      a.download = preview.file.name;
      a.click();
    }
  };

  return (
    <section className="mt-10">
      <h2 className="m-0 font-display text-2xl font-normal">Share card</h2>
      <p className="mt-2 text-sm text-ink-label">A story-size image with the grade and rating, for Instagram or WhatsApp status.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {options.length > 1 &&
          options.map((r) => (
            <button
              key={r.kind}
              type="button"
              aria-pressed={kind === r.kind}
              onClick={() => (setKind(r.kind), setPreview(null))}
              className={`min-h-11 cursor-pointer rounded border px-4 font-mono text-[13px] uppercase ${
                kind === r.kind ? "border-volt bg-volt text-on-volt" : "border-line bg-transparent text-ink-soft"
              }`}
            >
              {r.kind === "mixed" ? "Mixed" : "Doubles"}
            </button>
          ))}
        <button type="button" className={preview ? btnSecondary : btnPrimary} onClick={() => void make()}>
          {preview ? "Remake card" : "Make card"}
        </button>
        {preview && (
          <button type="button" className={btnPrimary} onClick={() => void share()}>
            Share or save
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {preview && <img src={preview.url} alt={`Share card: ${name}, ${rating.grade} ${rating.rating}`} className="mt-5 w-full max-w-[270px] rounded-[10px] border border-line" />}
    </section>
  );
}
