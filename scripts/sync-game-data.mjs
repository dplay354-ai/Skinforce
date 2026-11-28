import { copyFileSync } from "node:fs";

// Cloudflare Functions must bundle from inside functions/. Keep the server's
// catalog in sync with the canonical client catalog before every build.
copyFileSync("skinforge/lib/data.ts", "functions/_lib/data.ts");
copyFileSync("skinforge/lib/caseData.ts", "functions/_lib/caseData.ts");
