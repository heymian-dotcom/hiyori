"""Private learner accounts. Invitation redemption, ID assignment and the initial
session are one transaction. Only the authenticated session selects a save slot.
"""

import hashlib
import hmac
import json
import re
import secrets
import unicodedata
from datetime import timedelta
from threading import BoundedSemaphore

from pydantic import Field, field_validator

from .contracts import Problem, Strict
from .ledger import HK, Ledger, digest, new_secret, sums
from .progress import Progress, Save

# Bound memory use independently of the HTTP worker pool and the login rate.
_KDF = BoundedSemaphore(3)
INVITE_RE = r"^[A-Za-z0-9_-]{24}$"
GROUP_ID_RE = r"^[0-9a-f]{64}$"


class NoSuchLearner(LookupError):
    """Nobody can sign in with this name: not registered, blocked or waiting for a new password."""


def handle(name: str) -> str:
    value = unicodedata.normalize("NFKC", name).strip()
    if not re.fullmatch(r"[\w.-]{2,24}", value) or not any(c.isalnum() for c in value):
        raise ValueError("Invalid account name")
    return value


def member_key(name: str) -> str:
    return "members/" + digest(handle(name).casefold())


class Credentials(Strict):
    name: str = Field(min_length=2, max_length=64, repr=False)
    password: str = Field(min_length=10, max_length=128, repr=False)

    _name = field_validator("name")(handle)

    @field_validator("password")
    @classmethod
    def valid_password(cls, value):
        if len(value.strip()) < 10 or not value.isprintable():
            raise ValueError("Invalid password")
        return value


class Join(Credentials):
    invite: str = Field(pattern=INVITE_RE, repr=False)


class GroupStatus(Strict):
    group_id: str = Field(pattern=GROUP_ID_RE, repr=False)


def group_key(group_id):
    if not re.fullmatch(GROUP_ID_RE, group_id):
        raise ValueError("Invalid group identifier")
    # A separate namespace prevents older servers treating a group as a
    # single unrestricted invitation. Only its SHA-256 identifier is stored.
    return "invitations/group-" + group_id


def group_marker(group_id):
    # The roster expires with the invitations. A single non-identifying
    # marker distinguishes a retired link from one awaiting activation.
    return "config/" + group_key(group_id).split("/")[1]


def password_hash(password: str, salt: str) -> str:
    # scrypt with a fresh 128-bit salt. A password never becomes an AI/learning token.
    with _KDF:
        return hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt), n=2**15, r=8, p=3, dklen=32, maxmem=64 * 1024**2
        ).hex()


def invite_key(code):
    if not re.fullmatch(INVITE_RE, code):
        raise ValueError("Invalid invitation")
    return "invitations/" + digest(code)


