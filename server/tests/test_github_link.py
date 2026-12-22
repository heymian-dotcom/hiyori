"""The link that lets GitHub upgrade the service: who may use it, what it may do, and how it ends."""

import io
import json
import re
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from test_cloud_setup import PROJECT, Fake, cloud, installer, root, update_fixture  # noqa: F401

NUMBER = "280226917634"
WORKFLOW = root / installer.WORKFLOW


class Google(Fake):
    """Remembers pools, accounts and backups, as far as the link needs them."""

    def __init__(self, tmp_path, monkeypatch):
        super().__init__()
        plan = tmp_path / installer.WORKFLOW
        plan.parent.mkdir(parents=True)
        plan.write_text(json.dumps([PROJECT, self.region, NUMBER]))
        monkeypatch.setattr(installer, "ROOT", tmp_path)
        monkeypatch.setattr(installer.time, "sleep", lambda seconds: self.waits.append(seconds))
        self.waits, self.late = [], {}
        self.pool = self.provider = self.account = None
        self.schedules, self.database = [], {"deleteProtectionState": "DELETE_PROTECTION_ENABLED"}

    def g(self, *args, optional=False):
        flags = dict(a.split("=", 1) for a in args if a.startswith("--") and "=" in a)
        words = [a for a in args if not a.startswith("--")]
        kind = " ".join(words[:4]) if "providers" in words else " ".join(words[:3])
        if self.late.get(kind):
            self.late[kind] -= 1
            self.calls.append(("refused", *args))
            raise (installer.IdentityPending if "binding" in kind else installer.NotThere)("not yet")
        answer = super().g(*args, optional=optional)
        if words[:2] == ["projects", "describe"]:
            return {**answer, "projectNumber": NUMBER}
        if words[:3] == ["firestore", "databases", "describe"]:
            return self.database
        if words[:3] == ["firestore", "databases", "update"]:
            self.database["pointInTimeRecoveryEnablement"] = "POINT_IN_TIME_RECOVERY_ENABLED"
        if words[:4] == ["firestore", "backups", "schedules", "list"]:
            return self.schedules
        if words[:4] == ["firestore", "backups", "schedules", "create"]:
            self.schedules.append({"name": "x", "dailyRecurrence": {}, "retention": "2592000s"})
        if words[:2] == ["iam", "workload-identity-pools"] and words[2] != "providers":
            # Google may refuse to talk about a pool that never existed.
            assert words[2] != "describe"
            if words[2] == "list":
                assert "--show-deleted" in args
                return [self.pool] if self.pool else []
            if words[2] == "create":
                self.pool = {
                    "name": f"projects/{NUMBER}/locations/global/workloadIdentityPools/{words[3]}",
                    "displayName": flags["--display-name"],
                    "state": "ACTIVE",
                }
            if words[2] == "undelete":
                self.pool["state"] = "ACTIVE"
            if words[2] == "update":
                self.pool["disabled"] = "--disabled" in args
        if words[:3] == ["iam", "workload-identity-pools", "providers"]:
            if words[3] == "list":
                return [self.provider] if self.provider else []
            if words[3] == "describe":
                return self.provider
            if words[3] in ("create-oidc", "update-oidc"):
                self.provider = {
                    "name": f"projects/{NUMBER}/locations/global/workloadIdentityPools/p/providers/{words[4]}",
                    "state": "ACTIVE",
                    "attributeCondition": flags["--attribute-condition"],
                    "oidc": {"issuerUri": flags["--issuer-uri"]},
                }
        if words[:3] == ["iam", "service-accounts", "describe"]:
            return self.account
        if words[:3] == ["iam", "service-accounts", "create"]:
            self.account = {"email": self.deployer, "displayName": flags["--display-name"]}
        if words[:2] == ["iam", "service-accounts"] and words[2] in ("disable", "enable"):
            self.account["disabled"] = words[2] == "disable"
        return answer

    def granted(self):
        return {
            (next(w for w in args[args.index("add-iam-policy-binding") + 1 :]), *args[-2:])
            for args in self.calls
            if "add-iam-policy-binding" in args and args[0] != "refused"
        }


