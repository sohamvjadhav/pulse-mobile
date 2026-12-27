#!/usr/bin/env python3
import os, sys
ZIG = "/home/sandbox/.local/lib/python3.10/site-packages/ziglang/zig"

def clean(items):
    out = []
    i = 0
    while i < len(items):
        a = items[i]
        if a in ("--", "--push-state", "--pop-state", "nopack-relative-relocs"):
            i += 1
            continue
        if a == "-z":
            i += 2
            continue
        out.append(a)
        i += 1
    return out

src = sys.argv[1:]
out = []
i = 0
while i < len(src):
    a = src[i]
    if a.startswith("-Wl,"):
        parts = clean(a[4:].split(","))
        if parts:
            out.append("-Wl," + ",".join(parts))
        i += 1
        continue
    if a.startswith("--target=") or a.startswith("-target=") or a == "x86_64-unknown-linux-gnu":
        out.append("--target=x86_64-linux-gnu")
        i += 1
        continue
    if a.startswith("-march="):
        out.append("-march=native")
        i += 1
        continue
    if a in ("--", "--push-state", "--pop-state", "nopack-relative-relocs"):
        i += 1
        continue
    if a == "-z":
        i += 2
        continue
    out.append(a)
    i += 1
os.execv(ZIG, [ZIG, "cc"] + out)
