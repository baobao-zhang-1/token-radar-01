// token-radar-01 — entry program.
//
// Reads the sealed DefiLlama snapshot, scores every protocol for the
// value its launch would be worth, and writes the ranked board, the
// dashboard data, the dashboard itself, the screenshots, and the dossier
// the house judge reads.
//
//   node main.ts [--input <snapshot.json|directory>] [--output <dir>]
//
// Defaults match the sealed sandbox: the snapshot lives at
// /input/snapshot.json and everything is written under /output. The
// snapshot flag also accepts a directory, in which case snapshot.json
// inside it is used.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { buildRadar, dataScript, parseSnapshot, summarizeBoard } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

// Files shipped beside this program.
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_INPUT = "/input/snapshot.json";
const DEFAULT_OUTPUT = "/output";
const DOSSIER_TEXT_MAX_BYTES = 65536;

// Read a `--name value` flag from the argument list, if it is there.
function readFlag(argv: string[], name: string): string | undefined {
  const at = argv.indexOf(name);
  if (at === -1 || at + 1 >= argv.length) return undefined;
  return argv[at + 1];
}

// Turn the --input value into the snapshot file itself: a directory
// means the snapshot.json inside it, anything else is the file.
function resolveSnapshotPath(raw: string): string {
  const target = resolve(raw);
  if (existsSync(target) && statSync(target).isDirectory()) {
    return join(target, "snapshot.json");
  }
  return target;
}

// Copy every file from one directory into another, creating the
// destination first, and report the names that were copied.
function copyDirectory(sourceDir: string, destDir: string): string[] {
  mkdirSync(destDir, { recursive: true });
  const names = readdirSync(sourceDir);
  for (const name of names) {
    copyFileSync(join(sourceDir, name), join(destDir, name));
  }
  return names;
}

function main(): void {
  const argv = process.argv.slice(2);
  const inputPath = resolveSnapshotPath(
    readFlag(argv, "--input") ?? DEFAULT_INPUT,
  );
  const outputDir = resolve(readFlag(argv, "--output") ?? DEFAULT_OUTPUT);

  if (!existsSync(inputPath)) {
    console.error(
      `token radar: no snapshot at ${inputPath}: pass --input <snapshot.json|directory> or mount the sealed /input`,
    );
    process.exit(1);
  }

  const snapshot = parseSnapshot(readFileSync(inputPath, "utf8"));
  const { board, radar } = buildRadar(snapshot);

  // A board with nothing in it means the snapshot did not parse into
  // rankable protocols; refuse to hand in an empty radar.
  const summary = summarizeBoard(board);
  if (summary.totalRows === 0) {
    throw new Error("token radar: board is empty, nothing to write");
  }

  mkdirSync(outputDir, { recursive: true });
  const boardPath = join(outputDir, "board.json");
  const dataPath = join(outputDir, "data.js");
  const dashboardDir = join(outputDir, "dashboard");
  const screenshotsDir = join(outputDir, "screenshots");
  const dossierPath = join(outputDir, "dossier.json");

  writeFileSync(boardPath, JSON.stringify({ rows: board }) + "\n", "utf8");
  writeFileSync(dataPath, dataScript(radar), "utf8");
  const dashboardFiles = copyDirectory(join(SCRIPT_DIR, "dashboard"), dashboardDir);
  const screenshotFiles = copyDirectory(
    join(SCRIPT_DIR, "screenshots"),
    screenshotsDir,
  );
  // buildDossier returns the dossier bytes; write them out ourselves.
  writeFileSync(
    dossierPath,
    buildDossier(outputDir, { text_max_bytes: DOSSIER_TEXT_MAX_BYTES }),
  );

  console.log(
    `token radar: ${snapshot.protocols.length} protocols, ` +
      `${radar.watchlist_size} on the watchlist, ` +
      `${radar.board_size} rows scored (${radar.early_size} early, ` +
      `${radar.live_size} live set aside)`,
  );
  console.log(
    `token radar: wrote ${boardPath}, ${dataPath}, ` +
      `${dashboardDir} (${dashboardFiles.length} files), ` +
      `${screenshotsDir} (${screenshotFiles.length} images) and ${dossierPath}`,
  );
}

main();
