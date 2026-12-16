"""User-local Codex registration. Python 3.11+, standard library only."""
import argparse
import hashlib
import json
import os
import platform
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib
import uuid

ROOT = Path(__file__).resolve().parents[1]
VERSION = (ROOT / ".node-version").read_text().strip()
NAME = "engineering-diagrams"
SERVER = "engineering_visualization"
SOURCE = ROOT / "skills" / NAME
WIN = os.name == "nt"
ARCH = {"amd64":"x64", "x86_64":"x64", "arm64":"arm64", "aarch64":"arm64"}.get(platform.machine().lower())
OS = "win" if WIN else "linux"
PORTABLE = ROOT / ".runtime" / f"node-v{VERSION}-{OS}-{ARCH}" / ("node.exe" if WIN else "bin/node")
EXAMPLE = "Draw a diagram of data moving from DRAM through DMA to L1 SRAM."

ENTRY = ROOT / "scripts" / "mcp-server.mjs"


def require(ok, why):
    if not ok:
        raise SystemExit(why)


def node():
    exe = PORTABLE if PORTABLE.exists() else shutil.which("node")
    require(exe, f"Provide Node {VERSION} on PATH or run the installer.")
    path = Path(exe).resolve()
    actual = subprocess.check_output([path, "--version"], text=True).strip()
    require(actual == "v" + VERSION, f"Expected Node {VERSION}, found {actual}.")
    return path


def run(command, **options):
    options.setdefault("check", True)
    return subprocess.run(command, cwd=ROOT, **options)


def bootstrap():
    system = shutil.which("node")
    if not PORTABLE.is_file() and (not system or subprocess.check_output(
            [system, "--version"], text=True).strip() != "v" + VERSION):
        run([sys.executable, ROOT / "scripts/install-node.py"])
    path = node()
    env = {**os.environ, "PATH": str(path.parent) + os.pathsep + os.environ.get("PATH", "")}
    env.setdefault("NODE_USE_SYSTEM_CA", "1")
    env["npm_config_update_notifier"] = "false"
    cli = path.parent / "node_modules/npm/bin/npm-cli.js"
    if not WIN:
        cli = path.parent.parent / "lib/node_modules/npm/bin/npm-cli.js"
    npm = [path, cli] if cli.exists() else [shutil.which("npm", path=env["PATH"]) or "npm"]
    version = run(npm + ["--version"], env=env, capture_output=True, text=True).stdout.strip()
    require("npm@" + version == json.loads((ROOT / "package.json").read_text())["packageManager"],
            "Use the npm version pinned in package.json.")
    print("Installing locked dependencies and building the local editor...", flush=True)
    run(npm + ["ci", "--include=dev", "--ignore-scripts", "--no-audit", "--no-fund"], env=env)
    build = run([path, ROOT / "scripts/build-editor.mjs"], env=env, capture_output=True, check=False)
    if build.returncode:
        sys.stderr.buffer.write(build.stdout + build.stderr)
        raise SystemExit("Editor build failed.")
    for folder in ("context", "output"):
        (ROOT/folder).mkdir(exist_ok=True)



def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
    os.replace(tmp.name, path)


