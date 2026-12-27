import subprocess, time, sys, resource, statistics
cmd = sys.argv[1:]
walls = []
scores = []
loads = []
out = ""
for _ in range(10):
    t0 = time.perf_counter()
    r = subprocess.run(cmd, capture_output=True, text=True)
    walls.append((time.perf_counter() - t0) * 1000)
    out = r.stdout.strip()
    if out.startswith("days="):
        parts = dict(kv.split("=") for kv in out.split())
        if "score" in parts:
            scores.append(int(parts["score"]) / 1e6)
            loads.append(int(parts["load"]) / 1e6)
ru = resource.getrusage(resource.RUSAGE_CHILDREN)
print("stdout:", out)
print("runs", len(walls))
print("wall_ms median %.2f min %.2f max %.2f" % (statistics.median(walls), min(walls), max(walls)))
if scores:
    print("score_ms median %.2f min %.2f max %.2f" % (statistics.median(scores), min(scores), max(scores)))
    print("load_ms median %.2f min %.2f max %.2f" % (statistics.median(loads), min(loads), max(loads)))
print("peak_rss_mb %.1f" % (ru.ru_maxrss / 1024))
