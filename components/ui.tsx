import Link from "next/link";
import { appPrompt } from "@/lib/prompts";
import { CopyButton } from "./copy-button";

// The coding-assistant prompt with a copy button (dashboard and docs).
export function AgentPrompt({ apiBase = "https://api.lemonkeys.io" }: { apiBase?: string }) {
  const text = appPrompt(apiBase);
  return (
    <div className="not-prose my-4">
      <pre className="overflow-x-auto rounded-lg bg-zinc-950 p-4 text-sm leading-6 whitespace-pre-wrap text-zinc-100">{text}</pre>
      <CopyButton text={text} className="mt-3" />
    </div>
  );
}

// A lemon slice: rind, flesh, six segments. Same drawing as app/icon.svg and the Open Graph image.
export function LogoMark() {
  return (
    <span className="flex items-center gap-2 font-bold tracking-tight text-zinc-900">
      <svg aria-hidden viewBox="0 0 32 32" className="h-5 w-5 shrink-0">
        <circle cx="16" cy="16" r="13" strokeWidth="4" className="fill-lemon-300 stroke-lemon-500" />
        <path d="M16 6.5v19M7.77 11.25l16.46 9.5M7.77 20.75l16.46-9.5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </svg>
      LemonKeys
    </span>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href}>
      <LogoMark />
    </Link>
  );
}

// Heroku's official "Deploy to Heroku" button (icon and colors from herokucdn.com/deploy/button.svg),
// drawn at our button size and served locally, so visitors' browsers never contact Heroku's CDN.
export function HerokuButton({ href, className = "" }: { href: string; className?: string }) {
  return (
    <a href={href} className={`btn-heroku ${className}`}>
      <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4 shrink-0" fill="currentColor">
        <path d="M14.819,3.216 L9.103,0.25 C8.464,-0.082 7.536,-0.081 6.898,0.25 L1.181,3.216 C0.496,3.571 0,4.365 0,5.102 L0,11.035 C0,11.774 0.497,12.566 1.181,12.921 L4.039,14.404 C4.529,14.656 5.134,14.467 5.388,13.978 C5.642,13.487 5.451,12.884 4.961,12.629 L2.106,11.148 C2.068,11.124 2.008,11.039 2,11.035 L1.996,5.143 C2.008,5.098 2.068,5.013 2.103,4.991 L7.816,2.026 C7.897,1.991 8.106,1.992 8.181,2.025 L13.894,4.989 C13.932,5.013 13.992,5.098 14,5.102 L14.003,10.995 C13.992,11.039 13.932,11.124 13.898,11.146 L11.039,12.629 C10.549,12.884 10.358,13.487 10.612,13.978 C10.79,14.32 11.14,14.517 11.501,14.517 C11.656,14.517 11.814,14.481 11.961,14.404 L14.818,12.921 C15.503,12.566 16,11.774 16,11.035 L16,5.102 C16,4.365 15.504,3.571 14.819,3.216" />
        <path d="M11.707,9.707 C12.098,9.316 12.098,8.684 11.707,8.293 L8.708,5.294 C8.616,5.201 8.505,5.128 8.382,5.077 C8.138,4.976 7.862,4.976 7.618,5.077 C7.495,5.128 7.385,5.201 7.292,5.294 L4.293,8.293 C3.902,8.684 3.902,9.316 4.293,9.707 C4.488,9.902 4.744,10 5,10 C5.256,10 5.512,9.902 5.707,9.707 L7,8.414 L7,15 C7,15.553 7.447,16 8,16 C8.553,16 9,15.553 9,15 L9,8.414 L10.293,9.707 C10.488,9.902 10.744,10 11,10 C11.256,10 11.512,9.902 11.707,9.707" />
      </svg>
      Deploy to Heroku
    </a>
  );
}

// A link to another site, in a new tab. The arrow keeps the text's size and stays out of the underline.
export function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1 text-sm">
      {children}
      <svg aria-hidden viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 12 12 4M5.5 4H12v6.5" />
      </svg>
    </a>
  );
}

// API keys go into plain text fields: browsers fill a saved login into every password field.
export const secret = {
  type: "text",
  required: true,
  autoComplete: "off",
  spellCheck: false,
  "data-1p-ignore": true,
  "data-lpignore": "true",
  className: "input font-mono",
} as const;

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "–");

// Outcome of a server action, passed back as ?msg=…
export function Flash({ msg }: { msg: string }) {
  if (!msg) return null;
  const error = msg.startsWith("Error:");
  return (
    <p role="status" className={`mb-6 rounded-lg px-4 py-3 text-sm ${error ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}>
      {msg}
    </p>
  );
}

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
