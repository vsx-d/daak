// Render a portable, scannable contact card from public profile data only.
export async function contactCardImage(name: string, avatar: string | undefined, qr: string): Promise<File> {
  const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src;
  });
  const [code, mark, photo] = await Promise.all([
    load(qr), load(import.meta.env.BASE_URL + "favicon.svg"),
    avatar ? load(avatar).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 720; canvas.height = 900;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 720, 900);
  gradient.addColorStop(0, "#f3f7ff"); gradient.addColorStop(.55, "#e3e7fc"); gradient.addColorStop(1, "#a4d4fa");
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 720, 900);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 716, 896);
  ctx.save(); ctx.beginPath(); ctx.arc(110, 112, 54, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = "#c6dcf8"; ctx.fillRect(56, 58, 108, 108);
  if (photo) ctx.drawImage(photo, 56, 58, 108, 108);
  else {ctx.fillStyle = "#17344f"; ctx.font = "600 42px system-ui"; ctx.textAlign = "center"; ctx.fillText(name[0]?.toUpperCase() || "?", 110, 126);}
  ctx.restore();
  ctx.fillStyle = "#14243d"; ctx.font = "600 38px system-ui"; ctx.textBaseline = "middle";
  ctx.fillText(name, 190, 112, 465);
  ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.roundRect(76, 220, 568, 568, 24); ctx.fill();
  ctx.imageSmoothingEnabled = false; ctx.drawImage(code, 88, 232, 544, 544);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(mark, 56, 824, 44, 44);
  ctx.fillStyle = "#14243d"; ctx.font = "700 30px system-ui"; ctx.fillText("daak.", 112, 847);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error("Could not create contact card.")), "image/png"));
  return new File([blob], "daak-contact.png", { type: "image/png" });
}