def digest(folder):
    result = {}
    for p in sorted(folder.rglob("*")):
        require(not p.is_symlink(), "Refusing to manage linked skill content.")
        if p.is_file():
            result[p.relative_to(folder).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()
    return result


def registration(data):
    return tomllib.loads(data.decode("utf-8-sig")).get("mcp_servers", {}).get(SERVER)


def block(path):
    toml = lambda p: json.dumps(str(p), ensure_ascii=False)
    env = {"DIAGRAM_PYTHON": sys.executable}
    if os.environ.get("EXCALIDRAW_BROWSER"):
        env["EXCALIDRAW_BROWSER"] = str(Path(os.environ["EXCALIDRAW_BROWSER"]).resolve())
    inline = ", ".join(f"{k} = {toml(v)}" for k, v in env.items())
    return (f"\n# BEGIN {NAME}\n[mcp_servers.{SERVER}]\ncommand = {toml(path)}\n"
            f"args = [{toml(ENTRY)}]\nenv = {{ {inline} }}\n# END {NAME}\n").encode()


def matches(entry, path):
    return bool(entry and entry.get("args") == [str(ENTRY)] and
                Path(entry.get("command", "")).resolve() == path and entry.get("enabled", True))


def verify_runtime(path, entry=None):
    require((ROOT / "dist/team/engine.html").is_file(), "Build the editor first.")
    env = {**os.environ, "DIAGRAM_PYTHON": sys.executable}
    if entry:
        env.update({k:v for k,v in entry.get("env",{}).items() if k in ("DIAGRAM_PYTHON","EXCALIDRAW_BROWSER")})
    run([path, ROOT / "scripts/verify-install.mjs"], env=env)


def doctor(data, skill, runtime=True):
    path = node()
    entry = registration(data)
    require(matches(entry, path), "MCP registration missing or different. Check the registered checkout.")
    require(digest(skill) == digest(SOURCE), "Skill missing or different. Run the installer from its registered folder.")
    if runtime:
        verify_runtime(path,entry)
    print("Node", VERSION, "MCP registration and user skill verified.")
    print("Restart Codex and open a fresh chat. Try this prompt")
    print(EXAMPLE)


def environment():
    require(platform.system() in ("Windows","Linux"), "Use Windows or Linux.")
    print("Platform", platform.system(), platform.machine(), "Python", platform.python_version(), flush=True)
    if not shutil.which("codex"):
        print("Codex CLI is absent from PATH. Use your signed-in Codex client after setup.")
    browser = os.environ.get("EXCALIDRAW_BROWSER")
    if browser:
        require(Path(browser).is_absolute() and Path(browser).is_file(),
                "Set EXCALIDRAW_BROWSER to an existing absolute executable path.")


def manage(args):
    home = (args.user_root or Path.home()).resolve()
    codex = home / ".codex" if args.user_root else Path(os.environ.get("CODEX_HOME", str(home / ".codex"))).resolve()
    config = codex / "config.toml"
    standard_skill = home / ".agents/skills" / NAME
    custom_skill = codex / "skills" / NAME
    store = codex / "engineering-diagrams-installer"
    statefile = store / "history.json"
    require(not any(p.is_symlink() for p in (standard_skill,custom_skill,config,store,statefile)), "Review linked paths before installation.")
    original = config.read_bytes() if config.exists() else b""
    existing = registration(original)
    stack = json.loads(statefile.read_bytes()) if statefile.exists() else []
    previous = stack[-1] if stack else {}
    # Standard accounts use the shared user skill directory. An explicit separate
    # Codex profile has its own skill directory. Keep older registrations in place.
    profile_scoped = previous.get("profileScoped", False) if previous else codex != (home / ".codex").resolve()
    skill = custom_skill if profile_scoped else standard_skill
    alternate = standard_skill if profile_scoped else custom_skill
    action = args.action
    if action in ("setup", "update", "doctor"):
        environment()
    if action == "doctor":
        return doctor(original, skill)
    if previous:
        if action in ("setup","update","uninstall"):
            require(Path(previous["root"]).resolve() == ROOT, "Run this command from the registered installation.")
        require(skill.is_dir() and digest(skill) == previous["files"], "Local skill changed. Back up and reconcile edits first.")
    else:
        require(not skill.exists(), "A separately managed skill exists. No files changed.")
        require(alternate == skill or not alternate.exists(), "A second skill installation exists. Reconcile first.")
    prior = previous.get("managed", "").encode()
    if prior:
        require(original.count(prior) == 1, "Managed registration changed. Reconcile it before continuing.")
    wrapper = action in ("setup","update")
    if wrapper:
        if existing and not prior:
            require(existing.get("args") == [str(ENTRY)] and existing.get("enabled",True),
                    "A different MCP registration exists. It was preserved. Use the registered folder.")
        if action == "setup" and previous and (ROOT / "dist/team/engine.html").is_file():
            require(prior or existing, "The existing registration is missing. Run update.")
            return doctor(original, skill)
        if action == "update" and previous:
            run([node(), ROOT / "scripts/render-diagram.mjs", "--stop"])
        bootstrap()
        verify_runtime(node(),existing if not prior else None)
        action = "upgrade" if previous else "install"
    if action in ("install", "upgrade"):
        path = node()
        require((ROOT / "dist/team/engine.html").is_file() and (ROOT / "node_modules/zod").exists(), "Run bootstrap first.")
        if existing and not prior:
            require(matches(existing,path), "Different existing MCP registration. Preserved unchanged. Use its registered root.")
        managed = block(path) if prior or not existing else b""
        if action == "install" and previous:
            require(previous["files"] == digest(SOURCE) and prior == managed, "Existing installation differs. Use upgrade.")
            print("Already installed", skill)
            return
        require(action != "upgrade" or previous, "No managed skill. Use install.")
        pending = {"files":digest(SOURCE), "root":str(ROOT), "managed":managed.decode(), "profileScoped":profile_scoped,
                   "backup":uuid.uuid4().hex, "createdConfig":not config.exists()}
        stack.append(pending)
        source = SOURCE
    else:
        require(previous, "No managed installation.")
        if action == "rollback":
            stack.pop()
        else:
            stack.clear()
        dest = stack[-1] if stack else {}
        managed = dest.get("managed", "").encode()
        source = store / dest["backup"] if dest else None
        if source:
            require(source.is_dir() and digest(source) == dest["files"], "Missing or modified previous skill backup.")
            require((Path(dest["root"]) / "scripts/mcp-server.mjs").is_file(), "Restore previous toolkit folder first.")
    updated = original.replace(prior,managed,1) if prior else original + managed
    registration(updated)
    store.mkdir(parents=True, exist_ok=True)
    skill.parent.mkdir(parents=True, exist_ok=True)
    staged = skill.parent / ("." + NAME + "-" + uuid.uuid4().hex)
    old = store / previous["backup"] if previous else None
    if source:
        shutil.copytree(source, staged)
    if old:
        require(not old.exists(), "Unexpected skill backup conflict.")
        skill.rename(old)
    try:
        if source:
            staged.rename(skill)
        if original != updated:
            require((config.read_bytes() if config.exists() else b"") == original, "Configuration changed during installation.")
            atomic(config,updated)
        if stack:
            atomic(statefile, json.dumps(stack, indent=2).encode())
        else:
            statefile.unlink()
    except BaseException:
        if original != updated and config.exists() and config.read_bytes() == updated:
            atomic(config,original)
        if skill.exists():
            skill.rename(store / ("failed-" + uuid.uuid4().hex))
        if old:
            old.rename(skill)
        raise
    if action == "rollback" and source:
        source.rename(store / ("restored-" + uuid.uuid4().hex))
    print(action, "complete.", skill, "MCP", "updated" if updated != original else "preserved")
    if wrapper:
        doctor(config.read_bytes(),skill,runtime=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["setup","update","bootstrap","install","upgrade","rollback","uninstall","doctor"])
    parser.add_argument("--user-root", type=Path, help="Isolate user files for lifecycle tests")
    options = parser.parse_args()
    try:
        if options.action == "bootstrap":
            bootstrap()
        else:
            manage(options)
    except (OSError, tomllib.TOMLDecodeError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Setup could not finish. {error}") from None
