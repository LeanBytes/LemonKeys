import { ImageResponse } from "next/og";

export const alt = "LemonKeys: keep your Lemon Squeezy license keys working";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
      <div style={{ marginTop: 48, fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>Keep your Lemon Squeezy license keys working</div>
      <div style={{ marginTop: 32, fontSize: 34, color: "#52525b" }}>
        One-click import · same License API · keys from Stripe Managed Payments
      </div>
    </div>,
    size,
  );
}