class Members:
    def __init__(self, ledger: Ledger, coaching=True):
        self.ledger = ledger
        self.store = ledger.store
        self.clock = ledger.clock
        self.coaching = coaching

    def invite(self, code: str, reset_for: str | None = None):
        """Operator only. A reset code is bound to one existing ID and replaces older codes."""
        key = invite_key(code)
        target = member_key(reset_for) if reset_for is not None else None

        def issue(tx):
            if tx.get(key):
                raise ValueError("Duplicate invitation")
            duration = timedelta(days=7)
            if target:
                row = tx.get(target)
                if not row:
                    raise ValueError("No such learner")
                duration = timedelta(hours=1)
                tx.set(target, {**row, "blocked": True, "version": row["version"] + 1, "reset": key})
            tx.set(key, {"target": target, "expires_at": self.clock() + duration})

        self.store.run(issue)

    def withdraw(self, code):
        key = invite_key(code)
        self.store.run(lambda tx: tx.delete(key))

    def disable(self, name):
        key = member_key(name)

        def block(tx):
            row = tx.get(key)
            if not row:
                raise ValueError("No such learner")
            tx.set(key, {**row, "blocked": True, "version": row["version"] + 1, "reset": None})

        self.store.run(block)

    def appoint(self, names: list[str]):
        """Operator only. These accounts, and no others, may see what everyone spends on AI.
        Bound to the account and not to the name, so nobody can take it over by registering."""
        try:
            keys = [member_key(name) for name in names]
        except ValueError:
            raise NoSuchLearner from None

        def change(tx):
            rows = [tx.get(key) for key in keys]
            if any(not row or row.get("blocked") for row in rows):
                raise NoSuchLearner
            tx.set("config/viewers", {"uids": [row["uid"] for row in rows]})

        self.store.run(change)

    def _spending(self, tx, uid, now) -> dict:
        """What this learner has spent, and whether the account may see the others."""
        viewers = (tx.get("config/viewers") or {}).get("uids", [])
        return {**sums(tx.get("spending/" + uid), now), "viewer": uid in viewers}

    def spending(self, token) -> dict:
        def look(tx):
            now = self.clock()
            uid, _ = self.ledger._person(tx, token, now, member_only=not self.ledger.everyone)
            since = (tx.get("config/people") or {}).get("since")
            return {**self._spending(tx, uid, now), "since": since}

        return self.store.run(look)

    def team_spending(self, token) -> dict:
        """Names and amounts for an appointed account. Nothing about what anyone practised."""

        def allowed(tx):
            uid, _ = self.ledger._person(tx, token, self.clock(), member_only=not self.ledger.everyone)
            if uid not in (tx.get("config/viewers") or {}).get("uids", []):
                raise Problem(403, "not_allowed")
            return tx.get("config/people") or {}

        people = self.store.run(allowed)
        names = people.get("names", {})
        rows = self.store.read(["config/budget", *("spending/" + uid for uid in names)])
        now = self.clock()
        team = []
        for uid, name in names.items():
            row = rows["spending/" + uid] or {}
            team.append({"name": name, **sums(row, now), "months": row.get("months", {})})
        budget = self.ledger.budget(fresh=True)
        # Spent before the count per person began, or by the trial of an update. What the
        # team had used when the owner restarted the budget stays in the total.
        used = round(budget["used_usd"] * 1e6) + (rows["config/budget"] or {}).get("earlier", 0)
        other = used - sum(row["total"] for row in team)
        return {
            "day": now.astimezone(HK).date().isoformat(),
            "since": people.get("since"),
            "budget": budget,
            "people": sorted(team, key=lambda row: (-row["total"], row["name"])),
            "other": other if other >= 100 else 0,
        }

    def _session(self, tx, key, row, token, name):
        uid = row["uid"]
        now = self.clock()
        saved = tx.get("progress/" + uid)
        enabled = self.coaching and (tx.get("config/coach") or {}).get("enabled") is True
        _, remaining = self.ledger._balances(tx, uid, now)
        costs = {}
        if self.coaching:
            costs = {"spending": self._spending(tx, uid, now)}
            # The name appears next to the amount in the overview, so it is kept once AI is in use.
            # Read last: several people may sign in for the first time at the same moment, and
            # Firestore repeats a transaction on its own only when the conflict shows at the end.
            people = tx.get("config/people") or {}
            since = people.get("since") or now.astimezone(HK).date().isoformat()
            names = people.get("names", {})
            costs["spending"]["since"] = since
        expires = now + timedelta(seconds=self.ledger.limits.session_seconds)
        tx.set(
            "sessions/" + digest(token),
            {"uid": uid, "version": row["version"], "code_key": key, "expires_at": expires},
        )
        if costs and uid not in names:
            tx.set("config/people", {"since": since, "names": {**names, uid: name}})
        return {
            **costs,
            "token": token,
            "expires_at": expires.isoformat(),
            "remaining_today": remaining,
            "coach_enabled": enabled,
            **self._public(saved),
        }

    def group_status(self, query: GroupStatus):
        """Never return names, claims, child codes or progress to the group."""

        def state(tx):
            group = tx.get(group_key(query.group_id))
            if not group:
                return "expired" if tx.get(group_marker(query.group_id)) else "pending"
            return "ready" if group["expires_at"] > self.clock() else "expired"

        return {"state": self.store.run(state)}

    def join_group(self, data: Join):
        return self.join(data, group=True)

    def join(self, data: Join, *, group=False):
        token = new_secret()
        ticket = group_key(digest(data.invite)) if group else invite_key(data.invite)
        key = member_key(data.name)
        salt = secrets.token_hex(16)
        hashed = password_hash(data.password, salt)
        uid = secrets.token_hex(16)

        def enroll(tx):
            link = ticket
            if group:
                roster = tx.get(ticket)
                if not roster or roster["expires_at"] <= self.clock():
                    raise Problem(401, "invalid_invite")
                link = roster["seats"].get(key.split("/")[1], "")
                if not re.fullmatch(r"invitations/[0-9a-f]{64}", link):
                    raise Problem(401, "invalid_invite")
            invitation = tx.get(link)
            if (
                not invitation
                or invitation["expires_at"] <= self.clock()
                or (group and invitation["target"])
                or invitation.get("member", key) != key
            ):
                raise Problem(401, "invalid_invite")
            existing = tx.get(key)
            user_id, version = uid, 1
            if invitation["target"]:
                if invitation["target"] != key or not existing or existing.get("reset") != link:
                    raise Problem(401, "invalid_invite")
                user_id, version = existing["uid"], existing["version"] + 1
            elif existing:
                raise Problem(409, "name_taken")
            row = {"uid": user_id, "salt": salt, "scrypt_v1": hashed, "version": version}
            session = self._session(tx, key, row, token, data.name)
            tx.set(key, row)
            tx.delete(link)
            return session

        return self.store.run(enroll)

    def login(self, data: Credentials):
        key = member_key(data.name)
        token = new_secret()
        current = self.store.run(lambda tx: tx.get(key))
        salt = current["salt"] if current else secrets.token_hex(16)
        hashed = password_hash(data.password, salt)
        if not current or not hmac.compare_digest(current["scrypt_v1"], hashed):
            raise Problem(401, "invalid_credentials")

        def authenticate(tx):
            row = tx.get(key)
            if (
                not row
                or row.get("blocked")
                or row["version"] != current["version"]
                or row["uid"] != current["uid"]
            ):
                raise Problem(401, "invalid_credentials")
            return self._session(tx, key, row, token, data.name)

        return self.store.run(authenticate)

    def _slot(self, tx, token):
        uid = self.ledger._identity(tx, token, self.clock(), member_only=True)
        return "progress/" + uid

    @staticmethod
    def _public(row):
        if not row:
            return {"revision": 0, "progress": None}
        return {
            "revision": row["revision"],
            "progress": Progress.model_validate_json(row["data"]).model_dump(exclude_unset=True),
        }

    def read(self, token):
        return self.store.run(lambda tx: self._public(tx.get(self._slot(tx, token))))

    def save(self, token: str, change: Save):
        value = json.dumps(
            change.progress.model_dump(exclude_unset=True), sort_keys=True, separators=(",", ":")
        )

        def write(tx):
            key = self._slot(tx, token)
            saved = tx.get(key)
            rev = saved["revision"] if saved else 0
            # An identical retry after a lost response is safe. Never overwrite a
            # different snapshot saved on another phone.
            if saved and saved["data"] == value:
                return {"revision": rev}
            if rev != change.revision:
                raise Problem(409, "progress_changed")
            # An older client can fetch the latest revision while silently dropping
            # unknown skills. Do this check inside the same transaction as the write.
            if saved:
                before = json.loads(saved["data"])
                after = change.progress
                skills = before.get("skillMemory", {})
                if (
                    any(
                        not cards.keys() <= after.skillMemory.get(k, {}).keys() for k, cards in skills.items()
                    )
                    or not before.get("kana", {}).keys() <= after.kana.keys()
                    or not before.get("ai", {}).keys() <= after.ai.keys()
                    or not set(before["done"]) <= set(after.done)
                ):
                    raise Problem(409, "progress_changed")
            tx.set(key, {"revision": rev + 1, "updated_at": self.clock(), "data": value})
            return {"revision": rev + 1}

        return self.store.run(write)