@pytest.fixture
def google(cloud, monkeypatch, tmp_path):  # noqa: F811
    cloud.setup()
    cloud.deploy(cloud.tag, 3)
    instance = Google(tmp_path, monkeypatch)
    instance.created = cloud.created
    return instance


def test_only_one_workflow_on_main_is_let_in():
    text = WORKFLOW.read_text()
    for name, value in installer.CLAIMS.items():
        assert f"assertion.{name}=='{value}'" in installer.CALLER
    assert installer.CALLER.startswith("(assertion.event_name=='push' || ")
    assert " || " not in installer.CALLER.split(") && ")[1]
    assert installer.CLAIMS["workflow_ref"].endswith("/.github/workflows/backend.yml@refs/heads/main")
    # The run has to be what Google expects, or every run would be refused.
    assert f"    environment: {installer.CLAIMS['environment']}\n" in text
    assert "ubuntu-24.04" in text and "self-hosted" not in text
    assert '"hiyori-learning"' in text and f'"{NUMBER}"' in text and '"asia-northeast1"' in text


def test_the_public_workflow_gives_power_to_one_job_and_runs_no_foreign_code():
    text = WORKFLOW.read_text()
    head, jobs = text.split("\njobs:\n")
    test, release = jobs.split("\n  release:\n")
    assert "\npermissions: {}\n" in head and "id-token" not in head + test
    assert release.count("id-token: write") == 1 and "contents: write" not in text
    assert "if: github.ref == 'refs/heads/main'" in release and "needs: test" in release
    assert "uses:" not in text and "secrets." not in text
    for event in ("pull_request", "workflow_run", "issue_comment", "schedule", "inputs:"):
        assert event not in text
    # Nothing that somebody else wrote can become part of a command.
    commands = re.sub(r"^ +if: .*$|^  group: .*$", "", text, flags=re.M)
    assert "${{" not in commands
    assert "cancel-in-progress: false" in head


def test_a_later_push_stops_an_upgrade_only_if_it_starts_its_own(tmp_path):
    """Otherwise the newest service would silently stay offline until the next change."""
    import subprocess

    text = WORKFLOW.read_text()
    listed = re.search(r"\n    paths:\n((?:      - .*\n)+)", text)[1]
    watched = [line.strip().removeprefix("- ").strip('"') for line in listed.splitlines()]
    step = text.split("        id: fetch\n        run: |\n")[1].split("\n      - name:")[0]
    for path in watched:
        same = path.removesuffix("/**").replace("!", ":(exclude,glob)")
        assert same in step.split("git diff --quiet")[1]

    source = tmp_path / "source"
    who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]

    def git(*args):
        command = ["git", "-C", str(source), *who, *args]
        return subprocess.run(command, check=True, capture_output=True, text=True).stdout.strip()

    def push(name):
        (source / name).parent.mkdir(parents=True, exist_ok=True)
        with (source / name).open("a") as file:
            file.write("x\n")
        git("add", "-A")
        git("commit", "-qm", "x")
        return git("rev-parse", "HEAD")

    subprocess.run(["git", "init", "-q", "-b", "main", str(source)], check=True)
    git("config", "uploadpack.allowAnySHA1InWant", "true")
    for number, (later, upgraded) in enumerate(
        {
            "": True,
            "src/scenes.js": True,
            "server/DEPLOY.md": True,
            "scripts/voice.py": True,
            ".github/workflows/other.yml": True,
            "server/coach/api.py": False,
            "server/requirements.txt": False,
            "scripts/hiyori_cloud.py": False,
            ".github/workflows/backend.yml": False,
        }.items()
    ):
        tested = push("server/coach/api.py")
        if later:
            push(later)
        place = tmp_path / str(number)
        place.mkdir()
        env = {
            "PATH": installer.os.environ["PATH"],
            "SOURCE": source.as_uri(),
            "GITHUB_SHA": tested,
            "GITHUB_OUTPUT": str(tmp_path / "output"),
        }
        (tmp_path / "output").write_text("")
        subprocess.run(["bash", "-e", "-c", step], cwd=place, env=env, check=True, capture_output=True)
        assert ((tmp_path / "output").read_text() == "tested=yes\n") is upgraded, later


