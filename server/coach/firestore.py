"""Named learning database only. No default database or in-memory fallback."""

import random
import time

from google.api_core.exceptions import Aborted
from google.cloud import firestore

from .settings import Settings


class _FirestoreTransaction:
    def __init__(self, client, tx):
        self.client = client
        self.tx = tx

    def get(self, key):
        ref = self.client.document(key)
        return ref.get(transaction=self.tx, retry=None, timeout=5.0).to_dict()

    def set(self, key, data):
        self.tx.set(self.client.document(key), data)

    def delete(self, key):
        self.tx.delete(self.client.document(key))


class Firestore:
    def __init__(self, client):
        self.client = client

    def read(self, keys):
        """Several documents at once, outside a transaction, so that nobody has to wait for a lock.
        The service may read documents it can name. It has no permission to list a collection."""
        rows = dict.fromkeys(keys)
        if keys:
            names = {self.client.document(key).path: key for key in keys}
            refs = [self.client.document(key) for key in keys]
            for doc in self.client.get_all(refs, retry=None, timeout=5.0):
                rows[names[doc.reference.path]] = doc.to_dict()
        return rows

    @classmethod
    def from_config(cls, config: Settings):
        if not config.project or not config.database.startswith("hiyori-coach"):
            raise RuntimeError("A dedicated learning database is required")
        return cls(firestore.Client(project=config.project, database=config.database))

    def run(self, op):
        @firestore.transactional
        def execute(tx):
            return op(_FirestoreTransaction(self.client, tx))

        # A read may be aborted before commit. For a contested commit the
        # SDK retries immediately, then wraps the last Aborted in ValueError.
        # Retry once with jitter only on a definite rollback. This lets two
        # phones stop racing each other. Unknown outcomes stay with the
        # ledger's read-only reconciliation. No model call runs here.
        try:
            return execute(self.client.transaction(max_attempts=3))
        except (Aborted, ValueError) as exc:
            if not isinstance(exc, Aborted) and not isinstance(exc.__cause__, Aborted):
                raise
        time.sleep(random.uniform(0.025, 0.225))
        return execute(self.client.transaction(max_attempts=2))
