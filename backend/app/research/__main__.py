"""Read newline-delimited source_observations and emit one research report."""
import argparse
import json
import sys
from contextlib import nullcontext
from pathlib import Path

from .evidence import canonical, instant
from .study import run


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", required=True, type=instant, help="first position time (inclusive)")
    parser.add_argument("--cutoff", required=True, type=instant, help="knowledge cutoff (inclusive)")
    parser.add_argument("input", nargs="?", type=Path, help="JSON Lines file (default stdin)")
    args = parser.parse_args()
    try:
        with (args.input.open(encoding="utf-8") if args.input else nullcontext(sys.stdin)) as stream:
            rows = (json.loads(line) for line in stream if line.strip())
            report = run(rows, start=args.start, cutoff=args.cutoff)
        print(canonical(report))
    except (ValueError, OSError) as exc:
        parser.exit(1, f"Study rejected: {exc}\n")


if __name__ == "__main__":
    main()