def test_the_link_grants_what_an_upgrade_needs_and_nothing_else(google, capsys):
    google.link_github()
    me, only = "--member=serviceAccount:" + google.deployer, "--condition=" + google.condition
    always = "--condition=None"
    assert google.granted() == {
        (PROJECT, "--role=roles/cloudbuild.builds.editor", always),
        (PROJECT, "--role=roles/serviceusage.serviceUsageConsumer", always),
        (PROJECT, "--role=roles/run.viewer", always),
        (PROJECT, "--role=roles/datastore.user", only),
        (installer.NAME, me, "--role=roles/run.developer"),
        (google.actor, "--role=roles/iam.serviceAccountUser", always),
        (google.builder, "--role=roles/iam.serviceAccountUser", always),
        (installer.REPO, "--role=roles/artifactregistry.reader", always),
        (google.deployer, "--role=roles/iam.workloadIdentityUser", always),
    }
    outside = [a for a in google.calls if "principalSet" in str(a)]
    assert len(outside) == 1 and outside[0][3] == google.deployer
    assert f"--member=principalSet://iam.googleapis.com/projects/{NUMBER}/locations/global/" in str(outside)
    assert "/hiyori-github/attribute.repository_id/1501979630'" in str(outside)
    assert all(me in a for a in google.calls if "add-iam-policy-binding" in a and a is not outside[0])
    enabled = next(a for a in google.calls if a[:2] == ("services", "enable"))
    assert {"sts.googleapis.com", "iamcredentials.googleapis.com", "cloudbilling.googleapis.com"} <= set(
        enabled
    )
    # Backups exist before the first upgrade that nobody watches, and not in its reach.
    assert google.schedules and google.database["pointInTimeRecoveryEnablement"].endswith("_ENABLED")
    assert not any("backup" in str(a).lower() for a in google.calls if "add-iam-policy-binding" in a)
    out = capsys.readouterr().out
    assert "兩步驗證" in out and "已駁通 GitHub" in out and NUMBER in out
    assert not any("keys" in a for a in google.calls)

    # Pasting it again repairs and repeats nothing that costs or duplicates.
    google.calls.clear()
    google.link_github()
    made = [a for a in google.calls if any(w in ("create", "create-oidc", "undelete") for w in a)]
    assert not made and any("update-oidc" in a for a in google.calls)
    assert not any(a[:3] == ("firestore", "databases", "update") for a in google.calls)


def test_the_link_changes_nothing_for_another_project_or_without_a_yes(google, monkeypatch):
    monkeypatch.setattr("builtins.input", lambda _: "")
    with pytest.raises(installer.Stop, match="已停止"):
        google.link_github()
    (installer.ROOT / installer.WORKFLOW).write_text(json.dumps([PROJECT, google.region, "1"]))
    with pytest.raises(installer.Stop, match="唔夾"):
        google.link_github()
    (installer.ROOT / installer.WORKFLOW).unlink()
    with pytest.raises(installer.Stop, match="唔夾"):
        google.link_github()
    reading = {"describe", "list"}
    assert all(reading & set(args) for args in google.calls)


