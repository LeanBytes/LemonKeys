import { pageMeta } from "@/lib/site";
import { Legal } from "../content";

export const metadata = pageMeta("/imprint", "Legal notice (Impressum)", "Who runs LemonKeys: LeanBytes UG (haftungsbeschränkt), Sindelfingen, Germany.");

export default function Imprint() {
  return (
    <Legal title="Legal notice (Impressum)">
      <h2>Service provider</h2>
      <p>
        LeanBytes UG (haftungsbeschränkt)
        <br />
        Goldmühlestraße 65
        <br />
        71065 Sindelfingen
        <br />
        Germany
      </p>
      <h2>Contact</h2>
      <p>
        Email: <a href="mailto:legal@leanbytes.io">legal@leanbytes.io</a>
        <br />
        Website: <a href="https://lemonkeys.io">lemonkeys.io</a>
      </p>
      <h2>Commercial register</h2>
      <p>
        Registration court: Amtsgericht Stuttgart
        <br />
        Registration number: HRB 804213
      </p>
      <h2>Represented by</h2>
      <p>Stephan Arenswald (Managing Director)</p>
    </Legal>
  );
}
