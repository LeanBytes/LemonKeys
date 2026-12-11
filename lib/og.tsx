import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SHARE, SHARE_SIZE, type ShareName } from "./site";

// A share image: logo, headline, one line of detail. next/og bundles only Geist Regular and drops it once fonts are given,
// so both weights come from assets/fonts (SIL Open Font License, see OFL.txt there).
const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));
export async function ogImage(name: ShareName) {
  const { headline, detail } = SHARE[name];
  const [regular, bold] = await Promise.all([font("Geist-Regular.ttf"), font("Geist-Bold.ttf")]);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        background: "#f7f9ec",
        color: "#18181b",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", fontSize: 40, fontWeight: 700 }}>
        <svg width="56" height="56" viewBox="0 0 32 32" style={{ marginRight: 20 }}>
          <circle cx="16" cy="16" r="13" fill="#cfdd8a" stroke="#9fb444" strokeWidth="4" />
          <path d="M16 6.5v19M7.77 11.25l16.46 9.5M7.77 20.75l16.46-9.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
        LemonKeys
      </div>
      <div style={{ marginTop: 48, fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>{headline}</div>
      <div style={{ marginTop: 32, fontSize: 34, color: "#52525b" }}>{detail}</div>
    </div>,
    {
      ...SHARE_SIZE,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