def test_the_link_waits_for_new_resources_and_leaves_strangers_alone(google):
    google.late = {
        "iam workload-identity-pools providers list": 2,
        "projects add-iam-policy-binding " + PROJECT: 3,
        "iam service-accounts add-iam-policy-binding": 1,
    }
    google.link_github()
    assert google.waits == [15] * 6 and len(google.granted()) == 9
    google.late = {"projects add-iam-policy-binding " + PROJECT: 99}
    with pytest.raises(installer.IdentityPending):
        google.link_github()
    google.late = {}
    google.account["displayName"] = "somebody else's"
    google.calls.clear()
    with pytest.raises(installer.Stop, match="同名帳戶"):
        google.link_github()
    google.pool["displayName"] = "somebody else's"
    with pytest.raises(installer.Stop, match="同名嘅入口"):
        google.link_github()
    assert not any("add-iam-policy-binding" in a for a in google.calls)


def test_the_link_can_be_switched_off_and_on_again(google, capsys):
    google.command("unlink")
    assert "未駁通過" in capsys.readouterr().out
    google.link_github()
    google.command("unlink")
    assert google.pool["disabled"] and google.account["disabled"]
    assert "已停用" in capsys.readouterr().out
    google.link_github()
    assert not google.pool["disabled"] and not google.account["disabled"]
    # A deleted entrance keeps its name for a month and has to be brought back.
    google.pool["state"] = google.provider["state"] = "DELETED"
    google.command("unlink")
    assert not google.pool["disabled"]
    google.calls.clear()
    google.link_github()
    assert [a[2:4] for a in google.calls if "undelete" in a] == [
        ("undelete", "hiyori-github"),
        ("providers", "undelete"),
    ]


