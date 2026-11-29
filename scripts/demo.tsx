import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.ZALO_TUI_HOME ||= mkdtempSync(join(tmpdir(), "zalo-tui-demo-"));
process.env.ZALO_TUI_NO_UPDATE_CHECK = "1";
await import("./demo-app.tsx");
