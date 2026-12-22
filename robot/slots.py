"""Lets a few heavy CAD or render jobs run at once on a small PC and makes the rest wait their turn."""
import contextlib
import os
import time
from pathlib import Path

N = 3


@contextlib.contextmanager
def slot(n=N):
    d = Path(__file__).resolve().parent.parent / "build" / "locks"
    d.mkdir(parents=True, exist_ok=True)
    if os.name != "nt" or os.environ.get("ROBOT_SLOT"):
        yield
        return
    import msvcrt
    t0, said = time.time(), False
    while True:
        for i in range(n):
            f = open(d / f"{i}.lock", "a+")
            try:
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError:
                f.close()
                continue
            os.environ["ROBOT_SLOT"] = "1"
            try:
                yield
            finally:
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
                f.close()
                os.environ.pop("ROBOT_SLOT", None)
            return
        if not said and time.time() - t0 > 3:
            print("waiting for a free CAD slot", flush=True)
            said = True
        time.sleep(.5)