def test_the_statement_of_github_is_exchanged_and_nothing_stays_behind(cloud, monkeypatch):  # noqa: F811
    from google.auth import identity_pool

    for name in ("GOOGLE_APPLICATION_CREDENTIALS", "CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE"):
        monkeypatch.setenv(name, "before")
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    with pytest.raises(installer.Stop, match="只可以由 GitHub"):
        with cloud.signed_in(NUMBER):
            pass
    monkeypatch.setenv("ACTIONS_ID_TOKEN_REQUEST_URL", "https://actions.invalid/token?api-version=2.0")
    monkeypatch.setenv("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "synthetic-request-token")
    with cloud.signed_in(NUMBER):
        path = Path(installer.os.environ["GOOGLE_APPLICATION_CREDENTIALS"])
        assert installer.os.environ["CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE"] == str(path)
        assert path.stat().st_mode & 0o777 == 0o600 and path.parent.stat().st_mode & 0o777 == 0o700
        how = json.loads(path.read_text())
        assert identity_pool.Credentials.from_file(str(path)).service_account_email == cloud.deployer
    assert not path.exists()
    entrance = f"iam.googleapis.com/projects/{NUMBER}/locations/global/workloadIdentityPools/hiyori-github"
    assert how["audience"] == f"//{entrance}/providers/github-main"
    asked = how["credential_source"]["url"]
    assert asked.startswith("https://actions.invalid/token?api-version=2.0&audience=https%3A%2F%2Fiam.")
    assert asked.endswith("%2Fproviders%2Fgithub-main") and asked.count("?") == 1


def test_missing_rights_are_named_before_anything_is_built(cloud, monkeypatch):  # noqa: F811
    asked = []

    def opener(*_):
        def answer(request, timeout):
            assert request.get_header("Authorization") == "Bearer synthetic"
            wanted = json.loads(request.data)["permissions"]
            asked.append(request.full_url)
            if "artifactregistry" in request.full_url:
                raise installer.HTTPError(request.full_url, 403, "x", {}, None)
            held = [w for w in wanted if w != "run.operations.get"]
            return io.BytesIO(json.dumps({"permissions": held} if held else {}).encode())

        return SimpleNamespace(open=answer)

    monkeypatch.setattr(installer, "build_opener", opener)
    monkeypatch.setattr(
        installer.subprocess,
        "run",
        lambda command, **_: SimpleNamespace(returncode=0, stdout="synthetic\n", stderr=""),
    )
    assert cloud.missing_rights() == [
        "run.operations.get @ demo-hiyori",
        "HTTP 403 @ hiyori-learning",
        "artifactregistry.repositories.downloadArtifacts @ hiyori-learning",
    ]
    assert len(asked) == 5 and all(url.endswith(":testIamPermissions") for url in asked)
    assert sum("/serviceAccounts/" in url for url in asked) == 2
    refused = SimpleNamespace(returncode=1, stdout="", stderr="ERROR invalid_target for me@example.com")
    monkeypatch.setattr(installer.subprocess, "run", lambda *_, **__: refused)
    assert cloud.missing_rights() == ["sign-in: ERROR invalid_target for …"]


def unattended(cloud, monkeypatch):  # noqa: F811
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.setenv("ACTIONS_ID_TOKEN_REQUEST_URL", "https://actions.invalid/token?x=1")
    monkeypatch.setenv("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "request-token-value")
    monkeypatch.setenv("GOOGLE_APPLICATION_CREDENTIALS", "")
    monkeypatch.setenv("CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE", "")
    monkeypatch.setattr("builtins.input", lambda _: pytest.fail("nobody can answer"))
    waits = []
    monkeypatch.setattr(installer.time, "sleep", waits.append)
    return waits


def test_github_runs_the_same_upgrade_without_a_question(cloud, monkeypatch, tmp_path, capsys):  # noqa: F811
    update_fixture(cloud, monkeypatch, tmp_path)
    waits = unattended(cloud, monkeypatch)
    answers = iter([["run.viewer"], [], []])
    # Which commit it is gets settled first. A page that is published during the wait is no obstacle.
    settle, order = installer.public_revision, []
    monkeypatch.setattr(installer, "public_revision", lambda: order.append("commit") or settle())
    monkeypatch.setattr(cloud, "missing_rights", lambda: order.append("rights") or next(answers))
    refusals = iter([1, 0])
    operator = cloud.operator

    def tool(*args, answers=(0,)):
        operator(*args, answers=answers)
        return next(refusals) if args == ("check-access",) else 0

    monkeypatch.setattr(cloud, "operator", tool)
    cloud.upgrade_unattended(NUMBER)
    assert waits == [30, 30] and order == ["commit", "rights", "rights", "rights"]
    assert [a[0] for a in cloud.admin] == ["check-access"] * 2 + ["snapshot-progress", "try-ai"]
    # The proof that every record can be read is not kept on a machine of GitHub.
    copy = Path(cloud.admin[2][2])
    assert copy.name.endswith(".secret") and not copy.parent.exists()
    assert not any(a[0] == "billing" for a in cloud.calls)
    out = capsys.readouterr().out
    assert "新版學習服務已上線" in out and "每日備份" in out and "Cloud Shell" not in out
    assert "request-token-value" not in out
    # Nothing new on main: the rights are checked all the same, and nothing is built.
    monkeypatch.setattr(cloud, "missing_rights", lambda: [])
    monkeypatch.setattr(cloud, "operator", operator)
    cloud.calls.clear()
    cloud.upgrade_unattended(NUMBER)
    assert "毋須重複建置" in capsys.readouterr().out
    assert not any(a[0] == "builds" or "update" in a for a in cloud.calls)


def test_github_stops_before_a_build_when_rights_stay_missing(cloud, monkeypatch, tmp_path):  # noqa: F811
    update_fixture(cloud, monkeypatch, tmp_path)
    waits = unattended(cloud, monkeypatch)
    monkeypatch.setattr(cloud, "missing_rights", lambda: ["run.operations.get @ demo-hiyori"])
    with pytest.raises(installer.Stop, match="run.operations.get @ demo-hiyori"):
        cloud.upgrade_unattended(NUMBER)
    assert sum(waits) == 600 and not cloud.calls and not cloud.admin


def test_a_failed_build_can_be_run_again_from_github(cloud, monkeypatch):  # noqa: F811
    from test_cloud_setup import REVISION, remote_job

    failed = {**remote_job(cloud), "status": "FAILURE", "results": {}, "options": {"logging": "NONE"}}
    done = remote_job(cloud)
    submitted = []

    def g(*args, optional=False):
        if args[:2] == ("builds", "list"):
            return [failed]
        if args[:2] == ("builds", "submit"):
            submitted.append(args)
        return done

    monkeypatch.setattr(cloud, "g", g)
    monkeypatch.setattr("builtins.input", lambda _: "")
    with pytest.raises(installer.Stop, match="已停止"):
        cloud.cloud_build(REVISION, upgrade=True, existing_access=True)
    cloud.unattended = True
    assert cloud.cloud_build(REVISION, upgrade=True, existing_access=True).endswith("4" * 64)
    assert len(submitted) == 1


def test_an_image_from_the_owners_own_docker_reports_its_files_too(monkeypatch):
    built = []
    monkeypatch.setattr(installer.shutil, "which", lambda name: name)
    monkeypatch.setattr(installer, "push_image", lambda command: None)
    monkeypatch.setattr(installer, "fingerprint", lambda: "0123456789ab")
    monkeypatch.setattr(installer.subprocess, "run", lambda command, **_: built.append(command))
    installer.Cloud(PROJECT).build()
    assert built[0][:2] == ["docker", "build"] and "BUILD=0123456789ab" in built[0]


def test_errors_are_shown_without_people_or_tokens():
    text = "ERROR: (gcloud.x) alex.owner+1@example.com lacks run.services.get\n on projects/demo-hiyori/x "
    said = installer.cleaned(text + "hiyori-deploy@demo-hiyori.iam.gserviceaccount.com " + "eyJ" + "a" * 60)
    assert said == (
        "ERROR: (gcloud.x) … lacks run.services.get on projects/demo-hiyori/x "
        "hiyori-deploy@demo-hiyori.iam.gserviceaccount.com …"
    )


def test_the_new_modes_stand_alone_on_the_command_line(monkeypatch):
    done = []
    monkeypatch.setattr(installer.Cloud, "link_github", lambda self: done.append("link"))
    monkeypatch.setattr(installer.Cloud, "upgrade_unattended", lambda self, number: done.append(number))
    monkeypatch.setattr(installer.Cloud, "upgrade", lambda self, viewer=None: done.append("manual"))
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    base = ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1"]
    for extra in (
        ["--link-github"],
        ["--upgrade-progress", "--unattended", NUMBER],
        ["--upgrade-progress"],
    ):
        monkeypatch.setattr(installer.sys, "argv", [*base, *extra])
        installer.main()
    assert done == ["link", NUMBER, "manual"]
    for extra in (
        ["--unattended", NUMBER],
        ["--link-github", "--upgrade-progress"],
        ["--link-github", "--unattended", NUMBER],
        ["--link-github", "--viewer", "Alex"],
        ["--upgrade-progress", "--unattended", NUMBER, "--viewer", "Alex"],
        ["--link-github", "status"],
    ):
        monkeypatch.setattr(installer.sys, "argv", [*base, *extra])
        # Python 3.12 refuses a word after the options by itself.
        with pytest.raises((installer.Stop, SystemExit)):
            installer.main()
    assert len(done) == 3


def test_the_database_check_reads_a_list_and_a_transaction(monkeypatch, capsys):
    from coach import admin

    seen = []

    class Store:
        client = SimpleNamespace(
            collection=lambda name: SimpleNamespace(
                limit=lambda n: SimpleNamespace(stream=lambda: seen.append((name, n)) or iter(()))
            )
        )

        def run(self, op):
            return op(SimpleNamespace(get=lambda key: seen.append(key)))

    monkeypatch.setattr(admin, "database_settings", lambda: ("demo-hiyori", "hiyori-coach"))
    monkeypatch.setattr(admin.Firestore, "from_config", lambda _: Store())
    monkeypatch.setattr(sys, "argv", ["admin", "check-access"])
    admin.main()
    assert seen == [("progress", 1), "config/coach"]
    assert capsys.readouterr().out == "Confirmed: check-access\n"
