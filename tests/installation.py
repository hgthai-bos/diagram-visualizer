"""Exercise the real user lifecycle in disposable home directories."""
import os
import subprocess
import sys
import tempfile
import tomllib
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts/team.py"


class Installation(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory(prefix="engineering diagram user ")
        self.addCleanup(workspace.cleanup)
        self.home = Path(workspace.name)
        self.config = self.home / ".codex/config.toml"
        self.config.parent.mkdir()
        self.skill = self.home / ".agents/skills/engineering-diagrams/SKILL.md"

    def run_action(self, action, expected=True):
        run = subprocess.run([sys.executable, SCRIPT, action, "--user-root", self.home],
                             cwd=self.home, text=True, capture_output=True)
        self.assertEqual(run.returncode == 0, expected, run.stderr + run.stdout)

    def test_separate_codex_profile_keeps_its_own_skill(self):
        profile = self.home / "codex profile"
        env = {**os.environ, "HOME":str(self.home), "USERPROFILE":str(self.home), "CODEX_HOME":str(profile)}
        for action in ("install","install","uninstall"):
            subprocess.run([sys.executable, SCRIPT, action], cwd=self.home, env=env, check=True, capture_output=True)
            self.assertFalse(self.skill.exists())
            self.assertEqual((profile/"skills/engineering-diagrams/SKILL.md").exists(),action=="install")
        self.assertFalse((profile/"config.toml").read_bytes())

    def test_clean_lifecycle(self):
        self.run_action("install")
        first = self.config.read_bytes()
        self.assertTrue(self.skill.is_file())
        self.run_action("install")
        self.assertEqual(self.config.read_bytes(), first)
        self.run_action("upgrade")
        self.run_action("rollback")
        self.assertEqual(self.config.read_bytes(), first)
        self.assertTrue(self.skill.is_file())
        self.run_action("uninstall")
        self.assertFalse(self.skill.exists())
        self.assertFalse(self.config.exists() and self.config.read_bytes())

    def test_preserves_user_content_and_detects_local_changes(self):
        initial = b'# editor choice\r\n[mcp_servers.example]\r\ncommand = "demo"\r\n'
        self.config.write_bytes(initial)
        self.run_action("install")
        addition = b'\n[features]\nexample = true\n'
        self.config.write_bytes(self.config.read_bytes()+addition)
        self.run_action("upgrade")
        settings = tomllib.loads(self.config.read_text())
        self.assertEqual(set(settings["mcp_servers"]), {"example","engineering_visualization"})
        self.run_action("rollback")
        contents = self.skill.read_bytes()
        self.skill.write_bytes(contents+b"\n# user notes\n")
        self.run_action("uninstall",False)
        self.assertIn(b"user notes", self.skill.read_bytes())
        self.skill.write_bytes(contents)
        self.run_action("uninstall")
        self.assertEqual(self.config.read_bytes(),initial+addition)

    def test_existing_mcp_is_never_taken_over(self):
        other = b'[mcp_servers.engineering_visualization]\ncommand = "other"\n'
        self.config.write_bytes(other)
        self.run_action("install",False)
        self.assertEqual(self.config.read_bytes(), other)
        self.assertFalse(self.skill.exists())
        self.config.unlink()
        self.run_action("install")
        registered = self.config.read_bytes().split(b"# BEGIN engineering-diagrams\n")[1].split(b"# END")[0]
        self.run_action("uninstall")
        self.config.write_bytes(registered)
        self.run_action("install")
        self.run_action("uninstall")
        self.assertEqual(self.config.read_bytes(), registered)


if __name__ == "__main__":
    unittest.main()
