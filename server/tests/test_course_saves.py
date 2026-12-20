"""Check the actual game against both ends of the Firestore representation."""

import json
import subprocess
from pathlib import Path

from coach.ledger import Ledger, MemoryStore
from coach.members import Members
from coach.progress import MAP, Save
from coach.settings import Limits


def test_all_saved_game_variants():
    source = """
      import { gameStates } from './test/progress-fixtures.js'
      import { profileData } from './src/progress.js'
      for(const state of gameStates())console.log(JSON.stringify({revision:0,progress:profileData(state)}))
    """
    root = Path(__file__).resolve().parents[2]
    data = subprocess.check_output(["node", "--input-type=module", "-e", source], cwd=root)
    members = Members(Ledger(MemoryStore(), Limits()))
    resume = set()
    for raw in data.splitlines():
        assert len(raw) <= 512 * 1024
        save = Save.model_validate_json(raw)
        record = save.progress.record
        if record is not None and record.lesson is not None:
            resume.add(record.lesson)
        stored = json.dumps(
            save.progress.model_dump(exclude_unset=True), sort_keys=True, separators=(",", ":")
        )
        assert members._public({"revision": 0, "data": stored}) == json.loads(raw)
    assert resume == set(range(1, MAP["lessons"] + 1))
