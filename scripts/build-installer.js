/**
 * Build the Windows installer for other PCs: npm run tauri:installer
 *
 * Unlike `npm run tauri:build`, the result has everything that a PC may lack next to
 * the app (FFmpeg, the Visual C++ runtime and the Vulkan loader), and it does not need
 * the same processor as the PC that built it.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, globSync, mkdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tauriDir = join(root, "src-tauri");
const stage = join(tauriDir, "standalone");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function add(source, name) {
  if (!existsSync(source)) fail(`Missing for the installer: ${source}`);
  copyFileSync(source, join(stage, name));
  console.log(`${name}  <-  ${source}`);
}

/** The real file of a program on PATH, not a link to it */
function findProgram(name) {
  let path;
  try {
    path = realpathSync(execFileSync("where.exe", [name], { encoding: "utf8" }).split(/\r?\n/)[0]);
  } catch {
    fail(`${name} is not on PATH`);
  }
  // A launcher, or a build that needs its own DLL files, does not work on its own
  if (statSync(path).size < 20_000_000) fail(`${path} is not a static build of FFmpeg`);
  return path;
}

if (process.platform !== "win32") fail("This builds the Windows installer, so it needs Windows");

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage);

const ffmpeg = findProgram("ffmpeg.exe");
add(ffmpeg, "ffmpeg.exe");
add(findProgram("ffprobe.exe"), "ffprobe.exe");
// FFmpeg is under the GPL: its licence, and where to get its source code, go with it
add(join(dirname(ffmpeg), "..", "LICENSE"), "FFmpeg-LICENSE.txt");
add(join(dirname(ffmpeg), "..", "README.txt"), "FFmpeg-README.txt");

const runtime = ["ProgramFiles(x86)", "ProgramFiles"]
  .flatMap((name) =>
    globSync("Microsoft Visual Studio/*/*/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT", { cwd: process.env[name] })
      .map((path) => join(process.env[name], path)))
  .sort()
  .at(-1);
if (!runtime) fail("The Visual C++ runtime of Visual Studio was not found");
for (const name of ["msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"]) add(join(runtime, name), name);

add(join(process.env.SystemRoot, "System32", "vulkan-1.dll"), "vulkan-1.dll");

const env = { ...process.env, GGML_NATIVE: "OFF" };
const run = (command, cwd) => {
  const { status } = spawnSync(command, { cwd, env, shell: true, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};
// Cargo does not notice a change of GGML_NATIVE by itself
run("cargo clean --release -p whisper-rs-sys", tauriDir);
run("npx tauri build --bundles nsis --config src-tauri/tauri.standalone.conf.json", root);
