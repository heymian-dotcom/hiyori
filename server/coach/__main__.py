import os

import uvicorn

from .api import create_app
from .settings import Settings


def main():
    cfg = Settings.from_env()
    hosted = bool(os.getenv("K_SERVICE"))
    uvicorn.run(
        create_app(cfg),
        host="0.0.0.0"
        if (hosted or os.getenv("COACH_CONTAINER") == "1") and cfg.mode != "mock"
        else "127.0.0.1",
        port=int(os.getenv("PORT", "8765")),
        access_log=False,
        proxy_headers=hosted and cfg.mode in ("live", "members"),
        forwarded_allow_ips="*" if hosted else "127.0.0.1",
        timeout_keep_alive=5,
    )


if __name__ == "__main__":
    main()
