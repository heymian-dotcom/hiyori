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
from .ledger import Ledger, digest, new_secret
from .progress import Progress, Save

# Bound memory use independently of the HTTP worker pool and the login rate.
_KDF = BoundedSemaphore(3)
INVITE_RE = r"^[A-Za-z0-9_-]{24}$"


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

    def _session(self, tx, key, row, token):
        uid = row["uid"]
        now = self.clock()
        saved = tx.get("progress/" + uid)
        enabled = self.coaching and (tx.get("config/coach") or {}).get("enabled") is True
        _, remaining = self.ledger._balances(tx, uid, now)
        expires = now + timedelta(seconds=self.ledger.limits.session_seconds)
        tx.set(
            "sessions/" + digest(token),
            {"uid": uid, "version": row["version"], "code_key": key, "expires_at": expires},
        )
        return {
            "token": token,
            "expires_at": expires.isoformat(),
            "remaining_today": remaining,
            "coach_enabled": enabled,
            **self._public(saved),
        }

    def join(self, data: Join):
        token = new_secret()
        link = invite_key(data.invite)
        key = member_key(data.name)
        salt = secrets.token_hex(16)
        hashed = password_hash(data.password, salt)
        uid = secrets.token_hex(16)

        def enroll(tx):
            invitation = tx.get(link)
            if not invitation or invitation["expires_at"] <= self.clock():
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
            session = self._session(tx, key, row, token)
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
            return self._session(tx, key, row, token)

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
            tx.set(key, {"revision": rev + 1, "updated_at": self.clock(), "data": value})
            return {"revision": rev + 1}

        return self.store.run(write)
